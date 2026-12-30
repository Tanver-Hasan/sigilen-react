Call hooks at the top level of a component below `SigilenProvider`. Do not copy the session into a second store.

| Hook | Result |
| --- | --- |
| `useSession()` | The core snapshot: `status`, `user`, `error` |
| `useAuth()` | Snapshot plus `isLoading`, `isAuthenticated`, `pending`, `redirecting`, `redirectError`, `login`, `loginWithPopup`, `logout` and `stepUp` |
| `useAuthClient()` | The application-owned browser client, for operations such as hosted account links |
| `useHandleRedirect()` | Callback status, result and error for an app-owned [callback route](Routes-and-callbacks.md) |
| `useOrganization()` | `{ status, organization, error }`; organization can be `null` |
| `useGrant(request)` | `{ status, grant, error, retry }`; status is `idle`, `loading`, `ready` or `error` |
| `useHasScope(scope, { resource })` | Synchronous boolean, false for expired or missing permission. Does not fetch |

## Request a protected resource

Register `https://api.example.com` and `orders.read` with the tenant. In the [client configuration](Quickstart.md) add `resource: "https://api.example.com"` and include `orders.read` in `scope`. Sign in again. Render this inside a protected page:

```tsx
import { useState } from "react";
import { useGrant, useHasScope } from "@sigilen/react";

const resource = "https://api.example.com";
export function CheckOrders() {
  const { status, grant, retry } = useGrant({ resource, scope: "orders.read" });
  const allowed = useHasScope("orders.read", { resource });
  const [message, setMessage] = useState("");
  if (status === "idle") return null;
  if (status === "error") return <button onClick={retry}>Retry access check</button>;
  if (!grant) return <p role="status">Checking access...</p>;
  if (!allowed) return <p>Orders permission is missing.</p>;

  async function check() {
    if (!grant) return;
    try {
      const response = await grant.fetch(`${resource}/orders`, {
        signal: AbortSignal.timeout(5000), redirect: "manual",
      });
      setMessage(response.ok ? "Orders available" : `Orders returned ${response.status}`);
    } catch {
      setMessage("Orders unavailable");
    }
  }
  return <><button onClick={check}>Check orders</button><p role="status">{message}</p></>;
}
```

`grant.fetch` handles credentials. Keep destinations fixed. If the API's transport origin differs from its audience, specify only trusted `allowedOrigins` in the grant request. Clear application-owned user data when a session changes. Use `retry()` for a failed grant request, not to replay a transfer or another write.
