import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppProviders, useBandContext, useTheme } from '@/providers/AppProviders';

function RootNavigator() {
  const { session, authLoading } = useBandContext();
  const { mode, colors } = useTheme();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (authLoading) return;
    const segs = segments as string[];
    const inAuthGroup = segs[0] === '(auth)';
    const inJoinRoute = segs[0] === 'join';

    if (!session && !inAuthGroup && !inJoinRoute) {
      router.replace('/(auth)/sign-in');
    } else if (session && inAuthGroup && segs[1] === 'sign-in') {
      router.replace('/(tabs)');
    }
  }, [session, authLoading, segments, router]);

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
