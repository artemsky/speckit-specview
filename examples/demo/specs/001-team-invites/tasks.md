# Tasks: Team Invites

**Input**: Design documents from `/specs/001-team-invites/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)

## Phase 1: Setup (Shared Infrastructure)

- [x] T001 Create the `backend/src/invites/` module skeleton and register its routes in `backend/src/app.ts`
- [x] T002 [P] Add the `invites` table migration in `backend/migrations/0042_invites.sql`

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T003 Create the Invite model in `backend/src/invites/invite.model.ts`
- [ ] T004 [P] Implement token generation and hashing in `backend/src/invites/token.ts`
- [ ] T005 [P] Implement the per-workspace sliding window in `backend/src/invites/rate-limit.ts`

**Checkpoint**: Foundation ready — user story work can begin.

## Phase 3: User Story 1 - Invite a teammate by email (Priority: P1) 🎯 MVP

**Goal**: An admin sends an invite and the invitee joins with the chosen role.

**Independent Test**: Send one invite to a fresh address, open the link in a clean session, confirm the new member.

### Tests for User Story 1

- [ ] T006 [P] [US1] Contract test for `POST /workspaces/:id/invites` in `backend/tests/contract/invites.contract.test.ts`
- [ ] T007 [P] [US1] Integration test for the invite journey in `backend/tests/integration/invite-journey.test.ts`

### Implementation for User Story 1

- [ ] T008 [US1] Implement `createInvite` with the role and duplicate checks in `backend/src/invites/invite.service.ts`
- [ ] T009 [US1] Implement `acceptInvite` as one transaction with membership creation in `backend/src/invites/invite.service.ts`
- [ ] T010 [P] [US1] Build the invite form in `frontend/src/pages/team/InviteForm.tsx`
- [ ] T011 [P] [US1] Build the accept page in `frontend/src/pages/invite/AcceptInvite.tsx`
- [ ] T012 [US1] Send the invite email through the mail service in `backend/src/invites/invite.service.ts`

**Checkpoint**: User Story 1 is fully functional and testable on its own.

## Phase 4: User Story 2 - Manage pending invites (Priority: P2)

**Goal**: Admins see, resend and revoke pending invites.

**Independent Test**: With two pending invites, resend one and revoke the other.

- [ ] T013 [P] [US2] Contract tests for resend and revoke in `backend/tests/contract/invites.contract.test.ts`
- [ ] T014 [US2] Implement `resendInvite` and `revokeInvite` in `backend/src/invites/invite.service.ts`
- [ ] T015 [P] [US2] Build the pending list with resend and revoke in `frontend/src/pages/team/PendingInvites.tsx`
- [ ] T016 [US2] Apply the rate limit to send and resend in `backend/src/invites/invite.routes.ts`

## Phase 5: User Story 3 - Expired invites explain themselves (Priority: P3)

**Goal**: An expired link names the workspace and offers a way forward.

- [ ] T017 [P] [US3] Build the unavailable page in `frontend/src/pages/invite/InviteUnavailable.tsx`
- [ ] T018 [US3] Implement "request a new invite" and the admin notification in `backend/src/invites/invite.service.ts`

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T019 [P] End-to-end test of the whole journey in `frontend/tests/e2e/invite.spec.ts`
- [ ] T020 Add dashboards for invite send and accept rates
- [ ] T021 Run the quickstart.md validation

## Dependencies & Execution Order

- Setup (Phase 1) and Foundational (Phase 2) block every user story.
- User Story 1 is the MVP; User Stories 2 and 3 depend on the Invite model but not on each other.
- Within a story: tests first, then services, then pages.

## Convergence follow-up

- [ ] T022 [US2] Cover FR-011 with a permission guard and a test that members cannot see the pending invites list (analysis C2).
