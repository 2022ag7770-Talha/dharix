interface EnvironmentVariables {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  BACKEND_URL: string;
  FRONTEND_URL: string;
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_REFRESH_SECRET: string;
  JWT_EXPIRY: string;
  JWT_REFRESH_EXPIRY: string;
  ARGON2_SECRET: string;
}

export function validateEnvironment(environment: Record<string, unknown>): EnvironmentVariables {
  const nodeEnvironment = environment.NODE_ENV ?? 'development';
  if (
    nodeEnvironment !== 'development' &&
    nodeEnvironment !== 'test' &&
    nodeEnvironment !== 'production'
  ) {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  const port = Number(environment.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  const backendUrl = readUrl(environment.BACKEND_URL, 'BACKEND_URL', 'http://localhost:3001');
  const frontendUrl = readUrl(environment.FRONTEND_URL, 'FRONTEND_URL', 'http://localhost:3000');
  const databaseUrl = readRequired(environment.DATABASE_URL, 'DATABASE_URL');
  const jwtSecret = readRequired(environment.JWT_SECRET, 'JWT_SECRET');
  const jwtRefreshSecret = readRequired(environment.JWT_REFRESH_SECRET, 'JWT_REFRESH_SECRET');
  const argon2Secret = readRequired(environment.ARGON2_SECRET, 'ARGON2_SECRET');

  return {
    ...environment,
    NODE_ENV: nodeEnvironment,
    PORT: port,
    BACKEND_URL: backendUrl,
    FRONTEND_URL: frontendUrl,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    JWT_REFRESH_SECRET: jwtRefreshSecret,
    JWT_EXPIRY: readString(environment.JWT_EXPIRY, 'JWT_EXPIRY', '15m'),
    JWT_REFRESH_EXPIRY: readString(environment.JWT_REFRESH_EXPIRY, 'JWT_REFRESH_EXPIRY', '7d'),
    ARGON2_SECRET: argon2Secret,
  };
}

function readRequired(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`${name} is required`);
  }

  return value;
}

function readString(value: unknown, name: string, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function readUrl(value: unknown, name: string, fallback: string): string {
  const url = readString(value, name, fallback);

  try {
    new URL(url);
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }

  return url;
}
