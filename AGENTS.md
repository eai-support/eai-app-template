# EAI App Template — Agent Instructions

## Role

Node 24 / Next.js application template. Shared runtime packages come from
enterpriseai-packages. Preserve Entra authentication, server-side tokens,
configured base paths, deterministic Object Types and managed deployment.

## Commands

- Install with `npm ci --include=dev --include=optional`.
- `npm run typecheck` checks TypeScript; `npm run test:unit:ci` runs Jest.
- `npm run test:portability` and `npm run test:source-unknown-evidence` run Node tests.
- `npm run eai:config:validate` checks `eai.runtime.json` and the deployment contract.
- `npm run build:object-types` generates Object Types; `npm run build` builds Next.js.
- `npm audit --omit=dev --audit-level=high` checks production dependencies.
- After `npm run build`, run `npm ci --omit=dev --include=optional`
  then `npm run test:local-start` and
  `npm run test:local-start -- --production-alias` to check both production entry points.

## Contracts

- Keep bearer tokens server-side behind the BFF and regional PublicAPI.
- Only `EAI_TENANT_MODE=group` selects group mode: routing then uses the workspace
  session resolve returns, never `NEXT_PUBLIC_EAI_TENANT_ID` (hosted apps set it to
  the vendor's). `EAI_COMPANY_SIGN_IN_ENABLED=true` turns on email-first company
  sign-in; its lookup and the workspace branding read are the app-only PublicAPI
  calls (`specs/3796-apps-sso-template.md`). Hosted CLI-managed apps take both from
  repository variables of the same names, sent with the deploy workflow's evidence.
- `EAI_TRUSTED_PROXY_COUNT` picks which `X-Forwarded-For` entry the sign-in lookup
  limit counts. Leave it unset (1, the Container Apps ingress hop). Set 2 only when
  the app receives traffic from Front Door alone; otherwise callers can forge it.
- `APP_CUSTOM_DOMAINS` (comma-separated verified hostnames) plus the `AUTH_URL` host form
  the only origins Auth.js and Entra logout honor (`src/lib/auth-origin.ts`); other hosts fall back
  to `AUTH_URL`. `X-EAI-Custom-Host` is read first, because the Container Apps ingress resets
  `X-Forwarded-Host`; the workflow-assistant same-origin guard accepts that custom host too.
  Cookies stay host-only; `useSecureCookies` follows the `AUTH_URL` scheme and `APP_CUSTOM_DOMAINS` requires an https `AUTH_URL`.
- Keep the current managed workflow fixture and its reviewed digest synchronized.
- Ubuntu builds include optional native CSS packages and verify their presence.
- Retain audit JSON and fail on high/critical findings or registry errors.
- Feature tests belong here; update `.eai/test-coverage.json` for changed contracts.
- Use `specs/<issue>-<slug>.md` (at most 60 lines), not new ceremony artifacts.

## Release

See `specs/3653-production-dependency-security.md` for the dependency patch.
Template release and CLI/Infra pin promotion are separate reviewed steps.
Do not infer a package publication or application deployment from a green PR.
- **Pre-PR Local CI & Review**: Run `./gas ci eai-app-template` offline plus local `eai-code-review` and `eai_local_review.py record` before PR creation via `./gas pr create`.
- **EAI Lab Applicability**: Outside the Lab graph — skip `eai-lab` and use `./gas ci eai-app-template`.
