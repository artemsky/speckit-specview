## Requirements *(mandatory)*

### Functional Requirements

**Sending invites**

- **FR-001**: System MUST allow owners and admins of a workspace to invite
  a person by email address from the Members page, and MUST refuse the
  same action from members, both in the interface and on a direct request
  (the invite form is hidden and the request is rejected).
- **FR-002**: System MUST require a role for every invite and MUST offer
  only the admin and member roles; the owner role MUST NOT be grantable
  through an invite.
- **FR-003**: System MUST accept several email addresses in one submission,
  separated by commas, spaces or line breaks, and MUST create one invite
  per valid address.
- **FR-004**: System MUST validate the format of every email address before
  creating an invite and MUST report each rejected address together with
  the reason, without discarding the valid addresses of the same
  submission.
- **FR-005**: System MUST treat email addresses as case-insensitive when it
  looks for an existing member or an existing pending invite.
- **FR-006**: System MUST NOT create an invite for an address that already
  belongs to a member of the workspace and MUST say so next to that
  address.
- **FR-007**: System MUST NOT create a second pending invite for the same
  address in the same workspace and MUST offer to resend the existing one
  instead.
- **FR-008**: System MUST send an email with a single-use link to the
  invited address when an invite is created. The email MUST name the
  workspace, the inviter and the role, and MUST state the date on which
  the link expires.

**Accepting invites**

- **FR-009**: Invited people MUST be able to accept an invite with an
  existing account whose email address equals the invited one.
- **FR-010**: Invited people without an account MUST be able to create one
  from the invite link; the email address of the new account MUST be the
  invited address and MUST NOT be editable during that sign-up.
- **FR-011**: System MUST add the accepting account to the workspace with
  the role stored in the invite and MUST mark the invite as accepted in
  the same step, so that an invite can never be accepted twice.
- **FR-012**: System MUST refuse to accept an invite when the signed-in
  account has a different email address than the invited one, MUST ask the
  person to sign in with the invited address, and MUST NOT change anything
  in the workspace.
- **FR-013**: System MUST show a page that explains what happened, and what
  to do next, when the link of an expired, revoked or already accepted
  invite is opened.

**Managing pending invites**

- **FR-014**: System MUST list the pending invites of a workspace on the
  Members page, below the members, with the email address, the role, the
  name of the inviter, the date the invite was last sent and the date it
  expires. The list MUST be ordered by the date the invite was last sent,
  newest first.
- **FR-015**: System MUST show the pending invites to owners and admins
  only. Members MUST NOT see the list, the number of pending invites or
  the invited addresses anywhere in the workspace.
- **FR-016**: System MUST expire an invite 7 days after it was last sent.
  An expired invite MUST NOT let anyone join the workspace, MUST stay in
  the list marked as expired for 30 days, and MUST be removed from the
  list after that.
- **FR-017**: Owners and admins MUST be able to revoke a pending invite
  from the list. System MUST ask for a confirmation that names the
  invited address before revoking.
- **FR-018**: A revoked invite MUST stop working immediately: its link
  MUST NOT let anyone join the workspace, including a person who opened
  the link before the invite was revoked and has not finished the sign-up
  yet.
- **FR-019**: System MUST refuse to revoke an invite that has already been
  accepted and MUST tell the admin that the person has joined; removing
  that person is done through the members list, not through invites.
- **FR-020**: Owners and admins MUST be able to resend a pending or expired
  invite from the list. A resend MUST send a new email, MUST issue a new
  link, MUST invalidate the previous link and MUST start the 7 days over.
- **FR-021**: Owners and admins MUST be able to change the role of a
  pending invite between admin and member without resending it; the link
  that was already sent MUST keep working and MUST grant the new role.
- **FR-022**: System MUST keep a pending invite valid when its inviter
  leaves the workspace or loses the admin role. The list MUST keep showing
  the name of the original inviter, and any remaining owner or admin MUST
  be able to resend or revoke that invite.
- **FR-023**: System MUST mark an invite as undelivered in the list when
  the email provider reports that the message bounced, and MUST keep the
  invite pending so that an admin can correct the mistake by revoking it
  and inviting the right address.
- **FR-024**: When two admins act on the same invite at the same moment,
  System MUST apply the action that is processed first and MUST tell the
  other admin that the invite has changed, showing its current state
  instead of applying the second action.
- **FR-025**: System MUST invalidate every pending invite of a workspace
  when the workspace is deleted, and MUST NOT send any further email about
  those invites.
- **FR-026**: System MUST let an owner or admin filter the list by state
  (pending, expired, undelivered) and search it by a part of the email
  address; the filter and the search MUST combine.
- **FR-027**: System MUST show an empty state on the list when the
  workspace has no pending invites, with a short explanation and the
  invite form right above it.

**Limits and audit**

- **FR-028**: System MUST limit a workspace to 50 sent invites per hour,
  counting both new invites and resends.
- **FR-029**: When the limit is reached, System MUST NOT send anything,
  MUST keep what the admin has typed, and MUST tell the admin at what
  time sending becomes possible again.
- **FR-030**: System MUST record an audit entry for every invite that is
  created, resent, revoked, accepted or expired, with the actor, the
  invited address, the role and the time.
