import React, { useState, useRef, useEffect } from 'react';
import { Globe, ChevronDown, Check } from 'lucide-react';
import { useCustomerAuth, type SupportedLanguage } from '../../context/CustomerAuthContext.tsx';

export interface LanguageOption {
  code: SupportedLanguage;
  shortLabel: string;
  label: string;
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { code: 'en', shortLabel: 'EN', label: 'English' },
  { code: 'fr', shortLabel: 'FR', label: 'Français' },
  { code: 'pt', shortLabel: 'PT', label: 'Português' },
];

const UI_LABELS: Record<SupportedLanguage, { menuLabel: string; ariaLabel: string }> = {
  en: { menuLabel: 'Language', ariaLabel: 'Change language' },
  fr: { menuLabel: 'Langue', ariaLabel: 'Changer de langue' },
  pt: { menuLabel: 'Idioma', ariaLabel: 'Alterar idioma' },
};

interface LanguageSwitcherProps {
  variant?: 'ghost' | 'bordered';
  align?: 'left' | 'right';
  className?: string;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({
  variant = 'ghost',
  align = 'right',
  className = '',
}) => {
  const { language, setLanguage } = useCustomerAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const labels = UI_LABELS[language] || UI_LABELS.en;
  const activeOption = LANGUAGE_OPTIONS.find((opt) => opt.code === language) || LANGUAGE_OPTIONS[0];

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelect = (code: SupportedLanguage) => {
    setLanguage(code);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleOptionKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      optionRefs.current[(index + 1) % LANGUAGE_OPTIONS.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      optionRefs.current[(index - 1 + LANGUAGE_OPTIONS.length) % LANGUAGE_OPTIONS.length]?.focus();
    }
  };

  const variantClasses =
    variant === 'bordered'
      ? 'px-2.5 py-1.5 border border-slate-200 hover:border-slate-300 bg-white text-slate-700 hover:text-slate-950 rounded-lg'
      : 'px-2 py-2 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg';

  const alignClasses = align === 'left' ? 'left-0' : 'right-0';

  return (
    <div className={`relative shrink-0 ${className}`} ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${labels.ariaLabel} (${activeOption.label})`}
        title={labels.ariaLabel}
        className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 ${variantClasses}`}
      >
        <Globe className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
        <span className="font-semibold tracking-wide hidden sm:inline">{activeOption.shortLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 motion-reduce:transition-none hidden sm:inline ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={labels.menuLabel}
          className={`absolute ${alignClasses} mt-2 w-44 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-50`}
        >
          <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-slate-100">
            {labels.menuLabel}
          </div>
          {LANGUAGE_OPTIONS.map((opt, index) => {
            const isSelected = language === opt.code;
            return (
              <button
                key={opt.code}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(opt.code)}
                onKeyDown={(e) => handleOptionKeyDown(e, index)}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs transition-colors hover:bg-slate-50 cursor-pointer focus-visible:outline-none focus-visible:bg-slate-100 ${
                  isSelected
                    ? 'font-semibold text-emerald-950 bg-emerald-50/50'
                    : 'text-slate-700 font-medium'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="w-6 text-[10px] font-semibold tracking-wider text-slate-400">
                    {opt.shortLabel}
                  </span>
                  <span>{opt.label}</span>
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-emerald-800 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
