import React, { useState, useEffect } from 'react';
import {
  UserPlus,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  ArrowRight,
  ArrowLeft,
  Save,
  FileCheck2,
  Globe2,
  Building2,
  User,
  CreditCard,
  FileText,
  BadgeAlert,
  Send,
  Eye,
  RefreshCw,
  Sliders,
  Scale,
  Sparkles,
  Lock,
  ChevronRight,
  Briefcase,
  AlertCircle,
} from 'lucide-react';
import {
  CustomerType,
  OnboardingStatus,
  OnboardingStepName,
  KycReviewStatus,
  IndividualProfileDraft,
  BusinessProfileDraft,
  AccountServicePreferences,
  OnboardingApplicationDetails,
  MarketVerificationRule,
  EligibilityResult,
} from '@novara/shared';

export function OnboardingFlow() {
  const [subTab, setSubTab] = useState<'flow' | 'markets' | 'audit_history' | 'api_inspector'>('flow');

  // Application state
  const [application, setApplication] = useState<OnboardingApplicationDetails | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Active step index in 10-step flow
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);

  // Form draft states
  const [market, setMarket] = useState<string>('US');
  const [customerType, setCustomerType] = useState<CustomerType>('INDIVIDUAL');

  const [individualForm, setIndividualForm] = useState<IndividualProfileDraft>({
    firstName: 'Alex',
    lastName: 'Vance',
    dateOfBirth: '1992-05-14',
    nationality: 'US',
    countryOfResidence: 'US',
    addressLine1: '100 Financial Way, Suite 400',
    city: 'New York',
    stateOrProvince: 'NY',
    postalCode: '10005',
    phoneNumber: '+1-212-555-0199',
    taxIdentifierMasked: '***-**-4819',
  });

  const [businessForm, setBusinessForm] = useState<BusinessProfileDraft>({
    legalBusinessName: 'Novara Enterprise Labs LLC',
    registrationCountry: 'US',
    businessType: 'LLC',
    registrationNumber: '**-***7890',
    businessAddressLine1: '452 Innovation Blvd',
    city: 'Wilmington',
    stateOrProvince: 'DE',
    postalCode: '19801',
    authorizedRepresentativeName: 'Sarah Jenkins',
    authorizedRepresentativeTitle: 'Managing Member',
    authorizedRepresentativeEmail: 's.jenkins@novaralabs.dev',
  });

  const [preferencesForm, setPreferencesForm] = useState<AccountServicePreferences>({
    primaryCurrency: 'USD',
    accountType: 'WALLET',
    enableRemittances: true,
    enableVirtualCard: true,
    enableMultiCurrencyHoldings: true,
    estimatedMonthlyVolumeUsd: '5,000 - 25,000',
  });

  // Simulated Document Upload State
  const [docType, setDocType] = useState<'PASSPORT' | 'DRIVERS_LICENSE' | 'NATIONAL_ID' | 'PROOF_OF_ADDRESS'>('PASSPORT');
  const [docMasked, setDocMasked] = useState<string>('P****4819');
  const [docIssuingCountry, setDocIssuingCountry] = useState<string>('US');
  const [simulatedDocOutcome, setSimulatedDocOutcome] = useState<'APPROVE' | 'REJECT' | 'REQUEST_ADDITIONAL_INFO'>('APPROVE');

  // Eligibility evaluation state
  const [eligibilityResult, setEligibilityResult] = useState<EligibilityResult | null>(null);

  // Administrative Review Simulator State
  const [reviewerRole, setReviewerRole] = useState<'COMPLIANCE_OFFICER' | 'SUPER_ADMIN' | 'INDIVIDUAL'>('COMPLIANCE_OFFICER');
  const [reviewDecision, setReviewDecision] = useState<'APPROVE' | 'REJECT' | 'REQUEST_ADDITIONAL_INFO'>('APPROVE');
  const [reviewNotes, setReviewNotes] = useState<string>('Identity documents verified against simulated regulatory database. No sanctions hits found. Approved for Tier 1 Basic account.');
  const [approvedTier, setApprovedTier] = useState<'TIER_1_BASIC' | 'TIER_2_ENHANCED' | 'TIER_3_FULL'>('TIER_1_BASIC');

  // Market rules list & audit history
  const [marketRules, setMarketRules] = useState<MarketVerificationRule[]>([]);
  const [statusHistory, setStatusHistory] = useState<any[]>([]);
  const [apiResponseJson, setApiResponseJson] = useState<string>('{\n  "status": "ready",\n  "version": "v1"\n}');

  // Steps definition
  const stepDefinitions: Array<{ name: OnboardingStepName; title: string; desc: string }> = [
    { name: 'WELCOME_COUNTRY', title: '1. Country Selection', desc: 'Jurisdiction & regulatory boundary' },
    { name: 'CUSTOMER_TYPE', title: '2. Customer Type', desc: 'Individual or Business account' },
    { name: 'PROFILE_INFO', title: '3. Identity Profile', desc: 'Legal name, DOB, and address' },
    { name: 'CONTACT_INFO', title: '4. Contact Verification', desc: 'Email and phone credentials' },
    { name: 'SERVICE_PREFERENCES', title: '5. Account Preferences', desc: 'Currencies, wallets, remittances' },
    { name: 'VERIFICATION_PREP', title: '6. Verification Prep', desc: 'Document checklist and guidelines' },
    { name: 'SIMULATED_KYC', title: '7. Simulated KYC', desc: 'Secure simulated document review' },
    { name: 'ELIGIBILITY_ASSESSMENT', title: '8. Eligibility Check', desc: 'Automated rule-based evaluation' },
    { name: 'REVIEW_DECISION', title: '9. Compliance Review', desc: 'Supervisory sign-off and tiers' },
    { name: 'COMPLETION', title: '10. Activation Readiness', desc: 'Ledger account provisioning readiness' },
  ];

  // Helper to fetch current application
  const fetchMyApplication = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/onboarding/my-application', {
        headers: { 'Authorization': 'Bearer sim-token-usr-ind-001' },
      });
      const data = await res.json();
      setApiResponseJson(JSON.stringify(data, null, 2));
      if (data.success && data.data) {
        setApplication(data.data);
        if (data.data.market) setMarket(data.data.market);
        if (data.data.customerType) setCustomerType(data.data.customerType);
        if (data.data.profileDraft) {
          if (data.data.customerType === 'INDIVIDUAL') {
            setIndividualForm((prev) => ({ ...prev, ...(data.data.profileDraft as any) }));
          } else {
            setBusinessForm((prev) => ({ ...prev, ...(data.data.profileDraft as any) }));
          }
        }
        if (data.data.selectedServices) {
          setPreferencesForm((prev) => ({ ...prev, ...data.data.selectedServices }));
        }

        // Find current step index
        const idx = stepDefinitions.findIndex((s) => s.name === data.data.currentStep);
        if (idx >= 0) setActiveStepIndex(idx);

        // Also fetch status history
        fetchApplicationHistory(data.data.id);
      }
    } catch (e: any) {
      setErrorMsg(`Failed to load application: ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  // Helper to fetch application history
  const fetchApplicationHistory = async (appId: string) => {
    try {
      const res = await fetch(`/api/v1/onboarding/applications/${appId}/history`, {
        headers: { 'Authorization': 'Bearer sim-token-usr-ind-001' },
      });
      const data = await res.json();
      if (data.success) {
        setStatusHistory(data.data);
      }
    } catch {
      // ignore
    }
  };

  // Helper to fetch market rules
  const fetchMarketRules = async () => {
    try {
      const res = await fetch('/api/v1/onboarding/markets');
      const data = await res.json();
      if (data.success) {
        setMarketRules(data.data);
      }
    } catch {
      // fallback
    }
  };

  useEffect(() => {
    fetchMyApplication();
    fetchMarketRules();
  }, []);

  // Save current step draft
  const handleSaveDraft = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const currentStepName = stepDefinitions[activeStepIndex].name;
      const payload: any = {
        currentStep: currentStepName,
        market,
        customerType,
      };

      if (customerType === 'INDIVIDUAL') {
        payload.individualProfile = individualForm;
      } else {
        payload.businessProfile = businessForm;
      }
      payload.selectedServices = preferencesForm;

      const res = await fetch('/api/v1/onboarding/draft', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer sim-token-usr-ind-001',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      setApiResponseJson(JSON.stringify(data, null, 2));
      if (data.success) {
        setApplication(data.data);
        setSuccessMsg(`Draft saved successfully at Step ${activeStepIndex + 1}: ${stepDefinitions[activeStepIndex].title}`);
      } else {
        setErrorMsg(data.error || 'Failed to save draft');
      }
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Complete step & advance
  const handleCompleteStepAndAdvance = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      // First save draft
      await handleSaveDraft();

      const currentStepName = stepDefinitions[activeStepIndex].name;
      const res = await fetch(`/api/v1/onboarding/steps/${currentStepName}/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer sim-token-usr-ind-001',
        },
        body: JSON.stringify({
          stepData: {
            market,
            customerType,
            completedAt: new Date().toISOString(),
          },
        }),
      });

      const data = await res.json();
      setApiResponseJson(JSON.stringify(data, null, 2));
      if (data.success) {
        setApplication(data.data);
        if (activeStepIndex < stepDefinitions.length - 1) {
          setActiveStepIndex(activeStepIndex + 1);
        }
        setSuccessMsg(`Step ${activeStepIndex + 1} marked completed.`);
      } else {
        setErrorMsg(data.error || 'Failed to complete step');
      }
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Run simulated KYC Document Verification
  const handleSimulateDocumentVerification = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/v1/onboarding/verify-document', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer sim-token-usr-ind-001',
        },
        body: JSON.stringify({
          documentType: docType,
          documentNumberMasked: docMasked,
          issuingCountry: docIssuingCountry,
          simulateOutcome: simulatedDocOutcome,
        }),
      });

      const data = await res.json();
      setApiResponseJson(JSON.stringify(data, null, 2));
      if (data.success) {
        setApplication(data.data.application);
        setSuccessMsg(`Simulated ${docType} verification executed with outcome: ${simulatedDocOutcome}`);
      } else {
        setErrorMsg(data.error || 'Verification simulation failed');
      }
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Evaluate Rule-Based Eligibility
  const handleEvaluateEligibility = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/v1/onboarding/eligibility', {
        headers: { 'Authorization': 'Bearer sim-token-usr-ind-001' },
      });
      const data = await res.json();
      setApiResponseJson(JSON.stringify(data, null, 2));
      if (data.success) {
        setEligibilityResult(data.data);
        setSuccessMsg('Automated eligibility assessment calculated based on active market rules.');
      } else {
        setErrorMsg(data.error || 'Eligibility assessment failed');
      }
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Submit application for compliance review
  const handleSubmitApplication = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await fetch('/api/v1/onboarding/submit', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer sim-token-usr-ind-001' },
      });
      const data = await res.json();
      setApiResponseJson(JSON.stringify(data, null, 2));
      if (data.success) {
        setApplication(data.data);
        setActiveStepIndex(8); // Advance to compliance review step
        setSuccessMsg('Application formally submitted. Status changed to UNDER_REVIEW.');
      } else {
        setErrorMsg(data.error || 'Submission failed');
      }
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Execute Administrative Review Decision
  const handleExecuteAdminReview = async () => {
    if (!application) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const tokenMap: Record<string, string> = {
        COMPLIANCE_OFFICER: 'Bearer sim-token-usr-cmp-004',
        SUPER_ADMIN: 'Bearer sim-token-usr-adm-003',
        INDIVIDUAL: 'Bearer sim-token-usr-ind-001',
      };

      const res = await fetch(`/api/v1/onboarding/applications/${application.id}/review`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': tokenMap[reviewerRole],
        },
        body: JSON.stringify({
          decision: reviewDecision,
          reviewNotes,
          approvedTier,
        }),
      });

      const data = await res.json();
      setApiResponseJson(JSON.stringify(data, null, 2));
      if (data.success) {
        setApplication(data.data);
        setSuccessMsg(`Administrative decision recorded: ${reviewDecision} by ${reviewerRole}.`);
        if (reviewDecision === 'APPROVE') {
          setActiveStepIndex(9); // advance to activation readiness
        }
        fetchApplicationHistory(application.id);
      } else {
        setErrorMsg(`[HTTP ${res.status}] ${data.error || 'Review execution failed'}`);
      }
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Reset demo application
  const handleResetApplication = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/onboarding/applications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer sim-token-usr-ind-001',
        },
        body: JSON.stringify({
          customerType: 'INDIVIDUAL',
          market: 'US',
        }),
      });
      const data = await res.json();
      if (data.success) {
        setApplication(data.data);
        setActiveStepIndex(0);
        setSuccessMsg('Created fresh onboarding application session.');
        fetchApplicationHistory(data.data.id);
      }
    } catch (e: any) {
      setErrorMsg(e.message);
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: OnboardingStatus) => {
    switch (status) {
      case 'APPROVED':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"><CheckCircle2 className="w-3.5 h-3.5" /> Approved</span>;
      case 'UNDER_REVIEW':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-500/15 text-blue-400 border border-blue-500/30"><Clock className="w-3.5 h-3.5" /> Under Review</span>;
      case 'ADDITIONAL_INFORMATION_REQUIRED':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30"><BadgeAlert className="w-3.5 h-3.5" /> More Info Required</span>;
      case 'REJECTED':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/30"><XCircle className="w-3.5 h-3.5" /> Rejected</span>;
      case 'IN_PROGRESS':
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-cyan-500/15 text-cyan-400 border border-cyan-500/30"><Sliders className="w-3.5 h-3.5" /> In Progress</span>;
      default:
        return <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-slate-500/15 text-slate-400 border border-slate-500/30"><Clock className="w-3.5 h-3.5" /> Draft</span>;
    }
  };

  const completedCount = application?.completedSteps.length || 0;
  const progressPercent = Math.round((completedCount / 10) * 100);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-6 bg-slate-900/70 rounded-2xl border border-slate-800 backdrop-blur-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2.5 py-0.5 text-[10px] font-mono tracking-wider uppercase font-bold rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                STAGE 1, PROMPT 04
              </span>
              <span className="px-2.5 py-0.5 text-[10px] font-mono tracking-wider uppercase font-semibold rounded bg-slate-800 text-slate-400">
                SIMULATED ONBOARDING ENGINE
              </span>
            </div>
            <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <UserPlus className="w-6 h-6 text-emerald-400" />
              Customer Onboarding, Identity Profiles & KYC Workflow
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Guided 10-stage onboarding lifecycle supporting US launch, Brazil & Cameroon regulatory rules, simulated KYC reviews, and rule-based eligibility.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleResetApplication}
              disabled={loading}
              className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 rounded-lg border border-slate-700 flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Reset Session
            </button>
            <button
              onClick={handleSaveDraft}
              disabled={loading}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg shadow-sm flex items-center gap-1.5 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              Save Progress
            </button>
          </div>
        </div>

        {/* Global Application Metadata Bar */}
        <div className="mt-6 pt-5 border-t border-slate-800/80 grid grid-cols-2 md:grid-cols-5 gap-4">
          <div>
            <div className="text-[11px] text-slate-400">Application ID</div>
            <div className="text-xs font-mono font-medium text-white truncate mt-0.5">
              {application?.id || 'Initializing...'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Current Status</div>
            <div className="mt-0.5">
              {application ? getStatusBadge(application.status) : <span className="text-xs text-slate-500">—</span>}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Market & Jurisdiction</div>
            <div className="text-xs font-semibold text-white mt-0.5 flex items-center gap-1.5">
              <Globe2 className="w-3.5 h-3.5 text-blue-400" />
              {market === 'US' ? 'United States (Launch)' : market === 'BR' ? 'Brazil (Expansion)' : 'Cameroon (Expansion)'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Customer Category</div>
            <div className="text-xs font-semibold text-white mt-0.5 flex items-center gap-1.5">
              {customerType === 'INDIVIDUAL' ? (
                <User className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Building2 className="w-3.5 h-3.5 text-amber-400" />
              )}
              {customerType}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Workflow Completion</div>
            <div className="text-xs font-semibold text-white mt-0.5 flex items-center gap-2">
              <div className="w-20 bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div
                  className="bg-emerald-400 h-1.5 rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <span>{completedCount}/10 ({progressPercent}%)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Notifications */}
      {errorMsg && (
        <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-xs flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{errorMsg}</div>
        </div>
      )}

      {successMsg && (
        <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs flex items-start gap-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="flex-1 font-medium">{successMsg}</div>
        </div>
      )}

      {/* Sub Tabs */}
      <div className="flex border-b border-slate-800 gap-6 text-sm">
        <button
          onClick={() => setSubTab('flow')}
          className={`pb-3 font-semibold transition-colors flex items-center gap-2 border-b-2 ${
            subTab === 'flow'
              ? 'text-emerald-400 border-emerald-400'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          <Sliders className="w-4 h-4" />
          Guided 10-Step Customer Journey
        </button>
        <button
          onClick={() => setSubTab('markets')}
          className={`pb-3 font-semibold transition-colors flex items-center gap-2 border-b-2 ${
            subTab === 'markets'
              ? 'text-emerald-400 border-emerald-400'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          <Globe2 className="w-4 h-4" />
          Regulatory Markets Matrix (US, BR, CM)
        </button>
        <button
          onClick={() => setSubTab('audit_history')}
          className={`pb-3 font-semibold transition-colors flex items-center gap-2 border-b-2 ${
            subTab === 'audit_history'
              ? 'text-emerald-400 border-emerald-400'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          <FileCheck2 className="w-4 h-4" />
          Audit Log & State Transitions
        </button>
        <button
          onClick={() => setSubTab('api_inspector')}
          className={`pb-3 font-semibold transition-colors flex items-center gap-2 border-b-2 ${
            subTab === 'api_inspector'
              ? 'text-emerald-400 border-emerald-400'
              : 'text-slate-400 border-transparent hover:text-slate-200'
          }`}
        >
          <Eye className="w-4 h-4" />
          API Request / Response Payloads
        </button>
      </div>

      {/* TAB 1: GUIDED 10-STEP WORKFLOW */}
      {subTab === 'flow' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Step Navigation Sidebar */}
          <div className="lg:col-span-4 space-y-2">
            <div className="p-3 bg-slate-900/60 rounded-xl border border-slate-800">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-2 py-1 mb-1">
                Onboarding Lifecycle
              </div>
              <div className="space-y-1">
                {stepDefinitions.map((step, idx) => {
                  const isCompleted = application?.completedSteps.includes(step.name);
                  const isCurrent = activeStepIndex === idx;

                  return (
                    <button
                      key={step.name}
                      onClick={() => setActiveStepIndex(idx)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition-all flex items-center justify-between ${
                        isCurrent
                          ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold shadow-sm'
                          : isCompleted
                          ? 'bg-slate-900/40 border border-slate-800/80 text-slate-300 hover:bg-slate-800/50'
                          : 'bg-transparent border border-transparent text-slate-400 hover:bg-slate-800/30'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isCompleted ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        ) : isCurrent ? (
                          <div className="w-4 h-4 rounded-full border-2 border-emerald-400 flex items-center justify-center shrink-0">
                            <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />
                          </div>
                        ) : (
                          <div className="w-4 h-4 rounded-full border border-slate-700 flex items-center justify-center text-[9px] text-slate-400 shrink-0">
                            {idx + 1}
                          </div>
                        )}
                        <div className="truncate">
                          <div className="truncate font-medium">{step.title}</div>
                          <div className="text-[10px] text-slate-400 truncate">{step.desc}</div>
                        </div>
                      </div>
                      {isCurrent && <ChevronRight className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Helper Invariant Box */}
            <div className="p-4 bg-slate-900/40 rounded-xl border border-slate-800/80 text-xs text-slate-400 space-y-2">
              <div className="font-semibold text-slate-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Security & Invariant Rules
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] leading-relaxed">
                <li>Zero real PII or live identity documents uploaded.</li>
                <li>Customer accounts isolated; no cross-customer draft access.</li>
                <li>Draft updates frozen once application enters UNDER_REVIEW.</li>
                <li>Only COMPLIANCE_OFFICER or SUPER_ADMIN can approve.</li>
              </ul>
            </div>
          </div>

          {/* Active Step Content Form */}
          <div className="lg:col-span-8 space-y-4">
            <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800">
              <div className="flex items-center justify-between pb-4 mb-5 border-b border-slate-800">
                <div>
                  <div className="text-[11px] font-mono text-emerald-400 uppercase tracking-wider font-semibold">
                    Step {activeStepIndex + 1} of 10
                  </div>
                  <h3 className="text-lg font-bold text-white mt-0.5">
                    {stepDefinitions[activeStepIndex].title}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 font-mono">
                    {stepDefinitions[activeStepIndex].name}
                  </span>
                </div>
              </div>

              {/* STEP 1: WELCOME & COUNTRY SELECTION */}
              {activeStepIndex === 0 && (
                <div className="space-y-5">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Select the regulatory market where your account will be domiciled. Each jurisdiction enforces distinct age-of-majority criteria, document requirements, and central bank regulations.
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* United States */}
                    <div
                      onClick={() => setMarket('US')}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${
                        market === 'US'
                          ? 'bg-emerald-500/10 border-emerald-500/50 shadow-md ring-1 ring-emerald-500/30'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-base font-bold text-white">United States (US)</span>
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          Active Launch
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mb-3">
                        Primary USD accounts, ACH & Fedwire clearing, FDIC partner bank pass-through insurance.
                      </p>
                      <div className="text-[10px] text-slate-400 space-y-1">
                        <div>Age of majority: <strong className="text-white">18 years</strong></div>
                        <div>Primary ID: <strong className="text-white">SSN / US Passport</strong></div>
                      </div>
                    </div>

                    {/* Brazil */}
                    <div
                      onClick={() => setMarket('BR')}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${
                        market === 'BR'
                          ? 'bg-emerald-500/10 border-emerald-500/50 shadow-md ring-1 ring-emerald-500/30'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-base font-bold text-white">Brazil (BR)</span>
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-blue-500/20 text-blue-400 border border-blue-500/30">
                          Expansion Ready
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mb-3">
                        BRL multi-currency holdings, Pix instant payment rail integration, Banco Central do Brasil rules.
                      </p>
                      <div className="text-[10px] text-slate-400 space-y-1">
                        <div>Age of majority: <strong className="text-white">18 years</strong></div>
                        <div>Primary ID: <strong className="text-white">CPF / CNH</strong></div>
                      </div>
                    </div>

                    {/* Cameroon */}
                    <div
                      onClick={() => setMarket('CM')}
                      className={`p-4 rounded-xl border cursor-pointer transition-all ${
                        market === 'CM'
                          ? 'bg-emerald-500/10 border-emerald-500/50 shadow-md ring-1 ring-emerald-500/30'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-base font-bold text-white">Cameroon (CM)</span>
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                          CEMAC Preview
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mb-3">
                        Central African CFA Franc (XAF), BEAC / COBAC regulation, regional cross-border settlements.
                      </p>
                      <div className="text-[10px] text-slate-400 space-y-1">
                        <div>Age of majority: <strong className="text-white">21 years</strong> (Statutory)</div>
                        <div>Primary ID: <strong className="text-white">CNI / CEMAC Passport</strong></div>
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 bg-blue-500/10 border border-blue-500/25 rounded-xl text-blue-300 text-xs flex items-start gap-2.5">
                    <Globe2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <strong>Multi-Market Legal Disclaimer:</strong> In simulated sandbox mode, selection demonstrates jurisdiction-specific rule enforcement without establishing actual banking relationships or credit determinations.
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: CUSTOMER TYPE SELECTION */}
              {activeStepIndex === 1 && (
                <div className="space-y-5">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Select your customer classification. Individual accounts are currently active. Corporate and merchant business onboarding is architected and structured for phased release.
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Individual */}
                    <div
                      onClick={() => setCustomerType('INDIVIDUAL')}
                      className={`p-5 rounded-xl border cursor-pointer transition-all ${
                        customerType === 'INDIVIDUAL'
                          ? 'bg-emerald-500/10 border-emerald-500/50 shadow-md ring-1 ring-emerald-500/30'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <User className="w-5 h-5 text-emerald-400" />
                          <span className="text-base font-bold text-white">Individual Account</span>
                        </div>
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          Active Available
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                        For personal financial management, multi-currency wallets, international cross-border remittances, and simulated virtual card issuance.
                      </p>
                      <div className="space-y-1 text-[11px] text-slate-400">
                        <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Fast-track simulated KYC</div>
                        <div className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Personal multi-currency ledger</div>
                      </div>
                    </div>

                    {/* Business */}
                    <div
                      onClick={() => setCustomerType('BUSINESS')}
                      className={`p-5 rounded-xl border cursor-pointer transition-all ${
                        customerType === 'BUSINESS'
                          ? 'bg-amber-500/10 border-amber-500/50 shadow-md ring-1 ring-amber-500/30'
                          : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-5 h-5 text-amber-400" />
                          <span className="text-base font-bold text-white">Business Account</span>
                        </div>
                        <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                          Structured for Phased Release
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                        For registered commercial entities, LLCs, and corporations. Requires entity registration verification, beneficial ownership disclosures, and representative authorization.
                      </p>
                      <div className="space-y-1 text-[11px] text-slate-400">
                        <div className="flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5 text-amber-400" /> Business profile schemas active</div>
                        <div className="flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5 text-amber-400" /> Eligibility rules check business readiness</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: PERSONAL / BUSINESS PROFILE INFORMATION */}
              {activeStepIndex === 2 && (
                <div className="space-y-5">
                  {customerType === 'INDIVIDUAL' ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">First Legal Name</label>
                          <input
                            type="text"
                            value={individualForm.firstName}
                            onChange={(e) => setIndividualForm({ ...individualForm, firstName: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                            placeholder="Given name"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Last Legal Name</label>
                          <input
                            type="text"
                            value={individualForm.lastName}
                            onChange={(e) => setIndividualForm({ ...individualForm, lastName: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                            placeholder="Family name"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Date of Birth</label>
                          <input
                            type="date"
                            value={individualForm.dateOfBirth}
                            onChange={(e) => setIndividualForm({ ...individualForm, dateOfBirth: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          />
                          <span className="text-[10px] text-slate-400 mt-1 block">Must meet jurisdiction age of majority</span>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Nationality</label>
                          <select
                            value={individualForm.nationality}
                            onChange={(e) => setIndividualForm({ ...individualForm, nationality: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="US">United States (US)</option>
                            <option value="BR">Brazil (BR)</option>
                            <option value="CM">Cameroon (CM)</option>
                            <option value="GB">United Kingdom (GB)</option>
                            <option value="CA">Canada (CA)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Country of Residence</label>
                          <select
                            value={individualForm.countryOfResidence}
                            onChange={(e) => setIndividualForm({ ...individualForm, countryOfResidence: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="US">United States (US)</option>
                            <option value="BR">Brazil (BR)</option>
                            <option value="CM">Cameroon (CM)</option>
                          </select>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-800/80">
                        <div className="text-xs font-semibold text-slate-300 mb-3">Residential Address</div>
                        <div className="space-y-3">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Street Address</label>
                            <input
                              type="text"
                              value={individualForm.addressLine1}
                              onChange={(e) => setIndividualForm({ ...individualForm, addressLine1: e.target.value })}
                              className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                              placeholder="123 Main St"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[11px] text-slate-400 mb-1">City</label>
                              <input
                                type="text"
                                value={individualForm.city}
                                onChange={(e) => setIndividualForm({ ...individualForm, city: e.target.value })}
                                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-400 mb-1">State / Province</label>
                              <input
                                type="text"
                                value={individualForm.stateOrProvince}
                                onChange={(e) => setIndividualForm({ ...individualForm, stateOrProvince: e.target.value })}
                                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] text-slate-400 mb-1">Postal Code</label>
                              <input
                                type="text"
                                value={individualForm.postalCode}
                                onChange={(e) => setIndividualForm({ ...individualForm, postalCode: e.target.value })}
                                className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs">
                        <strong>Business Structured Prototype:</strong> Data models and validation schemas for business customers are fully defined and tested.
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Legal Business Name</label>
                          <input
                            type="text"
                            value={businessForm.legalBusinessName}
                            onChange={(e) => setBusinessForm({ ...businessForm, legalBusinessName: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Entity Type</label>
                          <select
                            value={businessForm.businessType}
                            onChange={(e) => setBusinessForm({ ...businessForm, businessType: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="LLC">Limited Liability Company (LLC)</option>
                            <option value="CORPORATION">Corporation (C-Corp / S-Corp)</option>
                            <option value="PARTNERSHIP">Partnership</option>
                            <option value="SOLE_PROPRIETORSHIP">Sole Proprietorship</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Authorized Rep Name</label>
                          <input
                            type="text"
                            value={businessForm.authorizedRepresentativeName}
                            onChange={(e) => setBusinessForm({ ...businessForm, authorizedRepresentativeName: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Rep Title</label>
                          <input
                            type="text"
                            value={businessForm.authorizedRepresentativeTitle}
                            onChange={(e) => setBusinessForm({ ...businessForm, authorizedRepresentativeTitle: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1.5">Rep Email</label>
                          <input
                            type="email"
                            value={businessForm.authorizedRepresentativeEmail}
                            onChange={(e) => setBusinessForm({ ...businessForm, authorizedRepresentativeEmail: e.target.value })}
                            className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 4: CONTACT INFORMATION CONFIRMATION */}
              {activeStepIndex === 3 && (
                <div className="space-y-5">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Confirm primary email and mobile phone contact channels. Electronic verification tokens are handled via safe development simulation.
                  </p>

                  <div className="space-y-4">
                    <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400">
                          <CheckCircle2 className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white">Email Address</div>
                          <div className="text-xs text-slate-400 font-mono mt-0.5">individual@novara.dev</div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        Verified
                      </span>
                    </div>

                    <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-blue-500/10 border border-blue-500/25 flex items-center justify-center text-blue-400">
                          <CheckCircle2 className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white">Mobile Phone Number</div>
                          <div className="text-xs text-slate-400 font-mono mt-0.5">{individualForm.phoneNumber}</div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 text-xs font-semibold rounded bg-blue-500/15 text-blue-400 border border-blue-500/30">
                        SMS Confirmed
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 5: ACCOUNT & SERVICE PREFERENCES */}
              {activeStepIndex === 4 && (
                <div className="space-y-5">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Configure your initial account currency and banking service preferences. All services provision virtual double-entry ledger accounts.
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Primary Ledger Currency</label>
                      <select
                        value={preferencesForm.primaryCurrency}
                        onChange={(e) => setPreferencesForm({ ...preferencesForm, primaryCurrency: e.target.value })}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="USD">USD — US Dollar (Minor Units: 2)</option>
                        <option value="BRL">BRL — Brazilian Real (Minor Units: 2)</option>
                        <option value="XAF">XAF — Central African CFA Franc (Minor Units: 0)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Account Holding Type</label>
                      <select
                        value={preferencesForm.accountType}
                        onChange={(e) => setPreferencesForm({ ...preferencesForm, accountType: e.target.value as any })}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="WALLET">Digital Wallet (Daily Transactions & Clearing)</option>
                        <option value="CHECKING">Checking Account (High-Frequency Wires & ACH)</option>
                        <option value="MERCHANT">Merchant Settlement Account</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-slate-800/80">
                    <label className="flex items-center gap-3 p-3 bg-slate-950/40 rounded-xl border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferencesForm.enableRemittances}
                        onChange={(e) => setPreferencesForm({ ...preferencesForm, enableRemittances: e.target.checked })}
                        className="w-4 h-4 text-emerald-500 rounded bg-slate-900 border-slate-700"
                      />
                      <div>
                        <div className="text-xs font-semibold text-white">Cross-Border Remittances</div>
                        <div className="text-[11px] text-slate-400">Enable FX transfer corridors between North America, Brazil, and CEMAC regions.</div>
                      </div>
                    </label>

                    <label className="flex items-center gap-3 p-3 bg-slate-950/40 rounded-xl border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferencesForm.enableVirtualCard}
                        onChange={(e) => setPreferencesForm({ ...preferencesForm, enableVirtualCard: e.target.checked })}
                        className="w-4 h-4 text-emerald-500 rounded bg-slate-900 border-slate-700"
                      />
                      <div>
                        <div className="text-xs font-semibold text-white">Instant Virtual Debit Card</div>
                        <div className="text-[11px] text-slate-400">Issue dynamic 16-digit simulated token card linked to wallet balance.</div>
                      </div>
                    </label>

                    <label className="flex items-center gap-3 p-3 bg-slate-950/40 rounded-xl border border-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={preferencesForm.enableMultiCurrencyHoldings}
                        onChange={(e) => setPreferencesForm({ ...preferencesForm, enableMultiCurrencyHoldings: e.target.checked })}
                        className="w-4 h-4 text-emerald-500 rounded bg-slate-900 border-slate-700"
                      />
                      <div>
                        <div className="text-xs font-semibold text-white">Multi-Currency Balances</div>
                        <div className="text-[11px] text-slate-400">Hold simultaneous USD, BRL, and XAF balances without mandatory immediate conversion.</div>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {/* STEP 6: IDENTITY VERIFICATION PREPARATION */}
              {activeStepIndex === 5 && (
                <div className="space-y-5">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Identity verification preparation for market <strong className="text-white">{market}</strong>. Review the required document types before submitting simulated vault references.
                  </p>

                  <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-3">
                    <div className="text-xs font-semibold text-white flex items-center gap-2">
                      <FileCheck2 className="w-4 h-4 text-emerald-400" />
                      Document Checklist for {market === 'US' ? 'United States' : market === 'BR' ? 'Brazil' : 'Cameroon'}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-slate-900 rounded-lg border border-slate-800">
                        <div className="font-semibold text-slate-200">1. Primary Government Photo ID</div>
                        <div className="text-[11px] text-slate-400 mt-1">
                          {market === 'US'
                            ? 'Unexpired US Passport, RealID Driver\'s License, or State ID.'
                            : market === 'BR'
                            ? 'Carteira Nacional de Habilitação (CNH) or RG.'
                            : 'Carte Nationale d\'Identité (CNI) or CEMAC Passport.'}
                        </div>
                      </div>

                      <div className="p-3 bg-slate-900 rounded-lg border border-slate-800">
                        <div className="font-semibold text-slate-200">2. Proof of Residential Address</div>
                        <div className="text-[11px] text-slate-400 mt-1">
                          Utility bill, municipal tax statement, or bank statement dated within 90 days.
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                    <span><strong>Simulated Vault Policy:</strong> No real images or personal documents are stored. Document references use tokenized simulated pointers (e.g. <code>sim-vault://us/passport-...</code>).</span>
                  </div>
                </div>
              )}

              {/* STEP 7: SIMULATED KYC REVIEW */}
              {activeStepIndex === 6 && (
                <div className="space-y-5">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Test the simulated document verification engine. Choose an identity document, assign a masked reference, and execute the mock KYC validation.
                  </p>

                  <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">Document Type</label>
                        <select
                          value={docType}
                          onChange={(e) => setDocType(e.target.value as any)}
                          className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                        >
                          <option value="PASSPORT">Passport</option>
                          <option value="DRIVERS_LICENSE">Driver's License</option>
                          <option value="NATIONAL_ID">National Identity Card</option>
                          <option value="PROOF_OF_ADDRESS">Proof of Residential Address</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">Masked Document Identifier</label>
                        <input
                          type="text"
                          value={docMasked}
                          onChange={(e) => setDocMasked(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          placeholder="P****4819"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">Issuing Jurisdiction</label>
                        <input
                          type="text"
                          value={docIssuingCountry}
                          onChange={(e) => setDocIssuingCountry(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                          placeholder="US"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">Simulated Verification Outcome</label>
                        <select
                          value={simulatedDocOutcome}
                          onChange={(e) => setSimulatedDocOutcome(e.target.value as any)}
                          className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                        >
                          <option value="APPROVE">APPROVE (Valid, clear, authentic)</option>
                          <option value="REJECT">REJECT (Simulate expired/fraudulent document)</option>
                          <option value="REQUEST_ADDITIONAL_INFO">REQUEST_ADDITIONAL_INFO (Simulate blurry scan)</option>
                        </select>
                      </div>
                    </div>

                    <div className="pt-2">
                      <button
                        onClick={handleSimulateDocumentVerification}
                        disabled={loading}
                        className="px-4 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg shadow-sm flex items-center gap-2 transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Run Simulated KYC Check
                      </button>
                    </div>
                  </div>

                  {/* Uploaded Documents List */}
                  {application && application.simulatedDocuments.length > 0 && (
                    <div className="p-4 bg-slate-900/60 rounded-xl border border-slate-800 space-y-2">
                      <div className="text-xs font-semibold text-white">Simulated Documents on Record ({application.simulatedDocuments.length})</div>
                      <div className="space-y-2">
                        {application.simulatedDocuments.map((doc) => (
                          <div key={doc.id} className="p-2.5 bg-slate-950 rounded-lg border border-slate-800/80 flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2">
                              <FileText className="w-4 h-4 text-emerald-400" />
                              <div>
                                <span className="font-semibold text-white">{doc.documentType}</span>
                                <span className="text-slate-400 font-mono ml-2">({doc.documentNumberMasked})</span>
                              </div>
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 truncate max-w-[200px]">
                              {doc.simulatedStorageRef}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* STEP 8: RULE-BASED ELIGIBILITY ASSESSMENT */}
              {activeStepIndex === 7 && (
                <div className="space-y-5">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    The rule-based eligibility engine evaluates market authorization, minimum legal age, email verification, and KYC status before permitting application submission.
                  </p>

                  <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-semibold text-white flex items-center gap-2">
                        <Scale className="w-4 h-4 text-emerald-400" />
                        Automated Evaluation Engine
                      </div>
                      <button
                        onClick={handleEvaluateEligibility}
                        disabled={loading}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 rounded-lg border border-slate-700 flex items-center gap-1.5 transition-colors"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        Calculate Eligibility
                      </button>
                    </div>

                    {eligibilityResult && (
                      <div className="space-y-3 pt-2 border-t border-slate-800">
                        <div className="flex items-center justify-between p-3 rounded-lg bg-slate-900 border border-slate-800">
                          <span className="text-xs font-semibold text-slate-300">Overall Eligibility Result</span>
                          {eligibilityResult.isEligible ? (
                            <span className="px-2.5 py-1 text-xs font-bold rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Eligible to Submit
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 text-xs font-bold rounded bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center gap-1.5">
                              <XCircle className="w-3.5 h-3.5" /> Ineligible (Requirements Pending)
                            </span>
                          )}
                        </div>

                        {/* Approved / Restricted services breakdown */}
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                            <span className="text-[11px] text-slate-400">Approved Services:</span>
                            <div className="mt-1 text-emerald-400 font-semibold">{eligibilityResult.approvedServices.join(', ') || 'None'}</div>
                          </div>
                          <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                            <span className="text-[11px] text-slate-400">Assessment Tier:</span>
                            <div className="mt-1 text-white font-semibold">{eligibilityResult.assessmentTier}</div>
                          </div>
                        </div>

                        {/* Missing Requirements List */}
                        {eligibilityResult.missingRequirements.length > 0 && (
                          <div className="p-3 bg-rose-500/10 border border-rose-500/25 rounded-lg text-xs text-rose-300 space-y-1">
                            <div className="font-semibold">Missing Requirements:</div>
                            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                              {eligibilityResult.missingRequirements.map((req, i) => (
                                <li key={i}>{req}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Submission Action */}
                  <div className="pt-2">
                    <button
                      onClick={handleSubmitApplication}
                      disabled={loading || application?.status === 'UNDER_REVIEW' || application?.status === 'APPROVED'}
                      className="px-5 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm flex items-center gap-2 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Submit Application for Compliance Review
                    </button>
                    {application?.status === 'UNDER_REVIEW' && (
                      <span className="text-xs text-blue-400 mt-2 block">
                        Application is currently UNDER_REVIEW by compliance.
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 9: DECISION & NOTICES (ADMINISTRATIVE REVIEW SIMULATOR) */}
              {activeStepIndex === 8 && (
                <div className="space-y-5">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Administrative review simulation. Test supervisory review permissions. Customers cannot approve their own applications; only <strong className="text-white">COMPLIANCE_OFFICER</strong> or <strong className="text-white">SUPER_ADMIN</strong> roles possess authorization.
                  </p>

                  <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">Simulate Reviewer Role</label>
                        <select
                          value={reviewerRole}
                          onChange={(e) => setReviewerRole(e.target.value as any)}
                          className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                        >
                          <option value="COMPLIANCE_OFFICER">COMPLIANCE_OFFICER (Authorized — Sarah Chen)</option>
                          <option value="SUPER_ADMIN">SUPER_ADMIN (Authorized — Marcus Vance)</option>
                          <option value="INDIVIDUAL">INDIVIDUAL (Unauthorized — Tests RBAC 403 Forbidden)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">Review Decision</label>
                        <select
                          value={reviewDecision}
                          onChange={(e) => setReviewDecision(e.target.value as any)}
                          className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                        >
                          <option value="APPROVE">APPROVE (Activate customer account)</option>
                          <option value="REJECT">REJECT (Decline application)</option>
                          <option value="REQUEST_ADDITIONAL_INFO">REQUEST_ADDITIONAL_INFO (Request resubmission)</option>
                        </select>
                      </div>
                    </div>

                    {reviewDecision === 'APPROVE' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">Approved Account Tier</label>
                        <select
                          value={approvedTier}
                          onChange={(e) => setApprovedTier(e.target.value as any)}
                          className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                        >
                          <option value="TIER_1_BASIC">TIER_1_BASIC ($1,000 daily limit)</option>
                          <option value="TIER_2_ENHANCED">TIER_2_ENHANCED ($10,000 daily limit, Wires enabled)</option>
                          <option value="TIER_3_FULL">TIER_3_FULL ($100,000+ daily limit, Merchant enabled)</option>
                        </select>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Compliance Review Notes</label>
                      <textarea
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        rows={2}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="pt-2">
                      <button
                        onClick={handleExecuteAdminReview}
                        disabled={loading}
                        className={`px-5 py-2.5 text-xs font-semibold text-white rounded-lg shadow-sm flex items-center gap-2 transition-colors ${
                          reviewerRole === 'INDIVIDUAL'
                            ? 'bg-rose-600 hover:bg-rose-500'
                            : 'bg-emerald-600 hover:bg-emerald-500'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Execute Decision as {reviewerRole}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 10: COMPLETION & SIMULATED ACCOUNT ACTIVATION READINESS */}
              {activeStepIndex === 9 && (
                <div className="space-y-5">
                  <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 text-xs flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-sm">Simulated Account Activation Readiness Achieved</strong>
                      <p className="mt-1 text-slate-300 leading-relaxed">
                        The onboarding workflow has completed all regulatory milestones. Customer identity has been vetted through simulated KYC checks, rule-based eligibility verified, and supervisory signoff recorded.
                      </p>
                    </div>
                  </div>

                  <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-3">
                    <div className="text-xs font-bold text-white uppercase tracking-wider">
                      Activation Readiness Checklist
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 flex items-center gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <div className="font-semibold text-white">Double-Entry Ledger Account</div>
                          <div className="text-[11px] text-slate-400">Ready to provision Liability Account in {preferencesForm.primaryCurrency}</div>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 flex items-center gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <div className="font-semibold text-white">Virtual Card Provisioning</div>
                          <div className="text-[11px] text-slate-400">Tokenized card issuance queue enabled</div>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 flex items-center gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <div className="font-semibold text-white">Payment Network Corridors</div>
                          <div className="text-[11px] text-slate-400">ACH, Fedwire, and simulated international clearing ready</div>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 flex items-center gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <div className="font-semibold text-white">Compliance Audit Trail</div>
                          <div className="text-[11px] text-slate-400">Status transition timestamps locked in immutable audit logs</div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Step Navigation Bar */}
              <div className="flex items-center justify-between pt-5 mt-6 border-t border-slate-800">
                <button
                  onClick={() => setActiveStepIndex(Math.max(0, activeStepIndex - 1))}
                  disabled={activeStepIndex === 0}
                  className="px-3.5 py-2 text-xs font-medium text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed hover:text-white bg-slate-800/80 rounded-lg border border-slate-700 flex items-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Previous Step
                </button>

                <div className="flex items-center gap-3">
                  <button
                    onClick={handleSaveDraft}
                    disabled={loading}
                    className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 rounded-lg border border-slate-700 flex items-center gap-1.5 transition-colors"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Draft
                  </button>

                  {activeStepIndex < stepDefinitions.length - 1 && (
                    <button
                      onClick={handleCompleteStepAndAdvance}
                      disabled={loading}
                      className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg shadow-sm flex items-center gap-1.5 transition-colors"
                    >
                      Complete & Continue
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: REGULATORY MARKETS MATRIX */}
      {subTab === 'markets' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800">
            <h3 className="text-base font-bold text-white mb-2 flex items-center gap-2">
              <Globe2 className="w-5 h-5 text-emerald-400" />
              Multi-Market Regulatory Configuration Matrix
            </h3>
            <p className="text-xs text-slate-400 mb-6">
              Novara Financial avoids one-size-fits-all assumptions by enforcing market-specific legal age thresholds, currency registries, and statutory compliance frameworks.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {marketRules.map((rule) => (
                <div key={rule.marketCode} className="p-5 bg-slate-950/70 rounded-xl border border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-base font-bold text-white">{rule.marketName}</div>
                      <div className="text-xs font-mono text-slate-400">{rule.marketCode} • {rule.supportedCurrencies.join(', ')}</div>
                    </div>
                    <span className={`px-2 py-0.5 text-[10px] font-bold rounded border ${
                      rule.status === 'ACTIVE'
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                        : 'bg-blue-500/20 text-blue-400 border-blue-500/30'
                    }`}>
                      {rule.status}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs border-t border-slate-800 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Statutory Age of Majority:</span>
                      <strong className="text-white font-mono">{rule.legalMinimumAge} years</strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Primary ID Format:</span>
                      <strong className="text-white font-mono">{rule.acceptableIdDocuments[0]?.label || 'Passport'}</strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Tax Identifier:</span>
                      <strong className="text-white font-mono">{rule.taxIdLabel}</strong>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs border-t border-slate-800 pt-3">
                    <div className="text-slate-400 font-medium">Regulatory Notice:</div>
                    <div className="text-[11px] text-slate-300 font-mono bg-slate-900 p-2 rounded border border-slate-800/80">
                      {rule.regulatoryNotice}
                    </div>
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="text-slate-400 font-medium">Acceptable Documents:</div>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {rule.acceptableIdDocuments.map((doc, idx) => (
                        <span key={idx} className="px-2 py-0.5 text-[10px] rounded bg-slate-800 text-slate-300">
                          {doc.label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AUDIT HISTORY & STATE TRANSITIONS */}
      {subTab === 'audit_history' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800">
            <h3 className="text-base font-bold text-white mb-2 flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-emerald-400" />
              Onboarding Status History & Immutable Audit Log
            </h3>
            <p className="text-xs text-slate-400 mb-6">
              Forensic timeline of all lifecycle transitions with state changes, triggering actor, and compliance review rationale.
            </p>

            {statusHistory.length > 0 ? (
              <div className="space-y-3">
                {statusHistory.map((hist, idx) => (
                  <div key={idx} className="p-4 bg-slate-950/60 rounded-xl border border-slate-800/80 flex items-start justify-between text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white">{hist.fromStatus || 'START'}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                        <span className="font-bold text-emerald-400">{hist.toStatus}</span>
                      </div>
                      <div className="text-slate-400 text-[11px]">
                        Changed by: <span className="font-mono text-slate-300">{hist.changedBy}</span>
                      </div>
                      {hist.reason && (
                        <div className="text-slate-300 text-[11px] bg-slate-900/80 p-2 rounded mt-1 border border-slate-800">
                          Rationale: {hist.reason}
                        </div>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {new Date(hist.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-slate-500 text-xs">
                No status transitions recorded yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: API INSPECTOR */}
      {subTab === 'api_inspector' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800">
            <h3 className="text-base font-bold text-white mb-2 flex items-center gap-2">
              <Eye className="w-5 h-5 text-emerald-400" />
              Live API Response Payload Inspector
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Real-time JSON payload received from <code>/api/v1/onboarding/*</code> endpoints.
            </p>
            <pre className="p-4 bg-slate-950 rounded-xl border border-slate-800 text-xs font-mono text-emerald-400 overflow-x-auto max-h-[500px]">
              {apiResponseJson}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
