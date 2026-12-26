import React, { Component, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  getCurrentNepaliDate,
  getMonthCalendarMatrix,
  latinToDevanagari,
  NEPALI_MONTHS,
  NEPALI_WEEKDAYS,
  normalizeDateToBSISO,
} from '../../utils/nepaliCalendar';
import { statusLabelNepali } from '../../utils/exportUtils';

export interface ToastMessage {
  id: string;
  text: string;
  variant: 'success' | 'error' | 'warning' | 'info';
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  const styles: Record<ToastMessage['variant'], string> = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-100',
    error: 'border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/90 dark:text-red-100',
    warning: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/90 dark:text-amber-100',
    info: 'border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
  };

  return (
    <div className="no-print fixed bottom-4 right-4 z-[90] flex max-w-sm flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-sm shadow-md ${styles[t.variant]}`}
        >
          <span className="leading-snug">{t.text}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
            aria-label="बन्द गर्नुहोस्"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]">
      <div
        className={`flex max-h-[90vh] w-full ${maxWidth} flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900`}
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="बन्द गर्नुहोस्"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/70">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function StatusLabel({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    resolved: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    progress: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
    pending: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  };
  const cls = colorMap[status] || colorMap.pending;
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${cls}`}>
      {statusLabelNepali(status)}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/60">
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</p>
      <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div key={rIdx} className="grid gap-4 px-4 py-3" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {Array.from({ length: cols }).map((__, cIdx) => (
              <div
                key={cIdx}
                className="h-4 animate-pulse rounded bg-slate-200/80 dark:bg-slate-800"
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function NepaliDatePicker({
  value,
  onChange,
  placeholder = 'YYYY-MM-DD (वि.सं.)',
  id,
  required,
}: {
  value: string;
  onChange: (bsIso: string) => void;
  placeholder?: string;
  id?: string;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [popupPosition, setPopupPosition] = useState<{
    top: number;
    left: number;
    maxHeight: number;
  } | null>(null);
  const todayBs = getCurrentNepaliDate();
  const normalized = normalizeDateToBSISO(value);
  const initialParts = (normalized || todayBs).split('-').map(Number);

  const [viewYear, setViewYear] = useState<number>(initialParts[0] || 2083);
  const [viewMonth, setViewMonth] = useState<number>(initialParts[1] || 1);

  useEffect(() => {
    if (normalized) {
      const parts = normalized.split('-').map(Number);
      if (parts.length === 3 && !parts.some(Number.isNaN)) {
        setViewYear(parts[0]);
        setViewMonth(parts[1]);
      }
    }
  }, [normalized]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !popupRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const anchor = containerRef.current?.getBoundingClientRect();
      const popup = popupRef.current;
      if (!anchor || !popup) return;

      const gutter = 8;
      const gap = 6;
      const popupBounds = popup.getBoundingClientRect();
      const maxLeft = Math.max(gutter, window.innerWidth - popupBounds.width - gutter);
      const left = Math.min(Math.max(gutter, anchor.left), maxLeft);
      const spaceBelow = Math.max(0, window.innerHeight - anchor.bottom - gap - gutter);
      const spaceAbove = Math.max(0, anchor.top - gap - gutter);
      const naturalHeight = popup.scrollHeight;
      const fitsBelow = naturalHeight <= spaceBelow;
      const fitsAbove = naturalHeight <= spaceAbove;
      const placeBelow = fitsBelow || (!fitsAbove && spaceBelow >= spaceAbove);
      const maxHeight = Math.min(naturalHeight, Math.max(0, window.innerHeight - gutter * 2));
      const preferredTop = placeBelow ? anchor.bottom + gap : anchor.top - gap - maxHeight;
      const maxTop = Math.max(gutter, window.innerHeight - maxHeight - gutter);

      setPopupPosition({
        top: Math.min(Math.max(gutter, preferredTop), maxTop),
        left,
        maxHeight,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, viewMonth, viewYear]);

  const weeks = getMonthCalendarMatrix(viewYear, viewMonth);

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => Math.max(2080, y - 1));
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => Math.min(2090, y + 1));
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarPopup = (
    <div
      ref={popupRef}
      className="fixed z-[110] w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900"
      style={{
        top: popupPosition?.top ?? 0,
        left: popupPosition?.left ?? 0,
        width: 'min(18rem, calc(100vw - 1rem))',
        maxHeight: popupPosition ? `${popupPosition.maxHeight}px` : 'calc(100vh - 1rem)',
        overflowY: 'auto',
        visibility: popupPosition ? 'visible' : 'hidden',
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={handlePrevMonth}
          className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <select
            value={viewYear}
            onChange={(e) => setViewYear(Number(e.target.value))}
            className="rounded border border-slate-200 bg-transparent px-1.5 py-0.5 dark:border-slate-700"
          >
            {Array.from({ length: 11 }, (_, i) => 2080 + i).map((yr) => (
              <option key={yr} value={yr} className="dark:bg-slate-900">
                {latinToDevanagari(yr)}
              </option>
            ))}
          </select>
          <select
            value={viewMonth}
            onChange={(e) => setViewMonth(Number(e.target.value))}
            className="rounded border border-slate-200 bg-transparent px-1.5 py-0.5 dark:border-slate-700"
          >
            {NEPALI_MONTHS.map((mName, idx) => (
              <option key={mName} value={idx + 1} className="dark:bg-slate-900">
                {mName}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={handleNextMonth}
          className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-500 dark:text-slate-400">
        {NEPALI_WEEKDAYS.map((wd) => (
          <div key={wd} className="py-1">
            {wd}
          </div>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-7 gap-1">
        {weeks.flat().map((day, i) => {
          if (!day) return <div key={i} />;
          const iso = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const isSelected = normalized === iso;
          const isToday = todayBs === iso;
          return (
            <button
              key={iso}
              type="button"
              onClick={() => {
                onChange(iso);
                setOpen(false);
              }}
              className={`rounded py-1.5 text-xs tabular-nums transition ${
                isSelected
                  ? 'bg-blue-700 font-semibold text-white'
                  : isToday
                    ? 'border border-blue-600 font-semibold text-blue-700 dark:text-blue-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {latinToDevanagari(day)}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            onChange(todayBs);
            setOpen(false);
          }}
          className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
        >
          आज ({latinToDevanagari(todayBs)})
        </button>
        <button
          type="button"
          onClick={() => {
            onChange('');
            setOpen(false);
          }}
          className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400"
        >
          खाली गर्नुहोस्
        </button>
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          value={value}
          required={required}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="absolute right-2 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
          aria-label="नेपाली पात्रो खोल्नुहोस्"
        >
          <CalendarIcon className="h-4 w-4" />
        </button>
      </div>

      {open &&
        (typeof document !== 'undefined'
          ? createPortal(calendarPopup, document.body)
          : calendarPopup)}
    </div>
  );
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onReset?: () => void;
  title?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'अप्रत्याशित प्राविधिक त्रुटि देखियो।',
    };
  }

  componentDidCatch(error: Error) {
    if (import.meta.env?.DEV) {
      console.error('[ErrorBoundary]', error);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto my-8 max-w-lg rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm dark:border-rose-900/60 dark:bg-slate-900">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {this.props.title || 'यो खण्ड लोड गर्दा प्राविधिक समस्या आयो'}
          </h3>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
            अन्य मोड्युलहरू सुरक्षित छन्। कृपया पुनः प्रयास गर्नुहोस् वा ड्यासबोर्डमा फर्कनुहोस्।
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5698] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#144377]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              पुनः प्रयास गर्नुहोस्
            </button>
            {this.props.onReset && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: '' });
                  this.props.onReset?.();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                ड्यासबोर्डमा फर्कनुहोस्
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
