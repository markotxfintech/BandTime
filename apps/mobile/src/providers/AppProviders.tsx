import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, useColorScheme } from 'react-native';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { Session, User } from '@supabase/supabase-js';
import { darkColors, lightColors, type ThemeColors } from '@/theme/tokens';
import { BandAlertHost } from '@/components/BandAlertHost';
import { supabase } from '@/lib/supabase';
import { fetchMyActiveBands, fetchUserPreferences } from '@/api/phase1';
import { fetchMyUnansweredOpenPolls, fetchUserConflicts } from '@/api/phase2';
import {
  registerForPushNotificationsAsync,
  syncLocalRemindersAsync,
} from '@/lib/pushNotifications';
import { purgeAllUserCaches, purgeBandCache, queryKeys } from '@/lib/queryKeys';
import {
  getDictionary,
  getStoredLanguage,
  setStoredLanguage,
  type AppLanguage,
  type CopyDictionary,
} from '@/i18n';
import type { BandMembershipSummary, ThemePref } from '@/types/database';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 2,
    },
  },
});

interface ThemeContextValue {
  mode: 'dark' | 'light';
  preference: ThemePref;
  setPreference: (pref: ThemePref) => void;
  colors: ThemeColors;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  preference: 'dark',
  setPreference: () => {},
  colors: darkColors,
});

interface BandContextValue {
  session: Session | null;
  user: User | null;
  authLoading: boolean;
  bands: BandMembershipSummary[];
  bandsLoading: boolean;
  activeBandId: string | null;
  activeBand: BandMembershipSummary | null;
  selectBand: (bandId: string | null) => Promise<void>;
  handleBandRevoked: (bandId: string) => void;
  signOut: () => Promise<void>;
}

const BandContext = createContext<BandContextValue>({
  session: null,
  user: null,
  authLoading: true,
  bands: [],
  bandsLoading: false,
  activeBandId: null,
  activeBand: null,
  selectBand: async () => {},
  handleBandRevoked: () => {},
  signOut: async () => {},
});

interface I18nContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  t: CopyDictionary;
  /** Inline translator for screen-specific copy (extensible for future languages) */
  tr: (enText: string, srText: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  setLanguage: async () => {},
  t: getDictionary('en'),
  tr: (enText) => enText,
});

function AuthAndBandProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [themePref, setThemePref] = useState<ThemePref>('dark');
  const [language, setLanguageState] = useState<AppLanguage>('en');
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeBandId, setActiveBandId] = useState<string | null>(null);

  useEffect(() => {
    void getStoredLanguage().then(setLanguageState);
  }, []);

  const setLanguage = async (lang: AppLanguage) => {
    setLanguageState(lang);
    await setStoredLanguage(lang);
  };

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setActiveBandId(null);
        purgeAllUserCaches(queryClient);
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;

  const { data: prefs } = useQuery({
    queryKey: userId ? queryKeys.preferences(userId) : ['anon', 'preferences'],
    queryFn: () => fetchUserPreferences(userId!),
    enabled: Boolean(userId),
  });

  const {
    data: bands = [],
    isLoading: bandsLoading,
    error: bandsError,
  } = useQuery({
    queryKey: userId ? queryKeys.bands(userId) : ['anon', 'bands'],
    queryFn: () => fetchMyActiveBands(userId!),
    enabled: Boolean(userId),
  });

  useEffect(() => {
    if (bandsError) {
      console.error('[AppProviders] fetchMyActiveBands failed:', bandsError);
    }
  }, [bandsError]);

  useEffect(() => {
    if (prefs?.theme) setThemePref(prefs.theme);
  }, [prefs?.theme]);

  // Restore remembered active_band_id across sessions & devices (AC-03, AC-24)
  useEffect(() => {
    if (!bands.length) {
      setActiveBandId(null);
      return;
    }
    const preferredValid =
      prefs?.active_band_id && bands.some((b) => b.band_id === prefs.active_band_id)
        ? prefs.active_band_id
        : null;
    setActiveBandId((curr) => {
      if (curr && bands.some((b) => b.band_id === curr)) return curr;
      return preferredValid ?? bands[0]?.band_id ?? null;
    });
  }, [bands, prefs?.active_band_id]);

  // Refetch active queries when returning to foreground
  useEffect(() => {
    if (!userId) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        queryClient.invalidateQueries({ queryKey: queryKeys.userRoot(userId) });
      }
    });
    return () => sub.remove();
  }, [userId]);

  // Live Realtime sync for events, polls, messages & notifications (~1s delivery across band members)
  useEffect(() => {
    if (!userId) return;

    const channelName = activeBandId
      ? `band-live:${activeBandId}:${userId}`
      : `user-live:${userId}`;
    let channel = supabase.channel(channelName).on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`,
      },
      () => {
        queryClient.invalidateQueries({ queryKey: queryKeys.notifications(userId) });
      }
    );

    if (activeBandId) {
      channel = channel
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'events',
            filter: `band_id=eq.${activeBandId}`,
          },
          () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.bandEvents(userId, activeBandId) });
            queryClient.invalidateQueries({ queryKey: queryKeys.unifiedCalendar(userId) });
            queryClient.invalidateQueries({ queryKey: ['event-detail'] });
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'polls',
            filter: `band_id=eq.${activeBandId}`,
          },
          () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.bandPolls(userId, activeBandId) });
            queryClient.invalidateQueries({ queryKey: queryKeys.unifiedCalendar(userId) });
            queryClient.invalidateQueries({ queryKey: ['poll-detail'] });
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'poll_options',
            filter: `band_id=eq.${activeBandId}`,
          },
          () => {
            queryClient.invalidateQueries({ queryKey: queryKeys.bandPolls(userId, activeBandId) });
            queryClient.invalidateQueries({ queryKey: ['poll-detail'] });
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'messages',
            filter: `band_id=eq.${activeBandId}`,
          },
          () => {
            queryClient.invalidateQueries({
              queryKey: queryKeys.bandConversations(userId, activeBandId),
            });
          }
        );
    }

    channel.subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, activeBandId]);

  // Register Expo push token on sign-in
  useEffect(() => {
    if (!userId) return;
    void registerForPushNotificationsAsync(userId).catch((err) => {
      console.warn('[Push] registration skipped:', err);
    });
  }, [userId]);

  // Keep on-device scheduled reminders synced for unanswered polls (every 3h) & conflicts (7d/3d/1d/hourly)
  const { data: unansweredOpenPolls = [] } = useQuery({
    queryKey: userId ? [...queryKeys.userRoot(userId), 'unanswered-open-polls'] : ['anon', 'unanswered-polls'],
    queryFn: () => fetchMyUnansweredOpenPolls(userId!),
    enabled: Boolean(userId),
    staleTime: 30_000,
  });

  const { data: userConflictsForReminders = [] } = useQuery({
    queryKey: userId ? queryKeys.userConflicts(userId) : ['anon', 'conflicts'],
    queryFn: () => fetchUserConflicts(userId!),
    enabled: Boolean(userId),
    staleTime: 30_000,
  });

  const lastReminderSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) {
      lastReminderSigRef.current = null;
      return;
    }
    const validConflicts = userConflictsForReminders
      .filter((c): c is typeof c & { overlap_start_at: string } => Boolean(c.overlap_start_at))
      .map((c) => ({
        conflictId: c.id,
        overlapStartAt: c.overlap_start_at,
        severity: c.severity,
      }));

    // Only reschedule on-device reminders when the underlying polls or conflicts actually change
    const signature = JSON.stringify({
      u: userId,
      p: unansweredOpenPolls.map((p) => p.pollId).sort(),
      c: validConflicts.map((c) => `${c.conflictId}:${c.overlapStartAt}`).sort(),
    });
    if (lastReminderSigRef.current === signature) return;
    lastReminderSigRef.current = signature;

    void syncLocalRemindersAsync({
      unansweredPolls: unansweredOpenPolls,
      conflicts: validConflicts,
    }).catch((err) => {
      console.warn('[Push] reminder sync skipped:', err);
    });
  }, [userId, unansweredOpenPolls, userConflictsForReminders]);

  const selectBand = async (bandId: string | null) => {
    setActiveBandId(bandId);
    if (userId) {
      await supabase
        .from('user_preferences')
        .update({ active_band_id: bandId })
        .eq('user_id', userId);
    }
  };

  const handleBandRevoked = (revokedBandId: string) => {
    if (!userId) return;
    purgeBandCache(queryClient, userId, revokedBandId);
    setActiveBandId((curr) => {
      if (curr !== revokedBandId) return curr;
      const next = bands.find((b) => b.band_id !== revokedBandId);
      return next?.band_id ?? null;
    });
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setActiveBandId(null);
    purgeAllUserCaches(queryClient);
  };

  const resolvedMode: 'dark' | 'light' =
    themePref === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : themePref;

  const themeValue = useMemo<ThemeContextValue>(
    () => ({
      mode: resolvedMode,
      preference: themePref,
      setPreference: setThemePref,
      colors: resolvedMode === 'light' ? lightColors : darkColors,
    }),
    [resolvedMode, themePref]
  );

  const activeBand = useMemo(
    () => bands.find((b) => b.band_id === activeBandId) ?? null,
    [bands, activeBandId]
  );

  const bandValue = useMemo<BandContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      authLoading,
      bands,
      bandsLoading,
      activeBandId,
      activeBand,
      selectBand,
      handleBandRevoked,
      signOut,
    }),
    [session, authLoading, bands, bandsLoading, activeBandId, activeBand]
  );

  const i18nValue = useMemo<I18nContextValue>(
    () => ({
      language,
      setLanguage,
      t: getDictionary(language),
      tr: (enText: string, srText: string) => (language === 'sr' ? srText : enText),
    }),
    [language]
  );

  return (
    <I18nContext.Provider value={i18nValue}>
      <ThemeContext.Provider value={themeValue}>
        <BandContext.Provider value={bandValue}>
          {children}
          <BandAlertHost />
        </BandContext.Provider>
      </ThemeContext.Provider>
    </I18nContext.Provider>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthAndBandProvider>{children}</AuthAndBandProvider>
    </QueryClientProvider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function useBandContext() {
  return useContext(BandContext);
}

export function useI18n() {
  return useContext(I18nContext);
}
