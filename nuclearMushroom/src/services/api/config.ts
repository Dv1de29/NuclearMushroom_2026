import { Platform } from 'react-native';

/**
 * Base URL of the Django API (`backend/`), without a trailing slash.
 *
 * Set `EXPO_PUBLIC_API_URL` in `.env` to override:
 * - Android emulator via Caddy TLS: `https://10.0.2.2/api` (default)
 * - Android emulator direct to local Django `runserver`: `http://10.0.2.2:8000/api`
 * - Physical phone on Wi-Fi: `https://<your-lan-ip>/api` or `http://<your-lan-ip>:8000/api`
 *
 * Restart Metro after changing `.env`.
 */
const API_FALLBACK_ANDROID = 'https://10.0.2.2/api';
const API_FALLBACK_LOCAL = 'https://localhost/api';

function resolveApiUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return Platform.OS === 'android' ? API_FALLBACK_ANDROID : API_FALLBACK_LOCAL;
}

export const API_URL = resolveApiUrl();

/** Give up on a request after this long (ms). */
export const API_TIMEOUT = 15_000;

/**
 * Serve mock responses instead of calling the backend, for endpoints that have
 * a mock (see `mocks/`). Auth endpoints ALWAYS call the real backend.
 * Set `EXPO_PUBLIC_USE_API_MOCKS=false` in `.env` to hit the real API for everything.
 */
export const USE_API_MOCKS = __DEV__ && process.env.EXPO_PUBLIC_USE_API_MOCKS !== 'false';
