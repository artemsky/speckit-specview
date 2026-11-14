# Contract: Invites API

## Create an invite

```http
POST /workspaces/{workspaceId}/invites
Content-Type: application/json

{ "email": "sam@example.com", "role": "member" }
```

| Status | When |
|---|---|
| `201` | the invite was created and the email queued |
| `403` | the caller is not an owner or admin (FR-011) |
| `409` | the email already belongs to a member (FR-006) |
| `429` | the workspace sent 50 invites in the last hour (FR-007); `Retry-After` says when to try again |

```json
{ "id": "0b0f…", "email": "sam@example.com", "role": "member", "state": "pending", "expiresAt": "2026-03-11T09:00:00Z" }
```

## Resend and revoke

```http
POST /workspaces/{workspaceId}/invites/{inviteId}/resend
DELETE /workspaces/{workspaceId}/invites/{inviteId}
```

Resend restarts the expiry (FR-004). Revoke answers `204` and invalidates the link at once (FR-005).

## Open and accept

```http
GET /invites/{token}
POST /invites/{token}/accept
```

`GET` answers the workspace name and the role for a valid invite, and `410` for a revoked, replaced or expired
one. The `410` body carries `"reason": "expired"` only for an expired invite (US3).
