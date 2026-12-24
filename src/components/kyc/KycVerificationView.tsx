/**
 * Novara Financial — Customer KYC & Identity Verification Workspace
 * Guides customers through identity submission, shows live review status,
 * preserves their selected signup currency, and displays the account issued
 * automatically after compliance approval.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileCheck2,
  ArrowRight,
  RefreshCw,
  Loader2,
  Wallet,
  Upload,
  Camera,
  Trash2,
} from 'lucide-react';
import { KycFilePreview, KycUploadedFileMeta } from './KycDocumentPreviews.tsx';
import {
  OnboardingApplicationDetails,
  CustomerAccountWithBalance,
  PLATFORM_CURRENCIES,
  PlatformCurrencyCode,
} from '@novara/shared';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { emitSyncEvent, subscribeSyncEvents } from '../../utils/liveSync.ts';
import {
  POPULAR_CURRENCY_LIST,
  OTHER_CURRENCY_LIST,
  CURRENCY_MAP,
  getDefaultCurrencyForMarket,
} from '../../lib/currencies.ts';
import { NavigationDestination } from '../layout/Sidebar.tsx';

interface KycVerificationViewProps {
  onNavigate: (dest: NavigationDestination) => void;
}

type DocType = 'PASSPORT' | 'DRIVERS_LICENSE' | 'NATIONAL_ID';

const STATUS_META: Record<
  string,
  { label: string; description: string; colorClass: string }
> = {
  DRAFT: {
    label: 'Not submitted',
    description: 'Complete your identity details below to submit for verification.',
    colorClass: 'text-slate-600',
  },
  IN_PROGRESS: {
    label: 'In progress',
    description: 'Finish any remaining details and submit your application for review.',
    colorClass: 'text-amber-700',
  },
  ADDITIONAL_INFORMATION_REQUIRED: {
    label: 'Action required',
    description: 'Compliance asked for updated information before approving your account.',
    colorClass: 'text-amber-700',
  },
  SUBMITTED: {
    label: 'Submitted',
    description: 'Your verification dossier is queued for compliance review.',
    colorClass: 'text-blue-700',
  },
  UNDER_REVIEW: {
    label: 'Under review',
    description: 'Our compliance team is reviewing your identity details.',
    colorClass: 'text-blue-700',
  },
  APPROVED: {
    label: 'Verified',
    description: 'Your identity is approved and your selected currency account is active.',
    colorClass: 'text-emerald-800',
  },
  REJECTED: {
    label: 'Not approved',
    description: 'Your previous verification could not be approved. You may start a new submission.',
    colorClass: 'text-rose-700',
  },
};

function resolveCurrency(
  app: OnboardingApplicationDetails | null,
  fallbackMarket: string,
  userPreferred?: string,
): PlatformCurrencyCode {
  const fromApp = app?.selectedServices?.primaryCurrency;
  if (
    typeof fromApp === 'string' &&
    (PLATFORM_CURRENCIES as readonly string[]).includes(fromApp.toUpperCase())
  ) {
    return fromApp.toUpperCase() as PlatformCurrencyCode;
  }
  if (
    typeof userPreferred === 'string' &&
    (PLATFORM_CURRENCIES as readonly string[]).includes(userPreferred.toUpperCase())
  ) {
    return userPreferred.toUpperCase() as PlatformCurrencyCode;
  }
  return getDefaultCurrencyForMarket(fallbackMarket);
}

export const KycVerificationView: React.FC<KycVerificationViewProps> = ({ onNavigate }) => {
  const { user, apiClient, refreshUserProfile } = useCustomerAuth();

  const [application, setApplication] = useState<OnboardingApplicationDetails | null>(null);
  const [accounts, setAccounts] = useState<CustomerAccountWithBalance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Personal profile state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateOrProvince, setStateOrProvince] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [taxIdentifierMasked, setTaxIdentifierMasked] = useState('');

  // Currency preference (prefilled from signup choice)
  const [selectedCurrency, setSelectedCurrency] = useState<PlatformCurrencyCode>(
    resolveCurrency(null, user?.market || 'US', user?.preferredCurrency),
  );

  // Document verification state
  const [documentType, setDocumentType] = useState<DocType>('PASSPORT');
  const [documentNumber, setDocumentNumber] = useState('');
  const [issuingCountry, setIssuingCountry] = useState(user?.market || 'US');

  // Uploaded KYC files state
  const [identityDocFile, setIdentityDocFile] = useState<KycUploadedFileMeta | null>(null);
  const [passportPhotoFile, setPassportPhotoFile] = useState<KycUploadedFileMeta | null>(null);
  const [uploadingKind, setUploadingKind] = useState<'identity-document' | 'passport-photo' | null>(null);
  const [fileErrors, setFileErrors] = useState<{
    'identity-document'?: string | null;
    'passport-photo'?: string | null;
  }>({});

  const hydrateForm = useCallback(
    (app: OnboardingApplicationDetails) => {
      const profile = (app.profileDraft || {}) as Record<string, any>;
      if (profile.firstName) setFirstName(String(profile.firstName));
      if (profile.lastName) setLastName(String(profile.lastName));
      if (profile.dateOfBirth) setDateOfBirth(String(profile.dateOfBirth));
      if (profile.phoneNumber) setPhoneNumber(String(profile.phoneNumber));
      if (profile.addressLine1) setAddressLine1(String(profile.addressLine1));
      if (profile.city) setCity(String(profile.city));
      if (profile.stateOrProvince) setStateOrProvince(String(profile.stateOrProvince));
      if (profile.postalCode) setPostalCode(String(profile.postalCode));
      if (profile.taxIdentifierMasked) setTaxIdentifierMasked(String(profile.taxIdentifierMasked));

      setSelectedCurrency(resolveCurrency(app, app.market, user?.preferredCurrency));
      if (app.market) setIssuingCountry(app.market);

      const latestDoc = app.simulatedDocuments?.[app.simulatedDocuments.length - 1];
      if (latestDoc) {
        if (
          latestDoc.documentType === 'PASSPORT' ||
          latestDoc.documentType === 'DRIVERS_LICENSE' ||
          latestDoc.documentType === 'NATIONAL_ID'
        ) {
          setDocumentType(latestDoc.documentType);
        }
        if (latestDoc.documentNumberMasked) {
          setDocumentNumber(latestDoc.documentNumberMasked);
        }
        if (latestDoc.issuingCountry) {
          setIssuingCountry(latestDoc.issuingCountry);
        }
      }

      const kycFiles = (profile.kycFiles || {}) as Record<string, KycUploadedFileMeta | undefined>;
      setIdentityDocFile(kycFiles['identity-document'] || null);
      setPassportPhotoFile(kycFiles['passport-photo'] || null);
    },
    [user?.preferredCurrency],
  );

  const loadData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setIsLoading(true);
      setLoadError(null);
      try {
        const [appRes, accRes] = await Promise.allSettled([
          apiClient.getMyOnboardingApplication(),
          apiClient.getAccounts(),
        ]);

        if (appRes.status === 'fulfilled' && appRes.value?.data) {
          setApplication(appRes.value.data);
          hydrateForm(appRes.value.data);
        } else {
          setLoadError('Unable to load your verification status right now.');
        }

        if (accRes.status === 'fulfilled' && accRes.value?.data) {
          setAccounts(accRes.value.data);
        }
      } catch {
        setLoadError('Unable to load your verification status right now.');
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [apiClient, user, hydrateForm],
  );

  useEffect(() => {
    void loadData();
    const unsubscribe = subscribeSyncEvents((evt) => {
      if (!evt.targetCustomerId || !user?.id || evt.targetCustomerId === user.id) {
        void loadData(true);
        void refreshUserProfile();
      }
    });
    return () => {
      unsubscribe();
    };
  }, [loadData, user?.id, refreshUserProfile]);

  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!application) return;

    setSubmitError(null);
    setSubmitSuccess(null);

    if (!firstName.trim() || !lastName.trim()) {
      setSubmitError('Please enter your legal first and last name.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth.trim())) {
      setSubmitError('Please enter your date of birth in YYYY-MM-DD format.');
      return;
    }
    if (addressLine1.trim().length < 3 || !city.trim() || !stateOrProvince.trim() || !postalCode.trim()) {
      setSubmitError('Please complete your full residential address.');
      return;
    }
    if (phoneNumber.trim().length < 7) {
      setSubmitError('Please provide a valid phone number.');
      return;
    }
    if (documentNumber.trim().length < 4) {
      setSubmitError('Please enter a masked document reference (at least 4 characters).');
      return;
    }
    if (!identityDocFile) {
      setSubmitError('Please upload your identity document (JPG, PNG, WebP, or PDF) before submitting.');
      return;
    }
    if (!passportPhotoFile) {
      setSubmitError('Please upload a passport-size photo (JPG, PNG, or WebP) before submitting.');
      return;
    }

    setIsSubmitting(true);
    try {
      const marketCode = (
        application.market === 'BR' || application.market === 'CM' ? application.market : 'US'
      ) as 'US' | 'BR' | 'CM';

      // 1. Save profile details and selected signup/account currency
      await apiClient.updateOnboardingDraft(application.id, {
        market: marketCode,
        individualProfile: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          dateOfBirth: dateOfBirth.trim(),
          nationality: issuingCountry.trim().toUpperCase().slice(0, 3) || marketCode,
          countryOfResidence: marketCode,
          addressLine1: addressLine1.trim(),
          city: city.trim(),
          stateOrProvince: stateOrProvince.trim(),
          postalCode: postalCode.trim(),
          phoneNumber: phoneNumber.trim(),
          ...(taxIdentifierMasked.trim()
            ? { taxIdentifierMasked: taxIdentifierMasked.trim() }
            : {}),
        },
        selectedServices: {
          primaryCurrency: selectedCurrency,
          accountType: 'WALLET',
          enableRemittances: true,
          enableVirtualCard: false,
          enableMultiCurrencyHoldings: true,
        },
      });

      // 2. Record identity document check
      await apiClient.processSimulatedVerification(application.id, {
        documentType,
        documentNumberMasked: documentNumber.trim(),
        issuingCountry: issuingCountry.trim().toUpperCase().slice(0, 3) || marketCode,
        simulateOutcome: 'APPROVE',
      });

      // 3. Run eligibility assessment (non-blocking)
      try {
        await apiClient.getOnboardingEligibility(application.id);
      } catch {
        // Proceed with submission even if advisory assessment is unavailable
      }

      // 4. Submit dossier for compliance review
      const submitRes = await apiClient.submitOnboardingApplication(application.id);
      if (submitRes.data) {
        setApplication(submitRes.data);
        setSubmitSuccess(
          `Your verification has been submitted. Once approved, your ${selectedCurrency} account will open automatically.`,
        );
        emitSyncEvent({
          type: 'COMPLIANCE_UPDATED',
          targetCustomerId: user?.id,
          summary: `New KYC submission awaiting review (${selectedCurrency}).`,
        });
      }
    } catch (err: any) {
      setSubmitError(
        err?.message || 'Unable to submit your verification details. Please check your entries and try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartNewApplication = async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);
    try {
      const marketCode = (
        user?.market === 'BR' || user?.market === 'CM' ? user.market : 'US'
      ) as 'US' | 'BR' | 'CM';
      const created = await apiClient.createOnboardingApplication({
        customerType: user?.role === 'BUSINESS' ? 'BUSINESS' : 'INDIVIDUAL',
        market: marketCode,
      });
      if (created.data) {
        setApplication(created.data);
        hydrateForm(created.data);
      }
    } catch (err: any) {
      setSubmitError(err?.message || 'Unable to start a new verification application.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileSelect = async (
    kind: 'identity-document' | 'passport-photo',
    file: File | undefined,
  ) => {
    if (!file || !application) return;
    setFileErrors((prev) => ({ ...prev, [kind]: null }));
    setSubmitError(null);

    const allowedTypes =
      kind === 'passport-photo'
        ? ['image/jpeg', 'image/png', 'image/webp']
        : ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

    if (!allowedTypes.includes(file.type)) {
      setFileErrors((prev) => ({
        ...prev,
        [kind]:
          kind === 'passport-photo'
            ? 'Please upload a JPG, PNG, or WebP photo.'
            : 'Please upload a JPG, PNG, WebP image, or PDF document.',
      }));
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setFileErrors((prev) => ({
        ...prev,
        [kind]: 'File must be 5 MB or smaller.',
      }));
      return;
    }

    setUploadingKind(kind);
    try {
      const res = await apiClient.uploadKycFile(application.id, kind, file);
      if (res.success && res.data) {
        if (kind === 'identity-document') {
          setIdentityDocFile(res.data);
        } else {
          setPassportPhotoFile(res.data);
        }
      }
    } catch (err: any) {
      setFileErrors((prev) => ({
        ...prev,
        [kind]: err?.message || 'Upload failed. Please try another file.',
      }));
    } finally {
      setUploadingKind(null);
    }
  };

  const handleRemoveFile = async (kind: 'identity-document' | 'passport-photo') => {
    if (!application) return;
    setUploadingKind(kind);
    setFileErrors((prev) => ({ ...prev, [kind]: null }));
    try {
      await apiClient.deleteKycFile(application.id, kind);
      if (kind === 'identity-document') {
        setIdentityDocFile(null);
      } else {
        setPassportPhotoFile(null);
      }
    } catch (err: any) {
      setFileErrors((prev) => ({
        ...prev,
        [kind]: err?.message || 'Unable to remove file right now.',
      }));
    } finally {
      setUploadingKind(null);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/90 p-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-800" />
        <span>Loading identity verification status…</span>
      </div>
    );
  }

  if (loadError && !application) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/90 p-10 text-center space-y-3">
        <AlertCircle className="w-6 h-6 text-rose-600 mx-auto" />
        <p className="text-sm text-slate-800 font-medium">{loadError}</p>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Try again</span>
        </button>
      </div>
    );
  }

  const status = application?.status || 'DRAFT';
  const statusInfo = STATUS_META[status] || STATUS_META.DRAFT;
  const activeCurrency = resolveCurrency(
    application,
    user?.market || 'US',
    user?.preferredCurrency,
  );
  const currencyInfo = CURRENCY_MAP[activeCurrency];
  const isEditable =
    status === 'DRAFT' || status === 'IN_PROGRESS' || status === 'ADDITIONAL_INFORMATION_REQUIRED';
  const isPending = status === 'SUBMITTED' || status === 'UNDER_REVIEW';
  const isApproved = status === 'APPROVED';
  const isRejected = status === 'REJECTED';

  const primaryAccount =
    accounts.find((a) => a.currency === activeCurrency && a.status !== 'CLOSED') ||
    accounts[0] ||
    null;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500">
            <span>Compliance & Onboarding</span>
            <span className="mx-2 text-slate-300" aria-hidden="true">
              ·
            </span>
            <span>{application?.market || user?.market || 'US'} market</span>
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-slate-950 tracking-tight mt-0.5">
            Identity Verification (KYC)
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Verify your identity once. Your {activeCurrency} account opens automatically upon approval.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-medium transition-colors self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh status</span>
        </button>
      </div>

      {/* Status Summary Strip — unboxed hairline metadata */}
      <section className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
          <div className="p-5">
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
              Verification status
            </p>
            <p className={`text-lg font-semibold mt-1.5 ${statusInfo.colorClass}`}>
              {statusInfo.label}
            </p>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">{statusInfo.description}</p>
          </div>

          <div className="p-5">
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
              Account currency
            </p>
            <p className="text-lg font-semibold font-mono text-slate-950 mt-1.5 tabular-nums">
              {activeCurrency}{' '}
              <span className="font-sans text-sm font-normal text-slate-500">
                {currencyInfo ? `· ${currencyInfo.name}` : ''}
              </span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Selected for automatic opening after approval.
            </p>
          </div>

          <div className="p-5">
            <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
              Verification tier
            </p>
            <p className="text-lg font-semibold text-slate-950 mt-1.5">
              {(application?.targetTier || 'TIER_1_BASIC').replace(/_/g, ' ')}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {application?.submittedAt
                ? `Submitted ${new Date(application.submittedAt).toLocaleDateString()}`
                : 'Awaiting submission'}
            </p>
          </div>
        </div>
      </section>

      {submitError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{submitError}</span>
        </div>
      )}

      {submitSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>{submitSuccess}</span>
        </div>
      )}

      {/* Additional info requested callout */}
      {status === 'ADDITIONAL_INFORMATION_REQUIRED' && application?.reviewNotes && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Reviewer note</p>
            <p className="mt-0.5 leading-relaxed">{application.reviewNotes}</p>
          </div>
        </div>
      )}

      {/* APPROVED View */}
      {isApproved && (
        <section className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-xl font-medium text-slate-950">
                Verification approved
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {application?.reviewedAt
                  ? `Approved on ${new Date(application.reviewedAt).toLocaleDateString()}. `
                  : ''}
                Your account is active and ready for multi-currency balances and transfers.
              </p>
            </div>
          </div>

          {primaryAccount && (
            <div className="pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Wallet className="w-4 h-4 text-emerald-800 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Automatically issued account</p>
                  <p className="text-sm font-semibold text-slate-950 font-mono tabular-nums mt-0.5">
                    {primaryAccount.currency} · {primaryAccount.accountNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('accounts')}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
              >
                <span>Open Accounts</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!primaryAccount && (
            <div className="pt-5 border-t border-slate-100 flex items-center justify-between gap-4">
              <p className="text-xs text-slate-600">
                Your verification is complete. Visit Accounts to view or open your currency wallets.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('accounts')}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold cursor-pointer shrink-0"
              >
                <span>Go to Accounts</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* PENDING REVIEW View */}
      {isPending && (
        <section className="bg-white rounded-2xl border border-slate-200/90 p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-xl font-medium text-slate-950">
                Verification in review
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Our compliance team is reviewing your submitted documents. As soon as your dossier is
                approved, your <span className="font-mono font-semibold text-slate-900">{activeCurrency}</span>{' '}
                account will be issued automatically and you will receive a notification.
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-slate-100 text-xs">
            <div>
              <dt className="text-slate-400">Applicant</dt>
              <dd className="text-slate-900 font-medium mt-0.5">
                {firstName || lastName ? `${firstName} ${lastName}`.trim() : user?.email}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Selected currency</dt>
              <dd className="text-slate-900 font-mono font-semibold mt-0.5">{activeCurrency}</dd>
            </div>
            <div>
              <dt className="text-slate-400">Document on file</dt>
              <dd className="text-slate-900 font-medium mt-0.5">
                {application?.simulatedDocuments?.length
                  ? `${application.simulatedDocuments[application.simulatedDocuments.length - 1].documentType.replace(/_/g, ' ')} (${application.simulatedDocuments[application.simulatedDocuments.length - 1].documentNumberMasked})`
                  : 'Submitted'}
              </dd>
            </div>
          </dl>

          {application && (identityDocFile || passportPhotoFile) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
              {identityDocFile && (
                <KycFilePreview applicationId={application.id} file={identityDocFile} compact />
              )}
              {passportPhotoFile && (
                <KycFilePreview applicationId={application.id} file={passportPhotoFile} compact />
              )}
            </div>
          )}
        </section>
      )}

      {/* REJECTED View */}
      {isRejected && (
        <section className="bg-white rounded-2xl border border-rose-200 p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-display text-xl font-medium text-slate-950">
                Verification was not approved
              </h3>
              <p className="text-sm text-slate-600">
                {application?.rejectionReason ||
                  'Please review your identity information and submit a fresh verification request.'}
              </p>
            </div>
          </div>
          <div className="pt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleStartNewApplication()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Start new verification</span>
            </button>
          </div>
        </section>
      )}

      {/* EDITABLE KYC FORM */}
      {isEditable && (
        <form
          onSubmit={handleSubmitKyc}
          className="bg-white rounded-2xl border border-slate-200/90 divide-y divide-slate-100 overflow-hidden"
        >
          {/* Section 1: Personal Details */}
          <div className="p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-950">1. Personal identity details</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter your legal details exactly as they appear on your government-issued ID.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="kyc-first-name" className="text-xs font-semibold text-slate-700 block">
                  Legal first name
                </label>
                <input
                  id="kyc-first-name"
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Ada"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="kyc-last-name" className="text-xs font-semibold text-slate-700 block">
                  Legal last name
                </label>
                <input
                  id="kyc-last-name"
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Lovelace"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="kyc-dob" className="text-xs font-semibold text-slate-700 block">
                  Date of birth
                </label>
                <input
                  id="kyc-dob"
                  type="date"
                  required
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="kyc-phone" className="text-xs font-semibold text-slate-700 block">
                  Phone number
                </label>
                <input
                  id="kyc-phone"
                  type="tel"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+1 415 555 0199"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="kyc-address" className="text-xs font-semibold text-slate-700 block">
                  Street address
                </label>
                <input
                  id="kyc-address"
                  type="text"
                  required
                  value={addressLine1}
                  onChange={(e) => setAddressLine1(e.target.value)}
                  placeholder="100 Market Street"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="kyc-city" className="text-xs font-semibold text-slate-700 block">
                  City
                </label>
                <input
                  id="kyc-city"
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="São Paulo"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="kyc-state" className="text-xs font-semibold text-slate-700 block">
                    State / Province
                  </label>
                  <input
                    id="kyc-state"
                    type="text"
                    required
                    value={stateOrProvince}
                    onChange={(e) => setStateOrProvince(e.target.value)}
                    placeholder="SP"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="kyc-postal" className="text-xs font-semibold text-slate-700 block">
                    Postal code
                  </label>
                  <input
                    id="kyc-postal"
                    type="text"
                    required
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="01310-100"
                    className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                  />
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="kyc-tax" className="text-xs font-semibold text-slate-700 block">
                  Tax ID reference (optional, masked)
                </label>
                <input
                  id="kyc-tax"
                  type="text"
                  value={taxIdentifierMasked}
                  onChange={(e) => setTaxIdentifierMasked(e.target.value)}
                  placeholder="•••-••-1234"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Account Currency */}
          <div className="p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-950">2. Account currency</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Prefilled from your signup choice. We automatically open this account once your KYC is approved.
              </p>
            </div>

            <div className="max-w-md space-y-1.5">
              <label htmlFor="kyc-currency" className="text-xs font-semibold text-slate-700 block">
                Primary account currency
              </label>
              <select
                id="kyc-currency"
                value={selectedCurrency}
                onChange={(e) => setSelectedCurrency(e.target.value as PlatformCurrencyCode)}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
              >
                <optgroup label="Popular currencies">
                  {POPULAR_CURRENCY_LIST.map((curr) => (
                    <option key={curr.code} value={curr.code}>
                      {curr.code} — {curr.name} ({curr.symbol})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="All other currencies (A–Z)">
                  {OTHER_CURRENCY_LIST.map((curr) => (
                    <option key={curr.code} value={curr.code}>
                      {curr.code} — {curr.name} ({curr.symbol})
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
          </div>

          {/* Section 3: Identity Document */}
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-2.5">
              <FileCheck2 className="w-4 h-4 text-emerald-800 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-950">3. Identity document</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Provide a masked reference for your valid government-issued identity document.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="kyc-doc-type" className="text-xs font-semibold text-slate-700 block">
                  Document type
                </label>
                <select
                  id="kyc-doc-type"
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as DocType)}
                  className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                >
                  <option value="PASSPORT">Passport</option>
                  <option value="NATIONAL_ID">National ID</option>
                  <option value="DRIVERS_LICENSE">Driver’s License</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="kyc-doc-ref" className="text-xs font-semibold text-slate-700 block">
                  Masked document number
                </label>
                <input
                  id="kyc-doc-ref"
                  type="text"
                  required
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                  placeholder="•••• 4821"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-mono text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="kyc-doc-country" className="text-xs font-semibold text-slate-700 block">
                  Issuing country
                </label>
                <input
                  id="kyc-doc-country"
                  type="text"
                  required
                  maxLength={3}
                  value={issuingCountry}
                  onChange={(e) => setIssuingCountry(e.target.value.toUpperCase())}
                  placeholder="US"
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-mono uppercase text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-800/20 focus:border-emerald-800"
                />
              </div>
            </div>

            {/* Identity Document File Upload */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="kyc-id-upload" className="text-xs font-semibold text-slate-700">
                  Upload identity document <span className="text-rose-600">*</span>
                </label>
                <span className="text-[11px] text-slate-400">JPG, PNG, WebP, or PDF · Max 5 MB</span>
              </div>

              {application && identityDocFile ? (
                <div className="space-y-2 max-w-md">
                  <KycFilePreview applicationId={application.id} file={identityDocFile} />
                  <div className="flex items-center gap-3 text-xs">
                    <label
                      htmlFor="kyc-id-upload"
                      className="inline-flex items-center gap-1.5 text-emerald-900 hover:underline font-medium cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Replace file</span>
                    </label>
                    <button
                      type="button"
                      disabled={uploadingKind === 'identity-document'}
                      onClick={() => void handleRemoveFile('identity-document')}
                      className="inline-flex items-center gap-1 text-rose-700 hover:underline font-medium cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <label
                  htmlFor="kyc-id-upload"
                  className="flex flex-col items-center justify-center gap-2 px-6 py-8 border border-dashed border-slate-300 hover:border-emerald-700 bg-slate-50/70 hover:bg-emerald-50/30 rounded-xl transition-colors cursor-pointer text-center"
                >
                  {uploadingKind === 'identity-document' ? (
                    <Loader2 className="w-5 h-5 animate-spin text-emerald-800" />
                  ) : (
                    <Upload className="w-5 h-5 text-emerald-800" />
                  )}
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-slate-900">
                      {uploadingKind === 'identity-document'
                        ? 'Uploading document…'
                        : 'Click to upload your ID document'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Ensure all four corners and text are sharp and readable.
                    </p>
                  </div>
                </label>
              )}

              <input
                id="kyc-id-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                disabled={uploadingKind === 'identity-document'}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleFileSelect('identity-document', file);
                }}
                className="sr-only"
              />

              {fileErrors['identity-document'] && (
                <p className="text-xs text-rose-700 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fileErrors['identity-document']}</span>
                </p>
              )}
            </div>
          </div>

          {/* Section 4: Passport-Size Photo */}
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-2.5">
              <Camera className="w-4 h-4 text-emerald-800 mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-950">4. Passport-size photo</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload a recent front-facing portrait photo with a plain light background and your head and shoulders clearly visible.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 max-w-md">
                <label htmlFor="kyc-photo-upload" className="text-xs font-semibold text-slate-700">
                  Portrait photo <span className="text-rose-600">*</span>
                </label>
                <span className="text-[11px] text-slate-400">JPG, PNG, or WebP · Max 5 MB</span>
              </div>

              {application && passportPhotoFile ? (
                <div className="space-y-2 max-w-xs">
                  <KycFilePreview applicationId={application.id} file={passportPhotoFile} />
                  <div className="flex items-center gap-3 text-xs">
                    <label
                      htmlFor="kyc-photo-upload"
                      className="inline-flex items-center gap-1.5 text-emerald-900 hover:underline font-medium cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Replace photo</span>
                    </label>
                    <button
                      type="button"
                      disabled={uploadingKind === 'passport-photo'}
                      onClick={() => void handleRemoveFile('passport-photo')}
                      className="inline-flex items-center gap-1 text-rose-700 hover:underline font-medium cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <label
                  htmlFor="kyc-photo-upload"
                  className="max-w-md flex items-center gap-4 px-5 py-6 border border-dashed border-slate-300 hover:border-emerald-700 bg-slate-50/70 hover:bg-emerald-50/30 rounded-xl transition-colors cursor-pointer"
                >
                  <div className="w-16 h-20 rounded-lg border border-slate-200 bg-white flex items-center justify-center shrink-0 text-slate-400">
                    {uploadingKind === 'passport-photo' ? (
                      <Loader2 className="w-5 h-5 animate-spin text-emerald-800" />
                    ) : (
                      <Camera className="w-6 h-6 text-emerald-800" />
                    )}
                  </div>
                  <div className="space-y-1 text-left">
                    <p className="text-xs font-semibold text-slate-900">
                      {uploadingKind === 'passport-photo'
                        ? 'Uploading passport photo…'
                        : 'Click to upload passport-size photo'}
                    </p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      No sunglasses, hats, or heavy filters. Straight-on lighting works best.
                    </p>
                  </div>
                </label>
              )}

              <input
                id="kyc-photo-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingKind === 'passport-photo'}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void handleFileSelect('passport-photo', file);
                }}
                className="sr-only"
              />

              {fileErrors['passport-photo'] && (
                <p className="text-xs text-rose-700 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fileErrors['passport-photo']}</span>
                </p>
              )}
            </div>
          </div>

          {/* Footer Submit */}
          <div className="px-6 py-4 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Upon compliance approval, your <span className="font-mono font-semibold text-slate-800">{selectedCurrency}</span>{' '}
              wallet account is provisioned automatically.
            </p>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-900 hover:bg-emerald-950 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 shrink-0"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isSubmitting ? 'Submitting…' : 'Submit for KYC review'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
