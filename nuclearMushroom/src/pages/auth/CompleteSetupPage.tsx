import { AlertCircle, KeyRound, Lock, LogOut, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppDispatch, useAppSelector } from '@/store';
import { selectAuthUser } from '@/store/auth/auth.slice';
import { completeAccountSetupThunk, logoutUserThunk } from '@/store/auth/auth.thunks';
import { selectCurrentUser } from '@/store/user/user.slice';
import { ElevatedButton } from '@/ui-components';

import { AuthInput } from './components/auth-input/AuthInput';
import { PasswordStrengthMeter } from './components/password-strength-meter/PasswordStrengthMeter';
import {
  MIN_PASSWORD_LENGTH,
  validateConfirmPassword,
  validateRegisterPassword,
} from './validation';

/**
 * Mandatory first-login activation screen for admin-provisioned accounts.
 * Replaces the temporary password with a permanent password and generates the user's
 * X25519 E2EE key pair strictly on this device.
 */
export default function CompleteSetupPage() {
  const colors = useColors();
  const dispatch = useAppDispatch();
  const authUser = useAppSelector(selectAuthUser);
  const currentUser = useAppSelector(selectCurrentUser);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [currentError, setCurrentError] = useState<string | null>(null);
  const [newPasswordError, setNewPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const email = authUser?.email ?? currentUser?.email ?? '';
  const username = authUser?.username ?? currentUser?.username ?? '';
  const roleLabel =
    (authUser?.role ?? currentUser?.role) === 'admin' ? 'Administrator' : 'Standard User';

  const handleSubmit = async () => {
    const nextCurrentError = currentPassword ? null : 'Temporary password is required.';
    let nextNewError = validateRegisterPassword(newPassword);
    if (!nextNewError && currentPassword && newPassword === currentPassword) {
      nextNewError = 'Choose a permanent password different from the temporary one.';
    }
    const nextConfirmError = validateConfirmPassword(newPassword, confirmPassword);

    setCurrentError(nextCurrentError);
    setNewPasswordError(nextNewError);
    setConfirmError(nextConfirmError);
    setFormError(null);

    if (nextCurrentError || nextNewError || nextConfirmError) {
      return;
    }

    setIsSubmitting(true);
    try {
      await dispatch(
        completeAccountSetupThunk({
          currentPassword,
          newPassword,
        }),
      );
    } catch (error) {
      setFormError(
        error instanceof Error && error.message
          ? error.message
          : 'Could not complete account setup. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setIsLoggingOut(true);
    try {
      await dispatch(logoutUserThunk());
    } finally {
      setIsLoggingOut(false);
    }
  };

  const busy = isSubmitting || isLoggingOut;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.surface.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.header}>
              <View
                style={[
                  styles.badge,
                  { backgroundColor: colors.caution.surface },
                ]}>
                <KeyRound color={colors.caution.solid} size={16} />
                <Text style={[styles.badgeText, { color: colors.caution.text }]}>
                  First-Login E2EE Setup Required
                </Text>
              </View>

              <Text
                role="heading"
                style={[styles.title, { color: colors.text.primary }]}>
                Complete account setup
              </Text>
              <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                Choose your permanent password to generate your device-only X25519
                encryption key pair. Your administrator never sees your password or
                private key.
              </Text>
            </View>

            {email ? (
              <View
                style={[
                  styles.accountBanner,
                  {
                    backgroundColor: colors.surface.top,
                    borderColor: colors.border.default,
                  },
                ]}>
                <ShieldCheck color={colors.accent.solid} size={18} />
                <View style={styles.accountBannerText}>
                  <Text
                    style={[styles.accountName, { color: colors.text.primary }]}>
                    {username || email} ({roleLabel})
                  </Text>
                  <Text
                    style={[styles.accountEmail, { color: colors.text.tertiary }]}>
                    {email}
                  </Text>
                </View>
              </View>
            ) : null}

            {formError ? (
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
                  {formError}
                </Text>
              </View>
            ) : null}

            <View style={styles.form}>
              <AuthInput
                label="Temporary password"
                icon={Lock}
                value={currentPassword}
                onChangeText={(text) => {
                  setCurrentPassword(text);
                  if (currentError) setCurrentError(null);
                  if (formError) setFormError(null);
                }}
                error={currentError}
                placeholder="Enter the password given by your admin"
                isPassword
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                textContentType="password"
                returnKeyType="next"
                editable={!busy}
              />

              <View style={styles.passwordGroup}>
                <AuthInput
                  label="New permanent password"
                  icon={Lock}
                  value={newPassword}
                  onChangeText={(text) => {
                    setNewPassword(text);
                    if (newPasswordError) setNewPasswordError(null);
                    if (confirmError) setConfirmError(null);
                    if (formError) setFormError(null);
                  }}
                  error={newPasswordError}
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                  isPassword
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  returnKeyType="next"
                  editable={!busy}
                />
                <PasswordStrengthMeter password={newPassword} />
              </View>

              <AuthInput
                label="Confirm permanent password"
                icon={Lock}
                value={confirmPassword}
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  if (confirmError) setConfirmError(null);
                  if (formError) setFormError(null);
                }}
                error={confirmError}
                placeholder="Re-enter your new password"
                isPassword
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
                editable={!busy}
              />
            </View>

            <View style={styles.actions}>
              <ElevatedButton
                variant="accent"
                isFullWidth
                isLoading={isSubmitting}
                disabled={busy}
                onPress={handleSubmit}>
                {isSubmitting ? 'Generating E2EE keys...' : 'Activate account'}
              </ElevatedButton>

              {isSubmitting ? (
                <Text
                  style={[styles.statusHint, { color: colors.text.tertiary }]}>
                  Deriving Argon2id keys & generating X25519 key pair locally...
                </Text>
              ) : null}

              <ElevatedButton
                variant="secondary"
                isFullWidth
                isLoading={isLoggingOut}
                disabled={busy}
                icon={(color) => <LogOut color={color} size={18} />}
                onPress={handleSignOut}>
                Sign out
              </ElevatedButton>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.five,
  },
  card: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: Spacing.four,
  },
  header: {
    gap: Spacing.two,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.one,
    paddingHorizontal: Spacing.two + 4,
    paddingVertical: Spacing.one + 2,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  accountBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 4,
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.three,
  },
  accountBannerText: {
    flex: 1,
    gap: 2,
  },
  accountName: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  accountEmail: {
    fontSize: 12,
    lineHeight: 16,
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
  form: {
    gap: Spacing.three,
  },
  passwordGroup: {
    gap: Spacing.two,
  },
  actions: {
    gap: Spacing.two + 4,
  },
  statusHint: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
});
