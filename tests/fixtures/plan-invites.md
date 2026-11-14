# Implementation Plan: Team invites

**Branch**: `001-team-invites` | **Date**: 2026-03-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-team-invites/spec.md`

## Summary

Workspace owners and admins invite teammates by email (FR-001…FR-018). An invite is a row with a hashed
single-use token; the email link carries the raw token. Expiry is derived from the time the invite was last
sent, so no background job is needed to expire invites. Sending is limited to 50 invites per hour per
workspace with a sliding window kept in Redis.

## Technical Context

**Language/Version**: TypeScript 5.4 on Node.js 20

**Primary Dependencies**: Fastify 4, Prisma 5, React 18, Zod

**Storage**: PostgreSQL 16 (invites, audit entries), Redis 7 (rate limit window)

**Testing**: Vitest for unit and contract tests, Playwright for the invite and accept journeys

**Target Platform**: Linux containers behind the existing API gateway; evergreen browsers

**Project Type**: web-service with a single-page frontend

**Performance Goals**: creating an invite answers in under 300 ms at p95; the pending list renders 200 invites without paging

**Constraints**: invite links are single-use and unguessable (256 bits of entropy); no invite data in URLs other than the token

**Scale/Scope**: up to 5,000 members and 500 pending invites per workspace; 2 screens, 6 endpoints

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| I. Spec first | ✅ | Every endpoint and screen traces to a requirement of spec.md; nothing is built beyond FR-001…FR-018 |
| II. Tests before code | ✅ | Contract tests for the 6 endpoints and the two journeys are written before the handlers |
| III. Security by default | ✅ | Tokens are stored hashed; role checks live in one guard; rate limit covers resends (FR-015) |
| IV. Simplicity | ⚠️ | Redis is a new dependency for this service — justified under Complexity Tracking |
| V. Observability | ✅ | Every invite change writes an audit entry (FR-016) and a structured log line |

**Result**: one justified deviation (IV), no violations.

**Re-check after Phase 1**: the data model adds two tables and no new service. The deviation under IV stands
as recorded; the gate status is unchanged.

## Project Structure

### Documentation (this feature)

```text
specs/001-team-invites/
├── plan.md              # This file
├── research.md          # Phase 0: token format, expiry strategy, rate limit window
├── data-model.md        # Phase 1: invites, invite_audit_entries
├── quickstart.md        # Phase 1: how to try the feature locally
├── contracts/
│   └── invites-api.md   # Phase 1: the 6 endpoints
├── checklists/
│   └── requirements.md  # Specification quality checklist
└── tasks.md             # Phase 2 output of the tasks command
```

### Source Code (repository root)

```text
backend/
├── src/
│   ├── invites/
│   │   ├── invite.model.ts          # Prisma model and state transitions
│   │   ├── invite.service.ts        # create, resend, revoke, accept
│   │   ├── invite-token.ts          # token generation and hashing
│   │   ├── invite-rate-limit.ts     # sliding window in Redis
│   │   └── invite.routes.ts         # the 6 endpoints
│   ├── members/
│   │   └── role.guard.ts            # owner/admin check, reused
│   └── mail/
│       └── templates/invite.mjml    # the invite email
└── tests/
    ├── contract/invites.test.ts
    └── unit/invite-token.test.ts

frontend/
├── src/
│   ├── pages/members/
│   │   ├── InviteForm.tsx
│   │   └── PendingInvites.tsx
│   └── pages/invite/
│       └── AcceptInvite.tsx
└── tests/
    └── browser/invites.spec.ts
```

**Structure Decision**: The repository is already split into `backend/` and `frontend/`. Invites get their own
module in the backend and two pages in the frontend; role checks and mail delivery are reused as they are.

## Decisions

| ID | Decision | Why | Alternative rejected |
|----|----------|-----|----------------------|
| D-01 | Store only a SHA-256 hash of the invite token | A leaked database must not yield working links | Storing the raw token |
| D-02 | Derive expiry from `last_sent_at + 7 days` at read time | No job to run, no window in which an expired invite still works | A nightly job that flips a state column |
| D-03 | Count resends against the hourly limit | Otherwise the limit is bypassed by resending in a loop (FR-015) | A separate limit for resends |
| D-04 | A resend replaces the token | The spec invalidates the previous link (FR-014) | Keeping one token for the whole life of the invite |

## Risks

**R-01. Email deliverability.** Invite emails to new domains may land in spam, and the feature looks broken
when they do. Mitigation: reuse the transactional sending domain, mark bounces as undelivered (FR-018) and
keep resend one click away.

**R-02. Enumeration of members.** The "already a member" answer (FR-005) tells an admin that an address
belongs to the workspace. This is acceptable: only owners and admins can invite, and they see the member list
anyway.

**R-03. Clock skew between API instances.** Expiry is computed at read time (D-02), so two instances with
different clocks may disagree for a few seconds around the deadline. Mitigation: compare against the database
clock, never the instance clock.

## Progress

| Phase | Status | Output |
|-------|--------|--------|
| Phase 0: Research | ✅ Done | research.md |
| Phase 1: Design | ✅ Done | data-model.md, contracts/invites-api.md, quickstart.md |
| Phase 2: Tasks | ⏳ Not started | tasks.md |

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Redis as a new dependency | The hourly limit must hold across all API instances | An in-process counter resets on deploy and does not see the other instances |
