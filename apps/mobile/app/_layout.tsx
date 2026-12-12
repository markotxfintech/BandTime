import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { consumeAuthCallbackUrl } from '@/lib/authRedirect';
import { getIntroHidden } from '@/lib/introStorage';
import { resolveAuthorizedNotificationRoute } from '@/lib/notifications';
import { configureNotificationHandler } from '@/lib/pushNotifications';
import { AppProviders, useBandContext, useTheme } from '@/providers/AppProviders';

configureNotificationHandler();

function RootNavigator() {
  const { session, user, bands, authLoading } = useBandContext();
  const { mode, colors } = useTheme();
  const segments = useSegments();
  const router = useRouter();
  const lastHandledUrlRef = useRef<string | null>(null);
  const introCheckedForUserRef = useRef<string | null>(null);
  const lastHandledNotifIdRef = useRef<string | null>(null);
  const [pendingNotif, setPendingNotif] = useState<{
    deepLink: string;
    bandId: string | null;
  } | null>(null);

  // Handle email verification / magic-link deep links opening the app
  useEffect(() => {
    const handleAuthUrl = async (url: string | null) => {
      if (!url || lastHandledUrlRef.current === url) return;
      const result = await consumeAuthCallbackUrl(url);
      if (!result.handled) return;
      lastHandledUrlRef.current = url;

      if (result.error) {
        Alert.alert('Verification link expired', result.error);
        router.replace('/(auth)/sign-in');
        return;
      }

      // Signup verification -> take the user straight into Name & Band onboarding
      if (result.type === 'signup' || result.type === 'email') {
        router.replace('/(auth)/profile-setup');
      } else {
        router.replace('/(tabs)');
      }
    };

    Linking.getInitialURL().then((initialUrl) => {
      void handleAuthUrl(initialUrl);
    });

    const sub = Linking.addEventListener('url', ({ url }) => {
      void handleAuthUrl(url);
    });

    return () => {
      sub.remove();
    };
  }, [router]);

  // Queue tapping a push or scheduled reminder notification (warm + cold start)
  useEffect(() => {
    const enqueueFromResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const notifId = response.notification.request.identifier;
      if (notifId && lastHandledNotifIdRef.current === notifId) return;
      const data = response.notification.request.content.data as
        | { deepLink?: string | null; bandId?: string | null }
        | undefined;
      if (!data?.deepLink || typeof data.deepLink !== 'string') return;
      if (notifId) lastHandledNotifIdRef.current = notifId;
      setPendingNotif({
        deepLink: data.deepLink,
        bandId: typeof data.bandId === 'string' ? data.bandId : null,
      });
    };

    void Notifications.getLastNotificationResponseAsync()
      .then(enqueueFromResponse)
      .catch(() => {});

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      enqueueFromResponse(response);
    });
    return () => sub.remove();
  }, []);

  // Safely navigate to queued notification route ONLY after auth & Stack are mounted
  useEffect(() => {
    if (authLoading || !session || !pendingNotif) return;
    if (pendingNotif.bandId && bands.length === 0) return;

    const target = pendingNotif;
    setPendingNotif(null);

    const check = resolveAuthorizedNotificationRoute(
      { band_id: target.bandId, deep_link: target.deepLink },
      bands
    );
    if (check.allowed && check.route) {
      requestAnimationFrame(() => {
        try {
          router.push(check.route as never);
        } catch {
          // Never crash the app if navigation state is transiently unavailable
        }
      });
    }
  }, [authLoading, session, pendingNotif, bands, router]);

  useEffect(() => {
    if (authLoading) return;
    const segs = segments as string[];
    const inAuthGroup = segs[0] === '(auth)';
    const inJoinRoute = segs[0] === 'join';
    const inAuthCallback = segs[0] === 'auth-callback';

    if (!session && !inAuthGroup && !inJoinRoute && !inAuthCallback) {
      router.replace('/(auth)/sign-in');
    } else if (session && inAuthGroup && segs[1] === 'sign-in') {
      router.replace('/(tabs)');
    } else if (session && inAuthGroup && segs[1] === 'verify-email') {
      router.replace('/(auth)/profile-setup');
    } else if (
      session &&
      user?.id &&
      segs[0] === '(tabs)' &&
      introCheckedForUserRef.current !== user.id
    ) {
      introCheckedForUserRef.current = user.id;
      void getIntroHidden(user.id).then((hidden) => {
        if (!hidden) {
          router.push('/intro');
        }
      });
    }
  }, [session, user?.id, authLoading, segments, router]);

  if (authLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.bgCanvas,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          gestureEnabled: true,
          contentStyle: { backgroundColor: colors.bgCanvas },
        }}
      />
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProviders>
        <RootNavigator />
      </AppProviders>
    </GestureHandlerRootView>
  );
}
