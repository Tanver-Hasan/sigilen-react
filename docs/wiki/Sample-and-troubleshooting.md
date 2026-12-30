## Run the Harbor Bank sample

Use Node.js 22.22.2+ in the 22 line or 24.15+ in the 24 line. From the [source repository](https://github.com/Tanver-Hasan/sigilen-react), run `npm ci` and `npm run build` first. Register the public app from [Quickstart](Quickstart.md). The default sample requests `openid profile email offline_access accounts:read transfers:write`. Allow refresh access and grant the two API scopes on `https://api.harbor-bank.example`.

In terminal one, from the repository root:

```sh
cd examples/demo-api
cp .env.example .env
# Set SIGILEN_ISSUER in .env before starting.
npm ci
npm run dev
```

In terminal two, also from the root:

```sh
cd examples/vite-react
cp .env.example .env.local
# Set VITE_SIGILEN_ISSUER and VITE_SIGILEN_CLIENT_ID.
npm ci
npm run dev
```

Open `http://localhost:5173/`. The demo API listens on port `4000`; its registered audience is not its transport URL. Verify a protected route, sign-in, account read and logout. To try stronger authentication, configure the transfer scope's assurance policy and a test MFA factor as described in the [sample instructions](https://github.com/Tanver-Hasan/sigilen-react/tree/main/examples/vite-react). Never put a secret in a `VITE_` variable.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Hook reports missing provider | Wrap the component tree and make sure the app uses one adapter instance |
| App signs in twice | Instantiate the client outside render. Choose one callback owner and wait while `redirecting` is true |
| Guard is stuck after an error | Render `errorFallback` and offer a new manual attempt. Inspect `redirectError` separately from the session error |
| Server-rendered UI shows loading | Expected for the browser adapter. Wait for hydration or choose a server-owned session |
| Scope check is false | Check tenant permission, audience and expiry. Sign in again after adding permissions |
| Reload loses the session | Default storage is in memory. Distinguish browser client state from the issuer's sign-in cookie |

Share status codes and redacted reproduction steps, not callback queries, authorization headers or screenshots of user data.
