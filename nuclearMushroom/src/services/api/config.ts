import { Platform } from 'react-native';

/**
 * Base URL of the Django API (`backend/`), without a trailing slash.
 *
 * Set `EXPO_PUBLIC_API_URL` in `.env` to override, e.g. for a phone on the same
 * Wi-Fi: `EXPO_PUBLIC_API_URL=http://192.168.1.23:8000/api`. Restart Metro after changing it.
 *
 * Defaults reach `runserver` on this computer from a simulator or emulator:
 * the Android emulator sees the computer as 10.0.2.2, the iOS simulator as localhost.
 */
const API_FALLBACK_URL = "http://10.0.2.2:8000/api"

const API_FALLBACK_LOCAL = "http://localhost:8000/api"



export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === 'android' ? API_FALLBACK_URL : API_FALLBACK_LOCAL);

/** Give up on a request after this long (ms). */
export const API_TIMEOUT = 15_000;

/**
 * Serve mock responses instead of calling the backend, for endpoints that have
 * a mock (see `mocks/`). On in development until the backend exists; set
 * `EXPO_PUBLIC_USE_API_MOCKS=false` in `.env` to hit the real API. Never on in
 * release builds.
 */
export const USE_API_MOCKS = __DEV__ && process.env.EXPO_PUBLIC_USE_API_MOCKS !== 'false';
