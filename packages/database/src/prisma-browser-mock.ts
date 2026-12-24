/**
 * Browser-safe stub for @prisma/client when referenced in client-side Vite builds.
 * Server-side Node.js/Bun execution resolves the real @prisma/client directly.
 */

export class PrismaClient {
  constructor() {}
  $connect() {
    return Promise.resolve();
  }
  $disconnect() {
    return Promise.resolve();
  }
  $transaction(op: any) {
    return Promise.resolve(typeof op === 'function' ? op(this) : op);
  }
  $queryRawUnsafe() {
    return Promise.resolve([{ '?column?': 1 }]);
  }
}

export const Prisma = {
  TransactionIsolationLevel: {
    ReadUncommitted: 'ReadUncommitted',
    ReadCommitted: 'ReadCommitted',
    RepeatableRead: 'RepeatableRead',
    Serializable: 'Serializable',
  },
  Decimal: class Decimal {
    constructor(val: any) {
      return val;
    }
  },
};
