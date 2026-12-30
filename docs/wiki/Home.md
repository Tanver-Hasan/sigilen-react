# Sigilen for React

Use `@sigilen/react` for a React 18.2 or React 19 browser app. It connects React to one application-owned `@sigilen/auth` client. The core handles redirects, credentials and refresh. The adapter exposes the session, actions and grant handles.

| Task | Guide |
| --- | --- |
| Install and render your first account menu | [Quickstart](Quickstart.md) |
| Guard a page and finish the callback once | [Routes and callbacks](Routes-and-callbacks.md) |
| Read state and fetch protected data | [Hooks and grants](Hooks-and-grants.md) |
| Link to account settings or build a team console | [Account and organizations](Account-and-organizations.md) |
| Run the banking sample and diagnose errors | [Sample and troubleshooting](Sample-and-troubleshooting.md) |

The examples target React SDK `0.1.0-alpha.1` with browser core `0.1.0-alpha.2`. If you want Next.js to own a confidential session with HttpOnly cookies, use [the Next.js SDK](https://github.com/Tanver-Hasan/sigilen-nextjs/wiki) instead. Its provider accepts a session snapshot, not a browser client.
