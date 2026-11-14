# Feature Specification: Team Invites

**Feature Branch**: `001-team-invites`

**Created**: 2026-03-02

**Status**: Draft

**Input**: User description: "Workspace admins invite teammates by email. An invite carries a role, expires after a week, and can be resent or revoked."

## Clarifications

### Session 2026-03-03

- Q: Can a member invite other people, or only admins? → A: Only owners and admins. Members see the team list but not the invite action.
- Q: What happens to a pending invite when the inviter leaves the workspace? → A: It stays valid; the invite belongs to the workspace, not to the person who sent it.
- Q: Is there a limit on how many invites a workspace can send? → A: Yes — 50 per hour per workspace, counting resends.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Invite a teammate by email (Priority: P1)

A workspace admin enters a teammate's email, picks a role and sends an invite. The teammate receives an email
with a link, opens it, and joins the workspace with that role.

**Why this priority**: Without invites a workspace has exactly one person in it. Everything else in the product
assumes a team.

**Independent Test**: Can be fully tested by sending one invite to a fresh email address, opening the link in a
clean browser session and confirming the new account appears in the team list with the chosen role.

**Acceptance Scenarios**:

1. **Given** an admin on the team page, **When** they submit a valid email with the role "member", **Then** the invite appears in the pending list and an email is sent to that address.
2. **Given** a pending invite, **When** the invitee opens the link and signs up, **Then** they join the workspace with the invited role and the invite leaves the pending list.
3. **Given** an email that already belongs to a workspace member, **When** an admin tries to invite it, **Then** the form explains that this person is already on the team and no email is sent.

---

### User Story 2 - Manage pending invites (Priority: P2)

An admin sees who has been invited and has not joined yet, resends an invite that got lost, and revokes one
that was sent by mistake.

**Why this priority**: Invites get lost in spam and typos happen. Without resend and revoke the only fix is
contacting support.

**Independent Test**: Can be tested with two pending invites: resend the first and confirm a second email
arrives; revoke the second and confirm its link stops working.

**Acceptance Scenarios**:

1. **Given** a pending invite, **When** an admin resends it, **Then** a new email is sent and the 7-day expiry starts again.
2. **Given** a pending invite, **When** an admin revokes it, **Then** it leaves the pending list and its link shows the "invite no longer valid" page.
3. **Given** a workspace that has sent 50 invites in the last hour, **When** an admin sends another, **Then** the form shows when the next invite can be sent and nothing is sent.

---

### User Story 3 - Expired invites explain themselves (Priority: P3)

Someone opens an invite link after it has expired. Instead of a generic error they see which workspace invited
them and how to ask for a new invite.

**Why this priority**: It turns a dead end into a recoverable moment, but the feature works without it.

**Independent Test**: Can be tested by opening a link whose invite is older than 7 days.

**Acceptance Scenarios**:

1. **Given** an invite older than 7 days, **When** the invitee opens the link, **Then** they see the workspace name and a "request a new invite" action.
2. **Given** an expired invite, **When** the invitee requests a new one, **Then** the workspace admins are notified quickly.

---

### Edge Cases

- The invitee already has an account under the same email: the link adds the workspace to that account instead of creating a second one.
- The same email is invited twice before joining: the second invite replaces the first, and the first link stops working.
- The inviting admin is demoted to member while the invite is pending: the invite stays valid (see Clarifications).
- An owner role cannot be granted by invite; ownership is transferred separately.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST let owners and admins invite a person by email with a role of admin or member.
- **FR-002**: System MUST send the invitee an email containing a single-use link.
- **FR-003**: System MUST expire an invite 7 days after it was last sent.
- **FR-004**: System MUST let owners and admins resend a pending invite, restarting its expiry.
- **FR-005**: System MUST let owners and admins revoke a pending invite, invalidating its link immediately.
- **FR-006**: System MUST reject an invite to an email that already belongs to a member of the workspace.
- **FR-007**: System MUST limit a workspace to 50 invites per hour, counting resends.
- **FR-008**: System MUST add the workspace to the invitee's existing account when the email matches one.
- **FR-009**: System SHOULD notify workspace admins quickly when an invitee requests a new invite.
- **FR-010**: System MUST record who sent, resent and revoked each invite for [NEEDS CLARIFICATION: retention period for the invite audit trail not specified].
- **FR-011**: Members MUST NOT see the invite action or the pending list.

### Key Entities *(include if feature involves data)*

- **Invite**: An offer to join one workspace with one role, addressed to one email. Has a state (pending, accepted, revoked, expired) and the time it was last sent.
- **Workspace membership**: The link between an account and a workspace, carrying the role. Created when an invite is accepted.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An admin can send an invite in under 30 seconds from opening the team page.
- **SC-002**: 90% of invitees who open the link complete joining on the first attempt.
- **SC-003**: Support tickets about "cannot add a teammate" drop by 60% within a quarter of release.
- **SC-004**: An expired or revoked link never grants access to a workspace.

## Assumptions

- Email delivery is provided by the existing transactional email service.
- Single sign-on provisioning is out of scope for this feature.
- A workspace has one owner; transferring ownership already exists and is not changed here.
