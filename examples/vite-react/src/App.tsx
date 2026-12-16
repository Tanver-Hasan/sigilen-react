import { Link, Route, Routes } from "react-router";
import { RequireAuth } from "@sigilen/react";
import { AppLayout } from "./layout.js";
import { ToastProvider, FullPageSpinner } from "./ui.js";
import { Landing } from "./pages/landing.js";
import { Overview } from "./pages/overview.js";
import { AccountsIndex, AccountDetail } from "./pages/account-detail.js";
import { TransferPage } from "./pages/transfer.js";
import { Security } from "./pages/security.js";
import { Profile } from "./pages/profile.js";

function NotFound() {
  return (
    <main className="page narrow">
      <h1>Page not found</h1>
      <p>
        <Link to="/">Back to Harbor Bank</Link>
      </p>
    </main>
  );
}

export function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route
          path="/app"
          element={
            <RequireAuth fallback={<FullPageSpinner />} errorFallback={(e) => <div role="alert">Sign-in failed: {e.code}</div>}>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Overview />} />
          <Route path="accounts" element={<AccountsIndex />} />
          <Route path="accounts/:id" element={<AccountDetail />} />
          <Route path="transfer" element={<TransferPage />} />
          <Route path="security" element={<Security />} />
          <Route path="profile" element={<Profile />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ToastProvider>
  );
}
