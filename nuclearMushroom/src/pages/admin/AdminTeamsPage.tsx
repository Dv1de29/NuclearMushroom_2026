import { useFocusEffect } from 'expo-router';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { AuthInput } from '@/pages/auth/components/auth-input/AuthInput';
import { ApiError } from '@/services/api/api-error';
import type { TeamApiResponse } from '@/services/api/api.types';
import { createTeam, getTeams } from '@/services/api/teams.api';
import { ElevatedButton } from '@/ui-components';

/** Extracts a readable error message from an `ApiError` or generic JS exception. */
function extractApiError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.isNetworkError) {
      return 'Unable to reach the server. Check your connection.';
    }
    if (error.data && typeof error.data === 'object') {
      const data = error.data as Record<string, unknown>;
      if (typeof data.detail === 'string' && data.detail.trim()) {
        return data.detail;
      }
      for (const value of Object.values(data)) {
        if (Array.isArray(value) && typeof value[0] === 'string') {
          return value[0];
        }
        if (typeof value === 'string' && value.trim()) {
          return value;
        }
      }
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

/**
 * Admin Teams tab: create new teams (Admin-only, without adding Admin as a member)
 * and inspect every team's members, delegation ranks, and E2EE status.
 */
export default function AdminTeamsPage() {
  const colors = useColors();

  const [teams, setTeams] = useState<TeamApiResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newTeamName, setNewTeamName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const loadTeams = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    setLoadError(null);
    try {
      const fetched = await getTeams();
      setTeams(fetched);
    } catch (error) {
      setLoadError(extractApiError(error, 'Failed to load teams.'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadTeams(teams.length === 0);
    }, [loadTeams, teams.length]),
  );

  const handleRefresh = () => {
    setIsRefreshing(true);
    void loadTeams(false);
  };

  const handleCreateTeam = async () => {
    const cleaned = newTeamName.trim();
    if (!cleaned) {
      setCreateError('Enter a team name.');
      return;
    }

    setCreateError(null);
    setCreateSuccess(null);
    setIsCreating(true);
    try {
      const created = await createTeam(cleaned);
      setTeams((prev) =>
        [...prev, created].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setNewTeamName('');
      setCreateSuccess(`Created team "${created.name}". Assign users from the Accounts tab.`);
    } catch (error) {
      setCreateError(extractApiError(error, 'Could not create team.'));
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.accent.solid}
          />
        }>
        <View style={styles.header}>
          <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
            Teams
          </Text>
          <Text style={[styles.subtitle, { color: colors.text.tertiary }]}>
            Each user can belong to at most one team. Reassign members in Accounts.
          </Text>
        </View>

        <View
          style={[
            styles.createCard,
            {
              backgroundColor: colors.surface.top,
              borderColor: colors.border.default,
            },
          ]}>
          <AuthInput
            label="New team name"
            icon={Layers}
            value={newTeamName}
            onChangeText={(t) => {
              setNewTeamName(t);
              if (createError) setCreateError(null);
              if (createSuccess) setCreateSuccess(null);
            }}
            error={createError}
            placeholder="e.g. Security Engineering"
            returnKeyType="done"
            onSubmitEditing={handleCreateTeam}
            editable={!isCreating}
          />

          {createSuccess ? (
            <View
              style={[
                styles.banner,
                {
                  backgroundColor: colors.positive.surface,
                  borderColor: colors.positive.solid,
                },
              ]}>
              <CheckCircle2 color={colors.positive.solid} size={16} />
              <Text style={[styles.bannerText, { color: colors.positive.text }]}>
                {createSuccess}
              </Text>
            </View>
          ) : null}

          <ElevatedButton
            variant="accent"
            isFullWidth
            faceHeight={46}
            isLoading={isCreating}
            disabled={isCreating}
            icon={(color) => <Plus color={color} size={18} />}
            onPress={handleCreateTeam}>
            Create Team
          </ElevatedButton>
        </View>

        {loadError ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.banner,
              {
                backgroundColor: colors.negative.surface,
                borderColor: colors.negative.solid,
              },
            ]}>
            <AlertCircle color={colors.negative.solid} size={18} />
            <Text style={[styles.bannerText, { color: colors.negative.text }]}>
              {loadError}
            </Text>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.accent.solid} />
            <Text style={[styles.loadingText, { color: colors.text.tertiary }]}>
              Loading teams...
            </Text>
          </View>
        ) : teams.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: colors.surface.top,
                borderColor: colors.border.default,
              },
            ]}>
            <Layers color={colors.text.tertiary} size={28} />
            <Text style={[styles.emptyText, { color: colors.text.secondary }]}>
              No teams created yet.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {teams.map((team) => {
              const members = team.members ?? [];
              return (
                <View
                  key={team.id}
                  style={[
                    styles.teamCard,
                    {
                      backgroundColor: colors.surface.top,
                      borderColor: colors.border.default,
                    },
                  ]}>
                  <View style={styles.teamCardHeader}>
                    <View style={styles.teamTitleRow}>
                      <Layers color={colors.accent.solid} size={18} />
                      <Text
                        style={[styles.teamName, { color: colors.text.primary }]}
                        numberOfLines={1}>
                        {team.name}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.countBadge,
                        { backgroundColor: colors.surface.background },
                      ]}>
                      <Users color={colors.text.secondary} size={12} />
                      <Text
                        style={[styles.countText, { color: colors.text.secondary }]}>
                        {members.length} {members.length === 1 ? 'member' : 'members'}
                      </Text>
                    </View>
                  </View>

                  {members.length === 0 ? (
                    <Text
                      style={[styles.noMembersText, { color: colors.text.tertiary }]}>
                      No members assigned yet.
                    </Text>
                  ) : (
                    <View style={styles.memberList}>
                      {members.map((member) => {
                        const activeKeys = Boolean(
                          member.has_e2ee_keys ?? member.public_key,
                        );
                        return (
                          <View
                            key={member.id}
                            style={[
                              styles.memberRow,
                              { backgroundColor: colors.surface.background },
                            ]}>
                            <View style={styles.memberLeft}>
                              <Text
                                style={[
                                  styles.memberName,
                                  { color: colors.text.primary },
                                ]}>
                                {member.username}
                              </Text>
                              <Text
                                style={[
                                  styles.memberEmail,
                                  { color: colors.text.tertiary },
                                ]}
                                numberOfLines={1}>
                                {member.email}
                              </Text>
                            </View>

                            <View style={styles.memberBadges}>
                              {typeof member.rank === 'number' ? (
                                <View style={styles.inlineMeta}>
                                  <Award color={colors.text.secondary} size={12} />
                                  <Text
                                    style={[
                                      styles.inlineMetaText,
                                      { color: colors.text.secondary },
                                    ]}>
                                    #{member.rank}
                                  </Text>
                                </View>
                              ) : null}
                              {activeKeys ? (
                                <ShieldCheck color={colors.positive.solid} size={14} />
                              ) : (
                                <Clock color={colors.caution.solid} size={14} />
                              )}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.five,
    gap: Spacing.three + 4,
  },
  header: {
    gap: 2,
  },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  createCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.three,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: Spacing.five,
    gap: Spacing.two,
  },
  loadingText: {
    fontSize: 13,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.five,
    alignItems: 'center',
    gap: Spacing.two,
  },
  emptyText: {
    fontSize: 14,
  },
  list: {
    gap: Spacing.three,
  },
  teamCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.three,
    gap: Spacing.two + 4,
  },
  teamCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  teamTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flex: 1,
  },
  teamName: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: 4,
    borderRadius: 999,
  },
  countText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  noMembersText: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  memberList: {
    gap: Spacing.one + 2,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    borderRadius: 10,
    paddingHorizontal: Spacing.two + 4,
    paddingVertical: Spacing.two,
  },
  memberLeft: {
    flex: 1,
    gap: 1,
  },
  memberName: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
  },
  memberEmail: {
    fontSize: 12,
    lineHeight: 16,
  },
  memberBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  inlineMetaText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
});
