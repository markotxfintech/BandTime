import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { registerDevicePushToken } from '@/api/phase3';
import { supabase } from '@/lib/supabase';
import {
  buildAllScheduledReminders,
  type ConflictReminderInput,
  type UnansweredPollReminderInput,
} from '@/lib/reminderScheduler';

const BANDTIME_CHANNEL_ID = 'bandtime-alerts';
const LOCAL_TAG = 'bandtime_local_reminder';

let handlerConfigured = false;

export function configureNotificationHandler(): void {
  if (handlerConfigured) return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

export async function registerForPushNotificationsAsync(userId: string): Promise<string | null> {
  configureNotificationHandler();

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(BANDTIME_CHANNEL_ID, {
      name: 'BandTime Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#E9609B',
      sound: 'default',
    });
  }

  if (!Device.isDevice) {
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    return null;
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
  if (!projectId) {
    return null;
  }

  const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
  const token = tokenResult.data;
  if (!token) return null;

  await registerDevicePushToken({
    userId,
    expoPushToken: token,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    deviceName: Device.modelName ?? undefined,
  });

  return token;
}

/**
 * Syncs on-device scheduled reminders for:
 * - Unanswered open polls (every 3 hours)
 * - Unresolved schedule conflicts (7d, 3d, 1d before + every hour on conflict day)
 */
export async function syncLocalRemindersAsync(params: {
  unansweredPolls: UnansweredPollReminderInput[];
  conflicts: ConflictReminderInput[];
}): Promise<void> {
  configureNotificationHandler();

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return;

  // Cancel previously scheduled BandTime local reminders before rescheduling fresh ones
  const existing = await Notifications.getAllScheduledNotificationsAsync();
  for (const item of existing) {
    if (item.content?.data?.source === LOCAL_TAG) {
      await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
  }

  const specs = buildAllScheduledReminders({
    unansweredPolls: params.unansweredPolls,
    conflicts: params.conflicts,
  });

  for (const spec of specs) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: spec.title,
        body: spec.body,
        sound: 'default',
        data: {
          source: LOCAL_TAG,
          category: spec.category,
          deepLink: spec.deepLink,
          bandId: spec.bandId,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(spec.fireAtMs),
        channelId: Platform.OS === 'android' ? BANDTIME_CHANNEL_ID : undefined,
      },
    });
  }
}

/**
 * Fire-and-forget trigger for the Supabase `dispatch-push` Edge Function so
 * pending push deliveries (new events, messages, announcements, polls) are sent immediately.
 */
export function triggerPushDispatch(): void {
  void supabase.functions
    .invoke('dispatch-push', { method: 'POST', body: {} })
    .catch(() => {
      // Non-fatal: pending deliveries remain queued in notification_deliveries
    });
}
