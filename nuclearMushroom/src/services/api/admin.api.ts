import type {
  AdminCreateUserPayload,
  AdminUpdateUserPayload,
  AdminUserApiResponse,
} from './api.types';
import { getRequest, patchRequest, postRequest } from './client';

/** `GET /admin/users/` — lists all human accounts (Admin-only). */
export const listAdminUsers = (): Promise<AdminUserApiResponse[]> =>
  getRequest<AdminUserApiResponse[]>('/admin/users/');

/** `POST /admin/users/` — provisions a shell account with a derived temp `auth_secret` (Admin-only). */
export const createAdminUser = (
  payload: AdminCreateUserPayload,
): Promise<AdminUserApiResponse> =>
  postRequest<AdminUserApiResponse, AdminCreateUserPayload>('/admin/users/', payload);

/** `PATCH /admin/users/<id>/` — updates a user's rank, role, or single team assignment (Admin-only). */
export const updateAdminUser = (
  userId: number,
  payload: AdminUpdateUserPayload,
): Promise<AdminUserApiResponse> =>
  patchRequest<AdminUserApiResponse, AdminUpdateUserPayload>(`/admin/users/${userId}/`, payload);
