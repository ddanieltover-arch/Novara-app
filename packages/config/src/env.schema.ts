import { z } from 'zod';

export const EnvironmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  APP_NAME: z.string().default('Novara Financial'),
  APP_ENV: z.enum(['local', 'staging', 'production']).default('local'),
  API_PORT: z.coerce.number().int().positive().default(3333),
  API_PREFIX: z.string().default('/api/v1'),
  WEB_PORT: z.coerce.number().int().positive().default(3000),
  ADMIN_PORT: z.coerce.number().int().positive().default(3002),
  CORS_ORIGIN: z.string().default('http://localhost:3000,http://localhost:3002'),
  DATABASE_URL: z
    .preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().url().optional(),
    )
    .default('postgresql://novara_dev_user:novara_dev_password_only_for_local_mock@localhost:5432/novara_dev_db?schema=public'),
  DIRECT_URL: z
    .preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().url().optional(),
    )
    .optional(),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  JWT_SECRET: z
    .string()
    .min(16, 'JWT_SECRET must be at least 16 characters for cryptographic safety')
    .default('novara-dev-insecure-mock-secret-for-local-testing-only-replace-in-vault'),
  JWT_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default('7d'),
  DEFAULT_CURRENCY: z.enum(['USD', 'BRL', 'XAF', 'AED', 'ZAR', 'NGN', 'CAD', 'GBP', 'EUR']).default('USD'),
  SUPPORTED_CURRENCIES: z.string().default('USD,BRL,XAF,AED,ZAR,NGN,CAD,GBP,EUR'),
});

export type Environment = z.infer<typeof EnvironmentSchema>;

export function validateEnvironment(rawEnv: Record<string, unknown> = process.env): Environment {
  const result = EnvironmentSchema.safeParse(rawEnv);
  if (!result.success) {
    const errorDetails = result.error.issues.map((e) => `[${e.path.join('.')}]: ${e.message}`).join(', ');
    throw new Error(`[Novara Config] FATAL: Invalid application environment configuration: ${errorDetails}`);
  }
  return result.data;
}
