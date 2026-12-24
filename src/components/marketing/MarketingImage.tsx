/**
 * Novara Financial — Resilient Editorial Image Component
 * Renders generated assets with graceful CSS fallback so frames never break.
 */

import React, { useState } from 'react';
import { Building2 } from 'lucide-react';

interface MarketingImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const MarketingImage: React.FC<MarketingImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel = 'Novara Financial',
}) => {
  const [hasError, setHasError] = useState(false);

  if (hasError || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-slate-200 p-6 ${className}`}
      >
        <Building2 className="w-8 h-8 text-emerald-300/80" strokeWidth={1.5} />
        <span className="font-display text-sm tracking-tight text-slate-100">{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
