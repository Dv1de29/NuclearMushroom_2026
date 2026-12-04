import { router } from 'expo-router';
import {
  AlertCircle,
  Check,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';
import { useAppDispatch } from '@/store';
import { registerUserThunk } from '@/store/auth/auth.thunks';
import { ElevatedButton } from '@/ui-components';

import { AuthInput } from './components/auth-input/AuthInput';
import {
  evaluatePasswordStrength,
  MIN_PASSWORD_LENGTH,
  validateConfirmPassword,
  validateEmailInput,
  validateRegisterPassword,
  validateUsernameInput,
} from './validation';

/** Registration screen with client-side password strength rules and E2EE key generation. */
export default function RegisterPage() {
  const colors = useColors();
  const dispatch = useAppDispatch();

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [emailError, setEmailError] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const strengthColor =
    strength.score <= 1
      ? colors.negative.solid
      : strength.score === 2
        ? colors.caution.solid
        : colors.positive.solid;

  const handleSubmit = async () => {
    const nextEmailError = validateEmailInput(email);
    const nextUsernameError = validateUsernameInput(username);
    const nextPasswordError = validateRegisterPassword(password);
    const nextConfirmError = validateConfirmPassword(password, confirmPassword);

    setEmailError(nextEmailError);
    setUsernameError(nextUsernameError);
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);
    setFormError(null);

    if (
      nextEmailError ||
      nextUsernameError ||
      nextPasswordError ||
      nextConfirmError
    ) {
      return;
    }

    setIsSubmitting(true);
    try {
      await dispatch(registerUserThunk({ email, username, password }));
    } catch (error) {
      setFormError(
        error instanceof Error && error.message
          ? error.message
          : 'Could not create account. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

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
                  { backgroundColor: colors.accent.surface },
                ]}>
                <ShieldCheck color={colors.accent.solid} size={16} />
                <Text style={[styles.badgeText, { color: colors.accent.text }]}>
                  Zero-Knowledge Key Setup
                </Text>
              </View>

              <Text
                role="heading"
                style={[styles.title, { color: colors.text.primary }]}>
                Create account
              </Text>
              <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                Generates your X25519 encryption key pair locally and backs it up
                with XChaCha20-Poly1305.
              </Text>
            </View>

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
                label="Email"
                icon={Mail}
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (emailError) setEmailError(null);
                  if (formError) setFormError(null);
                }}
                error={emailError}
                placeholder="you@example.com"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                returnKeyType="next"
                editable={!isSubmitting}
              />

              <AuthInput
                label="Username"
                icon={UserIcon}
                value={username}
                onChangeText={(text) => {
                  setUsername(text);
                  if (usernameError) setUsernameError(null);
                  if (formError) setFormError(null);
                }}
                error={usernameError}
                placeholder="alice"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="username"
                textContentType="username"
                returnKeyType="next"
                editable={!isSubmitting}
              />

              <View style={styles.passwordGroup}>
                <AuthInput
                  label="Password"
                  icon={Lock}
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (passwordError) setPasswordError(null);
                    if (confirmError) setConfirmError(null);
                    if (formError) setFormError(null);
                  }}
                  error={passwordError}
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                  isPassword
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  returnKeyType="next"
                  editable={!isSubmitting}
                />

                {password.length > 0 ? (
                  <View
                    style={[
                      styles.strengthCard,
                      {
                        backgroundColor: colors.surface.top,
                        borderColor: colors.border.default,
                      },
                    ]}>
                    <View style={styles.strengthHeader}>
                      <Text
                        style={[
                          styles.strengthTitle,
                          { color: colors.text.secondary },
                        ]}>
                        Password strength
                      </Text>
                      <Text
                        style={[styles.strengthLabel, { color: strengthColor }]}>
                        {strength.label}
                      </Text>
                    </View>

                    <View style={styles.strengthBars}>
                      {[1, 2, 3, 4].map((level) => (
                        <View
                          key={level}
                          style={[
                            styles.strengthSegment,
                            {
                              backgroundColor:
                                strength.score >= level
                                  ? strengthColor
                                  : colors.surface.underground,
                            },
                          ]}
                        />
                      ))}
                    </View>

                    <View style={styles.criteriaList}>
                      <StrengthCriterion
                        met={strength.hasMinLength}
                        label={`At least ${MIN_PASSWORD_LENGTH} characters`}
                      />
                      <StrengthCriterion
                        met={strength.hasLowercase && strength.hasUppercase}
                        label="Upper and lowercase letters"
                      />
                      <StrengthCriterion
                        met={strength.hasNumber || strength.hasSymbol}
                        label="Includes a number or symbol"
                      />
                    </View>
                  </View>
                ) : null}
              </View>

              <AuthInput
                label="Confirm password"
                icon={Lock}
                value={confirmPassword}
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  if (confirmError) setConfirmError(null);
                  if (formError) setFormError(null);
                }}
                error={confirmError}
                placeholder="Re-enter your password"
                isPassword
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
                editable={!isSubmitting}
              />
            </View>

            <View style={styles.actions}>
              <ElevatedButton
                variant="accent"
                isFullWidth
                isLoading={isSubmitting}
                disabled={isSubmitting}
                onPress={handleSubmit}>
                {isSubmitting ? 'Creating encrypted account...' : 'Create account'}
              </ElevatedButton>

              {isSubmitting ? (
                <Text
                  style={[styles.statusHint, { color: colors.text.tertiary }]}>
                  Deriving Argon2id keys & generating X25519 key pair...
                </Text>
              ) : null}
            </View>

            <View style={styles.footer}>
              <Text style={[styles.footerText, { color: colors.text.secondary }]}>
                Already have an account?
              </Text>
              <Pressable
                disabled={isSubmitting}
                onPress={() => router.replace('/login')}
                hitSlop={8}>
                <Text
                  style={[styles.footerLink, { color: colors.text.interactive }]}>
                  Sign in
                </Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function StrengthCriterion({ met, label }: { met: boolean; label: string }) {
  const colors = useColors();
  const color = met ? colors.positive.solid : colors.text.tertiary;

  return (
    <View style={styles.criterionRow}>
      <Check color={color} size={14} strokeWidth={met ? 3 : 2} />
      <Text style={[styles.criterionText, { color }]}>{label}</Text>
    </View>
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
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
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
  strengthCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  strengthHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  strengthTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  strengthLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  strengthBars: {
    flexDirection: 'row',
    gap: Spacing.one + 2,
  },
  strengthSegment: {
    flex: 1,
    height: 5,
    borderRadius: 999,
  },
  criteriaList: {
    gap: Spacing.one,
  },
  criterionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
  },
  criterionText: {
    fontSize: 12,
    lineHeight: 16,
  },
  actions: {
    gap: Spacing.two,
  },
  statusHint: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.one + 2,
    paddingTop: Spacing.two,
  },
  footerText: {
    fontSize: 14,
    lineHeight: 20,
  },
  footerLink: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
});
