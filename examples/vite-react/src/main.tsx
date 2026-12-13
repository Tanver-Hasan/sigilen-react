import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, useNavigate } from "react-router";
import { safeReturnTo, type AuthClient } from "@verifyx/auth";
import { VerifyXProvider } from "@verifyx/react";
import { authSetup } from "./auth.js";
import { App } from "./App.js";
import { SetupError } from "./setup-error.js";
import "./styles.css";

function AuthRoot({ client }: { readonly client: AuthClient }) {
  const navigate = useNavigate();
  return (
    <VerifyXProvider
      client={client}
      onRedirect={(result) => {
        void navigate(safeReturnTo(result.appState, "/"), { replace: true });
      }}
    >
      <App />
    </VerifyXProvider>
  );
}

const container = document.getElementById("root");
if (container === null) throw new Error("no #root element");

createRoot(container).render(
  authSetup.client === null ? (
    <SetupError />
  ) : (
    <StrictMode>
      <BrowserRouter>
        <AuthRoot client={authSetup.client} />
      </BrowserRouter>
    </StrictMode>
  ),
);
