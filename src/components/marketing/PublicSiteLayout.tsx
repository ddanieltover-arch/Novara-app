/**
 * Novara Financial — Public Website Layout Shell
 * Implements the 3-zone top bar contract, responsive menu, institutional footer,
 * and portal entry modal (customer personas & operations console).
 */

import React, { useState, useEffect } from 'react';
import { Menu, X } from 'lucide-react';
import { PublicPage, useMarketingTranslation } from '../../i18n/marketingTranslations.ts';
import { SupportedLanguage, useCustomerAuth } from '../../context/CustomerAuthContext.tsx';
import { AuthPanel } from '../auth/AuthPanel.tsx';
import { SocialProofToast } from './SocialProofToast.tsx';
import { BackToTopButton } from './BackToTopButton.tsx';
import { ThemeToggle } from '../common/ThemeToggle.tsx';
import { LanguageSwitcher } from '../common/LanguageSwitcher.tsx';

interface PublicSiteLayoutProps {
  currentPage: PublicPage;
  onNavigatePage: (page: PublicPage) => void;
  onEnterCustomerPortal: () => Promise<void> | void;
  onEnterAdminPortal: () => void;
  onOpenDevExplorer: () => void;
  children: React.ReactNode;
}

export const PublicSiteLayout: React.FC<PublicSiteLayoutProps> = ({
  currentPage,
  onNavigatePage,
  onEnterCustomerPortal,
  children,
}) => {
  const { mt, language, setLanguage } = useMarketingTranslation();
  const { user, logout } = useCustomerAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signInModalOpen, setSignInModalOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSignInModalOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navItems: Array<{ id: PublicPage; label: string }> = [
    { id: 'accounts', label: mt.nav.accounts },
    { id: 'cards', label: mt.nav.cards },
    { id: 'security', label: mt.nav.security },
    { id: 'about', label: mt.nav.about },
    { id: 'contact', label: mt.nav.contact },
  ];

  const handleNav = (page: PublicPage) => {
    setMobileMenuOpen(false);
    onNavigatePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const langOptions: Array<{ code: SupportedLanguage; label: string }> = [
    { code: 'en', label: 'English' },
    { code: 'pt', label: 'Português' },
    { code: 'fr', label: 'Français' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans selection:bg-emerald-100 selection:text-emerald-950">
      {/* Top Navigation — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto h-16 px-5 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="font-display text-2xl font-medium tracking-tight text-slate-950 hover:text-emerald-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800 rounded-sm"
          >
            Novara
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            {navItems.map((item) => {
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800 rounded-sm ${
                    isActive
                      ? 'text-slate-950 font-semibold'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute left-0 right-0 -bottom-0.5 h-px bg-emerald-800" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Language switcher + theme toggle + primary action (plus mobile menu icon on small screens) */}
          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher variant="ghost" />
            <ThemeToggle variant="ghost" />
            <button
              type="button"
              onClick={() => setSignInModalOpen(true)}
              className="px-4 py-2 text-sm font-semibold text-white bg-emerald-900 hover:bg-emerald-950 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
            >
              {mt.nav.signIn}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 text-slate-700 hover:text-slate-950 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="Mobile"
            className="md:hidden border-t border-slate-200 bg-white px-5 py-4 space-y-1"
          >
            {navItems.map((item) => {
              const isActive = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`block w-full text-left px-3 py-2.5 text-sm rounded-lg transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-900 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Institutional Footer */}
      <footer className="bg-slate-950 text-slate-300 border-t border-slate-800/80">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-14">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-slate-800/80">
            <div className="md:col-span-6 space-y-4">
              <button
                type="button"
                onClick={() => handleNav('home')}
                className="font-display text-2xl font-medium tracking-tight text-white cursor-pointer"
              >
                Novara
              </button>
              <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
                {mt.footer.tagline}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 pt-1">
                <a
                  href="https://www.novarafinance.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white transition-colors"
                >
                  www.novarafinance.org
                </a>
                <a
                  href="mailto:support@novarafinance.org"
                  className="hover:text-white transition-colors"
                >
                  support@novarafinance.org
                </a>
              </div>
            </div>

            <div className="md:col-span-3 space-y-3">
              <h3 className="text-xs font-semibold text-slate-200 tracking-wide">
                {mt.footer.colPlatform}
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-400">
                <li>
                  <button type="button" onClick={() => handleNav('accounts')} className="hover:text-white transition-colors cursor-pointer">
                    {mt.nav.accounts}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('cards')} className="hover:text-white transition-colors cursor-pointer">
                    {mt.nav.cards}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('security')} className="hover:text-white transition-colors cursor-pointer">
                    {mt.nav.security}
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3 space-y-3">
              <h3 className="text-xs font-semibold text-slate-200 tracking-wide">
                {mt.footer.colCompany}
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-400">
                <li>
                  <button type="button" onClick={() => handleNav('about')} className="hover:text-white transition-colors cursor-pointer">
                    {mt.nav.about}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleNav('contact')} className="hover:text-white transition-colors cursor-pointer">
                    {mt.nav.contact}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
            <p className="max-w-2xl leading-relaxed">{mt.footer.disclaimer}</p>
            <div className="flex items-center gap-4 shrink-0" role="group" aria-label="Language selector">
              {langOptions.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLanguage(opt.code)}
                  className={`transition-colors cursor-pointer whitespace-nowrap ${
                    language === opt.code
                      ? 'text-white font-semibold underline underline-offset-4 decoration-emerald-500'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </footer>

      {/* Clean Sign-In & Workspace Entry Modal */}
      {signInModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          onClick={() => setSignInModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="portal-signin-title"
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4">
              <div>
                <h2 id="portal-signin-title" className="font-display text-2xl font-medium text-slate-950 tracking-tight">
                  {mt.authModal.title}
                </h2>
                <p className="text-sm text-slate-600 mt-1">{mt.authModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setSignInModalOpen(false)}
                aria-label={mt.authModal.close}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {user ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-xs font-medium text-slate-500">Signed in as</p>
                    <p className="text-sm font-semibold text-slate-950 truncate mt-0.5">{user.email}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{user.market} · {user.role}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSignInModalOpen(false);
                        onEnterCustomerPortal();
                      }}
                      className="flex-1 py-2.5 px-4 bg-emerald-900 hover:bg-emerald-950 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      {mt.footer.customerPortal}
                    </button>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="py-2.5 px-4 border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg transition-colors cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <AuthPanel
                  mode="customer"
                  onSuccess={() => {
                    setSignInModalOpen(false);
                    onEnterCustomerPortal();
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
      {/* Privacy-first, truthful public platform notice toast */}
      <SocialProofToast
        currentPage={currentPage}
        language={language}
        onNavigatePage={handleNav}
        suppressed={signInModalOpen || mobileMenuOpen}
      />
      <BackToTopButton
        language={language}
        suppressed={signInModalOpen || mobileMenuOpen}
      />
    </div>
  );
};
