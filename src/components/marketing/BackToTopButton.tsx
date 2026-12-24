import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { type SupportedLanguage } from '../../context/CustomerAuthContext.tsx';

const LABELS: Record<SupportedLanguage, string> = {
  en: 'Back to top',
  pt: 'Voltar ao topo',
  fr: 'Retour en haut',
};

interface BackToTopButtonProps {
  language: SupportedLanguage;
  suppressed?: boolean;
  thresholdPx?: number;
}

export const BackToTopButton: React.FC<BackToTopButtonProps> = ({
  language,
  suppressed = false,
  thresholdPx = 400,
}) => {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > thresholdPx);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [thresholdPx]);

  const visible = scrolled && !suppressed;
  const label = LABELS[language] || LABELS.en;

  const handleClick = () => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      title={label}
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={`fixed bottom-6 right-5 z-30 w-11 h-11 rounded-full bg-white/95 backdrop-blur-sm border border-slate-200 text-slate-700 hover:bg-emerald-900 hover:text-white hover:border-emerald-900 shadow-lg shadow-slate-950/10 flex items-center justify-center transition-all duration-300 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 motion-reduce:transition-none ${
        visible
          ? 'opacity-100 translate-y-0'
          : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <ArrowUp className="w-4 h-4" aria-hidden="true" />
    </button>
  );
};
