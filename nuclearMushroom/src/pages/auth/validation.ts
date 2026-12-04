export const MIN_PASSWORD_LENGTH = 10;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[\w.@+-]{2,150}$/;

export interface PasswordStrengthResult {
  hasMinLength: boolean;
  hasLowercase: boolean;
  hasUppercase: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
  /** 0 (empty/too short) through 4 (very strong). */
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too short' | 'Weak' | 'Fair' | 'Strong' | 'Very strong';
  isAcceptable: boolean;
}

/** Validates that an email input is non-empty and syntactically valid. */
export function validateEmailInput(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Email is required.';
  if (!EMAIL_RE.test(trimmed)) return 'Enter a valid email address.';
  return null;
}

/** Validates that a username is at least 2 characters using allowed identifier characters. */
export function validateUsernameInput(username: string): string | null {
  const trimmed = username.trim();
  if (!trimmed) return 'Username is required.';
  if (trimmed.length < 2) return 'Username must be at least 2 characters.';
  if (!USERNAME_RE.test(trimmed)) {
    return 'Use letters, numbers, or . @ + - _ only.';
  }
  return null;
}

/** Scores password strength (0–4) based on minimum length (>= 10) and character-class diversity. */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const hasMinLength = password.length >= MIN_PASSWORD_LENGTH;
  const hasLowercase = /[a-z]/.test(password);
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  if (!hasMinLength) {
    return {
      hasMinLength,
      hasLowercase,
      hasUppercase,
      hasNumber,
      hasSymbol,
      score: 0,
      label: 'Too short',
      isAcceptable: false,
    };
  }

  const varietyCount = [hasLowercase, hasUppercase, hasNumber, hasSymbol].filter(Boolean).length;
  let score: 1 | 2 | 3 | 4 = 1;
  if (password.length >= 14 && varietyCount >= 3) {
    score = 4;
  } else if (varietyCount >= 3 || password.length >= 14) {
    score = 3;
  } else if (varietyCount >= 2) {
    score = 2;
  }

  const labelMap: Record<1 | 2 | 3 | 4, PasswordStrengthResult['label']> = {
    1: 'Weak',
    2: 'Fair',
    3: 'Strong',
    4: 'Very strong',
  };

  return {
    hasMinLength,
    hasLowercase,
    hasUppercase,
    hasNumber,
    hasSymbol,
    score,
    label: labelMap[score],
    isAcceptable: hasMinLength && score >= 2,
  };
}

/** Validates a new permanent password against minimum length and complexity rules. */
export function validateRegisterPassword(password: string): string | null {
  if (!password) return 'Password is required.';
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  const strength = evaluatePasswordStrength(password);
  if (!strength.isAcceptable) {
    return 'Mix at least two character types (e.g. letters and numbers or symbols).';
  }
  return null;
}

/** Validates that the confirmation password field is filled and matches the chosen password. */
export function validateConfirmPassword(
  password: string,
  confirmPassword: string,
): string | null {
  if (!confirmPassword) return 'Please confirm your password.';
  if (password !== confirmPassword) return 'Passwords do not match.';
  return null;
}
