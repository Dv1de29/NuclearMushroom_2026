import { Check } from 'lucide-react-native';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useColors } from '@/hooks/use-colors';

import { evaluatePasswordStrength, MIN_PASSWORD_LENGTH } from '../../validation';

export interface PasswordStrengthMeterProps {
  password: string;
}

/** Live client-side password strength indicator (>= 10 chars + mixed character classes). */
export function PasswordStrengthMeter({ password }: PasswordStrengthMeterProps) {
  const colors = useColors();
  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  if (password.length === 0) {
    return null;
  }

  const strengthColor =
    strength.score <= 1
      ? colors.negative.solid
      : strength.score === 2
        ? colors.caution.solid
        : colors.positive.solid;

  return (
    <View
      style={[
        styles.strengthCard,
        {
          backgroundColor: colors.surface.top,
          borderColor: colors.border.default,
        },
      ]}>
      <View style={styles.strengthHeader}>
        <Text style={[styles.strengthTitle, { color: colors.text.secondary }]}>
          Password strength
        </Text>
        <Text style={[styles.strengthLabel, { color: strengthColor }]}>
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
});
