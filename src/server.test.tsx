import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { useSession } from "./hooks.js";
import { VerifyXProvider } from "./provider.jsx";
import { createFakeClient } from "./test-utils/fake-client.js";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const ADA = { status: "authenticated", user: { sub: "user-1", name: "Ada" }, error: null } as const;

function App() {
  const session = useSession();
  return (
    <p>
      {session.status}:{session.user?.name ?? "none"}
    </p>
  );
}

describe("server rendering", () => {
  it("C-71 server render shows loading with no user, and hydration has no mismatch", async () => {
    const { client } = createFakeClient({ snapshot: { ...ADA } });
    const element = (
      <VerifyXProvider client={client}>
        <App />
      </VerifyXProvider>
    );
    const html = renderToString(element);
    expect(html).toContain("loading");
    expect(html).not.toContain("Ada");

    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);
    const recoverable: unknown[] = [];
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => {
      hydrateRoot(container, element, {
        onRecoverableError: (error: unknown) => {
          recoverable.push(error);
        },
      });
    });
    expect(recoverable).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
    expect(container.textContent).toContain("authenticated");
    expect(container.textContent).toContain("Ada");
  });
});
