import express, { Express } from 'express';
import { validateEnvironment } from '@novara/config';
import { StructuredLogger } from './common/logger/structured-logger.service.ts';
import { securityHeadersMiddleware } from './common/middleware/security-headers.middleware.ts';
import { allExceptionsFilter } from './common/filters/all-exceptions.filter.ts';
import { HealthService } from './health/health.service.ts';
import { HealthController } from './health/health.controller.ts';
import { AuthController } from './auth/auth.controller.ts';
import { OnboardingController } from './onboarding/onboarding.controller.ts';
import { LedgerController } from './ledger/ledger.controller.ts';
import { AccountsController, accountsController } from './accounts/accounts.controller.ts';
import { TransfersController, transfersController } from './transfers/transfers.controller.ts';
import { RbacDemoController } from './demo/rbac-demo.controller.ts';
import { adminController } from './admin/admin.controller.ts';
import { beneficiariesController } from './beneficiaries/beneficiaries.controller.ts';
import { notificationsController } from './notifications/notifications.controller.ts';
import { supportController } from './support/support.controller.ts';
import { supportAdminController } from './support/support-admin.controller.ts';
import { statementsController } from './statements/statements.controller.ts';
import { cardsController } from './cards/cards.controller.ts';
import { cryptoController } from './crypto/crypto.controller.ts';
import { socialProofController } from './social-proof/social-proof.controller.ts';
import { emailController } from './email/email.controller.ts';
import { fxMarketController } from './transfers/fx-market.service.ts';
import {
  authenticate,
  requireRoles,
  requireOwnershipOrAdmin,
  readOnlyAuditorGuard,
  preventDirectBalanceEdit,
} from './auth/guards.ts';

const logger = new StructuredLogger('Bootstrap');

export function createApiApp(options: { isStandalone?: boolean } = {}): { app: Express; healthService: HealthService } {
  const env = validateEnvironment();
  logger.info('Environment validated successfully', { env: env.NODE_ENV, prefix: env.API_PREFIX });

  const app = express();

  app.use(securityHeadersMiddleware);
  // Resend webhook requires raw unparsed JSON bytes for Svix signature verification
  app.post(
    `${env.API_PREFIX}/webhooks/resend`,
    express.raw({ type: 'application/json' }),
    emailController.handleResendWebhook,
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  const allowedOrigins = env.CORS_ORIGIN.split(',').map((o) => o.trim());
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && (allowedOrigins.includes(origin) || env.NODE_ENV !== 'production')) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Correlation-Id');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use((req, res, next) => {
    const correlationId = (req.headers['x-correlation-id'] as string) || `req-${Date.now()}`;
    res.setHeader('X-Correlation-Id', correlationId);

    const startTime = Date.now();
    res.on('finish', () => {
      // Only log API routes to prevent static Vite modules from generating noisy logs
      if (!req.originalUrl.startsWith('/api')) {
        return;
      }
      const durationMs = Date.now() - startTime;
      logger.info(`${req.method} ${req.originalUrl} ${res.statusCode} - ${durationMs}ms`, {
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs,
      }, correlationId);
    });
    next();
  });

  const healthService = new HealthService();
  const healthController = new HealthController(healthService);

  const authController = new AuthController();
  const onboardingController = new OnboardingController();
  const ledgerController = new LedgerController();
  const rbacDemoController = new RbacDemoController();

  const apiRouter = express.Router();
  apiRouter.get('/health', healthController.getHealth);
  apiRouter.get('/social-proof', socialProofController.getPublicFeed);
  apiRouter.get('/fx/ticker', fxMarketController.getTicker);
  apiRouter.post('/contact', emailController.submitContact);
  apiRouter.get('/dev/emails/preview', emailController.devPreviewTemplate);

  // Authentication & Session Routes
  const authRouter = express.Router();
  authRouter.post('/register', authController.register);
  authRouter.post('/login', authController.login);
  authRouter.post('/logout', authController.logout);
  authRouter.post('/refresh', authController.refresh);
  authRouter.post('/verify-email', authController.verifyEmail);
  authRouter.post('/forgot-password', authController.forgotPassword);
  authRouter.post('/reset-password', authController.resetPassword);
  authRouter.post('/mfa/enroll', authenticate, authController.enrollMfa);
  authRouter.post('/mfa/verify', authController.verifyMfa);
  authRouter.get('/sessions', authenticate, authController.getSessions);
  authRouter.delete('/sessions/:id', authenticate, authController.revokeSession);
  authRouter.get('/me', authenticate, authController.getMe);
  authRouter.get('/dev-outbox', authController.getDevOutbox);
  authRouter.get('/security-events', authenticate, authController.getSecurityEvents);

  apiRouter.use('/auth', authRouter);

  // Customer Onboarding & KYC Routes (Stage 1, Prompt 04)
  const onboardingRouter = express.Router();
  onboardingRouter.get('/markets', onboardingController.getMarkets);
  onboardingRouter.get('/my-application', authenticate, onboardingController.getMyApplication);
  onboardingRouter.put('/draft', authenticate, onboardingController.updateMyDraft);
  onboardingRouter.post('/steps/:step/complete', authenticate, onboardingController.completeMyStep);
  onboardingRouter.post('/verify-document', authenticate, onboardingController.processMySimulatedVerification);
  onboardingRouter.get('/eligibility', authenticate, onboardingController.getMyEligibility);
  onboardingRouter.post('/submit', authenticate, onboardingController.submitMyApplication);

  // Application ID-based endpoints
  onboardingRouter.post('/applications', authenticate, onboardingController.createApplication);
  onboardingRouter.get('/applications/me', authenticate, onboardingController.getMyApplication);
  onboardingRouter.get('/applications/:id', authenticate, onboardingController.getApplicationById);
  onboardingRouter.patch('/applications/:id', authenticate, onboardingController.updateDraft);
  onboardingRouter.post('/applications/:id/steps/:step/complete', authenticate, onboardingController.completeStep);
  onboardingRouter.get('/applications/:id/requirements', authenticate, onboardingController.getRequirements);
  onboardingRouter.post('/applications/:id/submit', authenticate, onboardingController.submitApplication);
  onboardingRouter.get('/applications/:id/eligibility', authenticate, onboardingController.getEligibility);
  onboardingRouter.post('/applications/:id/simulated-verification', authenticate, onboardingController.processSimulatedVerification);
  onboardingRouter.post(
    '/applications/:id/files/:kind',
    authenticate,
    express.raw({
      type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
      limit: '5mb',
    }),
    onboardingController.uploadKycFile,
  );
  onboardingRouter.get('/applications/:id/files/:kind', authenticate, onboardingController.getKycFile);
  onboardingRouter.delete('/applications/:id/files/:kind', authenticate, onboardingController.deleteKycFile);
  onboardingRouter.get('/applications/:id/history', authenticate, onboardingController.getApplicationHistory);
  onboardingRouter.post('/applications/:id/review', authenticate, requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER'), onboardingController.reviewApplication);

  apiRouter.use('/onboarding', onboardingRouter);

  // Double-Entry Ledger & Financial Integrity Routes (Stage 1, Prompt 05)
  const ledgerRouter = express.Router();
  ledgerRouter.post(
    '/journal-entries',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'FINANCE_OPERATOR'),
    ledgerController.postJournalEntry,
  );
  ledgerRouter.get('/journal-entries/:id', authenticate, ledgerController.getJournalEntryById);
  ledgerRouter.get('/journal-entries/:id/reversals', authenticate, ledgerController.getReversalHistory);
  ledgerRouter.get(
    '/journal-entries',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'),
    ledgerController.listJournalEntries,
  );
  ledgerRouter.post(
    '/journal-entries/:id/reverse',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'FINANCE_OPERATOR'),
    ledgerController.reverseJournalEntry,
  );
  ledgerRouter.get(
    '/accounts',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'),
    ledgerController.listAccounts,
  );
  ledgerRouter.get('/accounts/:id/entries', authenticate, ledgerController.getAccountEntries);
  ledgerRouter.get('/accounts/:id/balance', authenticate, ledgerController.getAccountBalance);
  ledgerRouter.get(
    '/reports/trial-balance',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'),
    ledgerController.getTrialBalance,
  );
  ledgerRouter.get(
    '/reports/audit-history',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'),
    ledgerController.getAuditHistory,
  );

  // Prohibit arbitrary balance modifications on accounts
  ledgerRouter.post('/accounts/:id/balance', preventDirectBalanceEdit, rbacDemoController.attemptDirectBalanceEdit);
  ledgerRouter.put('/accounts/:id/balance', preventDirectBalanceEdit, rbacDemoController.attemptDirectBalanceEdit);
  ledgerRouter.patch('/accounts/:id/balance', preventDirectBalanceEdit, rbacDemoController.attemptDirectBalanceEdit);

  apiRouter.use('/ledger', ledgerRouter);

  // Customer Account Provisioning & Lifecycle Routes (Stage 1, Prompt 06)
  const accountsRouter = express.Router();
  accountsRouter.post('/', authenticate, readOnlyAuditorGuard, accountsController.provisionAccount);
  accountsRouter.get('/', authenticate, accountsController.listAccounts);
  accountsRouter.get('/:id', authenticate, accountsController.getAccountById);
  accountsRouter.get('/:id/history', authenticate, accountsController.getAccountHistory);
  accountsRouter.post(
    '/:id/activate',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR'),
    accountsController.activateAccount,
  );
  accountsRouter.post(
    '/:id/restrict',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER'),
    accountsController.restrictAccount,
  );
  accountsRouter.post(
    '/:id/lift-restriction',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER'),
    accountsController.liftRestriction,
  );
  accountsRouter.post(
    '/:id/suspend',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR'),
    accountsController.suspendAccount,
  );
  accountsRouter.post(
    '/:id/unsuspend',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR'),
    accountsController.unsuspendAccount,
  );
  accountsRouter.post(
    '/:id/close',
    authenticate,
    readOnlyAuditorGuard,
    accountsController.closeAccount,
  );

  apiRouter.use('/accounts', accountsRouter);

  // Internal Transfers & Transaction Processing Routes (Stage 1, Prompt 07)
  const transfersRouter = express.Router();
  transfersRouter.get('/fx-rates', authenticate, transfersController.getFxRates);
  transfersRouter.post('/convert', authenticate, readOnlyAuditorGuard, transfersController.convertCurrency);
  transfersRouter.post('/preview', authenticate, transfersController.previewTransfer);
  transfersRouter.post('/', authenticate, readOnlyAuditorGuard, transfersController.initiateTransfer);
  transfersRouter.get('/', authenticate, transfersController.listTransfers);
  transfersRouter.get('/:id', authenticate, transfersController.getTransferById);
  transfersRouter.get('/:id/history', authenticate, transfersController.getTransferHistory);

  apiRouter.use('/transfers', transfersRouter);

  // Protected Customer & Admin Routes demonstrating RBAC and Least Privilege
  apiRouter.get('/users/:userId/profile', authenticate, requireOwnershipOrAdmin('userId'), rbacDemoController.getUserProfile);
  apiRouter.get('/admin/audit-overview', authenticate, requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'READ_ONLY_AUDITOR'), rbacDemoController.getAuditOverview);
  apiRouter.post('/admin/actions', authenticate, readOnlyAuditorGuard, requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'), rbacDemoController.performAdminMutation);
  apiRouter.post('/admin/accounts/:accountId/balance', preventDirectBalanceEdit, rbacDemoController.attemptDirectBalanceEdit);

  // Enterprise Administration & Operations Routes (Stage 2, Prompt 10)
  const adminRouter = express.Router();
  adminRouter.get(
    '/overview',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'SUPPORT', 'READ_ONLY_AUDITOR'),
    adminController.getOverview,
  );
  adminRouter.get(
    '/customers',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'SUPPORT', 'READ_ONLY_AUDITOR'),
    adminController.listCustomers,
  );
  adminRouter.get(
    '/customers/:id',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'SUPPORT', 'READ_ONLY_AUDITOR'),
    adminController.getCustomerById,
  );
  adminRouter.patch(
    '/customers/:id',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER'),
    adminController.updateCustomer,
  );
  adminRouter.delete(
    '/customers/:id',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN'),
    adminController.deleteCustomer,
  );
  adminRouter.get(
    '/staff',
    authenticate,
    requireRoles('SUPER_ADMIN', 'READ_ONLY_AUDITOR'),
    adminController.listStaff,
  );
  adminRouter.post(
    '/accounts/:id/adjust',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'FINANCE_OPERATOR'),
    adminController.adjustAccountBalance,
  );
  adminRouter.get(
    '/audit-logs',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'READ_ONLY_AUDITOR'),
    adminController.listAuditLogs,
  );
  adminRouter.get(
    '/compliance/applications',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'READ_ONLY_AUDITOR'),
    adminController.listComplianceApplications,
  );
  adminRouter.post(
    '/compliance/applications/:id/review',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER'),
    adminController.reviewComplianceApplication,
  );
  adminRouter.get(
    '/cards',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'SUPPORT', 'READ_ONLY_AUDITOR'),
    cardsController.adminOverview,
  );
  adminRouter.post(
    '/cards/:id/freeze',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'SUPPORT'),
    cardsController.freezeCard,
  );
  adminRouter.post(
    '/cards/:id/unfreeze',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'SUPPORT'),
    cardsController.unfreezeCard,
  );
  adminRouter.get(
    '/social-proof/preview',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'SUPPORT', 'READ_ONLY_AUDITOR'),
    socialProofController.getAdminPreview,
  );
  adminRouter.get(
    '/emails/logs',
    authenticate,
    requireRoles('SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'SUPPORT', 'READ_ONLY_AUDITOR'),
    emailController.getAdminEmailLogs,
  );
  adminRouter.post(
    '/emails/:id/resend',
    authenticate,
    readOnlyAuditorGuard,
    requireRoles('SUPER_ADMIN', 'SUPPORT', 'FINANCE_OPERATOR'),
    emailController.resendEmail,
  );
  adminRouter.use('/support', supportAdminController.router);

  apiRouter.use('/admin', adminRouter);

  // Customer Services Routes (Stage 2, Prompt 11)
  apiRouter.use('/beneficiaries', beneficiariesController.router);
  apiRouter.use('/notifications', notificationsController.router);
  apiRouter.use('/support', supportController.router);
  apiRouter.use('/statements', statementsController.router);

  // Interactive Cards & Ledger-Backed Card Spending Routes
  const cardsRouter = express.Router();
  cardsRouter.get('/', authenticate, cardsController.listMyCards);
  cardsRouter.get('/transactions', authenticate, cardsController.listMyTransactions);
  cardsRouter.get('/:id', authenticate, cardsController.getCardById);
  cardsRouter.post('/', authenticate, readOnlyAuditorGuard, cardsController.issueCard);
  cardsRouter.patch('/:id/controls', authenticate, readOnlyAuditorGuard, cardsController.updateControls);
  cardsRouter.post('/:id/freeze', authenticate, readOnlyAuditorGuard, cardsController.freezeCard);
  cardsRouter.post('/:id/unfreeze', authenticate, readOnlyAuditorGuard, cardsController.unfreezeCard);
  cardsRouter.post('/:id/cancel', authenticate, readOnlyAuditorGuard, cardsController.cancelCard);
  cardsRouter.post('/:id/spend', authenticate, readOnlyAuditorGuard, cardsController.simulateSpend);
  apiRouter.use('/cards', cardsRouter);

  // Cryptocurrency Wallet & Trading Routes
  const cryptoRouter = express.Router();
  cryptoRouter.get('/markets', authenticate, cryptoController.getMarkets);
  cryptoRouter.get('/markets/:symbol/chart', authenticate, cryptoController.getAssetChart);
  cryptoRouter.get('/portfolio', authenticate, cryptoController.getPortfolio);
  cryptoRouter.post('/trade', authenticate, readOnlyAuditorGuard, cryptoController.executeTrade);
  apiRouter.use('/crypto', cryptoRouter);

  // Unmatched API routes return standard 404 JSON response
  apiRouter.use((req, res) => {
    res.status(404).json({
      success: false,
      statusCode: 404,
      message: `Cannot ${req.method} ${req.originalUrl}`,
      error: 'NotFound',
      timestamp: new Date().toISOString(),
      path: req.originalUrl,
    });
  });

  app.use(env.API_PREFIX, apiRouter);

  // Standalone server catch-all (in full-stack mode, Vite handles non-API requests)
  if (options.isStandalone) {
    app.use((req, res) => {
      res.status(404).json({
        success: false,
        statusCode: 404,
        message: `Cannot ${req.method} ${req.originalUrl}`,
        error: 'NotFound',
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      });
    });
  }

  app.use(allExceptionsFilter);

  return { app, healthService };
}

if (!process.env.VERCEL && import.meta.url === `file://${process.argv[1]}`) {
  const { app } = createApiApp({ isStandalone: true });
  const port = process.env.API_PORT || 3333;
  const server = app.listen(port, () => {
    logger.info(`Novara API Server operational on port ${port} with prefix ${process.env.API_PREFIX || '/api/v1'}`);
  });

  const shutdown = (signal: string) => {
    logger.info(`Received ${signal}. Initiating graceful shutdown...`);
    server.close(() => {
      logger.info('HTTP server closed. Exiting process gracefully.');
      process.exit(0);
    });

    setTimeout(() => {
      logger.error('Forced shutdown after 10s timeout.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
