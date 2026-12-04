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
| L-R6 | No sign-up page: accounts are created by an engineer (E3.2); the page says so | |

## Out of scope

Cloud projects and versions (combine phase), password reset, sign-up.
