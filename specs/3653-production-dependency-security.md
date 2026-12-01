# Production dependency security (#3653)

Issue: https://github.com/enterpriseaigroup/Issues2025/issues/3653

## Scope
Refresh dependency remediation onto Main without reverting authentication,
artifact-ID validation, portability, workflow or Object Type behavior.
No CLI/Infra pin change or application deployment.

## Acceptance
- AC-1: Clean Node 24 installation has zero high/critical production findings.
- AC-2: Build/test tools remain available for builds, not production audits.
- AC-3: CI uses locked installs, retains audit JSON and fails on audit errors.
- AC-4: Ubuntu installs optional CSS bindings and checks their presence.
- AC-5: Main's auth, artifact-ID and workflow compatibility tests pass.
- AC-6: Exact Core tarball bytes are published before claiming remote readiness.
- AC-7: The starter renders its welcome content without React unknown DOM prop warnings in Chromium (#3651).
- AC-8: A production-only install completes and the built standalone server starts.
- AC-9: The Auth.js handlers complete Entra sign-in at an app base path and expose a browser-safe session.
- AC-10: Existing app adopters have Zod 3 to 4 migration guidance.

## Verification
npm ci; production audit; typecheck; Next build; Jest auth tests;
Node portability, workflow evidence and Object Type generator tests.

## Black-box / lifecycle tests
None — dependency/CI maintenance; no new PublicAPI V4 resource or journey.

## Release
Immutable template release and coordinated CLI/Infra pins are separate.
Do not merge or deploy DAISY or Assess.
