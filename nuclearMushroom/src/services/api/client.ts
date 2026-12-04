import { type AxiosRequestConfig, create } from 'axios';

import { toApiError } from './api-error';
import { API_TIMEOUT, API_URL } from './config';

/**
 * The only place that talks to axios. Service files (`*.api.ts`) call the
 * helpers below, which resolve to the response body and reject with `ApiError`.
 *
 * Auth: when login exists, add a request interceptor here that sets
 * `Authorization: Bearer <token>` (and a 401 handler for refreshing).
 */
const client = create({
  baseURL: API_URL,
  timeout: API_TIMEOUT,
  headers: { Accept: 'application/json' },
});

client.interceptors.response.use(
  (response) => response,
  (error) => {
    const apiError = toApiError(error);
    if (__DEV__) {
      console.log(`[api] ${apiError.message}`, apiError.data);
    }
    return Promise.reject(apiError);
  },
);

export async function getRequest<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await client.get<T>(url, config);
  return response.data;
}

export async function postRequest<T, D = unknown>(
  url: string,
  data?: D,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await client.post<T>(url, data, config);
  return response.data;
}

export async function putRequest<T, D = unknown>(
  url: string,
  data?: D,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await client.put<T>(url, data, config);
  return response.data;
}

export async function patchRequest<T, D = unknown>(
  url: string,
  data?: D,
  config?: AxiosRequestConfig,
): Promise<T> {
  const response = await client.patch<T>(url, data, config);
  return response.data;
}

export async function deleteRequest<T = void>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await client.delete<T>(url, config);
  return response.data;
}
