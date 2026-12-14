"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
  durationMs: number;
}

export interface ToastActions {
  success: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const ToastContext = createContext<ToastActions | undefined>(undefined);

const MAX_TOASTS = 4;

export function trimToastQueue(
  queue: readonly ToastItem[],
  next: ToastItem,
  maxItems: number = MAX_TOASTS
): ToastItem[] {
  const combined = [...queue, next];
  if (combined.length <= maxItems) {
    return combined;
  }
  return combined.slice(combined.length - maxItems);
}

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    icon: typeof CheckCircle2;
    iconColor: string;
    barColor: string;
    borderAccent: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    iconColor: "text-emerald-600 dark:text-emerald-400",
    barColor: "bg-emerald-500",
    borderAccent: "border-emerald-500/35",
  },
  error: {
    icon: XCircle,
    iconColor: "text-rose-600 dark:text-rose-400",
    barColor: "bg-rose-500",
    borderAccent: "border-rose-500/35",
  },
  warning: {
    icon: AlertTriangle,
    iconColor: "text-amber-600 dark:text-amber-400",
    barColor: "bg-amber-500",
    borderAccent: "border-amber-500/35",
  },
  info: {
    icon: Info,
    iconColor: "text-teal-600 dark:text-teal-400",
    barColor: "bg-teal-500",
    borderAccent: "border-teal-500/30",
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clear = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      clearTimeout(timer);
    }
    timersRef.current.clear();
    setToasts([]);
  }, []);

  useEffect(() => {
    const activeTimers = timersRef.current;
    return () => {
      for (const timer of activeTimers.values()) {
        clearTimeout(timer);
      }
      activeTimers.clear();
    };
  }, []);

  const pushToast = useCallback(
    (
      variant: ToastVariant,
      title: string,
      description?: string,
      durationMs: number = variant === "error" ? 5000 : 3800
    ): string => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const item: ToastItem = {
        id,
        variant,
        title,
        description,
        durationMs,
      };

      setToasts((prev) => trimToastQueue(prev, item));

      const timer = setTimeout(() => {
        dismiss(id);
      }, durationMs);
      timersRef.current.set(id, timer);

      return id;
    },
    [dismiss]
  );

  const actions = useMemo<ToastActions>(
    () => ({
      success: (title, description) => pushToast("success", title, description),
      error: (title, description) => pushToast("error", title, description),
      warning: (title, description) => pushToast("warning", title, description),
      info: (title, description) => pushToast("info", title, description),
      dismiss,
      clear,
    }),
    [pushToast, dismiss, clear]
  );

  return (
    <ToastContext.Provider value={actions}>
      {children}

      <div
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 top-20 z-[60] flex w-full max-w-sm flex-col gap-2.5 pl-4"
      >
        {toasts.map((toast) => {
          const style = VARIANT_STYLES[toast.variant];
          const Icon = style.icon;

          return (
            <div
              key={toast.id}
              role="status"
              className={`surface-card pointer-events-auto relative overflow-hidden rounded-2xl border p-3.5 pr-9 shadow-xl transition-all ${style.borderAccent}`}
            >
              <div className="flex items-start gap-2.5">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {toast.title}
                  </p>
                  {toast.description && (
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {toast.description}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="absolute right-2.5 top-2.5 rounded-lg p-1 text-slate-400 transition hover:bg-slate-200/60 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>

              <div
                className={`animate-toast-progress absolute bottom-0 left-0 right-0 h-0.5 ${style.barColor}`}
                style={{ animationDuration: `${toast.durationMs}ms` }}
              />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastActions {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
