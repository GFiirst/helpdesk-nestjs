# Frontend integration

The backend contracts below are implemented. [openapi.yaml](openapi.yaml) is the API reference; [system-flow.md](system-flow.md) describes ticket behavior. Requests use HttpOnly authentication cookies. Payload and query DTOs reject unknown fields with 400.

## Assigned work

`GET /tickets/my-pending?page=1&pageSize=20` returns only tickets assigned to the authenticated operator in `open`, `in_progress` or `pending`. It requires `ticket_support.update`. The server applies support branch/team scope, assignment and status before counting and pagination, then orders by creation time and ID descending.

This queue is separate from the `pending` workflow state. Unassigned tickets, other operators' tickets and terminal/resolved tickets are excluded. Being the requester does not make someone the assignee. Agents can still open tickets for themselves.

Only `page` and `pageSize` are accepted; the client cannot supply an assignee. Pagination defaults to 1/20, with a maximum page size of 100.

## Account provisioning

All routes use `{ name, email, password, branches: UUID[] }`. Name is trimmed, required and limited to 200 characters; email is trimmed, lowercased and limited to 255; password is 5–100 characters without trimming. Branches must be a nonempty array of distinct version-4 UUIDs referring to existing branches.

| Route                  | Fixed role | Authorized operator, with effective `user.create` permission |
| ---------------------- | ---------- | ------------------------------------------------------------ |
| `POST /user/requester` | `user`     | Manager or administrator                                     |
| `POST /user/agent`     | `agent`    | Manager or administrator                                     |
| `POST /user/manager`   | `manager`  | Administrator                                                |
| `POST /user/admin`     | `admin`    | Administrator                                                |

Managers may grant only their own branches. Administrators may grant any existing branch. Credential, user, role and memberships are committed together. Email conflicts return 409, including concurrent duplicates. Role fields in the body are rejected. `POST /auth/sign-up` remains a compatibility alias for requester provisioning with the same authorization and branch restrictions. These routes do not change existing users' roles.

## Selecting people

`GET /support-teams/:teamId/available-users?search=&page=1&pageSize=20` requires `support_team.update` and an active team. It returns existing, nondeleted users with active credentials, effective support permission and a branch in the operator's administration scope; administrators have global scope. Existing team members are excluded. Availability means eligible for membership, not online or idle.

`GET /users/requesters?branchId=UUID&search=&page=1&pageSize=20` requires `ticket_on_behalf.create`, validates the selected branch and returns users belonging to it. It does not expose an unrestricted user directory.

Both routes return only:

```json
{
  "items": [
    {
      "id": "00000000-0000-4000-8000-000000000005",
      "name": "Alex Morgan",
      "email": "alex.morgan@example.com",
      "roles": ["agent"]
    }
  ],
  "page": 1,
  "pageSize": 20,
  "totalItems": 1,
  "totalPages": 1
}
```

Search accepts up to 200 characters and matches partial names/emails case-insensitively. Authorization, branch scope, membership exclusion and support eligibility are applied in SQL first. Since email is encrypted, at most 10,000 authorized eligible candidates are loaded and decrypted in memory per request; matching precedes counting and pagination. The query fetches at most 10,001 candidates to detect overflow. A larger directory returns 422 instead of truncated results. This temporary strategy uses O(N) memory and email decryptions per request and requires an appropriate search index before expanding beyond the cap. The global request limiter also applies. Ciphertext is never searched with `ILIKE`.

Continue using `PUT /support-teams/:teamId/members/:userId` and `DELETE` on the same path. Adding revalidates support permission and branch eligibility. Removing remains blocked while nonterminal tickets are assigned. Multi-select additions use one request per person and may partially succeed; retain failed selections for retry.

Use IDs as technical keys and HTTP parameters. Display names and emails in selection controls, preserving selections across searches. User UUIDs should not appear in labels, placeholders or user-facing messages.

## Description limits

| Resource        | Maximum          | Operations        |
| --------------- | ---------------- | ----------------- |
| Ticket          | 5,000 characters | Create and update |
| Support team    | 1,000 characters | Create and update |
| Ticket category | 1,000 characters | Create and update |

Ticket descriptions remain required and must contain a non-whitespace character. Team/category descriptions are optional and may be cleared with `null` on update. Excess input returns 400 without truncation. These limits do not apply to comments, reasons or resolutions. Existing text is preserved; no database length restriction or data rewrite is introduced.

## Branch addresses and editing

`POST /branches/create` accepts `{ name, address }`. Both are trimmed and nonblank; name is limited to 200 characters and address to 500. Administrative permission and `ADMIN_BRANCH` membership are required.

`PATCH /branches/:branchId` accepts `{ name?, address? }`, with at least one recognized field and the same authorization. It rejects null, blank or oversized values and unknown fields. Missing fields retain their values. Returns the updated branch while preserving its ID and relationships. Missing branches return 404; duplicate names on another branch return 409. The current branch name is not a duplicate. Renaming `ADMIN_BRANCH` returns 409 because authorization depends on its name; its address can be changed.

Creation, `GET /branches` and `GET /branches/all` include `address`. The public list still excludes the administrative branch. Migration `AddBranchAddressAndAuthVersion1796313600000` adds nullable `varchar(500)` address data. Legacy rows retain `null`; display “Address not provided”. No addresses are invented, and name-only legacy edits preserve a missing address.

The frontend may show a clickable branch name and address, with editing in a details dialog. A single full-address field is sufficient. Maps integration belongs to the frontend and is independent of saving text. Do not persist iframe HTML, arbitrary map URLs, coordinates or API keys in the branch record.

## Self-service profile

`GET /users/me` returns `{ id, name, email, roles }` for the authenticated user. Every authenticated role can use it without administrative user permissions.

`PATCH /users/me` accepts only `{ name?, email?, newPassword? }`, with at least one field. Name is trimmed, nonblank and limited to 200 characters. Email is trimmed, lowercased, valid and limited to 255. Password is 5–100 characters and is not trimmed; omit it when empty. Confirmation is a frontend check, not an API field. IDs, roles, branches, permissions and `confirmPassword` are rejected.

The update is atomic. Email remains encrypted with the existing normalized lookup hash. Uniqueness checks exclude the current credential and enforce active uniqueness in the database. A conflict returns 409 without partially changing name/password.

The result is `{ profile: { id, name, email, roles }, reauthenticationRequired }`. A name-only update preserves the session. Submitting the same normalized email also preserves it. A changed email or supplied password requires login within the previous five minutes and returns 401 when authentication is too old. Refresh preserves the original signed `authenticatedAt`; it cannot extend the recent-authentication window.

Successful credential changes increment `Credential.authVersion`, revoke all active refresh sessions, clear both cookies and return `reauthenticationRequired: true`. Access and refresh guards compare the signed version with the stored version, invalidating old tokens immediately on subsequent requests. Password reset also increments this version. Reset links carry the credential version, so changing email/password invalidates previously issued reset links. Tokens issued before this upgrade lack the required claims and require a new login. Never store or display passwords/hashes or let the profile form edit roles.

## Frontend presentation

Use English as the default language for labels, placeholders, feedback and accessibility names. Team forms can use “For example: Infrastructure” and “Responsible for branch networks, computers and printers”.

Keep a visible keyboard focus indicator, dialog close targets at least 48 × 48 px and an accessible “Close dialog” label. Sidebar menus should scroll when needed while preserving access to profile/logout on short or narrow screens. Unsaved dialog changes should be discarded on cancel; show successful profile updates in the form and require login after credential changes. These are frontend integration guidelines; this repository contains the backend API.
