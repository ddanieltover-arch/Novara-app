import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../apps/api/src/main.ts';
import { authStore } from '../apps/api/src/auth/auth-store.service.ts';
import { onboardingStore } from '../apps/api/src/onboarding/onboarding-store.service.ts';
import { cryptoService } from '../apps/api/src/crypto/crypto.service.ts';
import { databaseService, ledgerStore } from '@novara/database';

type ExpressApp = ReturnType<typeof createApiApp>['app'];

let cachedApp: ExpressApp | null = null;
let initPromise: Promise<ExpressApp> | null = null;

async function getInitializedApp(): Promise<ExpressApp> {
  if (cachedApp) return cachedApp;
  if (!initPromise) {
    initPromise = (async () => {
      try {
        await databaseService.connect();
        if (databaseService.connectionState) {
          await databaseService.seedCurrencyCatalog();
          await authStore.syncUsersFromDatabase();
          authStore.ensureAdminRoleForConfiguredEmails();
          await onboardingStore.syncApplicationsFromDatabase();
          await ledgerStore.syncFromDatabase();
          await cryptoService.syncTradesFromDatabase();
        }
      } catch (err) {
        console.warn('[Novara Vercel API] Database initialization warning:', err);
      }
      const { app } = createApiApp();
      cachedApp = app;
      return app;
    })();
  }
  return initPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const app = await getInitializedApp();
    app(req as any, res as any);
  } catch (err: any) {
    console.error('[Novara Vercel API] Unhandled invocation error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          success: false,
          statusCode: 500,
          message: 'Internal server error initializing API.',
          error: 'ServerInitError',
        }),
      );
    }
  }
}
