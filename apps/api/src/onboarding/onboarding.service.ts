import {
  OnboardingApplicationDetails,
  VerificationRequirementItem,
  EligibilityResult,
  SimulatedDocumentItem,
  OnboardingStepName,
  CustomerType,
  PLATFORM_CURRENCIES,
  PlatformCurrencyCode,
} from '@novara/shared';
import {
  CreateApplicationInput,
  UpdateApplicationDraftInput,
  SimulatedVerificationInput,
  ReviewApplicationInput,
} from '@novara/validation';
import { OnboardingStoreService, onboardingStore } from './onboarding-store.service.ts';
import { authStore } from '../auth/auth-store.service.ts';
import { ledgerStore } from '@novara/database';
import { accountsService } from '../accounts/accounts.service.ts';
import { customerAccountRepository } from '../accounts/customer-account.repository.ts';
import { EligibilityEngine } from './eligibility-engine.ts';
import { getMarketConfig } from './market-registry.ts';
import { StructuredLogger } from '../common/logger/structured-logger.service.ts';
import { notificationsService } from '../notifications/notifications.service.ts';

export class OnboardingService {
  private readonly store: OnboardingStoreService;
  private readonly logger: StructuredLogger;

  constructor(store: OnboardingStoreService = onboardingStore) {
    this.store = store;
    this.logger = new StructuredLogger('OnboardingService');
  }

  /**
   * Helper to verify ownership or staff privilege
   */
  private verifyAccess(application: any, requestingUserId: string, requestingRole: string): void {
    const isOwner = application.userId === requestingUserId;
    const isStaff = ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'SUPPORT', 'READ_ONLY_AUDITOR'].includes(requestingRole);

    if (!isOwner && !isStaff) {
      const error: any = new Error('Access denied: Onboarding applications are strictly isolated to the authorized owner.');
      error.status = 403;
      error.error = 'ForbiddenCustomerIsolation';
      throw error;
    }
  }

  /**
   * Initialize dynamic verification requirements based on market rules
   */
  private setupInitialRequirements(applicationId: string, market: string): void {
    const marketConfig = getMarketConfig(market);
    const initialReqs = [
      {
        requirementKey: 'EMAIL_VERIFIED',
        title: 'Email Address Verification',
        description: 'Customer must confirm email ownership via single-use verification link.',
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null,
      },
      {
        requirementKey: 'PROFILE_COMPLETE',
        title: 'Customer Identity Profile',
        description: 'Complete submission of legal full name, date of birth, residential address, and phone.',
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null,
      },
      {
        requirementKey: 'ID_DOCUMENT_SIMULATION',
        title: `Simulated Identity Document (${marketConfig.marketName})`,
        description: `Simulated upload and automated review of acceptable ${marketConfig.acceptableIdDocuments.map((d) => d.label).join(' / ')}.`,
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null,
      },
    ];

    if (marketConfig.requiresProofOfAddress) {
      initialReqs.push({
        requirementKey: 'PROOF_OF_ADDRESS_SIMULATION',
        title: 'Proof of Residential Address',
        description: 'Simulated utility bill or bank statement verifying residential address match.',
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null,
      });
    }

    if (marketConfig.requiresTaxId) {
      initialReqs.push({
        requirementKey: 'TAX_IDENTIFIER',
        title: marketConfig.taxIdLabel,
        description: 'Simulated tax identifier compliance record.',
        isSatisfied: false,
        satisfiedAt: null,
        rejectionReason: null,
      });
    }

    this.store.setRequirements(applicationId, initialReqs);
  }

  /**
   * Create or Resume Application
   */
  public async createOrResumeApplication(
    userId: string,
    input: CreateApplicationInput = { customerType: 'INDIVIDUAL', market: 'US' },
  ): Promise<OnboardingApplicationDetails> {
    let app = this.store.findActiveApplicationByUserId(userId);

    if (!app) {
      app = this.store.createApplication({
        userId,
        customerType: input.customerType,
        market: input.market,
      });
      this.setupInitialRequirements(app.id, app.market);
      this.logger.info('Created new onboarding application', { applicationId: app.id, userId });
    }

    return this.formatApplicationDetails(app.id);
  }

  /**
   * Get Current User's Application
   */
  public async getMyApplication(userId: string): Promise<OnboardingApplicationDetails> {
    let app = this.store.findActiveApplicationByUserId(userId);
    if (!app) {
      return this.createOrResumeApplication(userId);
    }
    return this.formatApplicationDetails(app.id);
  }

  /**
   * Get Application by ID
   */
  public async getApplicationById(
    applicationId: string,
    requestingUserId: string,
    requestingRole: string,
  ): Promise<OnboardingApplicationDetails> {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error: any = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }

    this.verifyAccess(app, requestingUserId, requestingRole);
    return this.formatApplicationDetails(app.id);
  }

  /**
   * Save Draft Profile and Preferences (Save-and-Resume)
   */
  public async updateDraft(
    applicationId: string,
    requestingUserId: string,
    requestingRole: string,
    updates: UpdateApplicationDraftInput,
  ): Promise<OnboardingApplicationDetails> {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error: any = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }

    this.verifyAccess(app, requestingUserId, requestingRole);

    // Guard: Cannot edit application if already finalized
    if (['APPROVED', 'REJECTED'].includes(app.status)) {
      const error: any = new Error(`Cannot modify application in status '${app.status}'.`);
      error.status = 400;
      throw error;
    }

    const newProfile = updates.individualProfile || updates.businessProfile
      ? { ...(app.profileDraft as any), ...(updates.individualProfile || updates.businessProfile) }
      : app.profileDraft;

    const newServices = updates.selectedServices
      ? { ...(app.selectedServices as any), ...updates.selectedServices }
      : app.selectedServices;

    const updated = this.store.updateApplication(applicationId, {
      ...(updates.currentStep && { currentStep: updates.currentStep }),
      ...(updates.market && { market: updates.market }),
      ...(updates.customerType && { customerType: updates.customerType }),
      profileDraft: newProfile,
      selectedServices: newServices,
      status: app.status === 'DRAFT' ? 'IN_PROGRESS' : app.status,
    });

    // Check if profile completeness requirement is satisfied
    if (newProfile && (newProfile as any).firstName && (newProfile as any).lastName && (newProfile as any).addressLine1) {
      this.store.updateRequirementSatisfaction(applicationId, 'PROFILE_COMPLETE', true);
    }

    // Check tax identifier requirement if provided
    if (newProfile && (newProfile as any).taxIdentifierMasked) {
      this.store.updateRequirementSatisfaction(applicationId, 'TAX_IDENTIFIER', true);
    }

    return this.formatApplicationDetails(updated.id);
  }

  /**
   * Complete Specific Onboarding Step
   */
  public async completeStep(
    applicationId: string,
    requestingUserId: string,
    requestingRole: string,
    stepName: OnboardingStepName,
    stepData?: Record<string, unknown>,
  ): Promise<OnboardingApplicationDetails> {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error: any = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }

    this.verifyAccess(app, requestingUserId, requestingRole);

    this.store.markStepCompleted(applicationId, stepName as any, stepData);

    // Determine next step
    const steps: OnboardingStepName[] = [
      'WELCOME_COUNTRY',
      'CUSTOMER_TYPE',
      'PROFILE_INFO',
      'CONTACT_INFO',
      'SERVICE_PREFERENCES',
      'VERIFICATION_PREP',
      'SIMULATED_KYC',
      'ELIGIBILITY_ASSESSMENT',
      'REVIEW_DECISION',
      'COMPLETION',
    ];
    const currentIndex = steps.indexOf(stepName);
    const nextStep = currentIndex < steps.length - 1 ? steps[currentIndex + 1] : stepName;

    this.store.updateApplication(applicationId, {
      currentStep: nextStep as any,
      status: app.status === 'DRAFT' ? 'IN_PROGRESS' : app.status,
    });

    return this.formatApplicationDetails(applicationId);
  }

  /**
   * Submit Application for Review
   */
  public async submitApplication(
    applicationId: string,
    requestingUserId: string,
    requestingRole: string,
  ): Promise<OnboardingApplicationDetails> {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error: any = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }

    this.verifyAccess(app, requestingUserId, requestingRole);

    // Guard: Duplicate submission check
    if (['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'].includes(app.status)) {
      const error: any = new Error(`Application has already been submitted (current status: ${app.status}).`);
      error.status = 400;
      throw error;
    }

    // Validation: Profile completeness check
    const p = app.profileDraft as any;
    if (!p || !p.firstName || !p.lastName || !p.dateOfBirth || !p.addressLine1) {
      const error: any = new Error('Cannot submit incomplete application. Profile information is missing required fields.');
      error.status = 400;
      throw error;
    }

    // Check user email verification
    const user = authStore.findUserById(app.userId);
    const isEmailVerified = user ? user.isEmailVerified : false;
    this.store.updateRequirementSatisfaction(applicationId, 'EMAIL_VERIFIED', isEmailVerified);

    const oldStatus = app.status;
    const newStatus = 'UNDER_REVIEW';

    this.store.updateApplication(applicationId, {
      status: newStatus,
      submittedAt: new Date(),
      currentStep: 'REVIEW_DECISION',
    });

    this.store.recordStatusChange(applicationId, oldStatus, newStatus, 'Customer submitted application for KYC review', requestingUserId, 'CUSTOMER');

    this.logger.info('Application submitted for review', { applicationId, userId: app.userId });

    return this.formatApplicationDetails(applicationId);
  }

  /**
   * Run Rule-Based Eligibility Assessment
   */
  public async runEligibility(
    applicationId: string,
    requestingUserId: string,
    requestingRole: string,
  ): Promise<EligibilityResult> {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error: any = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }

    this.verifyAccess(app, requestingUserId, requestingRole);

    const user = authStore.findUserById(app.userId);
    const isEmailVerified = user ? user.isEmailVerified : false;

    // Check KYC document status
    const docs = this.store.getSimulatedDocumentsForApplication(applicationId);
    const hasApprovedDoc = docs.some((d) => d.status === 'APPROVED');
    const kycStatus = hasApprovedDoc ? 'APPROVED' : docs.length > 0 ? docs[0].status : 'NOT_STARTED';

    const result = EligibilityEngine.evaluate({
      market: app.market,
      customerType: app.customerType,
      isEmailVerified,
      individualProfile: app.customerType === 'INDIVIDUAL' ? (app.profileDraft as any) : undefined,
      businessProfile: app.customerType === 'BUSINESS' ? (app.profileDraft as any) : undefined,
      selectedServices: app.selectedServices as any,
      kycReviewStatus: kycStatus,
    });

    // Save assessment record
    this.store.saveEligibilityAssessment({
      applicationId,
      isEligible: result.isEligible,
      assessmentTier: result.assessmentTier,
      approvedServices: result.approvedServices,
      restrictedServices: result.restrictedServices,
      missingRequirements: result.missingRequirements,
      riskScore: result.riskScore,
      notes: result.notes || null,
    });

    return result;
  }

  /**
   * Simulated KYC Document Submission & Automated Review
   */
  public async processSimulatedVerification(
    applicationId: string,
    requestingUserId: string,
    requestingRole: string,
    input: SimulatedVerificationInput,
  ): Promise<OnboardingApplicationDetails> {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error: any = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }

    this.verifyAccess(app, requestingUserId, requestingRole);

    const simulatedRef = `sim-vault://${input.issuingCountry.toLowerCase()}/${input.documentType.toLowerCase()}-${Date.now().toString(36)}`;
    const outcomeStatus =
      input.simulateOutcome === 'APPROVE'
        ? 'APPROVED'
        : input.simulateOutcome === 'REQUEST_ADDITIONAL_INFO'
        ? 'ADDITIONAL_INFORMATION_REQUIRED'
        : 'REJECTED';

    const doc = this.store.createSimulatedDocument({
      applicationId,
      documentType: input.documentType,
      documentNumberMasked: input.documentNumberMasked,
      issuingCountry: input.issuingCountry,
      simulatedStorageRef: simulatedRef,
      status: outcomeStatus as any,
      rejectionReason: input.rejectionReason,
    });

    if (outcomeStatus === 'APPROVED') {
      this.store.updateRequirementSatisfaction(applicationId, 'ID_DOCUMENT_SIMULATION', true);
      this.store.markStepCompleted(applicationId, 'SIMULATED_KYC', { documentId: doc.id, status: 'APPROVED' });
    } else {
      this.store.updateRequirementSatisfaction(
        applicationId,
        'ID_DOCUMENT_SIMULATION',
        false,
        input.rejectionReason || 'Document simulation rejected by compliance verification check',
      );
    }

    return this.formatApplicationDetails(applicationId);
  }

  /**
   * Administrative Review (Approve, Reject, Request Additional Info)
   */
  public async reviewApplication(
    applicationId: string,
    reviewerId: string,
    reviewerRole: string,
    input: ReviewApplicationInput,
  ): Promise<OnboardingApplicationDetails> {
    // RBAC: Only SUPER_ADMIN and COMPLIANCE_OFFICER can review onboarding applications
    if (!['SUPER_ADMIN', 'COMPLIANCE_OFFICER'].includes(reviewerRole)) {
      const error: any = new Error(`Forbidden: Role '${reviewerRole}' is not authorized to execute onboarding review decisions.`);
      error.status = 403;
      throw error;
    }

    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error: any = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }

    const targetStatus =
      input.decision === 'APPROVE'
        ? 'APPROVED'
        : input.decision === 'REQUEST_ADDITIONAL_INFO'
        ? 'ADDITIONAL_INFORMATION_REQUIRED'
        : 'REJECTED';

    const updated = this.store.updateApplication(applicationId, {
      status: targetStatus,
      reviewedAt: new Date(),
      reviewedBy: reviewerId,
      reviewNotes: input.reviewNotes,
      rejectionReason: input.rejectionReason || null,
      targetTier: input.decision === 'APPROVE' ? (input.approvedTier as any) : app.targetTier,
      currentStep: input.decision === 'APPROVE' ? 'COMPLETION' : 'REVIEW_DECISION',
    });

    this.store.recordStatusChange(
      applicationId,
      app.status,
      targetStatus,
      input.reviewNotes,
      reviewerId,
      reviewerRole,
    );

    ledgerStore.recordAuditLog({
      actorId: reviewerId,
      targetId: applicationId,
      action:
        input.decision === 'APPROVE'
          ? 'COMPLIANCE_APPLICATION_APPROVED'
          : input.decision === 'REJECT'
          ? 'COMPLIANCE_APPLICATION_REJECTED'
          : 'COMPLIANCE_APPLICATION_INFO_REQUESTED',
      resource: 'onboarding_applications',
      metadata: {
        userId: app.userId,
        decision: input.decision,
        reviewNotes: input.reviewNotes,
        rejectionReason: input.rejectionReason,
        approvedTier: input.approvedTier,
      },
    });

    // Determine the customer's selected signup currency (fall back to market default only if unset)
    const resolveSelectedCurrency = (): PlatformCurrencyCode => {
      const raw = (app.selectedServices as Record<string, unknown> | null)?.primaryCurrency;
      if (typeof raw === 'string' && (PLATFORM_CURRENCIES as readonly string[]).includes(raw.toUpperCase())) {
        return raw.toUpperCase() as PlatformCurrencyCode;
      }
      return app.market === 'BR' ? 'BRL' : app.market === 'CM' ? 'XAF' : 'USD';
    };

    let autoProvisionedAccountNumber: string | null = null;
    let selectedCurrency: PlatformCurrencyCode | null = null;

    // If approved, activate the user and automatically issue their primary account in their signup currency
    if (input.decision === 'APPROVE') {
      const user = authStore.findUserById(app.userId);
      authStore.updateUser(app.userId, {
        status: 'ACTIVE',
      });

      selectedCurrency = resolveSelectedCurrency();
      const rawAccountType = (app.selectedServices as Record<string, unknown> | null)?.accountType;
      const accountType: 'WALLET' | 'CHECKING' | 'SAVINGS' =
        rawAccountType === 'CHECKING' || rawAccountType === 'SAVINGS' ? rawAccountType : 'WALLET';

      let customerAccountId = `acc-cust-${app.userId}-${selectedCurrency.toLowerCase()}`;
      let ledgerAccountNumber: string | null = null;

      if (user && user.role !== 'BUSINESS') {
        const existingAccount = await customerAccountRepository.findByCustomerAndCurrency(
          app.userId,
          selectedCurrency,
        );

        if (existingAccount && existingAccount.status !== 'CLOSED') {
          customerAccountId = existingAccount.id;
          autoProvisionedAccountNumber = existingAccount.accountNumber;
          const linkedLedger = ledgerStore.findAccountByCustomerAccountId(existingAccount.id);
          ledgerAccountNumber = linkedLedger?.accountNumber ?? null;
        } else {
          const provisioned = await accountsService.provisionAccount(
            {
              customerId: app.userId,
              currency: selectedCurrency,
              accountType,
              applicationId,
            },
            reviewerId,
            reviewerRole,
          );
          customerAccountId = provisioned.id;
          autoProvisionedAccountNumber = provisioned.accountNumber;
          const linkedLedger = ledgerStore.findAccountByCustomerAccountId(provisioned.id);
          ledgerAccountNumber = linkedLedger?.accountNumber ?? null;

          ledgerStore.recordAuditLog({
            actorId: reviewerId,
            targetId: provisioned.id,
            action: 'KYC_AUTO_ACCOUNT_PROVISIONED',
            resource: 'customer_accounts',
            metadata: {
              applicationId,
              userId: app.userId,
              currency: selectedCurrency,
              accountNumber: provisioned.accountNumber,
              ledgerAccountNumber,
            },
          });
        }
      }

      this.store.markStepCompleted(applicationId, 'COMPLETION', {
        activatedAt: new Date(),
        simulatedCustomerAccountId: customerAccountId,
        simulatedLedgerAccountNumber: ledgerAccountNumber,
        autoProvisionedAccountNumber,
        currency: selectedCurrency,
      });
    }

    // In-app notification for compliance decision
    const notifTitle =
      input.decision === 'APPROVE'
        ? 'KYC Approved & Account Ready'
        : input.decision === 'REJECT'
        ? 'KYC Application Rejected'
        : 'Additional Information Requested';
    const notifMessage =
      input.decision === 'APPROVE'
        ? autoProvisionedAccountNumber && selectedCurrency
          ? `Your identity verification is approved and your ${selectedCurrency} account (${autoProvisionedAccountNumber}) has been opened automatically.`
          : 'Your Novara Financial KYC verification has been approved.'
        : input.decision === 'REJECT'
        ? `Your verification was not approved.${input.rejectionReason ? ` Reason: ${input.rejectionReason}` : ''}`
        : `Compliance review requires additional details: ${input.reviewNotes}`;

    notificationsService
      .create({
        userId: app.userId,
        category: 'COMPLIANCE',
        title: notifTitle,
        message: notifMessage,
        referenceId: applicationId,
        referenceType: 'ONBOARDING_APPLICATION',
      })
      .catch(() => {});

    this.logger.info(`Administrative review decision executed: ${targetStatus}`, {
      applicationId,
      reviewerId,
      reviewerRole,
    });

    return this.formatApplicationDetails(applicationId);
  }

  /**
   * Get Application Status History
   */
  public async getApplicationHistory(applicationId: string, requestingUserId: string, requestingRole: string) {
    const app = this.store.findApplicationById(applicationId);
    if (!app) {
      const error: any = new Error(`Application ${applicationId} not found.`);
      error.status = 404;
      throw error;
    }

    this.verifyAccess(app, requestingUserId, requestingRole);
    return this.store.getHistoryForApplication(applicationId);
  }

  /**
   * Helper to format detailed application response with completed steps, requirements, and documents
   */
  public formatApplicationDetails(applicationId: string): OnboardingApplicationDetails {
    const app = this.store.findApplicationById(applicationId)!;
    const steps = this.store.getStepsForApplication(applicationId);
    const requirements = this.store.getRequirementsForApplication(applicationId);
    const documents = this.store.getSimulatedDocumentsForApplication(applicationId);
    const latestEligibility = this.store.getLatestEligibilityAssessment(applicationId);

    const completedSteps = steps.filter((s) => s.isCompleted).map((s) => s.stepName as OnboardingStepName);

    const formattedReqs: VerificationRequirementItem[] = requirements.map((r) => ({
      key: r.requirementKey,
      title: r.title,
      description: r.description,
      isSatisfied: r.isSatisfied,
      satisfiedAt: r.satisfiedAt ? r.satisfiedAt.toISOString() : null,
      rejectionReason: r.rejectionReason,
    }));

    const formattedDocs: SimulatedDocumentItem[] = documents.map((d) => ({
      id: d.id,
      documentType: d.documentType,
      documentNumberMasked: d.documentNumberMasked,
      issuingCountry: d.issuingCountry,
      simulatedStorageRef: d.simulatedStorageRef,
      status: d.status as any,
      rejectionReason: d.rejectionReason,
      createdAt: d.createdAt.toISOString(),
    }));

    const eligibilityResult: EligibilityResult | null = latestEligibility
      ? {
          isEligible: latestEligibility.isEligible,
          assessmentTier: latestEligibility.assessmentTier,
          approvedServices: latestEligibility.approvedServices,
          restrictedServices: latestEligibility.restrictedServices,
          missingRequirements: latestEligibility.missingRequirements,
          riskScore: latestEligibility.riskScore,
          notes: latestEligibility.notes || undefined,
          disclaimer:
            'NOTICE: This simulated eligibility assessment is generated strictly for development and testing demonstration. Novara Financial does not provide live banking services or make legal credit determinations in this environment.',
        }
      : null;

    const sanitizedDraft = (() => {
      if (!app.profileDraft || typeof app.profileDraft !== 'object') return app.profileDraft;
      const draft = { ...(app.profileDraft as Record<string, any>) };
      if (draft.kycFiles && typeof draft.kycFiles === 'object') {
        const cleanFiles: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(draft.kycFiles)) {
          if (v && typeof v === 'object') {
            const { storedName: _ignored, ...rest } = v as Record<string, unknown>;
            cleanFiles[k] = rest;
          }
        }
        draft.kycFiles = cleanFiles;
      }
      return draft;
    })();

    return {
      id: app.id,
      userId: app.userId,
      customerType: app.customerType as CustomerType,
      market: app.market,
      currentStep: app.currentStep as OnboardingStepName,
      status: app.status as any,
      targetTier: app.targetTier,
      selectedServices: app.selectedServices as any,
      profileDraft: sanitizedDraft as any,
      submittedAt: app.submittedAt ? app.submittedAt.toISOString() : null,
      reviewedAt: app.reviewedAt ? app.reviewedAt.toISOString() : null,
      reviewedBy: app.reviewedBy,
      reviewNotes: app.reviewNotes,
      rejectionReason: app.rejectionReason,
      expiresAt: app.expiresAt ? app.expiresAt.toISOString() : null,
      createdAt: app.createdAt.toISOString(),
      updatedAt: app.updatedAt.toISOString(),
      completedSteps,
      requirements: formattedReqs,
      simulatedDocuments: formattedDocs,
      eligibility: eligibilityResult,
    };
  }

  public getStore(): OnboardingStoreService {
    return this.store;
  }
}

export const onboardingService = new OnboardingService();
