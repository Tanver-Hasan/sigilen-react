## Personal settings

Use the browser client from the existing provider. Hosted settings do not require your app to collect passwords or enrollment codes.

```tsx
import { useAuthClient, useOrganization } from "@sigilen/react";

export function SettingsLinks() {
  const auth = useAuthClient();
  const { organization } = useOrganization();
  return (
    <nav>
      {organization && <span>{organization.name ?? organization.id}</span>}
      <a href={auth.account.hostedUrl("profile")}>Profile</a>
      <a href={auth.account.hostedUrl("security")}>Security and MFA</a>
      <a href={auth.account.hostedUrl("sessions")}>Active sessions</a>
    </nav>
  );
}
```

`useOrganization()` reads sign-in claims, not a membership directory. Do not use those claims as the only check for a privileged backend operation. For live personal data, use the [browser core's account API](https://github.com/Tanver-Hasan/sigilen-js/blob/main/src/account.ts) with a separate My Account grant.

## Organization administration

The `@sigilen/react/org-admin` entry provides a separate `OrganizationAdminProvider`. It does not require `SigilenProvider`. The recommended [organization admin sample](https://github.com/Tanver-Hasan/sigilen-react/tree/main/examples/organization-admin) uses your own server session and an Organization API proxy at a same-origin path.

1. Configure the proxy on the application server using `@sigilen/auth/server`. Request the issuer's `/org/` audience alone and the administrator scopes required by your UI.
2. Pass `createOrganizationApi({ apiBase: "/api/organization" })` to the admin provider as `api`. Set a registered `returnUrl` and supply `onSignInRequired` to handle sign-in or a stronger authentication challenge.
3. Render `MemberList`, `DomainList`, `RoleList` or `ApprovalsInbox` for the sections available to this administrator. Use `ManageInPortalButton` for hosted operations.
4. Keep a requested change in a pending state when approval is required. After stronger authentication, show the action again for confirmation instead of blindly retrying.

Personal settings, signed-in organization display and organization administration are separate capabilities. A working profile link does not grant admin permissions.
