import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.tsx';
import { useCustomerAuth, type SupportedLanguage } from '../../context/CustomerAuthContext.tsx';

const LABELS: Record<SupportedLanguage, { toDark: string; toLight: string }> = {
  en: { toDark: 'Switch to dark theme', toLight: 'Switch to light theme' },
  pt: { toDark: 'Ativar tema escuro', toLight: 'Ativar tema claro' },
  fr: { toDark: 'Activer le thème sombre', toLight: 'Activer le thème clair' },
};

interface ThemeToggleProps {
  variant?: 'ghost' | 'bordered';
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  variant = 'ghost',
  className = '',
}) => {
  const { isDark, toggleTheme } = useTheme();
  const { language } = useCustomerAuth();
  const labels = LABELS[language] || LABELS.en;
  const label = isDark ? labels.toLight : labels.toDark;

  const variantClasses =
    variant === 'bordered'
      ? 'p-2 border border-slate-200 hover:border-slate-300 bg-white text-slate-600 hover:text-slate-950 rounded-lg'
      : 'p-2 text-slate-600 hover:text-slate-950 hover:bg-slate-100 rounded-lg';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      className={`inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 ${variantClasses} ${className}`}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-300 transition-transform duration-200 motion-reduce:transition-none" aria-hidden="true" />
      ) : (
        <Moon className="w-4 h-4 text-slate-600 transition-transform duration-200 motion-reduce:transition-none" aria-hidden="true" />
      )}
    </button>
  );
};
