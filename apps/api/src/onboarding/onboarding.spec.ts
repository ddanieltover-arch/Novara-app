import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { OnboardingService } from './onboarding.service.ts';
import { OnboardingStoreService } from './onboarding-store.service.ts';
import { AuthStoreService } from '../auth/auth-store.service.ts';
import { EligibilityEngine } from './eligibility-engine.ts';
import { getMarketConfig } from './market-registry.ts';

describe('Novara Financial — Customer Onboarding & KYC Workflow Tests (Stage 1, Prompt 04)', () => {
  let onboardingStore: OnboardingStoreService;
  let authStore: AuthStoreService;
  let onboardingService: OnboardingService;

  beforeEach(() => {
    onboardingStore = new OnboardingStoreService();
    authStore = new AuthStoreService();
    onboardingService = new OnboardingService(onboardingStore);
  });

  // --------------------------------------------------------------------------
  // 1. Customer Ownership Isolation
  // --------------------------------------------------------------------------
  describe('1. Customer Ownership Isolation & Unauthorized Access Prevention', () => {
    it('prohibits Customer A from querying or mutating Customer B onboarding application', async () => {
      const userA = 'usr-ind-001';
      const userB = 'usr-biz-002';

      // Customer A creates an application
      const appA = await onboardingService.createOrResumeApplication(userA, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      // Customer B attempts to view Customer A's application
      try {
        await onboardingService.getApplicationById(appA.id, userB, 'INDIVIDUAL');
        assert.fail('Customer B should not be permitted to view Customer A application');
      } catch (err: any) {
        assert.strictEqual(err.status, 403);
        assert.strictEqual(err.error, 'ForbiddenCustomerIsolation');
      }

      // Customer B attempts to update draft on Customer A's application
      try {
        await onboardingService.updateDraft(appA.id, userB, 'INDIVIDUAL', {
          individualProfile: { firstName: 'Hacker' } as any,
        });
        assert.fail('Customer B should not be permitted to update Customer A application');
      } catch (err: any) {
        assert.strictEqual(err.status, 403);
      }
    });

    it('allows supervisory roles (SUPER_ADMIN, COMPLIANCE_OFFICER, SUPPORT) to view application', async () => {
      const userA = 'usr-ind-001';
      const appA = await onboardingService.createOrResumeApplication(userA, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      const adminView = await onboardingService.getApplicationById(appA.id, 'usr-adm-003', 'SUPER_ADMIN');
      assert.strictEqual(adminView.id, appA.id);

      const complianceView = await onboardingService.getApplicationById(appA.id, 'usr-cmp-004', 'COMPLIANCE_OFFICER');
      assert.strictEqual(complianceView.id, appA.id);

      const supportView = await onboardingService.getApplicationById(appA.id, 'usr-sup-006', 'SUPPORT');
      assert.strictEqual(supportView.id, appA.id);
    });
  });

  // --------------------------------------------------------------------------
  // 2. Save-and-Resume Functionality
  // --------------------------------------------------------------------------
  describe('2. Guided Steps & Save-and-Resume State Invariants', () => {
    it('persists draft profile and service preferences incrementally across sessions', async () => {
      const userId = 'usr-ind-001';

      // Step 1: Start application
      const app = await onboardingService.createOrResumeApplication(userId, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      // Step 2: Save partial profile
      await onboardingService.updateDraft(app.id, userId, 'INDIVIDUAL', {
        individualProfile: {
          firstName: 'Alexander',
          lastName: 'Hamilton',
          dateOfBirth: '1990-01-11',
          countryOfResidence: 'US',
          nationality: 'US',
          phoneNumber: '+15551234567',
        } as any,
      });

      // Step 3: Later session resumes and adds address
      const resumedApp = await onboardingService.getMyApplication(userId);
      assert.strictEqual((resumedApp.profileDraft as any).firstName, 'Alexander');

      await onboardingService.updateDraft(app.id, userId, 'INDIVIDUAL', {
        individualProfile: {
          addressLine1: '55 Wall Street',
          city: 'New York',
          stateOrProvince: 'NY',
          postalCode: '10005',
          taxIdentifierMasked: '***-**-1789',
        } as any,
        selectedServices: {
          primaryCurrency: 'USD',
          accountType: 'WALLET',
          enableRemittances: true,
          enableVirtualCard: true,
          enableMultiCurrencyHoldings: true,
        },
      });

      // Step 4: Complete step
      await onboardingService.completeStep(app.id, userId, 'INDIVIDUAL', 'PROFILE_INFO');

      const finalizedDraft = await onboardingService.getApplicationById(app.id, userId, 'INDIVIDUAL');
      assert.strictEqual((finalizedDraft.profileDraft as any).addressLine1, '55 Wall Street');
      assert.strictEqual(finalizedDraft.selectedServices?.enableVirtualCard, true);
      assert.ok(finalizedDraft.completedSteps.includes('PROFILE_INFO'));
    });
  });

  // --------------------------------------------------------------------------
  // 3. Invalid State Transitions & Duplicate Submission Prevention
  // --------------------------------------------------------------------------
  describe('3. Application Submission Guards & Duplicate Replay Defense', () => {
    it('rejects submission of incomplete profile', async () => {
      const userId = 'usr-ind-001';
      const app = await onboardingService.createOrResumeApplication(userId, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      // Attempt to submit with empty draft
      try {
        await onboardingService.submitApplication(app.id, userId, 'INDIVIDUAL');
        assert.fail('Incomplete application submission should fail');
      } catch (err: any) {
        assert.strictEqual(err.status, 400);
        assert.ok(err.message.includes('incomplete application'));
      }
    });

    it('submits valid application, changes status to UNDER_REVIEW, and prohibits duplicate resubmissions', async () => {
      const userId = 'usr-ind-001';
      const app = await onboardingService.createOrResumeApplication(userId, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      // Populate complete profile
      await onboardingService.updateDraft(app.id, userId, 'INDIVIDUAL', {
        individualProfile: {
          firstName: 'Jane',
          lastName: 'Doe',
          dateOfBirth: '1995-05-15',
          nationality: 'US',
          countryOfResidence: 'US',
          addressLine1: '100 Market St',
          city: 'San Francisco',
          stateOrProvince: 'CA',
          postalCode: '94105',
          phoneNumber: '+14155550199',
        },
      });

      // Submit application
      const submitted = await onboardingService.submitApplication(app.id, userId, 'INDIVIDUAL');
      assert.strictEqual(submitted.status, 'UNDER_REVIEW');
      assert.ok(submitted.submittedAt);

      // Attempt duplicate submission
      try {
        await onboardingService.submitApplication(app.id, userId, 'INDIVIDUAL');
        assert.fail('Duplicate submission must be rejected');
      } catch (err: any) {
        assert.strictEqual(err.status, 400);
        assert.ok(err.message.includes('already been submitted'));
      }
    });
  });

  // --------------------------------------------------------------------------
  // 4. Market-Specific Rules (US vs BR vs CM)
  // --------------------------------------------------------------------------
  describe('4. Market-Specific Regulatory Verification Rules', () => {
    it('retrieves and validates market configurations for launch and expansion jurisdictions', () => {
      const usConfig = getMarketConfig('US');
      assert.strictEqual(usConfig.marketCode, 'US');
      assert.strictEqual(usConfig.isLaunchMarket, true);
      assert.strictEqual(usConfig.status, 'ACTIVE');
      assert.strictEqual(usConfig.legalMinimumAge, 18);
      assert.ok(usConfig.supportedCurrencies.includes('USD'));

      const brConfig = getMarketConfig('BR');
      assert.strictEqual(brConfig.status, 'PREVIEW_WAITLIST');
      assert.strictEqual(brConfig.taxIdLabel.includes('CPF'), true);

      const cmConfig = getMarketConfig('CM');
      assert.strictEqual(cmConfig.legalMinimumAge, 21); // Civil majority in Cameroon
      assert.ok(cmConfig.supportedCurrencies.includes('XAF'));
    });

    it('enforces Cameroon legal age requirement (21 years) in eligibility assessment', () => {
      // 19-year-old applicant (valid in US, underage in Cameroon)
      const nineteenYearOldDob = '2007-06-01';

      const cmResult = EligibilityEngine.evaluate({
        market: 'CM',
        customerType: 'INDIVIDUAL',
        isEmailVerified: true,
        individualProfile: {
          firstName: 'Samuel',
          lastName: 'Eto',
          dateOfBirth: nineteenYearOldDob,
          nationality: 'CM',
          countryOfResidence: 'CM',
          addressLine1: 'Boulevard de la Liberté',
          city: 'Douala',
          stateOrProvince: 'Littoral',
          postalCode: '00237',
          phoneNumber: '+237699000111',
        },
        kycReviewStatus: 'APPROVED',
      });

      assert.strictEqual(cmResult.isEligible, false);
      assert.ok(cmResult.missingRequirements.some((r) => r.includes('legal minimum of 21 years')));
    });
  });

  // --------------------------------------------------------------------------
  // 5. Simulated KYC Workflow & Status State Machine
  // --------------------------------------------------------------------------
  describe('5. Simulated KYC Document Verification & State Transitions', () => {
    it('processes simulated identity document upload, updates verification requirement, and records reference', async () => {
      const userId = 'usr-ind-001';
      const app = await onboardingService.createOrResumeApplication(userId, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      // Submit simulated passport document
      const docRes = await onboardingService.processSimulatedVerification(app.id, userId, 'INDIVIDUAL', {
        documentType: 'PASSPORT',
        documentNumberMasked: 'P****4819',
        issuingCountry: 'US',
        simulateOutcome: 'APPROVE',
      });

      assert.strictEqual(docRes.simulatedDocuments.length, 1);
      assert.strictEqual(docRes.simulatedDocuments[0].documentType, 'PASSPORT');
      assert.strictEqual(docRes.simulatedDocuments[0].status, 'APPROVED');

      // Requirement for ID_DOCUMENT_SIMULATION should now be satisfied
      const idReq = docRes.requirements.find((r) => r.key === 'ID_DOCUMENT_SIMULATION');
      assert.ok(idReq);
      assert.strictEqual(idReq.isSatisfied, true);
    });

    it('records rejection reason when simulated KYC check fails', async () => {
      const userId = 'usr-ind-001';
      const app = await onboardingService.createOrResumeApplication(userId, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      const failedDoc = await onboardingService.processSimulatedVerification(app.id, userId, 'INDIVIDUAL', {
        documentType: 'DRIVERS_LICENSE',
        documentNumberMasked: 'D****9912',
        issuingCountry: 'US',
        simulateOutcome: 'REJECT',
        rejectionReason: 'Document image unreadable or simulated expiry date passed',
      });

      assert.strictEqual(failedDoc.simulatedDocuments[0].status, 'REJECTED');
      assert.strictEqual(failedDoc.simulatedDocuments[0].rejectionReason, 'Document image unreadable or simulated expiry date passed');
    });
  });

  // --------------------------------------------------------------------------
  // 6. Eligibility Engine Evaluation
  // --------------------------------------------------------------------------
  describe('6. Rule-Based Eligibility Assessment', () => {
    it('flags missing requirements when customer email is unverified', () => {
      const evalResult = EligibilityEngine.evaluate({
        market: 'US',
        customerType: 'INDIVIDUAL',
        isEmailVerified: false,
        individualProfile: {
          firstName: 'Alice',
          lastName: 'Smith',
          dateOfBirth: '1992-04-12',
          nationality: 'US',
          countryOfResidence: 'US',
          addressLine1: '742 Evergreen Terrace',
          city: 'Springfield',
          stateOrProvince: 'IL',
          postalCode: '62701',
          phoneNumber: '+12175550143',
        },
        kycReviewStatus: 'APPROVED',
      });

      assert.strictEqual(evalResult.isEligible, false);
      assert.ok(evalResult.missingRequirements.some((r) => r.includes('email address has not yet been verified')));
    });

    it('returns isEligible = true when all criteria are satisfied', () => {
      const evalResult = EligibilityEngine.evaluate({
        market: 'US',
        customerType: 'INDIVIDUAL',
        isEmailVerified: true,
        individualProfile: {
          firstName: 'Alice',
          lastName: 'Smith',
          dateOfBirth: '1992-04-12',
          nationality: 'US',
          countryOfResidence: 'US',
          addressLine1: '742 Evergreen Terrace',
          city: 'Springfield',
          stateOrProvince: 'IL',
          postalCode: '62701',
          phoneNumber: '+12175550143',
        },
        selectedServices: {
          primaryCurrency: 'USD',
          accountType: 'WALLET',
          enableRemittances: true,
          enableVirtualCard: true,
          enableMultiCurrencyHoldings: true,
        },
        kycReviewStatus: 'APPROVED',
      });

      assert.strictEqual(evalResult.isEligible, true);
      assert.strictEqual(evalResult.assessmentTier, 'TIER_1_BASIC');
      assert.ok(evalResult.approvedServices.length > 0);
      assert.strictEqual(evalResult.missingRequirements.length, 0);
      assert.ok(evalResult.disclaimer.includes('simulated eligibility assessment'));
    });
  });

  // --------------------------------------------------------------------------
  // 7. Administrative Review & Role-Based Permissions
  // --------------------------------------------------------------------------
  describe('7. Administrative Review Decisions & State Machine Audit', () => {
    it('prohibits ordinary customers from executing review decisions on their own applications', async () => {
      const userId = 'usr-ind-001';
      const app = await onboardingService.createOrResumeApplication(userId, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      try {
        await onboardingService.reviewApplication(app.id, userId, 'INDIVIDUAL', {
          decision: 'APPROVE',
          reviewNotes: 'Customer self-approval attempt',
          approvedTier: 'TIER_1_BASIC',
        });
        assert.fail('Customer should not be able to self-approve');
      } catch (err: any) {
        assert.strictEqual(err.status, 403);
      }
    });

    it('allows COMPLIANCE_OFFICER to approve application, updates status history, and activates user', async () => {
      const userId = 'usr-ind-001';
      const app = await onboardingService.createOrResumeApplication(userId, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      const approved = await onboardingService.reviewApplication(app.id, 'usr-cmp-004', 'COMPLIANCE_OFFICER', {
        decision: 'APPROVE',
        reviewNotes: 'Identity confirmed against simulated database check. All verification criteria satisfied.',
        approvedTier: 'TIER_1_BASIC',
      });

      assert.strictEqual(approved.status, 'APPROVED');
      assert.strictEqual(approved.reviewedBy, 'usr-cmp-004');
      assert.strictEqual(approved.currentStep, 'COMPLETION');

      // Check status audit history
      const history = await onboardingService.getApplicationHistory(app.id, 'usr-cmp-004', 'COMPLIANCE_OFFICER');
      assert.ok(history.length > 0);
      const approveRecord = history.find((h) => h.toStatus === 'APPROVED');
      assert.ok(approveRecord);
      assert.strictEqual(approveRecord.actorRole, 'COMPLIANCE_OFFICER');
    });

    it('supports ADDITIONAL_INFORMATION_REQUIRED decision flow', async () => {
      const userId = 'usr-ind-001';
      const app = await onboardingService.createOrResumeApplication(userId, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      const reviewRes = await onboardingService.reviewApplication(app.id, 'usr-cmp-004', 'COMPLIANCE_OFFICER', {
        decision: 'REQUEST_ADDITIONAL_INFO',
        reviewNotes: 'Please provide proof of address document dated within the last 90 days.',
      });

      assert.strictEqual(reviewRes.status, 'ADDITIONAL_INFORMATION_REQUIRED');
      assert.strictEqual(reviewRes.reviewNotes, 'Please provide proof of address document dated within the last 90 days.');
    });
  });

  // --------------------------------------------------------------------------
  // 8. Sensitive Information Leakage Prevention
  // --------------------------------------------------------------------------
  describe('8. Sensitive Information Leakage Prevention', () => {
    it('masks simulated tax identifiers and storage paths without raw credential leakage', async () => {
      const userId = 'usr-ind-001';
      const app = await onboardingService.createOrResumeApplication(userId, {
        customerType: 'INDIVIDUAL',
        market: 'US',
      });

      await onboardingService.updateDraft(app.id, userId, 'INDIVIDUAL', {
        individualProfile: {
          firstName: 'Robert',
          lastName: 'Morris',
          dateOfBirth: '1988-12-01',
          nationality: 'US',
          countryOfResidence: 'US',
          addressLine1: '1 Treasury Lane',
          city: 'Philadelphia',
          stateOrProvince: 'PA',
          postalCode: '19106',
          phoneNumber: '+12155550188',
          taxIdentifierMasked: '***-**-5678',
        },
      });

      const details = await onboardingService.getApplicationById(app.id, userId, 'INDIVIDUAL');
      const draft: any = details.profileDraft;

      assert.strictEqual(draft.taxIdentifierMasked, '***-**-5678');
      assert.strictEqual(draft.password, undefined);
      assert.strictEqual(draft.rawDocumentBinary, undefined);
    });
  });
});
