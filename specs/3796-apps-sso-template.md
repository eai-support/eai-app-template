# Company sign-in for apps: template (#3796)

Issue: https://github.com/enterpriseaigroup/Issues2025/issues/3796

## Scope
People at a vendor's customers sign in to an app through their own company's
Microsoft, and one app can serve many customer workspaces. Two app runtime
settings, both off by default: `EAI_COMPANY_SIGN_IN_ENABLED` (`true` only) and
`EAI_TENANT_MODE` (`group` only; anything else is `fixed`).

## Acceptance
- AC-1: With `EAI_COMPANY_SIGN_IN_ENABLED=true`, a signed-out visitor types an
  email. `POST /api/auth/company-route` asks PublicAPI
  `GET /v4/platform/company-sign-in/route?domain=` with the app's own app-only
  token, sending only the domain. A company domain signs in with `domain_hint` +
  `login_hint`; any other with `login_hint` only. 20 distinct domains a minute
  per client address: only the `x-forwarded-for` entry the ingress appended
  (`EAI_TRUSTED_PROXY_COUNT` hops from the right, default 1; IPv6 by /64), never
  caller-set headers; no such entry → one shared bucket. Definite answers reused
  for 30 s. When PublicAPI cannot answer: 503, and nothing goes to the ordinary
  sign-in. Neither email nor domain is logged. Off: 404 and today's sign-in.
- AC-2: The app-only token uses the app's existing `ENTRA_CLIENT_ID`/
  `ENTRA_CLIENT_SECRET` for `<PublicAPI app ID URI>/.default` (from the API scope
  in `ENTRA_SCOPES`), cached until a minute before expiry. Server-only.
- AC-3: Session resolve's 403 `COMPANY_SIGN_IN_REQUIRED` shows "Use your company
  sign-in." and `no_tenants` shows "You haven't been added yet. Ask your admin.",
  with a way to sign out, instead of being swallowed.
- AC-4: Fixed mode (default) is unchanged: header, path rewrite and resolve use
  the configured workspace, and resolve gets no `mode`.
- AC-5: In group mode the proxy, home page and workspace route send
  `mode: "group"` and the person's choice as `requestedTenantId`, and route by
  the `activeTenantId` resolve returns. `getServerTenantId()` and
  `NEXT_PUBLIC_EAI_TENANT_ID` (the vendor's workspace on hosted apps) never
  route a call, tested with both set. No resolved workspace: 502, no call.
- AC-6: Group mode shows the app once the workspace is known. One eligible
  workspace: no picker. Several: a picker; the choice goes to
  `POST /api/eai/workspace`, which stores it (httpOnly cookie) only after
  resolve confirms it. A forged or stale choice is refused, cleared, and the
  picker shows again. The template hooks use the resolved workspace.
- AC-7: `eai.runtime.json` declares the settings in `environment.optional`.
- AC-8: CLI-managed deploy evidence carries `companySignIn`/`tenantMode` from
  repository variables of the same names, only when declared; typos fail.

## Contracts other PRs must match
- PublicAPI PC-1: app-only tokens admitted to `GET …/company-sign-in/route`,
  answer `{ "signInHint": string | null }`.
- PublicAPI PC-2: resolve accepts `mode: "group"`; resolved answers carry
  `activeTenantId`; several give `selection_required` + `candidateTenants`; a
  requested workspace outside the eligible set gives `blocked`/`tenant_not_found`
  with `candidateTenants`; none gives `blocked`/`no_tenants`.
- eai-cli S-2 relaxes `NEXT_PUBLIC_EAI_TENANT_ID` in group mode; TenantInfra S-3
  passes both settings and keeps injecting `NEXT_PUBLIC_EAI_TENANT_ID`.

## Verification and release
Verify: typecheck; test:unit:ci; test:portability; eai:config:validate; build.
Merge only after P0-1 and P0-2 pass, and after PublicAPI PC. Then, each a
reviewed step: release the template; add the release commit's workflow and
collector digests to `CLI_ENVIRONMENT_PRODUCERS` in PublicAPI `github_oidc.py`
and AdminAPI `cli_managed_source_anchor.py`, as for v1.0.30 (else deploys get
409 `CLI_MANAGED_PRODUCER_PROFILE_MISMATCH`); then re-pin eai-cli and Infra.
