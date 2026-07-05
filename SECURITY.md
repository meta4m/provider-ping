# Security Policy

## Reporting a vulnerability

**Please DO NOT open a public GitHub issue for security vulnerabilities.**
Email **iullah@gmail.com** instead, with:

- A short description of the issue and its impact.
- A minimal proof-of-concept or reproduction steps.
- The version / commit SHA affected.
- Your contact info, if you'd like a coordinated response.

## What to expect

- **Acknowledgment within 7 days** of your report.
- **Status update roughly every 14 days** until a fix lands. (Best-effort — may be longer during holidays or outside business hours.)
- **Credit** in the release notes — or anonymity, on request.

## Coordinated disclosure

Please give a reasonable window — target **90 days from acknowledgment** —
to ship a fix before any public disclosure. I follow coordinated
disclosure in good faith.

## Supported versions

Only the **latest tagged release** receives security fixes. If you're
running an older build, upgrade and re-test before reporting.

| Version  | Supported          |
| -------- | ------------------ |
| latest   | :white_check_mark: |
| < latest | :x:                |

## Scope

**In scope:** the v1 dashboard, scheduler, provider integrations, and
the encrypted-at-rest store (`data/providers.json`, `data/secrets.json`).

**Out of scope** (single-maintainer, best-effort): denial-of-service
against the dashboard host, and vulnerabilities in upstream
dependencies (please report those upstream).

## Bug bounty

There is **no formal bug bounty** for v1 — provider-ping is a free,
single-maintainer utility. Helpful reporters are credited in the
release notes and thanked on this page.
