import React, { useEffect, useMemo, useRef, useState } from 'react';

interface ParsedMetric {
  prefix: string;
  target: number;
  decimals: number;
  useGrouping: boolean;
  suffix: string;
}

function parseMetricValue(raw: string): ParsedMetric | null {
  const match = raw.match(/^([^0-9]*)([0-9][0-9,]*(?:\.[0-9]+)?)(.*)$/);
  if (!match) return null;

  const [, prefix, numberStr, suffix] = match;
  const useGrouping = numberStr.includes(',');
  const cleanNumber = numberStr.replace(/,/g, '');
  const target = Number.parseFloat(cleanNumber);
  if (!Number.isFinite(target)) return null;

  const decimalPart = cleanNumber.split('.')[1];
  return {
    prefix,
    target,
    decimals: decimalPart ? decimalPart.length : 0,
    useGrouping,
    suffix,
  };
}

function formatMetricNumber(value: number, parsed: ParsedMetric): string {
  if (parsed.decimals > 0) {
    const fixed = value.toFixed(parsed.decimals);
    if (!parsed.useGrouping) return fixed;
    const [intPart, decPart] = fixed.split('.');
    return `${Number(intPart).toLocaleString('en-US')}.${decPart}`;
  }
  const rounded = Math.round(value);
  return parsed.useGrouping ? rounded.toLocaleString('en-US') : String(rounded);
}

interface AnimatedMetricValueProps {
  value: string;
  delayMs?: number;
  durationMs?: number;
  className?: string;
}

export const AnimatedMetricValue: React.FC<AnimatedMetricValueProps> = ({
  value,
  delayMs = 0,
  durationMs = 1150,
  className,
}) => {
  const parsed = useMemo(() => parseMetricValue(value), [value]);
  const containerRef = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(false);
  const [displayValue, setDisplayValue] = useState(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return value;
    }
    if (!parsed || parsed.target === 0) return value;
    return `${parsed.prefix}${formatMetricNumber(0, parsed)}${parsed.suffix}`;
  });
  const [settled, setSettled] = useState(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return true;
    }
    return false;
  });

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplayValue(value);
      setSettled(true);
      setInView(true);
      return;
    }

    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [value]);

  useEffect(() => {
    if (!inView) return;

    const prefersReduced =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setDisplayValue(value);
      setSettled(true);
      return;
    }

    let rafId = 0;
    const timeoutId = window.setTimeout(() => {
      setSettled(true);

      if (!parsed || parsed.target === 0) {
        setDisplayValue(value);
        return;
      }

      const startTime = performance.now();
      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / durationMs, 1);
        // Quartic ease-out for calm, institutional deceleration
        const eased = 1 - Math.pow(1 - progress, 4);
        const current = parsed.target * eased;

        if (progress < 1) {
          setDisplayValue(`${parsed.prefix}${formatMetricNumber(current, parsed)}${parsed.suffix}`);
          rafId = window.requestAnimationFrame(tick);
        } else {
          setDisplayValue(value);
        }
      };

      rafId = window.requestAnimationFrame(tick);
    }, delayMs);

    return () => {
      window.clearTimeout(timeoutId);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [inView, parsed, value, delayMs, durationMs]);

  return (
    <span
      ref={containerRef}
      aria-label={value}
      className={`inline-block transition-all duration-500 ease-out motion-reduce:transition-none motion-reduce:opacity-100 motion-reduce:translate-y-0 ${
        settled ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1.5'
      } ${className ?? ''}`}
    >
      <span aria-hidden="true">{displayValue}</span>
    </span>
  );
};
