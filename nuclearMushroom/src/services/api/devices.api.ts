import { postRequest } from './client';

/** `POST /devices/`: push the signed-in user's notifications to this phone. */
export const registerDevice = (token: string): Promise<{ id: number }> =>
  postRequest<{ id: number }, { token: string }>('/devices/', { token });

/** `POST /devices/unregister/`: stop pushing to this phone (before signing out). */
export const unregisterDevice = (token: string): Promise<void> =>
  postRequest<void, { token: string }>('/devices/unregister/', { token });
