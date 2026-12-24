import { EligibilityResult, IndividualProfileDraft, BusinessProfileDraft, AccountServicePreferences } from '@novara/shared';
import { getMarketConfig } from './market-registry.ts';

/**
 * Novara Financial — Rule-Based Customer Eligibility Engine
 *
 * Evaluates candidate profile attributes, market rules, legal age limits,
 * email verification, and simulated KYC review outcomes to determine
 * account tier readiness.
 */
export class EligibilityEngine {
  public static evaluate(params: {
    market: string;
    customerType: 'INDIVIDUAL' | 'BUSINESS';
    isEmailVerified: boolean;
    individualProfile?: IndividualProfileDraft | null;
    businessProfile?: BusinessProfileDraft | null;
    selectedServices?: AccountServicePreferences | null;
    kycReviewStatus?: string;
  }): EligibilityResult {
    const missingRequirements: string[] = [];
    const approvedServices: string[] = [];
    const restrictedServices: string[] = [];
    let riskScore = 10; // Baseline low risk

    const marketConfig = getMarketConfig(params.market);

    // Rule 1: Market Availability
    if (marketConfig.status !== 'ACTIVE') {
      missingRequirements.push(
        `Market '${marketConfig.marketName}' is currently in preview/waitlist. Full account issuance is not yet open in this region.`,
      );
      riskScore += 20;
    }

    // Rule 2: Customer Type Support
    if (params.customerType === 'BUSINESS') {
      missingRequirements.push(
        'Business accounts are currently structured for future implementation. Only Individual retail accounts are currently provisioned.',
      );
      riskScore += 15;
    }

    // Rule 3: Email Verification Requirement
    if (!params.isEmailVerified) {
      missingRequirements.push('Customer email address has not yet been verified.');
      riskScore += 25;
    }

    // Rule 4: Profile Completeness
    if (params.customerType === 'INDIVIDUAL') {
      const p = params.individualProfile;
      if (!p) {
        missingRequirements.push('Individual identity profile information is missing.');
        riskScore += 30;
      } else {
        if (!p.firstName || !p.lastName) missingRequirements.push('Legal first and last name are required.');
        if (!p.dateOfBirth) {
          missingRequirements.push('Date of birth is required.');
        } else {
          // Rule 5: Age Verification
          const birthDate = new Date(p.dateOfBirth);
          const ageDiffMs = Date.now() - birthDate.getTime();
          const ageDate = new Date(ageDiffMs);
          const calculatedAge = Math.abs(ageDate.getUTCFullYear() - 1970);

          if (isNaN(calculatedAge) || calculatedAge < marketConfig.legalMinimumAge) {
            missingRequirements.push(
              `Customer age (${calculatedAge || 'Invalid'}) does not meet legal minimum of ${marketConfig.legalMinimumAge} years for ${marketConfig.marketName}.`,
            );
            riskScore += 40;
          }
        }
        if (!p.addressLine1 || !p.city || !p.stateOrProvince || !p.postalCode) {
          missingRequirements.push('Complete physical residential address is required.');
        }
        if (!p.phoneNumber) {
          missingRequirements.push('Contact telephone number is required.');
        }
      }
    } else if (params.customerType === 'BUSINESS') {
      const b = params.businessProfile;
      if (!b) {
        missingRequirements.push('Corporate business profile information is missing.');
      } else {
        if (!b.legalBusinessName || !b.registrationNumber) {
          missingRequirements.push('Business legal name and government registration number are required.');
        }
        if (!b.authorizedRepresentativeName || !b.authorizedRepresentativeEmail) {
          missingRequirements.push('Authorized business representative information is required.');
        }
      }
    }

    // Rule 6: KYC Document Review Status
    const kycStatus = params.kycReviewStatus || 'NOT_STARTED';
    if (kycStatus !== 'APPROVED') {
      missingRequirements.push(
        `Simulated KYC identity verification is currently '${kycStatus}'. Approval is required for tier activation.`,
      );
      riskScore += 20;
    }

    // Rule 7: Account Service Preferences Evaluation
    if (params.selectedServices) {
      for (const service of marketConfig.availableServices) {
        approvedServices.push(service);
      }
    } else {
      approvedServices.push('PERSONAL_WALLET_USD');
    }

    // Restricted services (e.g. Credit / Margin Trading are prohibited in this stage)
    restrictedServices.push('UNSECURED_CREDIT_FACILITY');
    restrictedServices.push('MARGIN_TRADING');

    const isEligible = missingRequirements.length === 0;
    const assessmentTier = isEligible ? 'TIER_1_BASIC' : 'TIER_0_UNVERIFIED';

    return {
      isEligible,
      assessmentTier,
      approvedServices: isEligible ? approvedServices : [],
      restrictedServices,
      missingRequirements,
      riskScore: Math.min(100, riskScore),
      notes: isEligible
        ? 'Customer satisfies all simulated Stage 1 onboarding criteria.'
        : `Outstanding requirements: ${missingRequirements.length} item(s) pending.`,
      disclaimer:
        'NOTICE: This simulated eligibility assessment is generated strictly for development and testing demonstration. Novara Financial does not provide live banking services or make legal credit determinations in this environment.',
    };
  }
}
