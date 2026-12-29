# Organization settings: `@sigilen/react/org-admin` behind your own server

An administrator of an organization manages it on a page of your application. The browser has only this application's session cookie. The tokens, the client secret and the DPoP key stay on the server.

```
page  --cookie-->  /api/organization/*  --token + DPoP proof-->  {issuer}/org/v1
```

| File | What it shows |
| --- | --- |
| `src/server/app.ts` | Sign-in, step-up, callback, sign-out and `createOrganizationApiProxy`, all as `(Request) => Response`. It also fits a Worker. |
| `src/server/sessions.ts` | One `createServerAuthClient` per person, and a new session id after each sign-in. |
| `src/server/main.ts` | The Node.js server, with Vite for the page. For development only. |
| `src/page/main.tsx` | The parts, and what the page does when the server wants a new sign-in. |
| `src/page/styles.css` | A look for the parts, through their class names. |

## Tenant setup

1. Register a **confidential client** with a client secret, the authorization code and refresh token grants, DPoP-bound access tokens, the redirect URI `http://localhost:5174/callback` and the post-logout redirect `http://localhost:5174/`.
2. Grant the client the **Organization API** with the scopes in `SCOPE` in `src/server/app.ts`, or fewer.
3. In the organization's administration policy, allow the Organization API and choose the sections its administrators may use.
4. For the buttons that open the hosted portal, add the address of the page to the policy's **return addresses**, and its origin to the client's **web origins**. Return addresses must be HTTPS, so this part does not work on `http://localhost`: put an HTTPS address in front and set it as `APP_ORIGIN`.

## Run it

```sh
cd examples/organization-admin
cp .env.example .env   # issuer, client id, client secret
npm ci && npm run dev  # http://localhost:5174/
npm test               # against a fake issuer, no tenant needed
```

## Before you use it for real

- Keep the sessions in your session store, encrypted, and not in this process's memory. Keep the DPoP key as long as the sessions, in your secret store: tokens are bound to it.
- When several servers share a session, give `createServerAuthClient` a `refreshLock`. A refresh token works once.
- Limit how often one address may call `/login`.
- Send a Content-Security-Policy with the page.
