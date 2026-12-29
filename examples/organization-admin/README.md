# Organization settings: `@sigilen/react/org-admin` behind your own server

An administrator of an organization manages it on a page of your application. The browser has only this application's session cookie. The tokens, the client secret and the DPoP key stay on the server.

```
page  --cookie-->  /api/organization/*  --token + DPoP proof-->  {issuer}/org/v1
```

| File | What it shows |
| --- | --- |
| `src/server/app.ts` | Sign-in, step-up, callback, sign-out and `createOrganizationApiProxy`, all as `(Request) => Response`. It also fits a Worker. |
| `src/server/sessions.ts` | One `createServerAuthClient` per sign-in, a new session id after each one, and the refresh token revoked when a session ends or expires. |
| `src/server/node-adapter.ts` | Node.js requests as web requests, with a limit on the body. No request can end the process. |
| `src/server/start.ts`, `pages.ts` | The server for the finished page, with a Content-Security-Policy. |
| `src/server/main.ts` | The same app with Vite, for development only. |
| `src/page/main.tsx` | The parts, and what the page does when the server wants a new sign-in. |
| `src/page/styles.css` | A look for the parts, through their class names. |

## Tenant setup

1. Register a **confidential client** with a client secret, the authorization code and refresh token grants, DPoP-bound access tokens, the redirect URI `http://localhost:5174/callback` and the post-logout redirect `http://localhost:5174/`.
2. Grant the client the **Organization API** with the scopes in `SCOPE` in `src/server/app.ts`, or fewer.
3. In the organization's administration policy, allow the Organization API and choose the sections its administrators may use.
4. For the buttons that open the hosted portal, add the address of the page to the policy's **return addresses**, and its origin to the client's **web origins**. Return addresses must be HTTPS, so this part does not work on `http://localhost`: build the page, run `npm start`, put an HTTPS address in front of it and set that as `APP_ORIGIN`. Never put a public address in front of `npm run dev`.

## Run it

```sh
cd examples/organization-admin
cp .env.example .env   # issuer, client id, client secret
npm ci && npm run dev  # http://localhost:5174/
npm test               # against a fake issuer, no tenant needed

npm run build && npm start   # the finished page, without Vite
```

## One organization at a time

The server session is for one organization. The page asks `/session` which one it is, and a step-up uses the one of the session. Every call from the page names the organization it shows, and the proxy refuses it with `409 organization_changed` when the session is for another one by now. `/login` from another site does not move a person who is signed in to another organization.

## Before you use it for real

- Keep the sessions in your session store, encrypted, and not in this process's memory. Keep the DPoP key as long as the sessions, in your secret store: tokens are bound to it.
- When several processes, or isolates of a Worker, serve one session, give `createServerAuthClient` a `refreshLock` that they share, and the same `sessionKey` for that session everywhere. A refresh token works once. The default lock is for this process only.
- Limit how often one address may call `/login`.
- If you serve the page in another way, send the same headers as `src/server/pages.ts`.
