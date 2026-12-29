import { useCallback, useEffect, useRef, useState } from "react";
import type { OrganizationChange, OrganizationPortalSection, StepUpChallenge } from "@sigilen/auth";
import { useAdminContext, type RevisionKey } from "./context.js";
import { changeOutcomeOf, outcomeOf, type Outcome } from "./outcome.js";

export interface UseChangeResult {
  readonly busy: boolean;
  readonly outcome: Outcome | null;
  /**
   * Runs one change at a time and never repeats one by itself. Resolves with its value, or null when it did not happen or
   * when the part is no longer on screen. `reads`: it changes nothing.
   */
  run<T>(
    change: () => Promise<OrganizationChange<T>>,
    done: { readonly changes?: readonly RevisionKey[]; readonly reads?: boolean; readonly say: (value: T) => string | Extract<Outcome, { kind: "warning" }> },
  ): Promise<OrganizationChange<T> | null>;
  confirmSignIn(challenge: StepUpChallenge | null): void;
}

/** `section`: where the hosted portal opens when the server does not name one. */
export function useChange(section: OrganizationPortalSection): UseChangeResult {
  const { changed, signIn } = useAdminContext();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run: UseChangeResult["run"] = useCallback(
    async (change, { changes = [section === "overview" ? "profile" : section], reads = false, say }) => {
      if (running.current) return null;
      running.current = true;
      setBusy(true);
      setOutcome(null);
      const settle = (next: Outcome): void => {
        running.current = false;
        if (!mounted.current) return;
        setBusy(false);
        setOutcome(next);
      };
      try {
        const result = await change();
        if (result.status === "approval_required") {
          settle({ kind: "approval" });
          changed("approvals");
          return result;
        }
        for (const key of changes) changed(key);
        // The part was closed, or shows another organization by now: a late answer says and saves nothing.
        if (!mounted.current) return null;
        const said = say(result.value);
        settle(typeof said === "string" ? { kind: "done", text: said } : said);
        return result;
      } catch (error) {
        const became = reads ? outcomeOf(error, section) : changeOutcomeOf(error, section);
        settle(became);
        if (became.kind === "unknown") for (const key of changes) changed(key);
        return null;
      }
    },
    [changed, section],
  );

  const confirmSignIn = useCallback(
    (challenge: StepUpChallenge | null) => {
      signIn(challenge).then(
        (done) => {
          if (done && mounted.current) setOutcome({ kind: "repeat" });
        },
        (error: unknown) => {
          if (mounted.current) setOutcome({ kind: "error", error });
        },
      );
    },
    [signIn],
  );

  return { busy, outcome, run, confirmSignIn };
}
