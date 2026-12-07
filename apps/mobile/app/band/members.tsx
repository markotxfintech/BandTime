import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react-native';
import {
  createBandInvitationRpc,
  fetchBandDirectory,
  removeBandMemberRpc,
  updateBandMemberAdminRpc,
  updateMemberRoleRpc,
} from '@/api/phase1';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { SwipeSetlistCard } from '@/components/SwipeSetlistCard';
import { queryKeys } from '@/lib/queryKeys';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { BandDirectoryMember, MemberTier } from '@/types/database';

type MemberFilter = 'all' | 'permanent' | 'reserve' | 'inactive';

function rolePillColors(role: string) {
  if (role === 'owner') return { bg: primitives.violet900, fg: primitives.violet300, label: 'Owner' };
  if (role === 'admin') return { bg: primitives.cyan900, fg: primitives.cyan300, label: 'Admin' };
  return { bg: primitives.neutral800, fg: primitives.neutral200, label: 'Member' };
}

export default function BandMembersScreen() {
  const { colors } = useTheme();
  const { user, activeBand } = useBandContext();
  const queryClient = useQueryClient();
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<MemberFilter>('all');
  const [latestLink, setLatestLink] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);

  // Admin Edit Member modal state
  const [editingMember, setEditingMember] = useState<BandDirectoryMember | null>(null);
  const [editTier, setEditTier] = useState<MemberTier>('permanent');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive'>('active');
  const [editRole, setEditRole] = useState<'admin' | 'member'>('member');
  const [editInstruments, setEditInstruments] = useState('');
  const [editMusicalRoles, setEditMusicalRoles] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const bandId = activeBand?.band_id ?? null;
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';
  const isOwner = activeBand?.role === 'owner';

  const { data: members = [], isLoading } = useQuery({
    queryKey: user && bandId ? queryKeys.bandMembers(user.id, bandId) : ['noop'],
    queryFn: () => fetchBandDirectory(bandId!),
    enabled: Boolean(user && bandId),
  });

  const invalidateMembers = async () => {
    if (user && bandId) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.bandMembers(user.id, bandId) });
    }
  };

  const counts = useMemo(() => {
    let activeAll = 0;
    let permanent = 0;
    let reserve = 0;
    let inactive = 0;
    for (const m of members) {
      if (m.status === 'inactive') {
        inactive++;
      } else {
        activeAll++;
        if (m.member_tier === 'reserve') reserve++;
        else permanent++;
      }
    }
    return { activeAll, permanent, reserve, inactive };
  }, [members]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      // Admin filter bar (non-admins only see active members)
      if (!isAdmin) {
        if (m.status !== 'active') return false;
      } else if (filter === 'inactive') {
        if (m.status !== 'inactive') return false;
      } else if (filter === 'permanent') {
        if (m.status !== 'active' || m.member_tier !== 'permanent') return false;
      } else if (filter === 'reserve') {
        if (m.status !== 'active' || m.member_tier !== 'reserve') return false;
      } else {
        // 'all' shows active members (permanent + reserves)
        if (m.status !== 'active') return false;
      }

      if (!q) return true;
      const hay = [
        m.first_name,
        m.last_name,
        m.nickname ?? '',
        m.role,
        m.member_tier,
        ...m.profile_instruments,
        ...m.band_instruments,
        ...m.musical_roles,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [members, search, filter, isAdmin]);

  const canSwipeMember = (m: BandDirectoryMember) => {
    if (!isAdmin) return false;
    if (m.role === 'owner' || m.user_id === user?.id) return false;
    if (!isOwner && m.role === 'admin') return false;
    return true;
  };

  const canEditMember = (m: BandDirectoryMember) => {
    if (!isAdmin) return false;
    if (!isOwner && (m.role === 'owner' || (m.role === 'admin' && m.user_id !== user?.id))) {
      return false;
    }
    return true;
  };

  const openEditModal = (m: BandDirectoryMember) => {
    setEditingMember(m);
    setEditTier(m.member_tier ?? 'permanent');
    setEditStatus(m.status === 'inactive' ? 'inactive' : 'active');
    setEditRole(m.role === 'admin' ? 'admin' : 'member');
    setEditInstruments(m.band_instruments.join(', '));
    setEditMusicalRoles(m.musical_roles.join(', '));
  };

  const handleSaveEdit = async () => {
    if (!bandId || !editingMember) return;
    setSavingEdit(true);
    try {
      const parsedInstruments = editInstruments
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const parsedRoles = editMusicalRoles
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      await updateBandMemberAdminRpc({
        bandId,
        targetUserId: editingMember.user_id,
        memberTier: editTier,
        status: editingMember.role === 'owner' ? 'active' : editStatus,
        bandInstruments: parsedInstruments,
        musicalRoles: parsedRoles,
      });

      if (
        isOwner &&
        editingMember.role !== 'owner' &&
        editingMember.user_id !== user?.id &&
        editingMember.role !== editRole
      ) {
        await updateMemberRoleRpc(bandId, editingMember.user_id, editRole);
      }

      await invalidateMembers();
      setEditingMember(null);
    } catch (err) {
      Alert.alert('Could not update member', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleArchiveMember = async (m: BandDirectoryMember) => {
    if (!bandId) return;
    const nextStatus = m.status === 'inactive' ? 'active' : 'inactive';
    try {
      await updateBandMemberAdminRpc({
        bandId,
        targetUserId: m.user_id,
        status: nextStatus,
      });
      await invalidateMembers();
    } catch (err) {
      Alert.alert(
        nextStatus === 'inactive' ? 'Could not archive member' : 'Could not restore member',
        err instanceof Error ? err.message : 'Denied'
      );
    }
  };

  const handleGenerateInviteLink = async () => {
    if (!bandId) return;
    setCreatingInvite(true);
    try {
      const res = await createBandInvitationRpc({ bandId, type: 'link', expiresInDays: 7 });
      setLatestLink(`bandtime.app/join/${res.raw_token}`);
    } catch (err) {
      Alert.alert('Invite failed', err instanceof Error ? err.message : 'Unable to create link');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleShareLink = async () => {
    if (!latestLink) return;
    try {
      await Share.share({
        message: `Join ${activeBand?.band.name ?? 'our band'} on BandTime: https://${latestLink}`,
      });
    } catch {
      Alert.alert('Invite link', latestLink);
    }
  };

  const handleRemove = (targetUserId: string, name: string) => {
    if (!bandId || !user) return;
    Alert.alert('Remove member', `Remove ${name} from ${activeBand?.band.name ?? 'this band'}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeBandMemberRpc(bandId, targetUserId);
            await invalidateMembers();
          } catch (err) {
            Alert.alert(`Could not remove ${name}`, err instanceof Error ? err.message : 'Denied');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <View style={styles.fixedHeader}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 12, left: 12, right: 16 }}
        >
          <Text style={{ color: colors.brandSecondary, fontSize: 15, fontWeight: '700' }}>
            ← Back
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        {/* Title + "+ Invite" on Title Row (matching Equipment screen, clear of top-right bezel) */}
        <View style={styles.titleActionRow}>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>Members</Text>
          {isAdmin ? (
            <TouchableOpacity
              activeOpacity={0.8}
              hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
              onPress={handleGenerateInviteLink}
              disabled={creatingInvite}
              style={[styles.invitePill, { backgroundColor: primitives.cyan400 }]}
            >
              <Text style={{ color: primitives.neutral950, fontSize: 13, fontWeight: '800' }}>
                {creatingInvite ? 'Creating...' : '+ Invite'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Search input (Figma 06.1) */}
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search by name, role or instrument..."
          placeholderTextColor={colors.textMuted}
          style={[
            styles.input,
            {
              backgroundColor: colors.bgSurface,
              borderColor: colors.borderSubtle,
              color: colors.textPrimary,
            },
          ]}
        />

        {/* Admin-only Lineup Filter Bar: All | Permanent | Reserves | Inactive */}
        {isAdmin ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {(
                [
                  {
                    key: 'all',
                    label: `All (${counts.activeAll})`,
                    activeBg: primitives.cyan900,
                    activeBorder: primitives.cyan500,
                    activeText: primitives.cyan300,
                  },
                  {
                    key: 'permanent',
                    label: `Permanent (${counts.permanent})`,
                    activeBg: primitives.emerald900,
                    activeBorder: primitives.emerald500,
                    activeText: primitives.emerald400,
                  },
                  {
                    key: 'reserve',
                    label: `Reserves (${counts.reserve})`,
                    activeBg: primitives.amber900,
                    activeBorder: primitives.amber500,
                    activeText: primitives.amber400,
                  },
                  {
                    key: 'inactive',
                    label: `Inactive (${counts.inactive})`,
                    activeBg: primitives.coral900,
                    activeBorder: primitives.coral500,
                    activeText: primitives.coral400,
                  },
                ] as const
              ).map((opt) => {
                const active = filter === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => setFilter(opt.key)}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? opt.activeBg : colors.bgSurface,
                        borderColor: active ? opt.activeBorder : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? opt.activeText : colors.textSecondary,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600', marginTop: -4 }}>
              Swipe right to archive/restore • Swipe left to remove • Tap Edit for Permanent/Reserve
            </Text>
          </>
        ) : null}

        {/* Active Invite Link Card right at top when generated so feedback is immediate */}
        {latestLink ? (
          <View
            style={[
              styles.inviteCard,
              { backgroundColor: colors.bgSurface, borderColor: primitives.cyan500 },
            ]}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
              Active invite link (expires in 7 days)
            </Text>
            <Text selectable style={{ color: colors.textPrimary, fontSize: 12 }} numberOfLines={1}>
              {latestLink} • Role: Member
            </Text>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleShareLink}
                style={[styles.inviteActionBtn, { backgroundColor: primitives.cyan400 }]}
              >
                <Text style={{ color: primitives.neutral950, fontSize: 13, fontWeight: '800' }}>
                  Copy / share link
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => setLatestLink(null)}
                style={[styles.inviteActionBtn, { backgroundColor: primitives.coral500 }]}
              >
                <Text style={{ color: primitives.white, fontSize: 13, fontWeight: '800' }}>
                  Dismiss
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {isLoading ? (
          <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
        ) : filtered.length === 0 ? (
          <View
            style={[
              styles.memberCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              No members match this filter.
            </Text>
          </View>
        ) : (
          filtered.map((m) => {
            const rp = rolePillColors(m.role);
            const isInactive = m.status === 'inactive';
            const isReserve = m.member_tier === 'reserve';
            const instruments = Array.from(
              new Set([...m.band_instruments, ...m.profile_instruments])
            );

            return (
              <SwipeSetlistCard
                key={m.member_id}
                enabled={canSwipeMember(m)}
                isArchived={isInactive}
                onArchive={() => void handleToggleArchiveMember(m)}
                onDelete={() => handleRemove(m.user_id, m.first_name)}
              >
                <View
                  style={[
                    styles.memberCard,
                    {
                      backgroundColor: isInactive ? '#191626' : colors.bgSurface,
                      borderColor: isInactive
                        ? 'rgba(255, 77, 109, 0.35)'
                        : isReserve
                        ? 'rgba(255, 176, 32, 0.45)'
                        : colors.borderSubtle,
                    },
                  ]}
                >
                  <View style={styles.memberHeader}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={{
                          color: isInactive ? colors.textMuted : colors.textPrimary,
                          fontSize: 16,
                          fontWeight: '700',
                        }}
                      >
                        {m.first_name} {m.last_name}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                        {instruments.join(', ') || 'Band member'}
                        {m.musical_roles.length > 0 ? ` • ${m.musical_roles.join(', ')}` : ''}
                      </Text>
                    </View>

                    <View style={styles.badgeStack}>
                      <View style={[styles.rolePill, { backgroundColor: rp.bg }]}>
                        <Text style={{ color: rp.fg, fontSize: 11, fontWeight: '700' }}>
                          {rp.label}
                        </Text>
                      </View>
                      {isInactive ? (
                        <View style={[styles.rolePill, { backgroundColor: primitives.coral900 }]}>
                          <Text style={{ color: primitives.coral400, fontSize: 10, fontWeight: '700' }}>
                            Inactive
                          </Text>
                        </View>
                      ) : isReserve ? (
                        <View style={[styles.rolePill, { backgroundColor: primitives.amber900 }]}>
                          <Text style={{ color: primitives.amber400, fontSize: 10, fontWeight: '700' }}>
                            Reserve
                          </Text>
                        </View>
                      ) : (
                        <View style={[styles.rolePill, { backgroundColor: primitives.emerald900 }]}>
                          <Text style={{ color: primitives.emerald400, fontSize: 10, fontWeight: '700' }}>
                            Permanent
                          </Text>
                        </View>
                      )}
                    </View>
                  </View>

                  {m.email || m.phone ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {[m.email, m.phone].filter(Boolean).join(' • ')}
                    </Text>
                  ) : null}

                  {isAdmin ? (
                    <View style={styles.actionsRow}>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: '/settings/documents',
                            params: {
                              userId: m.user_id,
                              name: `${m.first_name} ${m.last_name}`.trim(),
                            },
                          })
                        }
                        style={[
                          styles.miniBtn,
                          {
                            backgroundColor: primitives.cyan900,
                            borderColor: 'rgba(70, 187, 202, 0.55)',
                          },
                        ]}
                      >
                        <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                          Documents
                        </Text>
                      </Pressable>
                      {canEditMember(m) ? (
                        <Pressable
                          onPress={() => openEditModal(m)}
                          style={[
                            styles.miniBtn,
                            { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
                          ]}
                        >
                          <Text
                            style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}
                          >
                            Edit
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </SwipeSetlistCard>
            );
          })
        )}
      </ScrollView>

      {/* Admin Edit Member Modal (Blurred high-contrast BandTime sheet) */}
      <Modal
        visible={editingMember !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setEditingMember(null)}
      >
        <ModalBackdrop align="bottom" onPress={() => setEditingMember(null)}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ width: '100%' }}
          >
            <View
              style={[
                styles.modalSheet,
                {
                  backgroundColor: modalSurfaceColors.background,
                  borderColor: modalSurfaceColors.border,
                },
              ]}
            >
            <View style={styles.modalHeader}>
              <Text style={{ color: primitives.white, fontSize: 18, fontWeight: '800' }}>
                Edit {editingMember?.first_name} {editingMember?.last_name}
              </Text>
              <Pressable onPress={() => setEditingMember(null)} hitSlop={10}>
                <X size={20} color={primitives.neutral200} />
              </Pressable>
            </View>

            <KeyboardAwareScrollView contentContainerStyle={{ gap: 14, paddingBottom: 16 }}>
              {/* Lineup Tier: Permanent vs Reserve */}
              <View style={{ gap: 6 }}>
                <Text style={{ color: primitives.neutral100, fontSize: 12, fontWeight: '700' }}>
                  Lineup type
                </Text>
                <View style={styles.toggleRow}>
                  {(
                    [
                      { key: 'permanent', label: 'Permanent member', activeBg: primitives.emerald900, activeBorder: primitives.emerald500, activeText: primitives.emerald400 },
                      { key: 'reserve', label: 'Reserve / sub', activeBg: primitives.amber900, activeBorder: primitives.amber500, activeText: primitives.amber400 },
                    ] as const
                  ).map((opt) => {
                    const active = editTier === opt.key;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => setEditTier(opt.key)}
                        style={[
                          styles.choiceBtn,
                          {
                            backgroundColor: active ? opt.activeBg : colors.bgSurface,
                            borderColor: active ? opt.activeBorder : colors.borderDefault,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? opt.activeText : primitives.neutral200,
                            fontSize: 13,
                            fontWeight: '700',
                          }}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {/* Active vs Inactive (non-owner only) */}
              {editingMember?.role !== 'owner' ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: primitives.neutral100, fontSize: 12, fontWeight: '700' }}>
                    Status
                  </Text>
                  <View style={styles.toggleRow}>
                    {(
                      [
                        { key: 'active', label: 'Active', activeBg: primitives.cyan900, activeBorder: primitives.cyan500, activeText: primitives.cyan300 },
                        { key: 'inactive', label: 'Inactive (archived)', activeBg: primitives.coral900, activeBorder: primitives.coral500, activeText: primitives.coral400 },
                      ] as const
                    ).map((opt) => {
                      const active = editStatus === opt.key;
                      return (
                        <Pressable
                          key={opt.key}
                          onPress={() => setEditStatus(opt.key)}
                          style={[
                            styles.choiceBtn,
                            {
                              backgroundColor: active ? opt.activeBg : colors.bgSurface,
                              borderColor: active ? opt.activeBorder : colors.borderDefault,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? opt.activeText : primitives.neutral200,
                              fontSize: 13,
                              fontWeight: '700',
                            }}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* Band Role (Owner only, for non-owners) */}
              {isOwner && editingMember?.role !== 'owner' && editingMember?.user_id !== user?.id ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: primitives.neutral100, fontSize: 12, fontWeight: '700' }}>
                    Band role
                  </Text>
                  <View style={styles.toggleRow}>
                    {(
                      [
                        { key: 'member', label: 'Member' },
                        { key: 'admin', label: 'Admin' },
                      ] as const
                    ).map((opt) => {
                      const active = editRole === opt.key;
                      return (
                        <Pressable
                          key={opt.key}
                          onPress={() => setEditRole(opt.key)}
                          style={[
                            styles.choiceBtn,
                            {
                              backgroundColor: active ? primitives.violet900 : colors.bgSurface,
                              borderColor: active ? primitives.violet400 : colors.borderDefault,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color: active ? primitives.violet300 : primitives.neutral200,
                              fontSize: 13,
                              fontWeight: '700',
                            }}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* Instruments in this band */}
              <View style={{ gap: 6 }}>
                <Text style={{ color: primitives.neutral100, fontSize: 12, fontWeight: '700' }}>
                  Instruments in this band
                </Text>
                <TextInput
                  value={editInstruments}
                  onChangeText={setEditInstruments}
                  placeholder="e.g. Bass, Backing vocals"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>

              {/* Musical roles */}
              <View style={{ gap: 6 }}>
                <Text style={{ color: primitives.neutral100, fontSize: 12, fontWeight: '700' }}>
                  Musical roles
                </Text>
                <TextInput
                  value={editMusicalRoles}
                  onChangeText={setEditMusicalRoles}
                  placeholder="e.g. Bandleader, MD, Sub drummer"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>

              <TouchableOpacity
                activeOpacity={0.85}
                disabled={savingEdit}
                onPress={() => void handleSaveEdit()}
                style={[styles.saveBtn, { opacity: savingEdit ? 0.6 : 1 }]}
              >
                <Text style={styles.saveBtnText}>
                  {savingEdit ? 'Saving...' : 'Save member changes'}
                </Text>
              </TouchableOpacity>
              </KeyboardAwareScrollView>
            </View>
          </KeyboardAvoidingView>
        </ModalBackdrop>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  fixedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: 22,
    paddingBottom: 8,
    zIndex: 20,
  },
  content: { paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: 48, gap: 12 },
  titleActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  invitePill: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  input: {
    minHeight: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  memberCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 8,
  },
  memberHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  badgeStack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  rolePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 2 },
  miniBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radii.sm,
    borderWidth: 1,
    alignItems: 'center',
  },
  inviteCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
    marginTop: 4,
  },
  inviteActionBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    padding: 20,
    maxHeight: '82%',
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  choiceBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  saveBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: primitives.emerald500,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  saveBtnText: {
    color: primitives.neutral950,
    fontSize: 15,
    fontWeight: '800',
  },
});
