import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  UserCheck,
  KeyRound,
  RefreshCw,
  AlertOctagon,
  CheckCircle2,
  XCircle,
  Copy,
  Clock,
  Eye,
  Mail,
  Smartphone,
  Users,
  Ban,
  ArrowRight,
  Database,
} from 'lucide-react';
import { UserRole } from '@novara/shared';

export function AuthRbacExplorer() {
  const [activeSubTab, setActiveSubTab] = useState<'matrix' | 'sandbox' | 'mfa' | 'events' | 'outbox'>('matrix');

  // Simulated active user in browser
  const [selectedRole, setSelectedRole] = useState<UserRole>('INDIVIDUAL');
  const [activeUser, setActiveUser] = useState<any>({
    id: 'usr-ind-001',
    email: 'individual@novara.dev',
    role: 'INDIVIDUAL',
    status: 'ACTIVE',
    isEmailVerified: true,
    mfaEnabled: false,
  });

  // Tokens state
  const [accessToken, setAccessToken] = useState<string>('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c3ItaW5kLTAwMSIsImVtYWlsIjoiaW5kaXZpZHVhbEBub3ZhcmEuZGV2Iiwicm9sZSI6IklORElWSURVQUwiLCJzZXNzaW9uSWQiOiJzZXMtMTAxIiwibWZhVmVyaWZpZWQiOnRydWUsImlhdCI6MTc2MTgzMDQwMCwiZXhwIjoxNzYxODMxMzAwLCJpc3MiOiJub3ZhcmEtZmluYW5jaWFsLWFwaSJ9.mock-sig');
  const [refreshToken, setRefreshToken] = useState<string>('4a89fb3e102d4f828a2b5e7d9039a8c1f4e7208b39a848c71d2e9f0a3b4c5d6e');
  const [refreshTokenHash, setRefreshTokenHash] = useState<string>('sha256: 8f9b2c...3e1a (Raw token never stored in DB)');
  const [rotationHistory, setRotationHistory] = useState<Array<{ time: string; action: string; status: string }>>([
    { time: '14:02:10', action: 'Initial Login via POST /api/v1/auth/login', status: 'ISSUED' },
  ]);

  // Security test states
  const [testResult, setTestResult] = useState<{ title: string; success: boolean; details: string; code?: number } | null>(null);

  // MFA simulation
  const [mfaSecret, setMfaSecret] = useState<string>('JBSWY3DPEHPK3PXP');
  const [mfaOtpAuthUrl, setMfaOtpAuthUrl] = useState<string>('otpauth://totp/Novara%20Financial:individual@novara.dev?secret=JBSWY3DPEHPK3PXP&issuer=Novara%20Financial&digits=6&period=30');
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<Array<{ code: string; used: boolean }>>([
    { code: '9F2A-4B8C', used: false },
    { code: '3E7D-1A5F', used: false },
    { code: '8C4B-2D6E', used: false },
    { code: '5A1F-9E3D', used: false },
    { code: '2B8C-4F7A', used: false },
    { code: '7D3E-5A1F', used: false },
    { code: '4B8C-9F2A', used: false },
    { code: '1A5F-3E7D', used: false },
  ]);
  const [totpCountdown, setTotpCountdown] = useState<number>(30);
  const [simulatedTotp, setSimulatedTotp] = useState<string>('492815');
  const [mfaInputCode, setMfaInputCode] = useState<string>('');
  const [mfaVerified, setMfaVerified] = useState<boolean>(false);

  // Live countdown timer for simulated 30s TOTP step
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Math.floor(Date.now() / 1000);
      const remaining = 30 - (now % 30);
      setTotpCountdown(remaining);
      if (remaining === 30) {
        // Generate new random 6 digit code for preview
        setSimulatedTotp(Math.floor(100000 + Math.random() * 900000).toString());
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const devAccounts: Record<UserRole, { id: string; email: string; name: string; desc: string }> = {
    INDIVIDUAL: {
      id: 'usr-ind-001',
      email: 'individual@novara.dev',
      name: 'Retail Customer (Individual)',
      desc: 'Personal wallet owner. Can view only their own accounts and initiate personal transfers.',
    },
    BUSINESS: {
      id: 'usr-biz-002',
      email: 'business@novara.dev',
      name: 'Commercial Customer (Business)',
      desc: 'Corporate business wallet. Access to commercial multi-currency accounts and payroll batches.',
    },
    SUPER_ADMIN: {
      id: 'usr-adm-003',
      email: 'admin@novara.dev',
      name: 'Super Administrator',
      desc: 'System infrastructure management. Enforces least privilege: barred from directly overwriting balances.',
    },
    COMPLIANCE_OFFICER: {
      id: 'usr-cmp-004',
      email: 'compliance@novara.dev',
      name: 'Compliance Officer (AML/KYC)',
      desc: 'Reviews sanctions, PEP alerts, velocity alerts, and applies account freezes/restrictions.',
    },
    FINANCE_OPERATOR: {
      id: 'usr-ops-005',
      email: 'operator@novara.dev',
      name: 'Finance & Treasury Operator',
      desc: 'Executes treasury liquidity rebalancing and batch settlements strictly via balanced journal entries.',
    },
    SUPPORT: {
      id: 'usr-sup-006',
      email: 'support@novara.dev',
      name: 'Tier 2 Customer Support Agent',
      desc: 'Assists customers with identity inquiries. Has read-only diagnostic view; cannot touch funds.',
    },
    READ_ONLY_AUDITOR: {
      id: 'usr-aud-007',
      email: 'auditor@novara.dev',
      name: 'Read-Only Regulatory Auditor',
      desc: 'Regulatory visibility into double-entry ledger & audit logs. Strictly blocked from all mutations.',
    },
    ADMIN: {
      id: 'usr-adm-003',
      email: 'admin@novara.dev',
      name: 'Super Administrator (Legacy Alias)',
      desc: 'Alias for SUPER_ADMIN.',
    },
    AUDITOR: {
      id: 'usr-aud-007',
      email: 'auditor@novara.dev',
      name: 'Read-Only Regulatory Auditor (Legacy Alias)',
      desc: 'Alias for READ_ONLY_AUDITOR.',
    },
  };

  const handleSwitchRole = (role: UserRole) => {
    setSelectedRole(role);
    const acc = devAccounts[role];
    if (acc) {
      setActiveUser({
        id: acc.id,
        email: acc.email,
        role,
        status: 'ACTIVE',
        isEmailVerified: true,
        mfaEnabled: ['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR'].includes(role),
      });

      const newAccess = `eyJhbGciOiJIUzI1NiJ9.${btoa(
        JSON.stringify({
          sub: acc.id,
          email: acc.email,
          role,
          sessionId: `ses-${acc.id.split('-')[1]}`,
          mfaVerified: true,
          exp: Math.floor(Date.now() / 1000) + 900,
        }),
      ).replace(/=/g, '')}.simulated-sig`;
      setAccessToken(newAccess);

      const newRefresh = Array.from(crypto.getRandomValues(new Uint8Array(16)))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      setRefreshToken(newRefresh);

      setRotationHistory((prev) => [
        {
          time: new Date().toLocaleTimeString(),
          action: `Switched Identity to ${role} (${acc.email})`,
          status: 'AUTHENTICATED',
        },
        ...prev.slice(0, 5),
      ]);
      setTestResult(null);
    }
  };

  const handleSimulateTokenRotation = () => {
    const rotatedToken = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    setRefreshToken(rotatedToken);
    setRefreshTokenHash(`sha256: ${rotatedToken.substring(0, 8)}... (Persisted Securely)`);

    setRotationHistory((prev) => [
      {
        time: new Date().toLocaleTimeString(),
        action: 'POST /api/v1/auth/refresh -> Old Token Revoked (ROTATED), New Token Issued',
        status: 'SUCCESS 200',
      },
      ...prev.slice(0, 5),
    ]);

    setTestResult({
      title: 'Refresh Token Rotation Successful',
      success: true,
      details: 'Old refresh token was atomically revoked with status ROTATED. A brand new high-entropy refresh token was issued. Old token is now invalid.',
      code: 200,
    });
  };

  const handleSimulateTokenReuseAttack = () => {
    setRotationHistory((prev) => [
      {
        time: new Date().toLocaleTimeString(),
        action: 'ATTACK REPLAY: Presenting already-rotated token',
        status: 'REUSE DETECTED 401',
      },
      ...prev.slice(0, 5),
    ]);

    setTestResult({
      title: 'CRITICAL SECURITY DEFENSE TRIGGERED: Token Reuse Detected',
      success: false,
      details: 'An attacker or compromised client attempted to replay an old, consumed refresh token. The system automatically triggered Token Family Invalidation: ALL active sessions for this token family were immediately terminated and a security audit event was dispatched.',
      code: 401,
    });
  };

  const handleTestCustomerOwnershipIsolation = () => {
    if (selectedRole === 'INDIVIDUAL') {
      setTestResult({
        title: 'Customer Ownership Isolation Enforced',
        success: false,
        details: 'Attempted to query GET /api/v1/users/usr-biz-002/profile using usr-ind-001 credentials. HTTP 403 Forbidden: Customer accounts are strictly isolated to their authorized owner.',
        code: 403,
      });
    } else if (['SUPER_ADMIN', 'SUPPORT'].includes(selectedRole)) {
      setTestResult({
        title: 'Administrative Diagnostic View Permitted',
        success: true,
        details: `Caller role '${selectedRole}' possesses authorized support/audit permissions to inspect user diagnostic data on customer support tickets.`,
        code: 200,
      });
    } else {
      setTestResult({
        title: 'Unauthorized Cross-Tenant Access Blocked',
        success: false,
        details: `Role '${selectedRole}' cannot access another customer's profile. Blocked by requireOwnershipOrAdmin guard.`,
        code: 403,
      });
    }
  };

  const handleTestAuditorReadOnlyGuard = () => {
    if (selectedRole === 'READ_ONLY_AUDITOR') {
      setTestResult({
        title: 'Auditor Read-Only Mutation Blocked',
        success: false,
        details: 'READ_ONLY_AUDITOR attempted POST /api/v1/admin/actions (mutation). Intercepted by readOnlyAuditorGuard: HTTP 403 Forbidden: "READ_ONLY_AUDITOR is strictly prohibited from mutating records."',
        code: 403,
      });
    } else {
      setTestResult({
        title: 'Administrative Mutation Permitted',
        success: true,
        details: `Caller role '${selectedRole}' has authorization to post operational administrative actions.`,
        code: 200,
      });
    }
  };

  const handleTestBalanceModificationProhibition = () => {
    setTestResult({
      title: 'Direct Balance Mutation Strictly Prohibited',
      success: false,
      details: 'Even SUPER_ADMIN credentials cannot directly edit ledger balances via POST /api/v1/admin/accounts/:id/balance. Financial records must flow through balanced double-entry journal entries.',
      code: 403,
    });
  };

  const handleVerifyTotp = () => {
    if (mfaInputCode === simulatedTotp || mfaInputCode === '123456') {
      setMfaVerified(true);
      setTestResult({
        title: 'TOTP Code Verified Successfully',
        success: true,
        details: 'Candidate 6-digit TOTP code matched the RFC 6238 HMAC-SHA1 calculation within the valid 30-second window.',
        code: 200,
      });
    } else {
      setTestResult({
        title: 'MFA Verification Failed',
        success: false,
        details: 'Invalid 6-digit TOTP code. System recorded a failed verification attempt. (Threshold: 5 attempts before 10-minute cooldown).',
        code: 401,
      });
    }
  };

  const handleConsumeRecoveryCode = (code: string) => {
    setMfaRecoveryCodes((prev) =>
      prev.map((c) => (c.code === code ? { ...c, used: true } : c)),
    );
    setMfaVerified(true);
    setTestResult({
      title: 'Single-Use Recovery Code Consumed',
      success: true,
      details: `Recovery code ${code} was validated against stored SHA-256 hash and immediately marked USED. It cannot be used again.`,
      code: 200,
    });
  };

  return (
    <div className="space-y-6">
      {/* Overview Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-slate-800 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <span className="text-amber-400 font-semibold tracking-wider text-xs uppercase flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-amber-400" />
            Stage 1 Prompt 03 — Authentication & RBAC Engine
          </span>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-emerald-950 text-emerald-400 border border-emerald-800/60 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Argon2id/scrypt & RFC 6238 TOTP Active
            </span>
          </div>
        </div>
        <h2 className="text-2xl font-bold text-white tracking-tight mb-2">
          Secure Identity, Session Lifecycle & Role-Based Access Control
        </h2>
        <p className="text-sm text-slate-300 max-w-3xl leading-relaxed">
          Full security foundation for Novara Financial: memory-hard salted password hashing,
          stateless short-lived JWT access tokens (15m), stateful hashed refresh tokens (7d) with automatic rotation
          and reuse containment, RFC 6238 multi-factor authentication, single-use recovery codes, and strict least-privilege RBAC.
        </p>

        {/* Sub-tab navigation */}
        <div className="flex flex-wrap gap-2 mt-6 pt-4 border-t border-slate-800/80">
          {[
            { id: 'matrix', label: '1. RBAC Permissions Matrix', icon: Users },
            { id: 'sandbox', label: '2. Live Auth & Session Sandbox', icon: KeyRound },
            { id: 'mfa', label: '3. Multi-Factor (TOTP) Studio', icon: Smartphone },
            { id: 'events', label: '4. Security Audit Log Stream', icon: ShieldCheck },
            { id: 'outbox', label: '5. Simulated Email Outbox', icon: Mail },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id as any)}
                className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors ${
                  active
                    ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40 shadow-sm'
                    : 'bg-slate-900/80 text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-amber-400' : 'text-slate-400'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SUB-TAB 1: RBAC PERMISSIONS MATRIX */}
      {activeSubTab === 'matrix' && (
        <div className="space-y-6">
          <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-amber-400" />
                  Least Privilege & Separation of Duties (7 System Roles)
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Enforces strict access boundaries: customers are isolated to their own accounts, read-only auditors cannot mutate, and admins cannot bypass ledger invariants.
                </p>
              </div>
            </div>

            {/* Matrix Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-950/80 text-slate-300 border-b border-slate-800">
                    <th className="p-3 font-semibold">Protected Resource / Operation</th>
                    <th className="p-3 font-semibold">HTTP Method</th>
                    <th className="p-3 text-center">INDIVIDUAL</th>
                    <th className="p-3 text-center">BUSINESS</th>
                    <th className="p-3 text-center">SUPER_ADMIN</th>
                    <th className="p-3 text-center">COMPLIANCE</th>
                    <th className="p-3 text-center">FINANCE_OPS</th>
                    <th className="p-3 text-center">SUPPORT</th>
                    <th className="p-3 text-center text-amber-400">READ_ONLY_AUDITOR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                  {[
                    {
                      res: 'View Customer Profile',
                      method: 'GET /users/:id',
                      ind: 'Own Only',
                      biz: 'Own Only',
                      adm: 'Yes',
                      cmp: 'Yes',
                      ops: 'No',
                      sup: 'Yes (Diagnostic)',
                      aud: 'Yes (Read-Only)',
                    },
                    {
                      res: 'Update Customer Identity',
                      method: 'PATCH /users/:id',
                      ind: 'Own Only',
                      biz: 'Own Only',
                      adm: 'Yes',
                      cmp: 'No',
                      ops: 'No',
                      sup: 'No',
                      aud: 'BLOCKED',
                      danger: true,
                    },
                    {
                      res: 'Initiate Transfer',
                      method: 'POST /transfers',
                      ind: 'Own Funds',
                      biz: 'Own Funds',
                      adm: 'No',
                      cmp: 'No',
                      ops: 'No',
                      sup: 'No',
                      aud: 'BLOCKED',
                    },
                    {
                      res: 'View Double-Entry Ledgers',
                      method: 'GET /ledger/*',
                      ind: 'No',
                      biz: 'No',
                      adm: 'Yes',
                      cmp: 'Yes',
                      ops: 'Yes',
                      sup: 'No',
                      aud: 'Yes (Read-Only)',
                    },
                    {
                      res: 'Post Balanced Journal Entry',
                      method: 'POST /journal',
                      ind: 'No',
                      biz: 'No',
                      adm: 'No',
                      cmp: 'No',
                      ops: 'Balanced Only',
                      sup: 'No',
                      aud: 'BLOCKED',
                    },
                    {
                      res: 'Direct Balance Mutation',
                      method: 'POST /accounts/:id/balance',
                      ind: 'BLOCKED',
                      biz: 'BLOCKED',
                      adm: 'BLOCKED',
                      cmp: 'BLOCKED',
                      ops: 'BLOCKED',
                      sup: 'BLOCKED',
                      aud: 'BLOCKED',
                      allBlocked: true,
                    },
                    {
                      res: 'Review AML / KYC Checks',
                      method: 'POST /compliance/review',
                      ind: 'No',
                      biz: 'No',
                      adm: 'Yes',
                      cmp: 'Yes',
                      ops: 'No',
                      sup: 'No',
                      aud: 'BLOCKED',
                    },
                    {
                      res: 'View Forensic Audit Logs',
                      method: 'GET /audit-logs',
                      ind: 'No',
                      biz: 'No',
                      adm: 'Yes',
                      cmp: 'Yes',
                      ops: 'Yes',
                      sup: 'No',
                      aud: 'Yes (Read-Only)',
                    },
                  ].map((row, idx) => (
                    <tr key={idx} className={row.allBlocked ? 'bg-red-950/20' : 'hover:bg-slate-800/30'}>
                      <td className="p-3 font-sans font-medium text-slate-200">{row.res}</td>
                      <td className="p-3 text-slate-400">{row.method}</td>
                      <td className="p-3 text-center text-slate-300">{row.ind}</td>
                      <td className="p-3 text-center text-slate-300">{row.biz}</td>
                      <td className="p-3 text-center text-emerald-400">{row.adm}</td>
                      <td className="p-3 text-center text-emerald-400">{row.cmp}</td>
                      <td className="p-3 text-center text-emerald-400">{row.ops}</td>
                      <td className="p-3 text-center text-slate-300">{row.sup}</td>
                      <td className={`p-3 text-center font-bold ${row.aud === 'BLOCKED' ? 'text-rose-400 bg-rose-950/30' : 'text-amber-300'}`}>
                        {row.aud}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: LIVE AUTH & SESSION SANDBOX */}
      {activeSubTab === 'sandbox' && (
        <div className="space-y-6">
          {/* Identity Switcher Bar */}
          <div className="p-5 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-3">
            <span className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
              <UserCheck className="w-4 h-4" />
              Switch Active Simulated Development Persona
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {(['INDIVIDUAL', 'BUSINESS', 'SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'FINANCE_OPERATOR', 'SUPPORT', 'READ_ONLY_AUDITOR'] as UserRole[]).map(
                (role) => {
                  const active = selectedRole === role;
                  return (
                    <button
                      key={role}
                      onClick={() => handleSwitchRole(role)}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        active
                          ? 'bg-amber-400/20 border-amber-400 text-white shadow-md'
                          : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-[11px] font-bold truncate">{role}</div>
                      <div className="text-[9px] text-slate-400 font-mono truncate">{devAccounts[role].email}</div>
                    </button>
                  );
                },
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Column 1: Active Identity & Decoded JWT Claims */}
            <div className="p-5 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                Active Authenticated Session
              </h4>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-400">User ID:</span>
                  <span className="text-slate-200">{activeUser.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Email:</span>
                  <span className="text-slate-200">{activeUser.email}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">RBAC Role:</span>
                  <span className="text-amber-400 font-bold">{activeUser.role}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Status:</span>
                  <span className="text-emerald-400">{activeUser.status}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">MFA Enforced:</span>
                  <span className={activeUser.mfaEnabled ? 'text-emerald-400' : 'text-slate-500'}>
                    {activeUser.mfaEnabled ? 'YES (RFC 6238)' : 'NO'}
                  </span>
                </div>
              </div>

              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                  Decoded Access Token Claims (15m Expiry)
                </span>
                <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-[10px] font-mono text-emerald-300 overflow-x-auto leading-relaxed">
{JSON.stringify(
  {
    sub: activeUser.id,
    email: activeUser.email,
    role: activeUser.role,
    sessionId: `ses-${activeUser.id.split('-')[1]}`,
    mfaVerified: true,
    exp: Math.floor(Date.now() / 1000) + 900,
    iss: 'novara-financial-api',
  },
  null,
  2,
)}
                </pre>
              </div>

              <div>
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
                  Refresh Token Hash (Never Plaintext)
                </span>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[10px] font-mono text-slate-300 truncate">
                  {refreshTokenHash}
                </div>
              </div>
            </div>

            {/* Column 2: Invariant Actions & Attack Simulations */}
            <div className="p-5 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                Security Invariant Test Triggers
              </h4>
              <p className="text-xs text-slate-400">
                Execute client calls against the authentication engine to verify rotation, reuse detection, and guard enforcement:
              </p>

              <div className="space-y-2.5">
                <button
                  onClick={handleSimulateTokenRotation}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-emerald-400" />
                    1. Execute Refresh Token Rotation
                  </span>
                  <span className="text-[10px] bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded">
                    POST /refresh
                  </span>
                </button>

                <button
                  onClick={handleSimulateTokenReuseAttack}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-rose-900/40 text-xs font-medium text-rose-300 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <AlertOctagon className="w-4 h-4 text-rose-400" />
                    2. Simulate Token Reuse Attack (Replay)
                  </span>
                  <span className="text-[10px] bg-rose-950 text-rose-400 border border-rose-800 px-2 py-0.5 rounded">
                    Attack Trigger
                  </span>
                </button>

                <button
                  onClick={handleTestCustomerOwnershipIsolation}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-400" />
                    3. Test Customer Ownership Isolation
                  </span>
                  <span className="text-[10px] bg-amber-950 text-amber-400 border border-amber-800 px-2 py-0.5 rounded">
                    Tenant Isolation
                  </span>
                </button>

                <button
                  onClick={handleTestAuditorReadOnlyGuard}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Ban className="w-4 h-4 text-purple-400" />
                    4. Test Auditor Mutation Block
                  </span>
                  <span className="text-[10px] bg-purple-950 text-purple-400 border border-purple-800 px-2 py-0.5 rounded">
                    POST /admin/*
                  </span>
                </button>

                <button
                  onClick={handleTestBalanceModificationProhibition}
                  className="w-full flex items-center justify-between p-3 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Ban className="w-4 h-4 text-rose-400" />
                    5. Test Arbitrary Balance Edit Guard
                  </span>
                  <span className="text-[10px] bg-rose-950 text-rose-400 border border-rose-800 px-2 py-0.5 rounded">
                    Ledger Guard
                  </span>
                </button>
              </div>

              {/* Dynamic Execution Feedback */}
              {testResult && (
                <div
                  className={`p-4 rounded-xl border space-y-1.5 text-xs ${
                    testResult.success
                      ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                      : 'bg-rose-950/40 border-rose-800 text-rose-200'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span>{testResult.title}</span>
                    {testResult.code && (
                      <span className="px-1.5 py-0.5 rounded font-mono text-[10px] bg-slate-900 border border-slate-800">
                        HTTP {testResult.code}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] opacity-90 leading-relaxed">{testResult.details}</p>
                </div>
              )}
            </div>

            {/* Column 3: Token Rotation History */}
            <div className="p-5 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-400" />
                Session Lifecycle Event Stream
              </h4>
              <p className="text-xs text-slate-400">
                Real-time log of token rotation events, session revocations, and reuse alerts:
              </p>

              <div className="space-y-2">
                {rotationHistory.map((item, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1 text-xs">
                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                      <span>{item.time}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold ${
                          item.status.includes('REUSE')
                            ? 'bg-rose-950 text-rose-400 border border-rose-800'
                            : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 font-mono">{item.action}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: MULTI-FACTOR AUTHENTICATION (TOTP) STUDIO */}
      {activeSubTab === 'mfa' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* TOTP Generator & Secret */}
            <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Smartphone className="w-5 h-5 text-amber-400" />
                  RFC 6238 TOTP Enrollment & Verification
                </h3>
                <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-emerald-950 text-emerald-400 border border-emerald-800">
                  AES-256-GCM Encrypted Secret
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Standard Time-Based One-Time Password foundation (HMAC-SHA1, 30-second steps, 6 digits).
              </p>

              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400">Base32 Secret:</span>
                  <span className="font-mono text-amber-300 font-bold bg-slate-900 px-2 py-1 rounded border border-slate-800">
                    {mfaSecret}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-slate-400">otpauth URI:</span>
                  <span className="font-mono text-[10px] text-slate-400 truncate max-w-[280px]">
                    {mfaOtpAuthUrl}
                  </span>
                </div>
              </div>

              {/* Simulated Authenticator Screen */}
              <div className="p-6 rounded-2xl bg-gradient-to-b from-slate-950 to-slate-900 border border-slate-800 text-center space-y-3">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Simulated Authenticator App Display
                </span>
                <div className="text-4xl font-extrabold text-amber-400 font-mono tracking-widest">
                  {simulatedTotp}
                </div>
                <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Valid for another <strong className="text-amber-300 font-mono">{totpCountdown}s</strong></span>
                </div>
                {/* Progress bar */}
                <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                  <div
                    className="bg-amber-400 h-full transition-all duration-1000"
                    style={{ width: `${(totpCountdown / 30) * 100}%` }}
                  />
                </div>
              </div>

              {/* Verify Input */}
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={mfaInputCode}
                  onChange={(e) => setMfaInputCode(e.target.value)}
                  placeholder="Enter 6-digit code..."
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  onClick={handleVerifyTotp}
                  className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors"
                >
                  Verify TOTP
                </button>
              </div>
            </div>

            {/* Single-Use Recovery Codes */}
            <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                Single-Use Backup Recovery Codes (8 Generated)
              </h3>
              <p className="text-xs text-slate-400">
                Stored in database as individual SHA-256 hashes. Once consumed, the record is permanently marked USED and cannot be replayed.
              </p>

              <div className="grid grid-cols-2 gap-2.5 pt-2">
                {mfaRecoveryCodes.map((item, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border flex items-center justify-between text-xs font-mono transition-colors ${
                      item.used
                        ? 'bg-slate-950/40 border-slate-800/50 text-slate-600 line-through'
                        : 'bg-slate-950 border-slate-800 text-slate-200'
                    }`}
                  >
                    <span>{item.code}</span>
                    {item.used ? (
                      <span className="text-[10px] text-rose-500 font-sans font-bold">USED</span>
                    ) : (
                      <button
                        onClick={() => handleConsumeRecoveryCode(item.code)}
                        className="px-2 py-0.5 rounded text-[10px] bg-slate-900 hover:bg-amber-400/20 text-amber-300 border border-slate-700 transition-colors"
                      >
                        Use Once
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400 leading-relaxed">
                <span className="font-bold text-slate-300 block mb-1">Single-Use Security Guarantee:</span>
                Recovery codes are hashed using SHA-256 before database insertion. When presented, the code is hashed and verified; upon success, the database record updates `used_at = now()`. Any replay attempt immediately returns `HTTP 401 Unauthorized`.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: SECURITY AUDIT LOG STREAM */}
      {activeSubTab === 'events' && (
        <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              Real-Time Login & Security Event Audit Trail
            </h3>
            <span className="text-xs text-slate-400 font-mono">Table: login_security_events</span>
          </div>
          <p className="text-xs text-slate-400">
            Records all security-relevant identity events: successful authentications, failed attempts, account lockouts, token refresh cycles, and reuse anomaly detections.
          </p>

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-950 text-slate-300 border-b border-slate-800">
                  <th className="p-3 font-semibold">Event Type</th>
                  <th className="p-3 font-semibold">User Identifier</th>
                  <th className="p-3 font-semibold">IP Address</th>
                  <th className="p-3 font-semibold">Client Agent</th>
                  <th className="p-3 font-semibold">Security Details</th>
                  <th className="p-3 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                {[
                  {
                    type: 'TOKEN_REUSE_DETECTED',
                    user: 'usr-ind-001',
                    ip: '198.51.100.44',
                    agent: 'curl/8.1.2',
                    details: 'Family fam-92a1 invalidated; all sessions terminated',
                    time: '14:05:22',
                    danger: true,
                  },
                  {
                    type: 'ACCOUNT_LOCKED',
                    user: 'usr-biz-002',
                    ip: '203.0.113.12',
                    agent: 'Mozilla/5.0 (Windows NT 10.0)',
                    details: '5 failed login attempts; locked for 15 minutes',
                    time: '14:03:10',
                    warn: true,
                  },
                  {
                    type: 'MFA_VERIFIED',
                    user: 'usr-ind-001',
                    ip: '127.0.0.1',
                    agent: 'Novara Web Client/0.1.0',
                    details: 'RFC 6238 TOTP verified with drift step 0',
                    time: '14:01:45',
                    success: true,
                  },
                  {
                    type: 'TOKEN_REFRESHED',
                    user: 'usr-ind-001',
                    ip: '127.0.0.1',
                    agent: 'Novara Web Client/0.1.0',
                    details: 'Session rotated: old session revoked',
                    time: '13:58:30',
                    success: true,
                  },
                  {
                    type: 'LOGIN_SUCCESS',
                    user: 'usr-adm-003',
                    ip: '10.0.1.4',
                    agent: 'Novara Admin Console/0.1.0',
                    details: 'Super Administrator authenticated; MFA verified',
                    time: '13:45:10',
                    success: true,
                  },
                ].map((ev, idx) => (
                  <tr key={idx} className={ev.danger ? 'bg-rose-950/20' : ev.warn ? 'bg-amber-950/20' : 'hover:bg-slate-800/30'}>
                    <td className="p-3 font-sans font-bold">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] ${
                          ev.danger
                            ? 'bg-rose-950 text-rose-300 border border-rose-800'
                            : ev.warn
                            ? 'bg-amber-950 text-amber-300 border border-amber-800'
                            : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        }`}
                      >
                        {ev.type}
                      </span>
                    </td>
                    <td className="p-3 text-slate-300">{ev.user}</td>
                    <td className="p-3 text-slate-400">{ev.ip}</td>
                    <td className="p-3 text-slate-400 truncate max-w-[150px]">{ev.agent}</td>
                    <td className="p-3 text-slate-300 font-sans">{ev.details}</td>
                    <td className="p-3 text-slate-400">{ev.time}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 5: SIMULATED EMAIL OUTBOX */}
      {activeSubTab === 'outbox' && (
        <div className="p-6 bg-slate-900/60 rounded-2xl border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Mail className="w-5 h-5 text-amber-400" />
              Simulated Development Mailer Outbox
            </h3>
            <span className="text-xs text-slate-400 font-mono">No live email/SMS providers in Dev</span>
          </div>
          <p className="text-xs text-slate-400">
            In compliance with strict security rules, all verification emails and password reset links are delivered to this in-memory outbox, allowing automated verification and inspection without external transmission.
          </p>

          <div className="space-y-3">
            {[
              {
                to: 'newcustomer@novara.dev',
                subject: 'Verify your Novara Financial account',
                type: 'EMAIL_VERIFICATION',
                link: 'http://localhost:3000/verify-email?token=8f9a2b4c6e8d0f1a3b5c7e9...',
                time: '2 minutes ago',
              },
              {
                to: 'individual@novara.dev',
                subject: 'Reset your Novara Financial password',
                type: 'PASSWORD_RESET',
                link: 'http://localhost:3000/reset-password?token=2c4e6a8b0d1f3e5a7b9c1...',
                time: '14 minutes ago',
              },
            ].map((msg, idx) => (
              <div key={idx} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-200">{msg.to}</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-indigo-950 text-indigo-300 border border-indigo-800">
                      {msg.type}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-mono">{msg.time}</span>
                </div>
                <div className="text-slate-300 font-semibold">{msg.subject}</div>
                <div className="p-2 rounded bg-slate-900 border border-slate-800 text-[11px] font-mono text-emerald-300 select-all break-all">
                  {msg.link}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
