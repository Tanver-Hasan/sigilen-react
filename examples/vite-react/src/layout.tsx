import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { NavLink, Outlet } from "react-router";
import { useAuth, useOrganization } from "@sigilen/react";

const RefreshContext = createContext<() => void>(() => {});
const RefreshKeyContext = createContext(0);

export function useBankRefresh(): () => void {
  return useContext(RefreshContext);
}

export function useBankRefreshKey(): number {
  return useContext(RefreshKeyContext);
}

const NAV = [
  { to: "/app", label: "Overview", end: true },
  { to: "/app/accounts", label: "Accounts", end: false },
  { to: "/app/transfer", label: "Transfer", end: false },
  { to: "/app/security", label: "Security", end: false },
  { to: "/app/profile", label: "Profile", end: false },
];

function UserMenu() {
  const { user, logout, pending } = useAuth();
  const { organization } = useOrganization();
  const [open, setOpen] = useState(false);
  if (user === null) return null;
  return (
    <div className="user-menu">
      <button aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
        {user.name ?? user.email ?? "Account"}
      </button>
      {open ? (
        <div className="menu" role="menu">
          {user.email !== undefined ? <p className="menu-line">{user.email}</p> : null}
          {organization !== null ? <p className="menu-line badge">{organization.name}</p> : null}
          <button
            disabled={pending === "logout"}
            onClick={() => {
              void logout({ returnTo: window.location.origin + "/" });
            }}
          >
            {pending === "logout" ? "Signing out…" : "Sign out"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SessionBanners() {
  const { status, error, redirectError, login } = useAuth();
  return (
    <>
      {status === "anonymous" && error !== null ? (
        <div className="banner" role="alert">
          Your session ended ({error.code}).{" "}
          <button
            onClick={() => {
              void login();
            }}
          >
            Sign in again
          </button>
        </div>
      ) : null}
      {redirectError !== null ? (
        <div className="banner" role="alert">
          Sign-in failed ({redirectError.code}).{" "}
          <button
            onClick={() => {
              void login();
            }}
          >
            Try again
          </button>
        </div>
      ) : null}
    </>
  );
}

export function AppLayout() {
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);
  return (
    <RefreshContext.Provider value={refresh}>
      <RefreshKeyContext.Provider value={refreshKey}>
        <div className="shell">
          <nav className="sidebar" aria-label="Main">
            <span className="brand">Harbor Bank</span>
            <ul>
              {NAV.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end}>
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="main-col">
            <header className="topbar">
              <span className="brand topbar-brand">Harbor Bank</span>
              <UserMenu />
            </header>
            <SessionBanners />
            <main className="content">
              <Outlet />
            </main>
          </div>
        </div>
      </RefreshKeyContext.Provider>
    </RefreshContext.Provider>
  );
}
