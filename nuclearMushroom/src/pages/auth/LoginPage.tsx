import { router } from 'expo-router';
import { AlertCircle, Lock, Mail, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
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
import { loginUserThunk } from '@/store/auth/auth.thunks';
import { ElevatedButton } from '@/ui-components';

import { AuthInput } from './components/auth-input/AuthInput';
import { validateEmailInput } from './validation';

/** Sign-in screen using zero-knowledge Argon2id derivation and E2EE key unlock. */
export default function LoginPage() {
  const colors = useColors();
  const dispatch = useAppDispatch();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    const nextEmailError = validateEmailInput(email);
    const nextPasswordError = password ? null : 'Password is required.';
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setFormError(null);

    if (nextEmailError || nextPasswordError) {
      return;
    }

    setIsSubmitting(true);
    try {
      await dispatch(loginUserThunk({ email, password }));
    } catch (error) {
      setFormError(
        error instanceof Error && error.message
          ? error.message
          : 'Invalid email or password.',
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
                  End-to-End Encrypted
                </Text>
              </View>

              <Text
                role="heading"
                style={[styles.title, { color: colors.text.primary }]}>
                Sign in
              </Text>
              <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                Your password never leaves this device. Keys are derived locally
                to unlock your workspace.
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
                label="Password"
                icon={Lock}
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  if (passwordError) setPasswordError(null);
                  if (formError) setFormError(null);
                }}
                error={passwordError}
                placeholder="Enter your password"
                isPassword
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                textContentType="password"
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
                {isSubmitting ? 'Unlocking keys...' : 'Sign in'}
              </ElevatedButton>

              {isSubmitting ? (
                <Text
                  style={[styles.statusHint, { color: colors.text.tertiary }]}>
                  Deriving Argon2id encryption keys locally...
                </Text>
              ) : null}
            </View>

            <View style={styles.footer}>
              <Text style={[styles.footerText, { color: colors.text.secondary }]}>
                New to NuclearMushroom?
              </Text>
              <Pressable
                disabled={isSubmitting}
                onPress={() => router.push('/register')}
                hitSlop={8}>
                <Text
                  style={[styles.footerLink, { color: colors.text.interactive }]}>
                  Create account
                </Text>
              </Pressable>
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
