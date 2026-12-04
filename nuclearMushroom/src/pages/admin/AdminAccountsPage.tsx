import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import {
  AlertCircle,
  Award,
  Check,
  Clock,
  Copy,
  Hash,
  Lock,
  Mail,
  Pencil,
  RefreshCw,
  Shield,
  ShieldCheck,
  User as UserIcon,
  UserPlus,
  Users,
  X,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import {
  deriveProvisioningAuthSecret,
  generateTemporaryPassword,
} from '@/crypto/authCrypto';
import { useColors } from '@/hooks/use-colors';
import { AuthInput } from '@/pages/auth/components/auth-input/AuthInput';
import {
  validateEmailInput,
  validateUsernameInput,
} from '@/pages/auth/validation';
import {
  createAdminUser,
  listAdminUsers,
  updateAdminUser,
} from '@/services/api/admin.api';
import { ApiError } from '@/services/api/api-error';
import type {
  AdminUserApiResponse,
  TeamApiResponse,
  UserRoleApi,
} from '@/services/api/api.types';
import { getTeams } from '@/services/api/teams.api';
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

/** Parses a positive integer rank (`>= 1`) from numeric text input, or returns `null` if invalid. */
function parsePositiveRank(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
}

/** Yields one event-loop tick so loading spinners render before synchronous Argon2id runs. */
function yieldForUiPaint(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

interface ProvisionedCredentialsBanner {
  email: string;
  username: string;
  tempPassword: string;
}

/**
 * Admin Accounts tab: list provisioned accounts with role, rank, single team, and
 * E2EE activation status; create shell accounts with client-derived temp `auth_secret`;
 * edit any user's rank, role, or single team assignment.
 */
export default function AdminAccountsPage() {
  const colors = useColors();

  const [users, setUsers] = useState<AdminUserApiResponse[]>([]);
  const [teams, setTeams] = useState<TeamApiResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [provisionedBanner, setProvisionedBanner] =
    useState<ProvisionedCredentialsBanner | null>(null);
  const [copiedBanner, setCopiedBanner] = useState(false);

  // Create Account Modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createEmail, setCreateEmail] = useState('');
  const [createUsername, setCreateUsername] = useState('');
  const [createRole, setCreateRole] = useState<UserRoleApi>('user');
  const [createRank, setCreateRank] = useState('1');
  const [createTeamId, setCreateTeamId] = useState<number | null>(null);
  const [createTempPassword, setCreateTempPassword] = useState('');
  const [copiedFormPassword, setCopiedFormPassword] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Edit Account Modal state
  const [editingUser, setEditingUser] = useState<AdminUserApiResponse | null>(null);
  const [editRole, setEditRole] = useState<UserRoleApi>('user');
  const [editRank, setEditRank] = useState('1');
  const [editTeamId, setEditTeamId] = useState<number | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsLoading(true);
    setLoadError(null);
    try {
      const [fetchedUsers, fetchedTeams] = await Promise.all([
        listAdminUsers(),
        getTeams(),
      ]);
      setUsers(fetchedUsers);
      setTeams(fetchedTeams);
    } catch (error) {
      setLoadError(extractApiError(error, 'Failed to load accounts.'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData(users.length === 0);
    }, [loadData, users.length]),
  );

  const handleRefresh = () => {
    setIsRefreshing(true);
    void loadData(false);
  };

  const openCreateModal = async () => {
    setCreateEmail('');
    setCreateUsername('');
    setCreateRole('user');
    setCreateRank('1');
    setCreateTeamId(null);
    setCreateError(null);
    setCopiedFormPassword(false);
    const initialTempPassword = await generateTemporaryPassword();
    setCreateTempPassword(initialTempPassword);
    setIsCreateOpen(true);
  };

  const handleRegenerateTempPassword = async () => {
    const nextPassword = await generateTemporaryPassword();
    setCreateTempPassword(nextPassword);
    setCopiedFormPassword(false);
  };

  const handleCopyTempPassword = async () => {
    if (!createTempPassword) return;
    await Clipboard.setStringAsync(createTempPassword);
    setCopiedFormPassword(true);
  };

  const handleCopyBannerCredentials = async () => {
    if (!provisionedBanner) return;
    await Clipboard.setStringAsync(
      `Email: ${provisionedBanner.email}\nTemporary Password: ${provisionedBanner.tempPassword}`,
    );
    setCopiedBanner(true);
  };

  const handleCreateSubmit = async () => {
    const emailErr = validateEmailInput(createEmail);
    if (emailErr) {
      setCreateError(emailErr);
      return;
    }
    const usernameErr = validateUsernameInput(createUsername);
    if (usernameErr) {
      setCreateError(usernameErr);
      return;
    }
    const parsedRank = parsePositiveRank(createRank);
    if (parsedRank === null) {
      setCreateError('Rank must be a positive integer (>= 1).');
      return;
    }
    if (!createTempPassword || createTempPassword.length < 8) {
      setCreateError('Temporary password must be at least 8 characters.');
      return;
    }

    setCreateError(null);
    setIsCreating(true);
    try {
      await yieldForUiPaint();
      const { normalizedEmail, authSecret } = await deriveProvisioningAuthSecret(
        createEmail,
        createTempPassword,
      );
      const created = await createAdminUser({
        email: normalizedEmail,
        username: createUsername.trim(),
        auth_secret: authSecret,
        role: createRole,
        rank: parsedRank,
        team_id: createTeamId,
      });

      setUsers((prev) => [created, ...prev]);
      setProvisionedBanner({
        email: created.email,
        username: created.username,
        tempPassword: createTempPassword,
      });
      setCopiedBanner(false);
      setIsCreateOpen(false);
      setCreateTempPassword('');
    } catch (error) {
      setCreateError(extractApiError(error, 'Could not provision account.'));
    } finally {
      setIsCreating(false);
    }
  };

  const openEditModal = (account: AdminUserApiResponse) => {
    setEditingUser(account);
    setEditRole(account.role);
    setEditRank(String(account.rank));
    setEditTeamId(account.team?.id ?? null);
    setEditError(null);
  };

  const handleEditSubmit = async () => {
    if (!editingUser) return;
    const parsedRank = parsePositiveRank(editRank);
    if (parsedRank === null) {
      setEditError('Rank must be a positive integer (>= 1).');
      return;
    }

    setEditError(null);
    setIsSavingEdit(true);
    try {
      const updated = await updateAdminUser(editingUser.id, {
        role: editRole,
        rank: parsedRank,
        team_id: editTeamId,
      });
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setEditingUser(null);
    } catch (error) {
      setEditError(extractApiError(error, 'Could not update account.'));
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.accent.solid}
          />
        }>
        <View style={styles.headerRow}>
          <View style={styles.headerTitleGroup}>
            <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
              Accounts
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.tertiary }]}>
              Provision users, set delegation ranks, and assign teams
            </Text>
          </View>
        </View>

        <ElevatedButton
          variant="accent"
          isFullWidth
          faceHeight={48}
          icon={(color) => <UserPlus color={color} size={18} />}
          onPress={openCreateModal}>
          Create Account
        </ElevatedButton>

        {provisionedBanner ? (
          <View
            style={[
              styles.credentialsCard,
              {
                backgroundColor: colors.positive.surface,
                borderColor: colors.positive.solid,
              },
            ]}>
            <View style={styles.credentialsHeader}>
              <View style={styles.credentialsTitleRow}>
                <ShieldCheck color={colors.positive.solid} size={18} />
                <Text
                  style={[styles.credentialsTitle, { color: colors.positive.text }]}>
                  Account provisioned: {provisionedBanner.username}
                </Text>
              </View>
              <Pressable
                onPress={() => setProvisionedBanner(null)}
                hitSlop={8}
                accessibilityLabel="Dismiss credentials">
                <X color={colors.positive.text} size={18} />
              </Pressable>
            </View>
            <Text style={[styles.credentialsLine, { color: colors.positive.text }]}>
              Email: {provisionedBanner.email}
            </Text>
            <Text style={[styles.credentialsLine, { color: colors.positive.text }]}>
              Temp Password: {provisionedBanner.tempPassword}
            </Text>
            <Text style={[styles.credentialsHint, { color: colors.positive.text }]}>
              Share out-of-band. User must set a permanent password and generate E2EE keys
              on first login.
            </Text>
            <Pressable
              onPress={handleCopyBannerCredentials}
              style={[
                styles.copyPill,
                { backgroundColor: colors.positive.solid },
              ]}>
              {copiedBanner ? (
                <Check color={colors.positive.onSolid} size={14} />
              ) : (
                <Copy color={colors.positive.onSolid} size={14} />
              )}
              <Text style={[styles.copyPillText, { color: colors.positive.onSolid }]}>
                {copiedBanner ? 'Copied credentials' : 'Copy credentials'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {loadError ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.negative.surface,
                borderColor: colors.negative.solid,
              },
            ]}>
            <AlertCircle color={colors.negative.solid} size={18} />
            <Text style={[styles.errorBannerText, { color: colors.negative.text }]}>
              {loadError}
            </Text>
          </View>
        ) : null}

        {isLoading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.accent.solid} />
            <Text style={[styles.loadingText, { color: colors.text.tertiary }]}>
              Loading accounts...
            </Text>
          </View>
        ) : users.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: colors.surface.top,
                borderColor: colors.border.default,
              },
            ]}>
            <Users color={colors.text.tertiary} size={28} />
            <Text style={[styles.emptyText, { color: colors.text.secondary }]}>
              No accounts found yet.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {users.map((account) => {
              const isActivated = account.has_e2ee_keys && !account.must_change_password;
              const isAdminRole = account.role === 'admin';
              return (
                <Pressable
                  key={account.id}
                  onPress={() => openEditModal(account)}
                  style={[
                    styles.userCard,
                    {
                      backgroundColor: colors.surface.top,
                      borderColor: colors.border.default,
                    },
                  ]}>
                  <View style={styles.userCardTop}>
                    <View style={styles.userIdentity}>
                      <Text
                        style={[styles.userName, { color: colors.text.primary }]}
                        numberOfLines={1}>
                        {account.username}
                      </Text>
                      <Text
                        style={[styles.userEmail, { color: colors.text.tertiary }]}
                        numberOfLines={1}>
                        {account.email}
                      </Text>
                    </View>
                    <Pencil color={colors.text.tertiary} size={16} />
                  </View>

                  <View style={styles.badgeRow}>
                    <View
                      style={[
                        styles.pill,
                        {
                          backgroundColor: isAdminRole
                            ? colors.accent.surface
                            : colors.surface.background,
                        },
                      ]}>
                      <Shield
                        color={isAdminRole ? colors.accent.solid : colors.text.secondary}
                        size={12}
                      />
                      <Text
                        style={[
                          styles.pillText,
                          {
                            color: isAdminRole
                              ? colors.accent.text
                              : colors.text.secondary,
                          },
                        ]}>
                        {isAdminRole ? 'Admin' : 'User'}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.pill,
                        { backgroundColor: colors.surface.background },
                      ]}>
                      <Award color={colors.text.secondary} size={12} />
                      <Text style={[styles.pillText, { color: colors.text.secondary }]}>
                        Rank #{account.rank}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.pill,
                        { backgroundColor: colors.surface.background },
                      ]}>
                      <Users color={colors.text.secondary} size={12} />
                      <Text style={[styles.pillText, { color: colors.text.secondary }]}>
                        {account.team ? account.team.name : 'No team'}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.pill,
                        {
                          backgroundColor: isActivated
                            ? colors.positive.surface
                            : colors.caution.surface,
                        },
                      ]}>
                      {isActivated ? (
                        <ShieldCheck color={colors.positive.solid} size={12} />
                      ) : (
                        <Clock color={colors.caution.solid} size={12} />
                      )}
                      <Text
                        style={[
                          styles.pillText,
                          {
                            color: isActivated
                              ? colors.positive.text
                              : colors.caution.text,
                          },
                        ]}>
                        {isActivated ? 'E2EE Active' : 'Pending Setup'}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Create Account Modal */}
      <Modal
        visible={isCreateOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          if (!isCreating) setIsCreateOpen(false);
        }}>
        <SafeAreaView
          style={[styles.modalSafeArea, { backgroundColor: colors.surface.background }]}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.flex}>
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: colors.border.default },
              ]}>
              <Text style={[styles.modalTitle, { color: colors.text.primary }]}>
                Provision account
              </Text>
              <Pressable
                disabled={isCreating}
                onPress={() => setIsCreateOpen(false)}
                hitSlop={8}
                accessibilityLabel="Close">
                <X color={colors.text.secondary} size={22} />
              </Pressable>
            </View>

            <ScrollView
              contentContainerStyle={styles.modalContent}
              keyboardShouldPersistTaps="handled">
              <Text style={[styles.modalNote, { color: colors.text.secondary }]}>
                Derives only the one-way auth secret locally. The employee sets their
                permanent password and generates their X25519 E2EE key pair on first login.
              </Text>

              {createError ? (
                <View
                  accessibilityRole="alert"
                  style={[
                    styles.errorBanner,
                    {
                      backgroundColor: colors.negative.surface,
                      borderColor: colors.negative.solid,
                    },
                  ]}>
                  <AlertCircle color={colors.negative.solid} size={18} />
                  <Text
                    style={[styles.errorBannerText, { color: colors.negative.text }]}>
                    {createError}
                  </Text>
                </View>
              ) : null}

              <AuthInput
                label="Email"
                icon={Mail}
                value={createEmail}
                onChangeText={(t) => {
                  setCreateEmail(t);
                  if (createError) setCreateError(null);
                }}
                placeholder="employee@company.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                editable={!isCreating}
              />

              <AuthInput
                label="Username"
                icon={UserIcon}
                value={createUsername}
                onChangeText={(t) => {
                  setCreateUsername(t);
                  if (createError) setCreateError(null);
                }}
                placeholder="alice"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isCreating}
              />

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.text.secondary }]}>
                  Role
                </Text>
                <View style={styles.segmentRow}>
                  {(['user', 'admin'] as const).map((roleOption) => {
                    const active = createRole === roleOption;
                    return (
                      <Pressable
                        key={roleOption}
                        disabled={isCreating}
                        onPress={() => setCreateRole(roleOption)}
                        style={[
                          styles.segmentButton,
                          {
                            backgroundColor: active
                              ? colors.accent.surface
                              : colors.surface.top,
                            borderColor: active
                              ? colors.accent.solid
                              : colors.border.default,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.segmentText,
                            {
                              color: active
                                ? colors.accent.text
                                : colors.text.secondary,
                            },
                          ]}>
                          {roleOption === 'admin' ? 'Admin' : 'Standard User'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <AuthInput
                label="Delegation rank (1 = highest seniority)"
                icon={Hash}
                value={createRank}
                onChangeText={(t) => {
                  setCreateRank(t.replace(/[^0-9]/g, ''));
                  if (createError) setCreateError(null);
                }}
                placeholder="1"
                keyboardType="number-pad"
                editable={!isCreating}
              />

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.text.secondary }]}>
                  Team (at most one team per user)
                </Text>
                <View style={styles.chipWrap}>
                  <Pressable
                    disabled={isCreating}
                    onPress={() => setCreateTeamId(null)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor:
                          createTeamId === null
                            ? colors.accent.surface
                            : colors.surface.top,
                        borderColor:
                          createTeamId === null
                            ? colors.accent.solid
                            : colors.border.default,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color:
                            createTeamId === null
                              ? colors.accent.text
                              : colors.text.secondary,
                        },
                      ]}>
                      No team
                    </Text>
                  </Pressable>
                  {teams.map((team) => {
                    const active = createTeamId === team.id;
                    return (
                      <Pressable
                        key={team.id}
                        disabled={isCreating}
                        onPress={() => setCreateTeamId(team.id)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active
                              ? colors.accent.surface
                              : colors.surface.top,
                            borderColor: active
                              ? colors.accent.solid
                              : colors.border.default,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: active
                                ? colors.accent.text
                                : colors.text.secondary,
                            },
                          ]}>
                          {team.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <AuthInput
                  label="Temporary password"
                  icon={Lock}
                  value={createTempPassword}
                  onChangeText={(t) => {
                    setCreateTempPassword(t);
                    setCopiedFormPassword(false);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="Temporary first-login password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!isCreating}
                />
                <View style={styles.tempActionsRow}>
                  <Pressable
                    disabled={isCreating}
                    onPress={handleRegenerateTempPassword}
                    style={[
                      styles.smallActionBtn,
                      {
                        backgroundColor: colors.surface.top,
                        borderColor: colors.border.default,
                      },
                    ]}>
                    <RefreshCw color={colors.text.secondary} size={14} />
                    <Text
                      style={[
                        styles.smallActionText,
                        { color: colors.text.secondary },
                      ]}>
                      Generate
                    </Text>
                  </Pressable>
                  <Pressable
                    disabled={isCreating || !createTempPassword}
                    onPress={handleCopyTempPassword}
                    style={[
                      styles.smallActionBtn,
                      {
                        backgroundColor: colors.surface.top,
                        borderColor: colors.border.default,
                      },
                    ]}>
                    {copiedFormPassword ? (
                      <Check color={colors.positive.solid} size={14} />
                    ) : (
                      <Copy color={colors.text.secondary} size={14} />
                    )}
                    <Text
                      style={[
                        styles.smallActionText,
                        {
                          color: copiedFormPassword
                            ? colors.positive.text
                            : colors.text.secondary,
                        },
                      ]}>
                      {copiedFormPassword ? 'Copied' : 'Copy'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              <ElevatedButton
                variant="accent"
                isFullWidth
                isLoading={isCreating}
                disabled={isCreating}
                onPress={handleCreateSubmit}>
                {isCreating ? 'Deriving auth secret...' : 'Provision account'}
              </ElevatedButton>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* Edit Account Modal */}
      <Modal
        visible={editingUser !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          if (!isSavingEdit) setEditingUser(null);
        }}>
        <SafeAreaView
          style={[styles.modalSafeArea, { backgroundColor: colors.surface.background }]}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.flex}>
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: colors.border.default },
              ]}>
              <Text style={[styles.modalTitle, { color: colors.text.primary }]}>
                Edit account
              </Text>
              <Pressable
                disabled={isSavingEdit}
                onPress={() => setEditingUser(null)}
                hitSlop={8}
                accessibilityLabel="Close">
                <X color={colors.text.secondary} size={22} />
              </Pressable>
            </View>

            {editingUser ? (
              <ScrollView
                contentContainerStyle={styles.modalContent}
                keyboardShouldPersistTaps="handled">
                <View
                  style={[
                    styles.editSummaryCard,
                    {
                      backgroundColor: colors.surface.top,
                      borderColor: colors.border.default,
                    },
                  ]}>
                  <Text style={[styles.userName, { color: colors.text.primary }]}>
                    {editingUser.username}
                  </Text>
                  <Text style={[styles.userEmail, { color: colors.text.tertiary }]}>
                    {editingUser.email}
                  </Text>
                </View>

                {editError ? (
                  <View
                    accessibilityRole="alert"
                    style={[
                      styles.errorBanner,
                      {
                        backgroundColor: colors.negative.surface,
                        borderColor: colors.negative.solid,
                      },
                    ]}>
                    <AlertCircle color={colors.negative.solid} size={18} />
                    <Text
                      style={[styles.errorBannerText, { color: colors.negative.text }]}>
                      {editError}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.text.secondary }]}>
                    Role
                  </Text>
                  <View style={styles.segmentRow}>
                    {(['user', 'admin'] as const).map((roleOption) => {
                      const active = editRole === roleOption;
                      return (
                        <Pressable
                          key={roleOption}
                          disabled={isSavingEdit}
                          onPress={() => setEditRole(roleOption)}
                          style={[
                            styles.segmentButton,
                            {
                              backgroundColor: active
                                ? colors.accent.surface
                                : colors.surface.top,
                              borderColor: active
                                ? colors.accent.solid
                                : colors.border.default,
                            },
                          ]}>
                          <Text
                            style={[
                              styles.segmentText,
                              {
                                color: active
                                  ? colors.accent.text
                                  : colors.text.secondary,
                              },
                            ]}>
                            {roleOption === 'admin' ? 'Admin' : 'Standard User'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <AuthInput
                  label="Delegation rank (1 = highest seniority)"
                  icon={Hash}
                  value={editRank}
                  onChangeText={(t) => {
                    setEditRank(t.replace(/[^0-9]/g, ''));
                    if (editError) setEditError(null);
                  }}
                  placeholder="1"
                  keyboardType="number-pad"
                  editable={!isSavingEdit}
                />

                <View style={styles.fieldGroup}>
                  <Text style={[styles.fieldLabel, { color: colors.text.secondary }]}>
                    Single team assignment
                  </Text>
                  <View style={styles.chipWrap}>
                    <Pressable
                      disabled={isSavingEdit}
                      onPress={() => setEditTeamId(null)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor:
                            editTeamId === null
                              ? colors.accent.surface
                              : colors.surface.top,
                          borderColor:
                            editTeamId === null
                              ? colors.accent.solid
                              : colors.border.default,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.chipText,
                          {
                            color:
                              editTeamId === null
                                ? colors.accent.text
                                : colors.text.secondary,
                          },
                        ]}>
                        No team
                      </Text>
                    </Pressable>
                    {teams.map((team) => {
                      const active = editTeamId === team.id;
                      return (
                        <Pressable
                          key={team.id}
                          disabled={isSavingEdit}
                          onPress={() => setEditTeamId(team.id)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active
                                ? colors.accent.surface
                                : colors.surface.top,
                              borderColor: active
                                ? colors.accent.solid
                                : colors.border.default,
                            },
                          ]}>
                          <Text
                            style={[
                              styles.chipText,
                              {
                                color: active
                                  ? colors.accent.text
                                  : colors.text.secondary,
                              },
                            ]}>
                            {team.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <ElevatedButton
                  variant="accent"
                  isFullWidth
                  isLoading={isSavingEdit}
                  disabled={isSavingEdit}
                  onPress={handleEditSubmit}>
                  Save changes
                </ElevatedButton>
              </ScrollView>
            ) : null}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.five,
    gap: Spacing.three + 4,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitleGroup: {
    flex: 1,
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
  credentialsCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: Spacing.three,
    gap: Spacing.one + 2,
  },
  credentialsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.two,
  },
  credentialsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
    flex: 1,
  },
  credentialsTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  credentialsLine: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  credentialsHint: {
    fontSize: 12,
    lineHeight: 16,
  },
  copyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.one + 2,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
    marginTop: Spacing.one,
  },
  copyPillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.three,
  },
  errorBannerText: {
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
    gap: Spacing.two + 4,
  },
  userCard: {
    borderWidth: 1,
    borderRadius: 14,
    padding: Spacing.three,
    gap: Spacing.two + 2,
  },
  userCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  userIdentity: {
    flex: 1,
    gap: 2,
  },
  userName: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  userEmail: {
    fontSize: 13,
    lineHeight: 18,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one + 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  modalSafeArea: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
  },
  modalContent: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.four,
    gap: Spacing.three + 4,
  },
  modalNote: {
    fontSize: 13,
    lineHeight: 18,
  },
  editSummaryCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.three,
    gap: 2,
  },
  fieldGroup: {
    gap: Spacing.two,
  },
  fieldLabel: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  segmentButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: Spacing.two + 2,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 3,
  },
  chipText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  tempActionsRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 3,
  },
  smallActionText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
});
