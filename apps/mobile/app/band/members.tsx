import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createBandInvitationRpc,
  fetchBandDirectory,
  removeBandMemberRpc,
  updateMemberRoleRpc,
} from '@/api/phase1';
import { queryKeys } from '@/lib/queryKeys';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { radii, spacing } from '@/theme/tokens';

export default function BandMembersScreen() {
  const { colors } = useTheme();
  const { user, activeBand } = useBandContext();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [latestLink, setLatestLink] = useState<string | null>(null);

  const bandId = activeBand?.band_id ?? null;
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';
  const isOwner = activeBand?.role === 'owner';

  const { data: members = [], isLoading } = useQuery({
    queryKey: user && bandId ? queryKeys.bandMembers(user.id, bandId) : ['noop'],
    queryFn: () => fetchBandDirectory(bandId!),
    enabled: Boolean(user && bandId),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => {
      const hay = [
        m.first_name,
        m.last_name,
        m.nickname ?? '',
        m.role,
        ...m.profile_instruments,
        ...m.band_instruments,
        ...m.musical_roles,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [members, search]);

  const handleGenerateInviteLink = async () => {
    if (!bandId) return;
    try {
      const res = await createBandInvitationRpc({ bandId, type: 'link', expiresInDays: 7 });
      setLatestLink(`bandtime://join/${res.raw_token}`);
    } catch (err) {
      Alert.alert('Invite failed', err instanceof Error ? err.message : 'Unable to create link');
    }
  };

  const handleRemove = async (targetUserId: string, name: string) => {
    if (!bandId || !user) return;
    try {
      await removeBandMemberRpc(bandId, targetUserId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.bandMembers(user.id, bandId) });
    } catch (err) {
      Alert.alert(`Could not remove ${name}`, err instanceof Error ? err.message : 'Denied');
    }
  };

  const handleToggleAdmin = async (targetUserId: string, currentRole: 'admin' | 'member') => {
    if (!bandId || !user) return;
    try {
      await updateMemberRoleRpc(bandId, targetUserId, currentRole === 'admin' ? 'member' : 'admin');
      await queryClient.invalidateQueries({ queryKey: queryKeys.bandMembers(user.id, bandId) });
    } catch (err) {
      Alert.alert('Role update failed', err instanceof Error ? err.message : 'Denied');
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Button label="← Back" variant="ghost" onPress={() => router.back()} />
          {isAdmin && (
            <Button label="+ Invite link" variant="secondary" onPress={handleGenerateInviteLink} />
          )}
        </View>

        <Text style={[styles.h1, { color: colors.textPrimary }]}>
          Members {activeBand ? `• ${activeBand.band.name}` : ''}
        </Text>

        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search by name, role or instrument..."
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            { backgroundColor: colors.bgInteractive, borderColor: colors.borderDefault, color: colors.textPrimary },
          ]}
        />

        {latestLink && (
          <BentoCard borderColor={colors.brandSecondary}>
            <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
              Active invite link (expires in 7 days)
            </Text>
            <Text selectable style={{ color: colors.textPrimary, fontSize: 12 }}>
              {latestLink}
            </Text>
          </BentoCard>
        )}

        {isLoading ? (
          <Text style={{ color: colors.textMuted }}>Loading members...</Text>
        ) : (
          filtered.map((m) => (
            <BentoCard key={m.member_id}>
              <View style={styles.memberHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700' }}>
                    {m.first_name} {m.last_name}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {[...m.band_instruments, ...m.profile_instruments].join(', ') || 'No instruments listed'}
                  </Text>
                </View>
                <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
                  {m.role}
                </Text>
              </View>

              {(m.email || m.phone) && (
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {[m.email, m.phone].filter(Boolean).join(' • ')}
                </Text>
              )}

              {m.role !== 'owner' && m.user_id !== user?.id && (
                <View style={styles.actionsRow}>
                  {isOwner && (
                    <Button
                      label={m.role === 'admin' ? 'Revoke admin' : 'Make admin'}
                      variant="ghost"
                      onPress={() => handleToggleAdmin(m.user_id, m.role as 'admin' | 'member')}
                      style={{ flex: 1 }}
                    />
                  )}
                  {(isOwner || (isAdmin && m.role === 'member')) && (
                    <Button
                      label="Remove"
                      variant="danger"
                      onPress={() => handleRemove(m.user_id, m.first_name)}
                      style={{ flex: 1 }}
                    />
                  )}
                </View>
              )}
            </BentoCard>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.md },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  h1: { fontSize: 22, fontWeight: '700' },
  input: {
    minHeight: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  memberHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actionsRow: { flexDirection: 'row', gap: spacing.sm },
});
