import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { MessageThreadView } from '@/components/MessageThreadView';
import { fetchConversationInfo } from '@/api/phase3';
import { spacing } from '@/theme/tokens';

export default function ConversationThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { t, tr } = useI18n();
  const { user } = useBandContext();
  const router = useRouter();
  const userId = user?.id ?? null;

  const { data: convInfo, isLoading: infoLoading, error: infoError } = useQuery({
    queryKey: ['conversation-info', id],
    queryFn: () => fetchConversationInfo(id!),
    enabled: Boolean(id && userId),
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.topBar, { borderBottomColor: colors.borderSubtle }]}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
              ‹ {tr('Back', 'Nazad')}
            </Text>
          </Pressable>
          <Text numberOfLines={1} style={[styles.title, { color: colors.textPrimary }]}>
            {convInfo?.title ?? t.messages.title}
          </Text>
          <View style={{ width: 40 }} />
        </View>

        {infoLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.brandSecondary} />
          </View>
        ) : infoError || !convInfo ? (
          <View style={styles.pad}>
            <BentoCard>
              <Text style={{ color: colors.statusDanger, fontSize: 14 }}>
                {tr(
                  'This conversation is unavailable or you no longer have access.',
                  'Ovaj razgovor nije dostupan ili više nemaš pristup.'
                )}
              </Text>
            </BentoCard>
          </View>
        ) : (
          <MessageThreadView
            conversationId={convInfo.id}
            bandId={convInfo.band_id}
            conversationType={convInfo.conversation_type}
          />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  pad: { padding: spacing.lg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  title: { fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'center' },
});
