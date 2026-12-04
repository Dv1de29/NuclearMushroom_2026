import type { HealthApiResponse } from './api.types';
import { getRequest } from './client';

/** Checks that the app can reach the backend. */
export const getHealth = (): Promise<HealthApiResponse> => getRequest('/health/');
