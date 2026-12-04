import {
  type AxiosAdapter,
  type AxiosInstance,
  type AxiosRequestConfig,
  create,
  type InternalAxiosRequestConfig,
  isAxiosError,
} from 'axios';

import { type SecureSessionStorage, secureSessionStorage } from '@/auth/secureStorage';

import { toApiError } from './api-error';
import type { RefreshApiResponse } from './api.types';
import { API_TIMEOUT, API_URL } from './config';

export interface ApiRequestConfig extends AxiosRequestConfig {
  /** Skip attaching the Bearer token (used on public auth endpoints). */
  skipAuth?: boolean;
  /** Skip automatic 401 refresh + retry. */
  skipAuthRefresh?: boolean;
}

interface InternalAuthRequestConfig extends InternalAxiosRequestConfig {
  skipAuth?: boolean;
  skipAuthRefresh?: boolean;
  _retry?: boolean;
}

export interface ApiClientOptions {
  baseURL?: string;
  timeout?: number;
  storage?: SecureSessionStorage;
  adapter?: AxiosAdapter;
  onSessionExpired?: () => void;
}

const PUBLIC_AUTH_PATHS = new Set(['/auth/login', '/auth/refresh']);

/** Returns true for unauthenticated auth endpoints that must never receive a Bearer header. */
function isPublicAuthPath(url: string | undefined): boolean {
  if (!url) return false;
  const pathname = url.split('?')[0].replace(/\/+$/, '');
  return PUBLIC_AUTH_PATHS.has(pathname);
}

/** Attaches an `Authorization: Bearer <token>` header to an outgoing Axios request config. */
function setAuthorizationHeader(
  config: InternalAxiosRequestConfig,
  token: string,
): void {
  const value = `Bearer ${token}`;
  if (config.headers && typeof config.headers.set === 'function') {
    config.headers.set('Authorization', value);
  } else {
    config.headers = {
      ...(config.headers ?? {}),
      Authorization: value,
    } as InternalAxiosRequestConfig['headers'];
  }
}

/** Reads the current `Authorization` header from an Axios request config, if present. */
function getAuthorizationHeader(config: InternalAxiosRequestConfig): string | null {
  if (!config.headers) return null;
  if (typeof config.headers.get === 'function') {
    const val = config.headers.get('Authorization');
    return typeof val === 'string' ? val : null;
  }
  const raw =
    (config.headers as Record<string, unknown>).Authorization ??
    (config.headers as Record<string, unknown>).authorization;
  return typeof raw === 'string' ? raw : null;
}

let sessionExpiredListener: (() => void) | null = null;

/**
 * Registers a callback invoked when token refresh fails and the secure session
 * is wiped (used by Redux/navigation to return the user to the Login screen).
 */
export function setSessionExpiredListener(listener: (() => void) | null): void {
  sessionExpiredListener = listener;
}

/**
 * Factory creating an axios instance wired with:
 * - Automatic Bearer header attachment from `expo-secure-store`
 * - Single-flight 401 refresh lock so concurrent expired requests share ONE
 *   `POST /auth/refresh` rotation instead of blacklisting each other
 * - Full secure session wipe on refresh failure
 */
export function createApiClient(options: ApiClientOptions = {}): AxiosInstance {
  const storage = options.storage ?? secureSessionStorage;
  const baseURL = options.baseURL ?? API_URL;
  const timeout = options.timeout ?? API_TIMEOUT;
  const notifySessionExpired = () => {
    if (options.onSessionExpired) {
      options.onSessionExpired();
    } else {
      sessionExpiredListener?.();
    }
  };

  const instance = create({
    baseURL,
    timeout,
    adapter: options.adapter,
    headers: { Accept: 'application/json' },
  });

  // Bare client without auth/retry interceptors exclusively for `POST /auth/refresh`.
  const refreshClient = create({
    baseURL,
    timeout,
    adapter: options.adapter,
    headers: { Accept: 'application/json' },
  });

  // Single-flight promise lock so concurrent 401s coalesce into one rotation.
  let inflightRefresh: Promise<string> | null = null;

  async function runSingleFlightRefresh(): Promise<string> {
    if (inflightRefresh) {
      return inflightRefresh;
    }

    inflightRefresh = (async () => {
      try {
        const refreshToken = await storage.getRefreshToken();
        if (!refreshToken) {
          throw new Error('No refresh token available.');
        }

        const response = await refreshClient.post<RefreshApiResponse>('/auth/refresh', {
          refresh: refreshToken,
        });
        const { access, refresh } = response.data;
        if (!access || !refresh) {
          throw new Error('Malformed refresh response.');
        }

        await storage.updateTokens({
          accessToken: access,
          refreshToken: refresh,
        });
        return access;
      } catch (refreshError) {
        await storage.clearSession();
        notifySessionExpired();
        throw refreshError;
      } finally {
        inflightRefresh = null;
      }
    })();

    return inflightRefresh;
  }

  instance.interceptors.request.use(async (rawConfig) => {
    const config = rawConfig as InternalAuthRequestConfig;
    if (config.skipAuth || isPublicAuthPath(config.url)) {
      return config;
    }

    const accessToken = await storage.getAccessToken();
    if (accessToken && !getAuthorizationHeader(config)) {
      setAuthorizationHeader(config, accessToken);
    }
    return config;
  });

  instance.interceptors.response.use(
    (response) => response,
    async (error) => {
      if (isAxiosError(error)) {
        const originalConfig = error.config as InternalAuthRequestConfig | undefined;
        const status = error.response?.status;

        if (
          status === 401 &&
          originalConfig &&
          !originalConfig._retry &&
          !originalConfig.skipAuthRefresh &&
          !originalConfig.skipAuth &&
          !isPublicAuthPath(originalConfig.url)
        ) {
          originalConfig._retry = true;
          try {
            const failedAuthHeader = getAuthorizationHeader(originalConfig);
            const latestToken = await storage.getAccessToken();

            // If another in-flight request already rotated the token after this request
            // went out, immediately retry with the newer access token instead of rotating again.
            const nextAccessToken =
              latestToken &&
              failedAuthHeader &&
              failedAuthHeader !== `Bearer ${latestToken}`
                ? latestToken
                : await runSingleFlightRefresh();

            setAuthorizationHeader(originalConfig, nextAccessToken);
            return await instance.request(originalConfig);
          } catch (refreshFailure) {
            const apiError = toApiError(refreshFailure);
            if (typeof __DEV__ !== 'undefined' && __DEV__) {
              console.log(`[api] ${apiError.message}`);
            }
            return Promise.reject(apiError);
          }
        }
      }

      const apiError = toApiError(error);
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.log(`[api] ${apiError.message}`, apiError.data);
      }
      return Promise.reject(apiError);
    },
  );

  return instance;
}

/**
 * The app's shared axios client. Service files (`*.api.ts`) call the helpers
 * below, which resolve to the response body and reject with `ApiError`.
 */
const client = createApiClient();

/** Performs a typed `GET` request through the authenticated API client. */
export async function getRequest<T>(url: string, config?: ApiRequestConfig): Promise<T> {
  const response = await client.get<T>(url, config);
  return response.data;
}

/** Performs a typed `POST` request through the authenticated API client. */
export async function postRequest<T, D = unknown>(
  url: string,
  data?: D,
  config?: ApiRequestConfig,
): Promise<T> {
  const response = await client.post<T>(url, data, config);
  return response.data;
}

/** Performs a typed `PUT` request through the authenticated API client. */
export async function putRequest<T, D = unknown>(
  url: string,
  data?: D,
  config?: ApiRequestConfig,
): Promise<T> {
  const response = await client.put<T>(url, data, config);
  return response.data;
}

/** Performs a typed `PATCH` request through the authenticated API client. */
export async function patchRequest<T, D = unknown>(
  url: string,
  data?: D,
  config?: ApiRequestConfig,
): Promise<T> {
  const response = await client.patch<T>(url, data, config);
  return response.data;
}

/** Performs a typed `DELETE` request through the authenticated API client. */
export async function deleteRequest<T = void>(
  url: string,
  config?: ApiRequestConfig,
): Promise<T> {
  const response = await client.delete<T>(url, config);
  return response.data;
}
