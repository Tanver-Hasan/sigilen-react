import { useCallback, useEffect, useRef, useState } from "react";

export type ApiQueryResult<T> =
  | { readonly status: "loading"; readonly data: null; readonly error: null; reload(): void }
  | { readonly status: "error"; readonly data: null; readonly error: Error; reload(): void }
  | { readonly status: "ready"; readonly data: T; readonly error: null; reload(): void };

interface QueryState<T> {
  readonly key: string;
  readonly status: "loading" | "error" | "ready";
  readonly data: T | null;
  readonly error: Error | null;
}

export function useApiQuery<T>(key: string, fn: (signal: AbortSignal) => Promise<T>): ApiQueryResult<T> {
  const [state, setState] = useState<QueryState<T>>({ key: "", status: "loading", data: null, error: null });
  const [reloadCount, setReloadCount] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    const controller = new AbortController();
    setState({ key, status: "loading", data: null, error: null });
    fnRef.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key, status: "ready", data, error: null });
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) {
          setState({ key, status: "error", data: null, error: cause instanceof Error ? cause : new Error(String(cause)) });
        }
      },
    );
    return () => controller.abort();
  }, [key, reloadCount]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  if (state.key !== key) return { status: "loading", data: null, error: null, reload };
  if (state.status === "ready" && state.data !== null) return { status: "ready", data: state.data, error: null, reload };
  if (state.status === "error" && state.error !== null) return { status: "error", data: null, error: state.error, reload };
  return { status: "loading", data: null, error: null, reload };
}
