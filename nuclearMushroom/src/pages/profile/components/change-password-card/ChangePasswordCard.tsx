import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, KeyRound, Lock } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { AuthInput } from '@/pages/auth/components/auth-input/AuthInput';
import { PasswordStrengthMeter } from '@/pages/auth/components/password-strength-meter/PasswordStrengthMeter';
import {
  MIN_PASSWORD_LENGTH,
  validateConfirmPassword,
  validateRegisterPassword,
} from '@/pages/auth/validation';
import { useAppDispatch } from '@/store';
import { changePasswordThunk } from '@/store/auth/auth.thunks';
import { ElevatedButton } from '@/ui-components';

/**
 * Post-activation password change form used by both Standard Users and Admins.
 * Re-encrypts the existing X25519 private key backup under the new password without
 * rotating keys, keeping all existing encrypted tasks decryptable.
 */
export function ChangePasswordCard() {
  const colors = useColors();
  const dispatch = useAppDispatch();

  const [isExpanded, setIsExpanded] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [currentError, setCurrentError] = useState<string | null>(null);
  const [newPasswordError, setNewPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    const nextCurrentError = currentPassword ? null : 'Current password is required.';
    let nextNewError = validateRegisterPassword(newPassword);
    if (!nextNewError && currentPassword && newPassword === currentPassword) {
      nextNewError = 'New password must differ from your current password.';
    }
    const nextConfirmError = validateConfirmPassword(newPassword, confirmPassword);

    setCurrentError(nextCurrentError);
    setNewPasswordError(nextNewError);
    setConfirmError(nextConfirmError);
    setFormError(null);
    setSuccessMessage(null);

    if (nextCurrentError || nextNewError || nextConfirmError) {
      return;
    }

    setIsSubmitting(true);
    try {
      await dispatch(changePasswordThunk({ currentPassword, newPassword }));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMessage(
        'Password updated and E2EE key backup re-encrypted. Existing tasks remain decryptable.',
      );
    } catch (error) {
      setFormError(
        error instanceof Error && error.message
          ? error.message
          : 'Could not update your password. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface.top,
          borderColor: colors.border.default,
        },
      ]}>
      <Pressable
        onPress={() => setIsExpanded((prev) => !prev)}
        role="button"
        accessibilityLabel="Change password"
        style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <KeyRound color={colors.accent.solid} size={18} />
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: colors.text.primary }]}>
              Change password
            </Text>
            <Text style={[styles.subtitle, { color: colors.text.tertiary }]}>
              Re-encrypts your key backup locally without rotating E2EE keys
            </Text>
          </View>
        </View>
        {isExpanded ? (
          <ChevronUp color={colors.text.tertiary} size={20} />
        ) : (
          <ChevronDown color={colors.text.tertiary} size={20} />
        )}
      </Pressable>

      {successMessage ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            {
              backgroundColor: colors.positive.surface,
              borderColor: colors.positive.solid,
            },
          ]}>
          <CheckCircle2 color={colors.positive.solid} size={18} />
          <Text style={[styles.bannerText, { color: colors.positive.text }]}>
            {successMessage}
          </Text>
        </View>
      ) : null}

      {isExpanded ? (
        <View style={styles.form}>
          {formError ? (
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
                {formError}
              </Text>
            </View>
          ) : null}

          <AuthInput
            label="Current password"
            icon={Lock}
            value={currentPassword}
            onChangeText={(text) => {
              setCurrentPassword(text);
              if (currentError) setCurrentError(null);
              if (formError) setFormError(null);
              if (successMessage) setSuccessMessage(null);
            }}
            error={currentError}
            placeholder="Enter your current password"
            isPassword
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="password"
            textContentType="password"
            returnKeyType="next"
            editable={!isSubmitting}
          />

          <View style={styles.passwordGroup}>
            <AuthInput
              label="New password"
              icon={Lock}
              value={newPassword}
              onChangeText={(text) => {
                setNewPassword(text);
                if (newPasswordError) setNewPasswordError(null);
                if (confirmError) setConfirmError(null);
                if (formError) setFormError(null);
                if (successMessage) setSuccessMessage(null);
              }}
              error={newPasswordError}
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              isPassword
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="next"
              editable={!isSubmitting}
            />
            <PasswordStrengthMeter password={newPassword} />
          </View>

          <AuthInput
            label="Confirm new password"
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
            editable={!isSubmitting}
          />

          <ElevatedButton
            variant="accent"
            isFullWidth
            faceHeight={48}
            isLoading={isSubmitting}
            disabled={isSubmitting}
            onPress={handleSubmit}>
            {isSubmitting ? 'Re-encrypting backup...' : 'Update password'}
          </ElevatedButton>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: Spacing.three,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  form: {
    gap: Spacing.three,
    paddingTop: Spacing.one,
  },
  passwordGroup: {
    gap: Spacing.two,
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
});
