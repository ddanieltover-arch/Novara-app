/**
 * Novara Financial — Customer Account Lifecycle State Machine
 * Stage 1, Prompt 06
 *
 * Implements strict lifecycle state transition enforcement, terminal state guards,
 * and status transition validation.
 */

import { CustomerAccountStatus } from '@novara/shared';
import {
  PERMITTED_STATE_TRANSITIONS,
  InvalidStateTransitionError,
  TerminalAccountStateError,
} from './accounts.types.ts';

export class AccountLifecycleManager {
  /**
   * Validates whether a state transition from `fromStatus` to `toStatus` is permitted.
   * Throws `InvalidStateTransitionError` or `TerminalAccountStateError` if illegal.
   */
  public static validateTransition(
    accountId: string,
    fromStatus: CustomerAccountStatus,
    toStatus: CustomerAccountStatus,
  ): void {
    if (fromStatus === 'CLOSED') {
      throw new TerminalAccountStateError(accountId, `Transition to ${toStatus}`);
    }

    if (fromStatus === toStatus) {
      throw new InvalidStateTransitionError(
        fromStatus,
        toStatus,
        `Account is already in status '${toStatus}'.`,
      );
    }

    const permitted = PERMITTED_STATE_TRANSITIONS[fromStatus] || [];
    if (!permitted.includes(toStatus)) {
      throw new InvalidStateTransitionError(
        fromStatus,
        toStatus,
        `Allowed transitions from '${fromStatus}' are: [${permitted.join(', ') || 'None'}].`,
      );
    }
  }

  /**
   * Checks if an account status permits normal transactions.
   */
  public static isOperational(status: CustomerAccountStatus): boolean {
    return status === 'ACTIVE';
  }

  /**
   * Checks if an account can receive inbound funds.
   */
  public static canReceiveInbound(status: CustomerAccountStatus): boolean {
    // Restricted accounts can occasionally receive settlement if not suspended,
    // but suspended or closed cannot.
    return status === 'ACTIVE' || status === 'RESTRICTED';
  }
}
