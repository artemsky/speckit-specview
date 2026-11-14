# Feature Specification: Team invites

**Feature Branch**: `001-team-invites`

**Created**: 2026-03-02

**Status**: Draft

**Input**: User description: "Workspace admins invite teammates by email. An invite carries a role, expires after 7 days, and can be resent or revoked while it is pending."

## Clarifications

### Session 2026-03-02

- Q: Who may send invites? → A: Owners and admins. Members cannot invite anyone.
- Q: How long does an invite stay valid? → A: 7 days, counted from the moment it was last sent.
- Q: Can an invite grant the owner role? → A: No. An invite grants admin or member; ownership is transferred separately.

### Session 2026-03-04

- Q: What is the sending limit? → A: 50 invites per hour per workspace, resends included.
- Q: What happens to a pending invite when its inviter leaves the workspace? → A: It stays valid, and the audit entry keeps the inviter's name.

## User Scenarios & Testing *(mandatory)*

<!--
  Stories are ordered by priority. Each one can be built, tested and shipped on its own:
  US1 alone already lets a workspace grow.
-->

### User Story 1 - Invite a teammate by email (Priority: P1)

A workspace admin opens the Members page, enters the email address of a teammate, picks a role and sends the invite. The teammate receives an email with a link that is valid for 7 days. Until the teammate accepts, the invite is listed on the Members page as pending, with the email address, the role, the name of the inviter and the date it expires.

**Why this priority**: Without invites a workspace has exactly one person in it. Everything else in this feature manages invites that this story creates.

**Independent Test**: Sign in as an admin, invite an address that is not a member yet, and check that the invite email arrives and that the invite is listed as pending with the chosen role.

**Acceptance Scenarios**:

1. **Given** an admin on the Members page, **When** they enter `dana@example.com`, pick the member role and send the invite,
   **Then** an invite email is sent to that address and the invite is listed as pending with the member role.
2. **Given** an admin sending an invite, **When** the address already belongs to a member of the workspace, **Then** no invite is created and the form says that this person is already a member.
3. **Given** an admin sending an invite, **When** a pending invite for the same address already exists, **Then** no second invite is created and the form offers to resend the existing one.
4. **Given** a member without the admin role, **When** they open the Members page, **Then** the invite form is not shown and a direct request to create an invite is refused.
5. **Given** an admin entering several addresses at once, **When** some of them are malformed,
   **Then** the valid addresses are invited and every malformed address is reported back with the reason.

---

### User Story 2 - Accept an invite (Priority: P1)

The invited person opens the link from the email. If they already have an account with that email address, they sign in and join the workspace with the role from the invite. If they do not, they create an account first and join right after that. In both cases the invite stops being pending.

**Why this priority**: An invite nobody can accept is worthless; this story completes the loop that US1 starts.

**Independent Test**: Open the link of a fresh invite in a private browser window, complete the sign-up, and check that the new account is a member of the workspace with the invited role.

**Acceptance Scenarios**:

1. **Given** a pending invite and a signed-in user with the same email address, **When** they open the invite link, **Then** they become a member with the role from the invite and land in the workspace.
2. **Given** a pending invite and a visitor without an account, **When** they open the invite link and finish the sign-up, **Then** the account is created with the invited address and joins the workspace.
3. **Given** an invite that was sent more than 7 days ago, **When** its link is opened,
   **Then** nobody joins the workspace and the page explains that the invite has expired and whom to ask for a new one.
4. **Given** an invite that was already accepted, **When** its link is opened again, **Then** the page says that the invite was already used and offers to sign in.
5. **Given** a signed-in user whose email address differs from the invited one, **When** they open the invite link, **Then** they are asked to sign in with the invited address and nothing changes in the workspace.

---

### User Story 3 - Revoke a pending invite (Priority: P2)

An admin notices an invite that went to the wrong address, or to a person who should not join after all, and revokes it from the list of pending invites. The link in the email stops working at once.

**Why this priority**: Mistyped addresses are common, and a live link to a workspace in the wrong inbox is a security problem. The feature is usable without this story, but not safe.

**Independent Test**: Revoke a pending invite and check that it disappears from the pending list and that its link no longer lets anyone in.

**Acceptance Scenarios**:

1. **Given** a pending invite, **When** an admin revokes it, **Then** it leaves the pending list and an audit entry records who revoked it and when.
2. **Given** a revoked invite, **When** its link is opened, **Then** nobody joins the workspace and the page says that the invite is no longer valid.
3. **Given** an invite that was accepted a moment ago, **When** an admin tries to revoke it, **Then** nothing is revoked and the admin is told that the person has already joined.

---

### User Story 4 - Resend an invite (Priority: P2)

An invited teammate cannot find the email, or the invite has expired. An admin resends it from the pending list: a new email goes out and the 7 days start over.

**Why this priority**: It saves admins from revoking and recreating invites by hand, but they can do exactly that until this story ships.

**Independent Test**: Resend a pending invite and check that a second email arrives and that the expiry date moved 7 days ahead of the resend.

**Acceptance Scenarios**:

1. **Given** a pending invite, **When** an admin resends it, **Then** a new email is sent and the invite expires 7 days after the resend.
2. **Given** an expired invite, **When** an admin resends it, **Then** it becomes pending again with a new link and the old link stays invalid.
3. **Given** a workspace that has already sent 50 invites within the last hour, **When** an admin resends an invite, **Then** nothing is sent and the admin sees when sending becomes possible again.

---

### Edge Cases

- What happens when the same address is invited with different letter case (`Dana@Example.com` and `dana@example.com`)? It is treated as one address.
- What happens when an admin is demoted to member while their invites are pending? The invites stay valid; the demoted person can no longer resend or revoke them.
- How does the system handle an invite email that bounces? The invite stays pending and is marked as undelivered in the list.
- What happens when two admins revoke and resend the same invite at the same moment? The action that is processed first wins, and the other admin is told that the invite has changed.
- What happens when the workspace is deleted while invites are pending? All of its invites become invalid.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST allow owners and admins of a workspace to invite a person by email address, and MUST refuse the same action from members.
- **FR-002**: System MUST require a role for every invite and MUST offer only the admin and member roles; the owner role MUST NOT be grantable through an invite.
- **FR-003**: System MUST validate the format of every email address before creating an invite and MUST report each rejected address together with the reason.
- **FR-004**: System MUST treat email addresses as case-insensitive when it looks for an existing member or an existing pending invite.
- **FR-005**: System MUST NOT create an invite for an address that already belongs to a member of the workspace.
- **FR-006**: System MUST NOT create a second pending invite for the same address in the same workspace and MUST offer to resend the existing one instead.
- **FR-007**: System MUST send an email with a single-use link to the invited address when an invite is created or resent.
- **FR-008**: System MUST expire an invite 7 days after it was last sent; an expired invite MUST NOT let anyone join the workspace.
- **FR-009**: System MUST list pending invites on the Members page with the email address, the role, the inviter and the expiry date.
- **FR-010**: Invited people MUST be able to accept an invite with an existing account or with an account they create from the invite link.
- **FR-011**: System MUST add the accepting account to the workspace with the role stored in the invite and MUST mark the invite as accepted.
- **FR-012**: System MUST refuse to accept an invite when the signed-in account has a different email address than the invited one.
- **FR-013**: Owners and admins MUST be able to revoke a pending invite; a revoked invite MUST stop working immediately.
- **FR-014**: Owners and admins MUST be able to resend a pending or expired invite; a resend MUST issue a new link and invalidate the previous one.
- **FR-015**: System MUST limit a workspace to 50 sent invites per hour, counting resends, and MUST tell the admin when sending becomes possible again.
- **FR-016**: System MUST record an audit entry for every invite that is created, resent, revoked, accepted or expired, with the actor and the time.
- **FR-017**: System MUST keep a pending invite valid when its inviter leaves the workspace or loses the admin role.
- **FR-018**: System MUST mark an invite as undelivered when the email provider reports a bounce, and MUST keep audit entries for [NEEDS CLARIFICATION: retention period not specified].

### Key Entities *(include if feature involves data)*

- **Invite**: An offer to join one workspace, addressed to one email address. Carries the role, the inviter, the time it was last sent and its state: pending, accepted, revoked or expired.
- **Workspace member**: A person who belongs to a workspace with exactly one role: owner, admin or member.
- **Audit entry**: A record of one change to an invite: what happened, who did it and when.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An admin can invite a teammate in under 30 seconds from opening the Members page.
- **SC-002**: 95% of invite emails are delivered within 1 minute of sending.
- **SC-003**: 80% of invited people who open the link finish joining the workspace on their first attempt.
- **SC-004**: A revoked or expired link never lets anyone into a workspace.
- **SC-005**: Support requests about "I cannot add my teammate" drop by half within a quarter of the release.

## Assumptions

- Workspaces, accounts and the three roles (owner, admin, member) already exist; this feature does not change them.
- The product already sends transactional email; invites reuse that channel and its templates.
- Inviting people by a shareable link or from a directory is out of scope for this version.
- An account has exactly one email address.
