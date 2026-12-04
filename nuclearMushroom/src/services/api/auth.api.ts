import type {
  LoginApiResponse,
  LoginRequestPayload,
  LogoutRequestPayload,
  RefreshApiResponse,
  RefreshRequestPayload,
  RegisterApiResponse,
  RegisterRequestPayload,
  UserPublicKeyApiResponse,
} from './api.types';
import { getRequest, postRequest } from './client';

/** `POST /auth/register` — creates a new human account with E2EE key backup. */
export const registerAccount = (
  payload: RegisterRequestPayload,
): Promise<RegisterApiResponse> =>
  postRequest<RegisterApiResponse, RegisterRequestPayload>('/auth/register', payload, {
    skipAuth: true,
    skipAuthRefresh: true,
  });

/** `POST /auth/login` — authenticates with derived `auth_secret` and returns encrypted key backup. */
export const loginAccount = (
  payload: LoginRequestPayload,
): Promise<LoginApiResponse> =>
  postRequest<LoginApiResponse, LoginRequestPayload>('/auth/login', payload, {
    skipAuth: true,
    skipAuthRefresh: true,
  });

/** `POST /auth/refresh` — rotates and blacklists the previous refresh token. */
export const refreshAuthToken = (
  payload: RefreshRequestPayload,
): Promise<RefreshApiResponse> =>
  postRequest<RefreshApiResponse, RefreshRequestPayload>('/auth/refresh', payload, {
    skipAuth: true,
    skipAuthRefresh: true,
  });

/** `POST /auth/logout` — blacklists the authenticated user's refresh token. */
export const logoutAccount = (payload: LogoutRequestPayload): Promise<void> =>
  postRequest<void, LogoutRequestPayload>('/auth/logout', payload, {
    skipAuthRefresh: true,
  });

/** `GET /users/<id>/public-key` — fetches another user's X25519 public key (Standard Base64). */
export const getUserPublicKey = (userId: number): Promise<UserPublicKeyApiResponse> =>
  getRequest<UserPublicKeyApiResponse>(`/users/${userId}/public-key`);
