# Data Model: Team Invites

## Invite

| Field | Type | Notes |
|---|---|---|
| `id` | uuid | primary key |
| `workspace_id` | uuid | the workspace the invite belongs to |
| `email` | text | lower-cased; unique per workspace among pending invites |
| `role` | enum | `admin` or `member` — never `owner` |
| `token_hash` | bytea | SHA-256 of the link token (D-02) |
| `state` | enum | `pending`, `accepted`, `revoked` |
| `last_sent_at` | timestamptz | expiry is `last_sent_at + 7 days` (D-01, FR-003) |
| `created_by` | uuid | the admin who sent it |

"Expired" is not a stored state: a pending invite older than 7 days is expired.

```mermaid
stateDiagram-v2
    [*] --> pending: admin sends
    pending --> pending: admin resends (expiry restarts)
    pending --> accepted: invitee joins
    pending --> revoked: admin revokes
    pending --> expired: 7 days pass
    expired --> pending: admin resends
    accepted --> [*]
    revoked --> [*]
```

## Workspace membership (existing)

Created when an invite is accepted, in the same transaction (D-04). Unique on `(workspace_id, account_id)`.
