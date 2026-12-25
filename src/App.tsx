/**
 * Novara Financial — Main Application Entry Point
 * Stage 2, Prompt 09 & 10 — Customer Platform & Enterprise Admin Console
 *
 * Implements dual-portal architecture:
 * 1. Customer-facing international banking platform (Prompt 09)
 * 2. Enterprise Administration Dashboard & Operations Console (Prompt 10)
 *
 * Preserves all Stage 1 core developer & architecture tools via the DeveloperExplorer.
 */

import React, { useState, useEffect } from 'react';
import { CustomerAuthProvider, useCustomerAuth } from './context/CustomerAuthContext.tsx';
import { ThemeProvider } from './context/ThemeContext.tsx';
import { CustomerLayout } from './components/layout/CustomerLayout.tsx';
import { type NavigationDestination } from './components/layout/Sidebar.tsx';

// Public marketing site & pages
import { PublicSiteLayout } from './components/marketing/PublicSiteLayout.tsx';
import { HomePage } from './components/marketing/HomePage.tsx';
import { AccountsMarketingPage } from './components/marketing/AccountsMarketingPage.tsx';
import { CardsAndLendingPage } from './components/marketing/CardsAndLendingPage.tsx';
import { SecurityMarketingPage } from './components/marketing/SecurityMarketingPage.tsx';
import { AboutMarketingPage } from './components/marketing/AboutMarketingPage.tsx';
import { ContactMarketingPage } from './components/marketing/ContactMarketingPage.tsx';
import { type PublicPage } from './i18n/marketingTranslations.ts';

// Customer views
import { OverviewDashboard } from './components/dashboard/OverviewDashboard.tsx';
import { KycVerificationView } from './components/kyc/KycVerificationView.tsx';
import { AccountsView } from './components/accounts/AccountsView.tsx';
import { TransfersView } from './components/transfers/TransfersView.tsx';
import { TransactionsView } from './components/transactions/TransactionsView.tsx';
import { CardsView } from './components/cards/CardsView.tsx';
import { CryptoWalletView } from './components/crypto/CryptoWalletView.tsx';
import { BeneficiariesView } from './components/beneficiaries/BeneficiariesView.tsx';
import { StatementsView } from './components/statements/StatementsView.tsx';
import { NotificationsView } from './components/notifications/NotificationsView.tsx';
import { SupportView } from './components/support/SupportView.tsx';
import { SettingsView } from './components/settings/SettingsView.tsx';

// Enterprise Administration views (Stage 2, Prompt 10)
import { AdminLayout } from './components/admin/AdminLayout.tsx';
import { AdminDestination, canAccessAdminDestination } from './components/admin/AdminSidebar.tsx';
import { AdminOverview } from './components/admin/AdminOverview.tsx';
import { CustomerManagement } from './components/admin/CustomerManagement.tsx';
import { AccountManagement } from './components/admin/AccountManagement.tsx';
import { TransferMonitoring } from './components/admin/TransferMonitoring.tsx';
import { LedgerMonitoring } from './components/admin/LedgerMonitoring.tsx';
import { ComplianceWorkspace } from './components/admin/ComplianceWorkspace.tsx';
import { SecurityMonitoring } from './components/admin/SecurityMonitoring.tsx';
import { StaffManagement } from './components/admin/StaffManagement.tsx';
import { AuditLogViewer } from './components/admin/AuditLogViewer.tsx';
import { ReportsAnalytics } from './components/admin/ReportsAnalytics.tsx';
import { SupportOperations } from './components/admin/SupportOperations.tsx';
import { CardOperations } from './components/admin/CardOperations.tsx';
import { SocialProofPanel } from './components/admin/SocialProofPanel.tsx';
import { EmailOperationsPanel } from './components/admin/EmailOperationsPanel.tsx';

// Stage 1 Developer Explorer (preservation)
import { DeveloperExplorer } from './components/dev/DeveloperExplorer.tsx';

// Shared types
import { CustomerAccountWithBalance } from '@novara/shared';

type ViewMode = 'marketing' | 'customer' | 'admin';

const PUBLIC_PAGES: PublicPage[] = ['home', 'accounts', 'cards', 'security', 'about', 'contact'];

function parseInitialRoute(): { mode: ViewMode; page: PublicPage } {
  if (typeof window === 'undefined') {
    return { mode: 'marketing', page: 'home' };
  }
  const raw = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (raw === 'portal' || raw === 'app') return { mode: 'customer', page: 'home' };
  if (raw === 'admin') return { mode: 'admin', page: 'home' };
  if (PUBLIC_PAGES.includes(raw as PublicPage)) {
    return { mode: 'marketing', page: raw as PublicPage };
  }
  return { mode: 'marketing', page: 'home' };
}

function MainApp() {
  // Mode: 'marketing', 'customer', or 'admin'
  const { user } = useCustomerAuth();
  const initialRoute = parseInitialRoute();
  const [viewMode, setViewMode] = useState<ViewMode>(initialRoute.mode);
  const [publicPage, setPublicPage] = useState<PublicPage>(initialRoute.page);
  const [customerDestination, setCustomerDestination] = useState<NavigationDestination>('overview');
  const [adminDestination, setAdminDestination] = useState<AdminDestination>('overview');
  const [isDevExplorerOpen, setIsDevExplorerOpen] = useState(false);

  // Reset restricted admin destination if the active staff role lacks access
  useEffect(() => {
    if (viewMode === 'admin' && user?.role && !canAccessAdminDestination(user.role, adminDestination)) {
      setAdminDestination('overview');
    }
  }, [viewMode, user?.role, adminDestination]);

  // Transfer & search navigation state
  const [transferSourceAccount, setTransferSourceAccount] = useState<CustomerAccountWithBalance | null>(null);
  const [transferDestination, setTransferDestination] = useState<{
    accountNumber: string;
    currency?: string;
    name?: string;
  } | null>(null);
  const [accountsSearchSeed, setAccountsSearchSeed] = useState<string>('');
  const [transactionsSearchSeed, setTransactionsSearchSeed] = useState<string>('');

  // Sync URL hash for back/forward browser navigation
  useEffect(() => {
    const targetHash =
      viewMode === 'customer'
        ? '#/portal'
        : viewMode === 'admin'
          ? '#/admin'
          : publicPage === 'home'
            ? '#/'
            : `#/${publicPage}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
  }, [viewMode, publicPage]);

  useEffect(() => {
    const handleHashChange = () => {
      const next = parseInitialRoute();
      setViewMode(next.mode);
      setPublicPage(next.page);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Keep the user's chosen portal view intact rather than silently switching modes/personas.
  // AdminLayout renders an explicit access prompt if a non-staff session views #/admin.

  const handleEnterCustomerPortal = (dest: NavigationDestination = 'overview') => {
    setCustomerDestination(dest);
    setViewMode('customer');
    window.scrollTo({ top: 0 });
  };

  const handleEnterAdminPortal = () => {
    setViewMode('admin');
    window.scrollTo({ top: 0 });
  };

  const handleNavigatePublicPage = (page: PublicPage) => {
    setPublicPage(page);
    setViewMode('marketing');
  };

  const handleCustomerNavigate = (dest: NavigationDestination) => {
    setCustomerDestination(dest);
    if (dest !== 'transfers') {
      setTransferSourceAccount(null);
      setTransferDestination(null);
    }
    if (dest !== 'accounts') {
      setAccountsSearchSeed('');
    }
    if (dest !== 'transactions') {
      setTransactionsSearchSeed('');
    }
  };

  const handleInitiateTransfer = (account?: CustomerAccountWithBalance) => {
    setTransferDestination(null);
    if (account) {
      setTransferSourceAccount(account);
    }
    setCustomerDestination('transfers');
  };

  const handleTransferToBeneficiary = (accountNumber: string, currency?: string, name?: string) => {
    setTransferSourceAccount(null);
    setTransferDestination({ accountNumber, currency, name });
    setCustomerDestination('transfers');
  };

  const handleSearchSelectAccount = (accountNumber: string) => {
    setAccountsSearchSeed(accountNumber);
    setCustomerDestination('accounts');
  };

  const handleSearchSelectTransfer = (reference: string) => {
    setTransactionsSearchSeed(reference);
    setCustomerDestination('transactions');
  };

  const handleSelectAccount = () => {
    setCustomerDestination('accounts');
  };

  const handleOpenNewAccountModal = () => {
    setCustomerDestination('accounts');
  };

  // Render Customer platform views
  const renderCustomerView = () => {
    switch (customerDestination) {
      case 'overview':
        return (
          <OverviewDashboard
            onNavigate={handleCustomerNavigate}
            onSelectAccount={handleSelectAccount}
            onOpenNewAccountModal={handleOpenNewAccountModal}
            onInitiateTransfer={handleInitiateTransfer}
          />
        );
      case 'kyc':
        return <KycVerificationView onNavigate={handleCustomerNavigate} />;
      case 'accounts':
        return (
          <AccountsView
            onInitiateTransfer={handleInitiateTransfer}
            onStartKyc={() => handleCustomerNavigate('kyc')}
            initialSearchQuery={accountsSearchSeed}
          />
        );
      case 'transfers':
        return (
          <TransfersView
            initialSourceAccount={transferSourceAccount}
            initialDestinationAccountNumber={transferDestination?.accountNumber}
            initialDestinationCurrency={transferDestination?.currency}
            initialDestinationName={transferDestination?.name}
            onClearDestinationPrefill={() => setTransferDestination(null)}
          />
        );
      case 'transactions':
        return <TransactionsView initialSearchQuery={transactionsSearchSeed} />;
      case 'cards':
        return <CardsView />;
      case 'crypto':
        return <CryptoWalletView />;
      case 'beneficiaries':
        return (
          <BeneficiariesView
            onTransferToBeneficiary={handleTransferToBeneficiary}
          />
        );
      case 'statements':
        return <StatementsView />;
      case 'notifications':
        return <NotificationsView />;
      case 'support':
        return <SupportView />;
      case 'settings':
        return <SettingsView />;
      default:
        return (
          <OverviewDashboard
            onNavigate={handleCustomerNavigate}
            onSelectAccount={handleSelectAccount}
            onOpenNewAccountModal={handleOpenNewAccountModal}
            onInitiateTransfer={handleInitiateTransfer}
          />
        );
    }
  };

  // Render Enterprise Admin views with RBAC guard
  const renderAdminView = () => {
    const safeDestination =
      user?.role && canAccessAdminDestination(user.role, adminDestination)
        ? adminDestination
        : 'overview';
    switch (safeDestination) {
      case 'overview':
        return <AdminOverview onNavigate={(dest) => setAdminDestination(dest)} />;
      case 'customers':
        return <CustomerManagement />;
      case 'accounts':
        return <AccountManagement />;
      case 'cards':
        return <CardOperations />;
      case 'transfers':
        return <TransferMonitoring />;
      case 'ledger':
        return <LedgerMonitoring />;
      case 'compliance':
        return <ComplianceWorkspace />;
      case 'security':
        return <SecurityMonitoring />;
      case 'staff':
        return <StaffManagement />;
      case 'audit':
        return <AuditLogViewer />;
      case 'reports':
        return <ReportsAnalytics />;
      case 'public-notices':
        return <SocialProofPanel />;
      case 'email-log':
        return <EmailOperationsPanel />;
      case 'support':
        return <SupportOperations />;
      default:
        return <AdminOverview onNavigate={(dest) => setAdminDestination(dest)} />;
    }
  };

  // Render Public marketing pages
  const renderPublicPage = () => {
    switch (publicPage) {
      case 'accounts':
        return (
          <AccountsMarketingPage
            onEnterCustomerPortal={() => handleEnterCustomerPortal('accounts')}
          />
        );
      case 'cards':
        return <CardsAndLendingPage />;
      case 'security':
        return (
          <SecurityMarketingPage
            onEnterCustomerPortal={() => handleEnterCustomerPortal('settings')}
            onOpenDevExplorer={() => setIsDevExplorerOpen(true)}
          />
        );
      case 'about':
        return <AboutMarketingPage />;
      case 'contact':
        return (
          <ContactMarketingPage
            onOpenPortalSupport={() => handleEnterCustomerPortal('support')}
          />
        );
      case 'home':
      default:
        return (
          <HomePage
            onNavigatePage={handleNavigatePublicPage}
            onEnterCustomerPortal={() => handleEnterCustomerPortal('overview')}
          />
        );
    }
  };

  return (
    <>
      {viewMode === 'marketing' ? (
        <PublicSiteLayout
          currentPage={publicPage}
          onNavigatePage={handleNavigatePublicPage}
          onEnterCustomerPortal={() => handleEnterCustomerPortal('overview')}
          onEnterAdminPortal={handleEnterAdminPortal}
          onOpenDevExplorer={() => setIsDevExplorerOpen(true)}
        >
          {renderPublicPage()}
        </PublicSiteLayout>
      ) : viewMode === 'admin' ? (
        <AdminLayout
          currentDestination={adminDestination}
          onNavigate={(dest) => setAdminDestination(dest)}
          onSwitchToCustomerPlatform={() => setViewMode('customer')}
          onOpenDevExplorer={() => setIsDevExplorerOpen(true)}
        >
          {renderAdminView()}
        </AdminLayout>
      ) : (
        <CustomerLayout
          currentDestination={customerDestination}
          onNavigate={handleCustomerNavigate}
          onOpenDevExplorer={() => setIsDevExplorerOpen(true)}
          onSwitchToAdminPortal={handleEnterAdminPortal}
          onBackToWebsite={() => handleNavigatePublicPage('home')}
          onSearchSelectAccount={handleSearchSelectAccount}
          onSearchSelectTransfer={handleSearchSelectTransfer}
          onSearchSelectBeneficiary={handleTransferToBeneficiary}
        >
          {renderCustomerView()}
        </CustomerLayout>
      )}

      {/* Stage 1 Developer & Architecture Explorer — Modal Overlay */}
      {isDevExplorerOpen && (
        <DeveloperExplorer onClose={() => setIsDevExplorerOpen(false)} />
      )}
    </>
  );
}

export default function App() {
  return (
    <CustomerAuthProvider>
      <ThemeProvider>
        <MainApp />
      </ThemeProvider>
    </CustomerAuthProvider>
  );
}
