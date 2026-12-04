import { Award, KeyRound, LogOut, Mail, ShieldCheck, Users } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppDispatch, useAppSelector } from '@/store';
import { selectAuthUser } from '@/store/auth/auth.slice';
import { logoutUserThunk } from '@/store/auth/auth.thunks';
import { selectCurrentUser } from '@/store/user/user.slice';
import { ElevatedButton } from '@/ui-components';

import { ChangePasswordCard } from './components/change-password-card/ChangePasswordCard';
import { ProfileHeader } from './components/profile-header/ProfileHeader';

/** Shortens a Base64 X25519 public key into a readable fingerprint for display. */
function formatKeyFingerprint(publicKey: string): string {
  if (publicKey.length <= 16) return publicKey;
  return `${publicKey.slice(0, 10)}...${publicKey.slice(-6)}`;
}

/** Standard User profile screen: identity, rank, team, E2EE status, password change, and sign-out. */
export default function ProfilePage() {
  const colors = useColors();
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectCurrentUser);
  const authUser = useAppSelector(selectAuthUser);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const displayUsername = authUser?.username ?? user?.username ?? 'Account';
  const displayEmail = authUser?.email ?? user?.email ?? '';
  const displayPublicKey = authUser?.publicKey ?? user?.publicKey ?? '';
  const displayRank = authUser?.rank ?? user?.rank ?? 1;
  const displayTeam = authUser?.team ?? user?.team ?? null;
  const displayRole =
    (authUser?.role ?? user?.role) === 'admin' ? 'Administrator' : 'Standard User';

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await dispatch(logoutUserThunk());
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <SafeAreaView
      // No bottom edge: the navbar below already covers the bottom safe area.
      edges={['top', 'left', 'right']}
      style={[styles.container, { backgroundColor: colors.surface.background }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Text role="heading" style={[styles.title, { color: colors.text.primary }]}>
          Profile
        </Text>

        {user || authUser ? (
          <ProfileHeader
            username={displayUsername}
            role={`${displayRole} • Rank #${displayRank}`}
            imageUrl={user?.imageUrl}
          />
        ) : (
          <ProfileHeader username="Not signed in" role="" />
        )}

        <View
          style={[
            styles.infoCard,
            {
              backgroundColor: colors.surface.top,
              borderColor: colors.border.default,
            },
          ]}>
          {displayEmail ? (
            <View style={styles.infoRow}>
              <Mail color={colors.text.tertiary} size={18} />
              <View style={styles.infoTextGroup}>
                <Text style={[styles.infoLabel, { color: colors.text.tertiary }]}>
                  Email
                </Text>
                <Text style={[styles.infoValue, { color: colors.text.primary }]}>
                  {displayEmail}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.infoRow}>
            <Award color={colors.accent.solid} size={18} />
            <View style={styles.infoTextGroup}>
              <Text style={[styles.infoLabel, { color: colors.text.tertiary }]}>
                Delegation rank
              </Text>
              <Text style={[styles.infoValue, { color: colors.text.primary }]}>
                Rank #{displayRank} (delegates to Rank #{displayRank + 1}+)
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <Users color={colors.text.tertiary} size={18} />
            <View style={styles.infoTextGroup}>
              <Text style={[styles.infoLabel, { color: colors.text.tertiary }]}>
                Team
              </Text>
              <Text style={[styles.infoValue, { color: colors.text.primary }]}>
                {displayTeam ? displayTeam.name : 'No team assigned'}
              </Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <ShieldCheck color={colors.positive.solid} size={18} />
            <View style={styles.infoTextGroup}>
              <Text style={[styles.infoLabel, { color: colors.text.tertiary }]}>
                Encryption status
              </Text>
              <Text style={[styles.infoValue, { color: colors.positive.text }]}>
                E2EE Active (X25519 + Keystore)
              </Text>
            </View>
          </View>

          {displayPublicKey ? (
            <View style={styles.infoRow}>
              <KeyRound color={colors.text.tertiary} size={18} />
              <View style={styles.infoTextGroup}>
                <Text style={[styles.infoLabel, { color: colors.text.tertiary }]}>
                  Public key fingerprint
                </Text>
                <Text style={[styles.infoValue, { color: colors.text.secondary }]}>
                  {formatKeyFingerprint(displayPublicKey)}
                </Text>
              </View>
            </View>
          ) : null}
        </View>

        <ChangePasswordCard />

        <View style={styles.actions}>
          <ElevatedButton
            variant="destructive"
            isFullWidth
            isLoading={isLoggingOut}
            disabled={isLoggingOut}
            icon={(color) => <LogOut color={color} size={20} />}
            onPress={handleLogout}>
            Sign out
          </ElevatedButton>
        </View>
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
    gap: Spacing.four,
  },
  title: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
  infoCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  infoTextGroup: {
    flex: 1,
    gap: 2,
  },
  infoLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  actions: {
    paddingTop: Spacing.one,
  },
});
