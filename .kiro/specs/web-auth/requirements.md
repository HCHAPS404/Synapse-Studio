# Requirements: log in / log out in the web app

Status: DRAFT v0.1 (2026-12-04). Owner: Martin. Reviewer: Hell. Uses Hell's Core API as is
(E3: `POST /v1/auth/login`, argon2 + JWT; E2: `POST /v1/guest`); no backend change.

## Requirements

| Id | Requirement | Acceptance |
|---|---|---|
| L-R1 | `/login` page: email, password, "Keep me signed in", Log in; errors with icon and text (wrong credentials `NE1105`, too many tries `NE1103`, server unreachable, misconfigured) | wrong password shows "Wrong email or password" |
| L-R2 | Continue without an account: guest session (`POST /v1/guest`), as the judges' path; the IDE and the lab never require login | the virtual lab works logged out and offline |
| L-R3 | Session: token, role, email, expiry; in `sessionStorage`, or `localStorage` with "Keep me signed in"; expired sessions count as logged out; the token is never logged or shown | a session past `expires_at` reads as logged out |
| L-R4 | Account menu on the projects page, the IDE status bar and the diagram toolbar: "Log in", or the email and role with "Log out"; Log out clears the session in every tab | log out in one tab logs out the others |
| L-R5 | Same-origin calls: the web app proxies `/core/*` to `NEXT_PUBLIC_API_URL` (Next rewrites), so local development needs no CORS change on Render | `/core/health` answers in dev and on Vercel |
| L-R6 | `/register` (v0.2, 2026-12-04, Martin): email, password with visible rules, confirmation and an acknowledgement that this is a design aid. It posts to `POST /v1/auth/register` (proposed contract below). Today the Core API has no such route (accounts are created by an engineer, E3.2), so the page first reads `/core/openapi.json`; without the route it says sign-up is off on this server, disables the form and offers the guest path | with the current API the page shows "Sign-up is not open on this server" and the guest button works |

### Proposed contract for Hell (not implemented in the Core API)

`POST /v1/auth/register` `{"email", "password"}` → `201` with the `TokenOut` of login
(`access_token`, `role` = `viewer`, `expires_at`); `409` when the email exists; `422` when
the body is invalid; rate limited like login. Whether self-registration is allowed at all
is Hell's decision (E3 security model).

## Out of scope

Cloud projects and versions (combine phase), password reset.
