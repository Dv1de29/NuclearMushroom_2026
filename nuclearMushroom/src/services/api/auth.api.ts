import type {
  ChangePasswordApiResponse,
  ChangePasswordRequestPayload,
  CompleteSetupApiResponse,
  CompleteSetupRequestPayload,
  LoginApiResponse,
  LoginRequestPayload,
  LogoutRequestPayload,
  RefreshApiResponse,
  RefreshRequestPayload,
  UserPublicKeyApiResponse,
} from './api.types';
import { getRequest, postRequest } from './client';

/** `POST /auth/login` — authenticates with derived `auth_secret` and returns encrypted key backup (or `null` if setup required). */
export const loginAccount = (
  payload: LoginRequestPayload,
): Promise<LoginApiResponse> =>
  postRequest<LoginApiResponse, LoginRequestPayload>('/auth/login', payload, {
    skipAuth: true,
    skipAuthRefresh: true,
  });

/** `POST /auth/complete-setup` — activates a provisioned account with a permanent password and client-generated X25519 keys. */
export const completeAccountSetup = (
  payload: CompleteSetupRequestPayload,
): Promise<CompleteSetupApiResponse> =>
  postRequest<CompleteSetupApiResponse, CompleteSetupRequestPayload>(
    '/auth/complete-setup',
    payload,
  );

/** `POST /auth/change-password` — changes password & re-encrypted private key backup while keeping the X25519 key pair unchanged. */
export const changePassword = (
  payload: ChangePasswordRequestPayload,
): Promise<ChangePasswordApiResponse> =>
  postRequest<ChangePasswordApiResponse, ChangePasswordRequestPayload>(
    '/auth/change-password',
    payload,
  );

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
