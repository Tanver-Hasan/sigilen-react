import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export function Spinner({ label = "Loading" }: { readonly label?: string }) {
  return (
    <div className="spinner" role="status" aria-label={label}>
      <span className="spinner-dot" aria-hidden="true" />
      <span className="sr-only">{label}…</span>
    </div>
  );
}

export function FullPageSpinner() {
  return (
    <div className="full-page" role="status">
      <Spinner label="Signing you in" />
    </div>
  );
}

export function ErrorPanel({ message, onRetry }: { readonly message: string; readonly onRetry?: () => void }) {
  return (
    <div className="panel error" role="alert">
      <p>{message}</p>
      {onRetry !== undefined ? <button onClick={onRetry}>Retry</button> : null}
    </div>
  );
}

export function EmptyState({ title, hint }: { readonly title: string; readonly hint?: string }) {
  return (
    <div className="panel empty">
      <p className="empty-title">{title}</p>
      {hint !== undefined ? <p className="muted">{hint}</p> : null}
    </div>
  );
}

interface Toast {
  readonly id: number;
  readonly message: string;
}

interface ToastContextValue {
  push(message: string): void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const push = useCallback((message: string) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message }]);
    setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 5000);
  }, []);
  const value = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite">
        {toasts.map((toast) => (
          <div className="toast" key={toast.id}>
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (value === null) return { push: () => {} };
  return value;
}
