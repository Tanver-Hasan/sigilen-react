import { authSetup } from "./auth.js";
import { readConfig } from "./config.js";

export function SetupError() {
  const { error } = authSetup;
  const configResult = readConfig();
  return (
    <main className="card">
      <h1>Sample not configured</h1>
      <div role="alert">
        {error !== null ? <p>createAuthClient failed: {error.message}</p> : null}
        {!configResult.ok ? (
          <>
            <p>
              Copy <code>.env.example</code> to <code>.env.local</code> and set:
            </p>
            <ul>
              {configResult.missing.map((name) => (
                <li key={name}>
                  <code>{name}</code>
                </li>
              ))}
            </ul>
            <p>
              Harbor Bank defaults to the demo API on <code>http://localhost:4000</code>; start it from{" "}
              <code>examples/demo-api</code> or set <code>VITE_BANK_API_URL</code>.
            </p>
          </>
        ) : null}
      </div>
    </main>
  );
}
