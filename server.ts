import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './apps/api/src/main.ts';
import { authStore } from './apps/api/src/auth/auth-store.service.ts';
import { onboardingStore } from './apps/api/src/onboarding/onboarding-store.service.ts';
import { cryptoService } from './apps/api/src/crypto/crypto.service.ts';
import { databaseService, ledgerStore } from '@novara/database';
import path from 'path';

// Populate unset/empty vars from .env, and in development replace local placeholder DB URLs with .env Neon URLs
const envParsed = dotenv.config().parsed ?? {};
const isDevMode = process.env.NODE_ENV !== 'production';
for (const [key, value] of Object.entries(envParsed)) {
  const current = process.env[key]?.trim() ?? '';
  const isLocalDbPlaceholder =
    isDevMode &&
    (key === 'DATABASE_URL' || key === 'DIRECT_URL') &&
    (current.includes('localhost:5432') || current.includes('127.0.0.1:5432'));
  if (!current || isLocalDbPlaceholder) {
    process.env[key] = value;
  }
}

async function bootstrap() {
  const isProduction = process.env.NODE_ENV === 'production';
  // Always bind to port 3000 (nginx proxy runs on 8080 in this container)
  const port = 3000;

  // Initialize database connection if available
  try {
    await databaseService.connect();
    if (databaseService.connectionState) {
      console.log('[Novara Financial] Connected to PostgreSQL. Durable persistence active.');
      await databaseService.seedCurrencyCatalog();
      await authStore.syncUsersFromDatabase();
      authStore.ensureAdminRoleForConfiguredEmails();
      await onboardingStore.syncApplicationsFromDatabase();
      await ledgerStore.syncFromDatabase();
      await cryptoService.syncTradesFromDatabase();
    }
  } catch (err) {
    console.warn('[Novara Financial] Database connection deferred/unavailable. Using in-memory fallback:', err);
  }

  // Initialize the Novara API app with global prefix, error handling, and security middleware
  const { app, healthService } = createApiApp();

  // In development, hook into Vite's dev server middleware
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve static frontend build in production
    app.use(express.static(path.resolve('dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`[Novara Financial] Platform server running at http://0.0.0.0:${port}`);
    console.log(`[Novara Financial] Health Check: http://localhost:${port}/api/v1/health`);
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Novara Financial] Received ${signal}. Closing HTTP server and database connections...`);
    server.close(() => {
      databaseService
        .disconnect()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    });
    setTimeout(() => {
      databaseService
        .disconnect()
        .catch(() => undefined)
        .finally(() => process.exit(1));
    }, 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('[Novara Financial] Startup error:', err);
  process.exit(1);
});
