export const API_PREFIX = '/api/v1';

export const DEFAULT_PUBLIC_API_URL = `http://localhost:3001${API_PREFIX}`;

export type PublicEnvironment = {
  NEXT_PUBLIC_API_URL?: string;
};

export type PublicConfig = {
  apiUrl: string;
};

export function createPublicConfig(environment: PublicEnvironment = {}): PublicConfig {
  const apiUrl = environment.NEXT_PUBLIC_API_URL?.trim() || DEFAULT_PUBLIC_API_URL;

  try {
    new URL(apiUrl);
  } catch {
    throw new Error('NEXT_PUBLIC_API_URL must be a valid URL');
  }

  return { apiUrl };
}
