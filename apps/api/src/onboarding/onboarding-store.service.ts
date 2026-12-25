import crypto from 'node:crypto';
import {
  DbOnboardingApplicationRecord,
  DbOnboardingStepRecord,
  DbOnboardingStatusHistoryRecord,
  DbVerificationRequirementRecord,
  DbEligibilityAssessmentRecord,
  DbSimulatedDocumentReferenceRecord,
  DbCustomerType,
  DbOnboardingStatus,
  DbOnboardingStepName,
  DbKycReviewStatus,
  databaseService,
  DatabaseService,
} from '@novara/database';

/**
 * Novara Financial — Onboarding, KYC & Profile Data Store
 *
 * Persists onboarding applications, 10-stage guided progress, simulated
 * identity document references, and state machine audit history.
 */
export class OnboardingStoreService {
  private applications: Map<string, DbOnboardingApplicationRecord> = new Map();
  private steps: Map<string, DbOnboardingStepRecord> = new Map();
  private statusHistories: DbOnboardingStatusHistoryRecord[] = [];
  private requirements: Map<string, DbVerificationRequirementRecord> = new Map();
  private eligibilityAssessments: Map<string, DbEligibilityAssessmentRecord> = new Map();
  private simulatedDocuments: Map<string, DbSimulatedDocumentReferenceRecord> = new Map();

  constructor(private readonly db: DatabaseService = databaseService) {}

  public async syncApplicationsFromDatabase(): Promise<void> {
    if (!this.db.connectionState) return;
    try {
      const dbApps = await this.db.prisma.onboardingApplication.findMany();
      for (const a of dbApps) {
        this.applications.set(a.id, {
          id: a.id,
          userId: a.userId,
          customerType: a.customerType as any,
          market: a.market,
          currentStep: a.currentStep as any,
          status: a.status as any,
          targetTier: a.targetTier as any,
          selectedServices: a.selectedServices as any,
          profileDraft: a.profileDraft as any,
          submittedAt: a.submittedAt,
          reviewedAt: a.reviewedAt,
          reviewedBy: a.reviewedBy,
          reviewNotes: a.reviewNotes,
          rejectionReason: a.rejectionReason,
          expiresAt: a.expiresAt,
          createdAt: a.createdAt,
          updatedAt: a.updatedAt,
        });
        this.ensureStepsInitialized(a.id);
      }

      const dbSteps = await this.db.prisma.onboardingStep.findMany();
      for (const s of dbSteps) {
        const existing = this.findStepRecord(s.applicationId, s.stepName as DbOnboardingStepName);
        if (existing) {
          existing.isCompleted = s.isCompleted;
          existing.completedAt = s.completedAt;
          existing.stepData = (s.stepData as Record<string, unknown> | null) ?? existing.stepData;
          existing.updatedAt = s.updatedAt;
          this.steps.set(existing.id, existing);
        } else {
          this.steps.set(s.id, {
            id: s.id,
            applicationId: s.applicationId,
            stepName: s.stepName as DbOnboardingStepName,
            stepNumber: s.stepNumber,
            isCompleted: s.isCompleted,
            completedAt: s.completedAt,
            stepData: s.stepData as Record<string, unknown> | null,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          });
        }
      }
    } catch {
      // Non-fatal if database is busy
    }
  }

  public async getAllApplications(): Promise<DbOnboardingApplicationRecord[]> {
    if (this.db.connectionState) {
      await this.syncApplicationsFromDatabase();
    }
    if (this.applications.size === 0) {
      this.seedDefaultApplications();
    }
    return Array.from(this.applications.values());
  }

  public async seedDefaultApplications(): Promise<void> {
    if (this.applications.size > 0 && !this.db.connectionState) return;

    const apps: DbOnboardingApplicationRecord[] = [
      {
        id: 'app-onb-usr-ind-001',
        userId: 'usr-ind-001',
        customerType: 'INDIVIDUAL',
        market: 'US',
        currentStep: 'COMPLETION',
        status: 'APPROVED',
        targetTier: 'TIER_1_BASIC',
        selectedServices: null,
        profileDraft: null,
        reviewNotes: 'Verified standard customer',
        submittedAt: new Date('2026-01-01T10:00:00Z'),
        reviewedAt: new Date('2026-01-01T12:00:00Z'),
        reviewedBy: 'usr-cmp-004',
        rejectionReason: null,
        expiresAt: new Date('2026-12-31T23:59:59Z'),
        createdAt: new Date('2026-01-01T09:00:00Z'),
        updatedAt: new Date('2026-01-01T12:00:00Z'),
      },
      {
        id: 'app-onb-usr-ind-003',
        userId: 'usr-ind-003',
        customerType: 'INDIVIDUAL',
        market: 'US',
        currentStep: 'COMPLETION',
        status: 'APPROVED',
        targetTier: 'TIER_3_FULL',
        selectedServices: null,
        profileDraft: null,
        reviewNotes: 'Verified recipient customer',
        submittedAt: new Date('2026-01-02T10:00:00Z'),
        reviewedAt: new Date('2026-01-02T14:30:00Z'),
        reviewedBy: 'usr-cmp-004',
        rejectionReason: null,
        expiresAt: new Date('2026-12-31T23:59:59Z'),
        createdAt: new Date('2026-01-02T09:30:00Z'),
        updatedAt: new Date('2026-01-02T14:30:00Z'),
      },
      {
        id: 'app-onb-usr-biz-002',
        userId: 'usr-biz-002',
        customerType: 'BUSINESS',
        market: 'US',
        currentStep: 'REVIEW_DECISION',
        status: 'SUBMITTED',
        targetTier: 'TIER_2_ENHANCED',
        selectedServices: null,
        profileDraft: null,
        reviewNotes: null,
        submittedAt: new Date('2026-02-15T14:00:00Z'),
        reviewedAt: null,
        reviewedBy: null,
        rejectionReason: null,
        expiresAt: new Date('2026-03-17T14:00:00Z'),
        createdAt: new Date('2026-02-15T11:00:00Z'),
        updatedAt: new Date('2026-02-15T14:00:00Z'),
      },
      {
        id: 'app-onb-pending-004',
        userId: 'usr-ind-004',
        customerType: 'INDIVIDUAL',
        market: 'CM',
        currentStep: 'SIMULATED_KYC',
        status: 'SUBMITTED',
        targetTier: 'TIER_1_BASIC',
        selectedServices: null,
        profileDraft: null,
        reviewNotes: null,
        submittedAt: new Date('2026-02-18T08:30:00Z'),
        reviewedAt: null,
        reviewedBy: null,
        rejectionReason: null,
        expiresAt: new Date('2026-03-20T08:30:00Z'),
        createdAt: new Date('2026-02-18T08:00:00Z'),
        updatedAt: new Date('2026-02-18T08:30:00Z'),
      },
    ];

    const dbPromises: Promise<any>[] = [];

    for (const a of apps) {
      this.applications.set(a.id, a);
      this.ensureStepsInitialized(a.id);

      if (this.db.connectionState) {
        dbPromises.push(
          this.db.prisma.onboardingApplication
            .upsert({
              where: { id: a.id },
              update: {
                status: a.status as any,
                currentStep: a.currentStep as any,
                reviewedAt: a.reviewedAt,
                reviewedBy: a.reviewedBy,
                reviewNotes: a.reviewNotes,
              },
              create: {
                id: a.id,
                userId: a.userId,
                customerType: a.customerType as any,
                market: a.market,
                currentStep: a.currentStep as any,
                status: a.status as any,
                targetTier: a.targetTier as any,
                reviewNotes: a.reviewNotes,
                expiresAt: a.expiresAt,
              },
            })
            .catch(() => null),
        );
      }
    }

    if (dbPromises.length > 0) {
      await Promise.all(dbPromises);
    }
  }

  // --- Applications ---
  public findApplicationById(id: string): DbOnboardingApplicationRecord | null {
    return this.applications.get(id) || null;
  }

  public findActiveApplicationByUserId(userId: string): DbOnboardingApplicationRecord | null {
    for (const app of this.applications.values()) {
      if (app.userId === userId && !['APPROVED', 'REJECTED', 'EXPIRED'].includes(app.status)) {
        return app;
      }
    }
    // Return latest if all are resolved
    let latest: DbOnboardingApplicationRecord | null = null;
    for (const app of this.applications.values()) {
      if (app.userId === userId) {
        if (!latest || app.createdAt > latest.createdAt) {
          latest = app;
        }
      }
    }
    return latest;
  }

  public findApplicationByUserId(userId: string): DbOnboardingApplicationRecord | null {
    return this.findActiveApplicationByUserId(userId);
  }

  public createApplication(data: {
    userId: string;
    customerType: DbCustomerType;
    market: string;
    status?: DbOnboardingStatus;
    selectedServices?: Record<string, unknown> | null;
    profileDraft?: Record<string, unknown> | null;
  }): DbOnboardingApplicationRecord {
    const id = `app-onb-${crypto.randomUUID()}`;
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days valid

    const app: DbOnboardingApplicationRecord = {
      id,
      userId: data.userId,
      customerType: data.customerType,
      market: data.market.toUpperCase(),
      currentStep: 'WELCOME_COUNTRY',
      status: data.status || 'DRAFT',
      targetTier: 'TIER_1_BASIC',
      selectedServices: (data.selectedServices ?? null) as any,
      profileDraft: (data.profileDraft ?? null) as any,
      submittedAt: null,
      reviewedAt: null,
      reviewedBy: null,
      reviewNotes: null,
      rejectionReason: null,
      expiresAt,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.applications.set(id, app);

    // Initialize the 10 guided onboarding steps
    this.initializeSteps(id);

    // Record initial status history
    this.recordStatusChange(id, 'DRAFT', 'DRAFT', 'Application initialized', data.userId, 'CUSTOMER');

    if (this.db.connectionState) {
      this.db.prisma.onboardingApplication
        .create({
          data: {
            id: app.id,
            userId: app.userId,
            customerType: app.customerType as any,
            market: app.market,
            currentStep: app.currentStep as any,
            status: app.status as any,
            targetTier: app.targetTier as any,
            selectedServices: app.selectedServices as any,
            profileDraft: app.profileDraft as any,
            expiresAt: app.expiresAt,
          },
        })
        .catch(() => {});
    }

    return app;
  }

  public updateApplication(id: string, updates: Partial<DbOnboardingApplicationRecord>): DbOnboardingApplicationRecord {
    const existing = this.applications.get(id);
    if (!existing) {
      throw new Error(`Onboarding application ${id} not found.`);
    }
    const updated: DbOnboardingApplicationRecord = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };
    this.applications.set(id, updated);

    if (this.db.connectionState) {
      this.db.prisma.onboardingApplication
        .upsert({
          where: { id },
          update: {
            currentStep: updated.currentStep as any,
            status: updated.status as any,
            submittedAt: updated.submittedAt,
            reviewedAt: updated.reviewedAt,
            reviewedBy: updated.reviewedBy,
            reviewNotes: updated.reviewNotes,
            rejectionReason: updated.rejectionReason,
            selectedServices: updated.selectedServices as any,
            profileDraft: updated.profileDraft as any,
          },
          create: {
            id: updated.id,
            userId: updated.userId,
            customerType: updated.customerType as any,
            market: updated.market,
            currentStep: updated.currentStep as any,
            status: updated.status as any,
            targetTier: updated.targetTier as any,
            submittedAt: updated.submittedAt,
            reviewedAt: updated.reviewedAt,
            reviewedBy: updated.reviewedBy,
            reviewNotes: updated.reviewNotes,
            rejectionReason: updated.rejectionReason,
            selectedServices: updated.selectedServices as any,
            profileDraft: updated.profileDraft as any,
            expiresAt: updated.expiresAt,
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  // --- Steps ---
  private initializeSteps(applicationId: string): void {
    const stepNames: DbOnboardingStepName[] = [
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

    stepNames.forEach((stepName, idx) => {
      const stepId = `step-${crypto.randomUUID()}`;
      this.steps.set(stepId, {
        id: stepId,
        applicationId,
        stepName,
        stepNumber: idx + 1,
        isCompleted: false,
        completedAt: null,
        stepData: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });
  }

  private findStepRecord(applicationId: string, stepName: DbOnboardingStepName): DbOnboardingStepRecord | null {
    for (const step of this.steps.values()) {
      if (step.applicationId === applicationId && step.stepName === stepName) {
        return step;
      }
    }
    return null;
  }

  private ensureStepsInitialized(applicationId: string): void {
    const hasAny = Array.from(this.steps.values()).some((s) => s.applicationId === applicationId);
    if (!hasAny) {
      this.initializeSteps(applicationId);
    }
  }

  public getStepsForApplication(applicationId: string): DbOnboardingStepRecord[] {
    if (this.applications.has(applicationId)) {
      this.ensureStepsInitialized(applicationId);
    }
    return Array.from(this.steps.values())
      .filter((s) => s.applicationId === applicationId)
      .sort((a, b) => a.stepNumber - b.stepNumber);
  }

  public markStepCompleted(applicationId: string, stepName: DbOnboardingStepName, stepData?: Record<string, unknown>): DbOnboardingStepRecord {
    this.ensureStepsInitialized(applicationId);
    let step = this.findStepRecord(applicationId, stepName);
    if (!step) {
      throw new Error(`Step ${stepName} not found for application ${applicationId}`);
    }

    step.isCompleted = true;
    step.completedAt = new Date();
    step.stepData = stepData || step.stepData;
    step.updatedAt = new Date();
    this.steps.set(step.id, step);

    if (this.db.connectionState) {
      this.db.prisma.onboardingStep
        .upsert({
          where: {
            applicationId_stepName: {
              applicationId,
              stepName: stepName as any,
            },
          },
          update: {
            isCompleted: true,
            completedAt: step.completedAt,
            stepData: step.stepData as any,
          },
          create: {
            id: step.id,
            applicationId,
            stepName: stepName as any,
            stepNumber: step.stepNumber,
            isCompleted: true,
            completedAt: step.completedAt,
            stepData: step.stepData as any,
          },
        })
        .catch(() => {});
    }

    return step;
  }

  // --- Status History ---
  public recordStatusChange(
    applicationId: string,
    fromStatus: DbOnboardingStatus,
    toStatus: DbOnboardingStatus,
    reason: string | null = null,
    actorId: string | null = null,
    actorRole: string | null = null,
  ): DbOnboardingStatusHistoryRecord {
    const record: DbOnboardingStatusHistoryRecord = {
      id: `osh-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      applicationId,
      fromStatus,
      toStatus,
      reason,
      actorId,
      actorRole,
      createdAt: new Date(),
    };
    this.statusHistories.unshift(record);
    return record;
  }

  public getHistoryForApplication(applicationId: string): DbOnboardingStatusHistoryRecord[] {
    return this.statusHistories.filter((h) => h.applicationId === applicationId);
  }

  // --- Verification Requirements ---
  public setRequirements(applicationId: string, requirementsList: Array<Omit<DbVerificationRequirementRecord, 'id' | 'applicationId' | 'createdAt'>>): void {
    // Clear previous
    for (const [id, req] of this.requirements.entries()) {
      if (req.applicationId === applicationId) {
        this.requirements.delete(id);
      }
    }

    for (const item of requirementsList) {
      const id = `req-${crypto.randomUUID()}`;
      this.requirements.set(id, {
        ...item,
        id,
        applicationId,
        createdAt: new Date(),
      });
    }
  }

  public getRequirementsForApplication(applicationId: string): DbVerificationRequirementRecord[] {
    return Array.from(this.requirements.values()).filter((r) => r.applicationId === applicationId);
  }

  public updateRequirementSatisfaction(applicationId: string, requirementKey: string, isSatisfied: boolean, rejectionReason?: string): void {
    for (const req of this.requirements.values()) {
      if (req.applicationId === applicationId && req.requirementKey === requirementKey) {
        req.isSatisfied = isSatisfied;
        req.satisfiedAt = isSatisfied ? new Date() : null;
        req.rejectionReason = rejectionReason || null;
        this.requirements.set(req.id, req);
      }
    }
  }

  // --- Simulated Document References ---
  public createSimulatedDocument(data: {
    applicationId: string;
    documentType: string;
    documentNumberMasked: string;
    issuingCountry: string;
    simulatedStorageRef: string;
    status?: DbKycReviewStatus;
    rejectionReason?: string;
  }): DbSimulatedDocumentReferenceRecord {
    const id = `sdoc-${crypto.randomUUID()}`;
    const record: DbSimulatedDocumentReferenceRecord = {
      id,
      applicationId: data.applicationId,
      documentType: data.documentType,
      documentNumberMasked: data.documentNumberMasked,
      issuingCountry: data.issuingCountry,
      simulatedStorageRef: data.simulatedStorageRef,
      status: data.status || 'PENDING',
      rejectionReason: data.rejectionReason || null,
      createdAt: new Date(),
    };
    this.simulatedDocuments.set(id, record);
    return record;
  }

  public getSimulatedDocumentsForApplication(applicationId: string): DbSimulatedDocumentReferenceRecord[] {
    return Array.from(this.simulatedDocuments.values()).filter((d) => d.applicationId === applicationId);
  }

  // --- Eligibility Assessments ---
  public saveEligibilityAssessment(assessment: Omit<DbEligibilityAssessmentRecord, 'id' | 'assessedAt'>): DbEligibilityAssessmentRecord {
    const id = `elg-${crypto.randomUUID()}`;
    const record: DbEligibilityAssessmentRecord = {
      ...assessment,
      id,
      assessedAt: new Date(),
    };
    this.eligibilityAssessments.set(id, record);
    return record;
  }

  public getLatestEligibilityAssessment(applicationId: string): DbEligibilityAssessmentRecord | null {
    const all = Array.from(this.eligibilityAssessments.values()).filter((e) => e.applicationId === applicationId);
    if (all.length === 0) return null;
    return all.sort((a, b) => b.assessedAt.getTime() - a.assessedAt.getTime())[0];
  }

  public deleteApplicationsForUser(userId: string): void {
    const appIds = new Set<string>();
    for (const [id, app] of this.applications.entries()) {
      if (app.userId === userId) {
        appIds.add(id);
        this.applications.delete(id);
      }
    }
    if (appIds.size === 0) return;

    for (const [id, step] of this.steps.entries()) {
      if (appIds.has(step.applicationId)) this.steps.delete(id);
    }
    for (let i = this.statusHistories.length - 1; i >= 0; i--) {
      if (appIds.has(this.statusHistories[i].applicationId)) {
        this.statusHistories.splice(i, 1);
      }
    }
    for (const [id, req] of this.requirements.entries()) {
      if (appIds.has(req.applicationId)) this.requirements.delete(id);
    }
    for (const [id, elg] of this.eligibilityAssessments.entries()) {
      if (appIds.has(elg.applicationId)) this.eligibilityAssessments.delete(id);
    }
    for (const [id, doc] of this.simulatedDocuments.entries()) {
      if (appIds.has(doc.applicationId)) this.simulatedDocuments.delete(id);
    }
  }

  public clearForTesting(): void {
    this.applications.clear();
    this.steps.clear();
    this.statusHistories.length = 0;
    this.requirements.clear();
    this.eligibilityAssessments.clear();
    this.simulatedDocuments.clear();
  }
}

export const onboardingStore = new OnboardingStoreService();
