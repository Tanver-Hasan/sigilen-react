import { useCallback, useEffect, useRef, useState } from "react";

export interface Page<T, N = undefined> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
  /** What else the answer said. */
  readonly note?: N;
}

export interface UsePagesResult<T, N = undefined> {
  /** Null until the first page is here. Stays while it is read again. */
  readonly items: readonly T[] | null;
  readonly loading: boolean;
  readonly error: unknown;
  readonly hasMore: boolean;
  /** Of the page that was read last. */
  readonly note: N | undefined;
  more(): void;
  reload(): void;
}

interface State<T, N> {
  readonly note: N | undefined;
  readonly items: readonly T[] | null;
  readonly nextCursor: string | null;
  readonly loading: boolean;
  readonly error: unknown;
}

/** Reads page by page. A change of `deps` starts again, and the answer to an older question is dropped. */
export function usePages<T, N = undefined>(read: (cursor: string | undefined) => Promise<Page<T, N>>, deps: readonly unknown[]): UsePagesResult<T, N> {
  const [state, setState] = useState<State<T, N>>({ note: undefined, items: null, nextCursor: null, loading: true, error: null });
  const readRef = useRef(read);
  readRef.current = read;
  const question = useRef(0);

  const run = useCallback((cursor: string | undefined, before: readonly T[]) => {
    const asked = (question.current += 1);
    setState((current) => ({ ...current, loading: true, error: null }));
    readRef.current(cursor).then(
      ({ items, nextCursor, note }) => {
        if (question.current === asked) setState({ note, items: [...before, ...items], nextCursor, loading: false, error: null });
      },
      (error: unknown) => {
        if (question.current === asked) setState((current) => ({ ...current, loading: false, error }));
      },
    );
  }, []);

  const reload = useCallback(() => run(undefined, []), [run]);
  useEffect(() => {
    reload();
    return () => {
      question.current += 1;
    };
  }, [reload, ...deps]);

  const { items, nextCursor, note, loading, error } = state;
  return {
    items,
    loading,
    error,
    hasMore: nextCursor !== null,
    note,
    more: () => {
      if (!loading && nextCursor !== null) run(nextCursor, items ?? []);
    },
    reload,
  };
}

export interface UseLoadResult<T> {
  readonly data: T | null;
  readonly loading: boolean;
  readonly error: unknown;
  reload(): void;
}

export function useLoad<T>(read: () => Promise<T>, deps: readonly unknown[]): UseLoadResult<T> {
  const { items, loading, error, reload } = usePages(async () => ({ items: [await read()], nextCursor: null }), deps);
  return { data: items?.[0] ?? null, loading, error, reload };
}
