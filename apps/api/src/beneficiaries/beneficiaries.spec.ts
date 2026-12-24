/**
 * Novara Financial — Beneficiary Management Specification
 * Stage 2, Prompt 11
 */

import { describe, it, expect, beforeEach } from 'bun:test';
import {
  beneficiariesService,
  DuplicateBeneficiaryError,
  BeneficiaryNotFoundError,
} from './beneficiaries.service.ts';
import { ledgerStore } from '@novara/database';

describe('Novara Financial — Beneficiary Management (Prompt 11)', () => {
  const customerA = 'usr-test-customer-a';
  const customerB = 'usr-test-customer-b';

  beforeEach(() => {
    beneficiariesService.clearForTesting();
  });

  describe('1. Customer CRUD & Ownership Isolation', () => {
    it('creates a beneficiary with valid details and assigns ownership', async () => {
      const ben = await beneficiariesService.create(customerA, {
        beneficiaryName: 'Jane Doe Operations',
        beneficiaryType: 'INDIVIDUAL',
        accountIdentifier: 'SIM-NOVARA-1010-USD-112233',
        currency: 'USD',
        countryCode: 'US',
        routingType: 'LOCAL',
        description: 'Vendor payment',
      });

      expect(ben.id).toBeDefined();
      expect(ben.userId).toBe(customerA);
      expect(ben.beneficiaryName).toBe('Jane Doe Operations');
      expect(ben.status).toBe('ACTIVE');
      expect(ben.currency).toBe('USD');

      // Verify audit log
      const logs = ledgerStore.getAuditLogs({ resource: 'BENEFICIARY', targetId: ben.id });
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0].action).toBe('BENEFICIARY_CREATED');
    });

    it('prevents Customer B from viewing Customer A beneficiaries', async () => {
      const benA = await beneficiariesService.create(customerA, {
        beneficiaryName: 'Vendor US',
        beneficiaryType: 'INDIVIDUAL',
        routingType: 'LOCAL',
        accountIdentifier: 'SIM-NOVARA-1010-USD-445566',
        currency: 'USD',
        countryCode: 'US',
      });

      // Customer A can view
      const fetchedA = await beneficiariesService.getById(customerA, benA.id);
      expect(fetchedA).not.toBeNull();
      expect(fetchedA?.id).toBe(benA.id);

      // Customer B cannot view
      const fetchedB = await beneficiariesService.getById(customerB, benA.id);
      expect(fetchedB).toBeNull();

      // Customer B listing does not include Customer A's beneficiary
      const listB = await beneficiariesService.listByUser(customerB);
      expect(listB.find((b) => b.id === benA.id)).toBeUndefined();
    });

    it('prevents Customer B from updating or deleting Customer A beneficiary', async () => {
      const benA = await beneficiariesService.create(customerA, {
        beneficiaryName: 'Vendor US',
        beneficiaryType: 'INDIVIDUAL',
        routingType: 'LOCAL',
        accountIdentifier: 'SIM-NOVARA-1010-USD-778899',
        currency: 'USD',
        countryCode: 'US',
      });

      expect(
        beneficiariesService.update(customerB, benA.id, { beneficiaryName: 'Malicious Rename' }),
      ).rejects.toThrow(BeneficiaryNotFoundError);

      expect(beneficiariesService.delete(customerB, benA.id)).rejects.toThrow(
        BeneficiaryNotFoundError,
      );
    });

    it('supports updating beneficiary details by owner', async () => {
      const ben = await beneficiariesService.create(customerA, {
        beneficiaryName: 'Old Supplier Name',
        beneficiaryType: 'INDIVIDUAL',
        routingType: 'LOCAL',
        accountIdentifier: 'SIM-NOVARA-1010-USD-990011',
        currency: 'USD',
        countryCode: 'US',
      });

      const updated = await beneficiariesService.update(customerA, ben.id, {
        beneficiaryName: 'New Supplier Name',
        description: 'Updated contract term',
      });

      expect(updated.beneficiaryName).toBe('New Supplier Name');
      expect(updated.description).toBe('Updated contract term');
    });

    it('soft deletes beneficiary by setting status to INACTIVE', async () => {
      const ben = await beneficiariesService.create(customerA, {
        beneficiaryName: 'Decommissioned Recipient',
        beneficiaryType: 'INDIVIDUAL',
        routingType: 'LOCAL',
        accountIdentifier: 'SIM-NOVARA-1010-USD-334455',
        currency: 'USD',
        countryCode: 'US',
      });

      await beneficiariesService.delete(customerA, ben.id);

      const fetched = await beneficiariesService.getById(customerA, ben.id);
      expect(fetched?.status).toBe('INACTIVE');
    });
  });

  describe('2. Duplicate Prevention', () => {
    it('rejects adding duplicate beneficiary with same account identifier and currency for same user', async () => {
      await beneficiariesService.create(customerA, {
        beneficiaryName: 'Initial Entry',
        beneficiaryType: 'INDIVIDUAL',
        routingType: 'LOCAL',
        accountIdentifier: 'SIM-NOVARA-1010-BRL-123456',
        currency: 'BRL',
        countryCode: 'BR',
      });

      expect(
        beneficiariesService.create(customerA, {
          beneficiaryName: 'Duplicate Attempt',
          beneficiaryType: 'INDIVIDUAL',
          routingType: 'LOCAL',
          accountIdentifier: 'SIM-NOVARA-1010-BRL-123456',
          currency: 'BRL',
          countryCode: 'BR',
        }),
      ).rejects.toThrow(DuplicateBeneficiaryError);
    });

    it('allows different customers to save the same beneficiary account identifier independently', async () => {
      const sharedAccount = 'SIM-NOVARA-1010-XAF-999888';

      const benA = await beneficiariesService.create(customerA, {
        beneficiaryName: 'Treasury Cameroon (Customer A)',
        beneficiaryType: 'INDIVIDUAL',
        routingType: 'LOCAL',
        accountIdentifier: sharedAccount,
        currency: 'XAF',
        countryCode: 'CM',
      });

      const benB = await beneficiariesService.create(customerB, {
        beneficiaryName: 'Treasury Cameroon (Customer B)',
        beneficiaryType: 'INDIVIDUAL',
        routingType: 'LOCAL',
        accountIdentifier: sharedAccount,
        currency: 'XAF',
        countryCode: 'CM',
      });

      expect(benA.id).toBeDefined();
      expect(benB.id).toBeDefined();
      expect(benA.id).not.toBe(benB.id);
    });
  });
});

