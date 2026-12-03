# Helpdesk workflow

A ticket starts with a request for help, enters a support queue and ends when the requester confirms the resolution. The implemented contract is in [openapi.yaml](openapi.yaml), data relationships in [helpdesk.dbml](helpdesk.dbml), and account/profile/selection integration in [frontend-integration.md](frontend-integration.md).

## People and organization

| Concept             | Responsibility                                      |
| ------------------- | --------------------------------------------------- |
| Requester           | Person needing help                                 |
| Assignee            | Agent currently responsible for the ticket          |
| Support team        | Queue and group handling requests                   |
| Branch              | Location receiving the service                      |
| Department          | Shared organizational unit, independent of branches |
| Category            | Ticket topic; may suggest a default team            |
| Role and permission | Authorized operations                               |

A person may be a requester on one ticket and an assignee on another. Membership alone does not grant permission. A ticket retains its service branch when the requester changes memberships.

## Authentication and scope

Accounts are provisioned through fixed-role `/user/*` routes; `/auth/sign-up` remains a requester compatibility route. Provisioning requires permission and a manager/administrator role. Managers may grant only their own branches. Credential, user and relationships are created atomically.

Login sets HttpOnly `access_token` and `refresh_token` cookies. Validation uses `GET /auth/validate`; access renewal uses `POST /auth/refresh`; logout revokes the current refresh session and clears cookies. Password recovery uses `/auth/forgot-password` and `/auth/reset-password`.

Every protected request reloads the user, roles, permissions, branches and team memberships. `CurrentUserService` exposes request-scoped identity and authorization. `TicketVisibilityService` applies branch/team scope before filtering, counting and pagination, and checks individual ticket and internal-content access. Concurrent requests do not share user context.

| Default role | Access                                                                                                                                                |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user`       | Read active catalogs, open tickets in own branches, read/participate in own tickets; edit open requests and cancel/reopen/confirm as allowed by state |
| `agent`      | Also support tickets in both own branches and own teams, assign tickets, change priority and use internal notes                                       |
| `manager`    | Also manage catalogs and members, support own branch queues, open tickets for people in the branch and provision requesters/agents                    |
| `admin`      | General administration and all queues; manual resolution confirmation still belongs to the requester                                                  |

Permissions are defined in `src/permissions/permissions.map.ts`. `manage.manage` bypasses route policies. Resource permissions still combine with domain rules. The startup seed synchronizes permissions when enabled; installations with seeding disabled must provision them explicitly.

`ticket_support`, `ticket_assignment`, `ticket_priority`, `ticket_on_behalf` and `ticket_internal` control their respective operations. A requester keeps access to their own tickets after a branch move. Support access requires appropriate branch and team scope; managers cover their branches.

`GET /tickets/my-pending` is the authenticated operator's active assignment queue. It includes `open`, `in_progress` and `pending` only, requires support permission and applies support scope even when the operator is also the requester. Assignment is independent from opening a request.

Listings return `items`, `page`, `pageSize`, `totalItems` and `totalPages`. Defaults are page 1 and size 20; maximum size is 100. Authorization, internal visibility and overdue filters precede pagination.

## Preparing support

Create teams, eligible support memberships, categories and optional SLA policies before using ticket workflows. Catalogs have list/detail/create/update routes; memberships have list/add/remove routes. Available-user search revalidates support eligibility and operator branch scope. Team/category descriptions allow up to 1,000 characters, with null allowed when clearing them on update.

Deactivation blocks new use and retains historical relationships. Changing a category's default team does not reassign existing tickets. Removing a member with nonterminal assigned tickets returns 409.

## Ticket lifecycle

```mermaid
flowchart TD
    A[Requester opens ticket] --> B[Open queue]
    B --> C[Assign team and agent]
    C --> D[Start work]
    D --> E{Waiting required?}
    E -->|Yes| F[Pending with reason]
    F -->|Resume or awaited requester replies| D
    E -->|No| G[Publish resolution]
    G --> H{Requester confirms?}
    H -->|Yes| I[Close]
    H -->|Issue persists| J[Reopen with reason]
    J --> D
    G -->|Configured auto-close deadline| I
```

`POST /tickets` requires title, description and branch. Title is limited to 200 characters; description to 5,000; both must contain non-whitespace. Category, team, priority, related ticket and SLA policy are optional. Default priority is `medium`, initial state `open`, and the assignee starts null. The category may supply an active default team. A different requester requires `ticket_on_behalf` permission.

`PATCH /tickets/:ticketId/assignment` sets team/assignee; the team must be active and the assignee a member. Self-assignment uses the current user's technical ID. Starting work is a separate operation requiring valid assignment. A transfer that removes the assignee from `in_progress`/`pending` returns the ticket to `open` and compensates an open requester-wait pause. Changing priority requires a reason and does not recalculate SLA.

`PATCH /tickets/:ticketId` edits title, description and category only. Requesters can edit their own open tickets; authorized support can edit nonterminal tickets. Workflow fields require dedicated operations.

| Current state                    | Operation                                         | Next state    |
| -------------------------------- | ------------------------------------------------- | ------------- |
| `open`                           | Start with valid assignment                       | `in_progress` |
| `in_progress`                    | Wait with reason                                  | `pending`     |
| `pending`                        | Resume or awaited requester's public reply        | `in_progress` |
| `pending`                        | Change pending reason                             | `pending`     |
| `in_progress`, `pending`         | Remove assignee during transfer                   | `open`        |
| `in_progress`, `pending`         | Resolve with public resolution                    | `resolved`    |
| `resolved`                       | Reopen with reason and valid assignment           | `in_progress` |
| `resolved`                       | Requester confirms or auto-close deadline arrives | `closed`      |
| `open`, `in_progress`, `pending` | Cancel with reason                                | `cancelled`   |

Public comments are visible to authorized participants; internal notes require support permission and scope. Comments are allowed on nonterminal tickets. A public reply by the awaited requester resumes work atomically. A comment on a resolved ticket does not reopen it.

| Pending reason       | Meaning                                  | Pauses SLA |
| -------------------- | ---------------------------------------- | ---------- |
| `awaiting_requester` | Information/action needed from requester | Yes        |
| `awaiting_supplier`  | Waiting on a supplier                    | No         |
| `scheduled_work`     | Work scheduled for later                 | No         |

Resolving publishes a public comment, sets `resolvedAt`, clears pending reason and opens confirmation waiting when SLA applies. The requester can confirm or reopen; authorized support can reopen on their behalf. Reopening preserves the previous resolution/dates in history and clears the current resolution, `resolvedAt` and `autoCloseAt`.

`TICKET_AUTO_CLOSE_HOURS` is an integer elapsed-hour duration; 0 disables new schedules. The scheduler checks eligible tickets every minute in batches of up to 100, revalidates under lock and records a null actor. It is independent from the resolution SLA and HTTP user context.

Closed/cancelled tickets are read-only. A later request can reference the earlier ticket through `relatedTicketId`.

## SLA duration and pauses

An active policy matching the initial priority supplies a positive resolution duration in elapsed minutes, including nights, weekends and holidays. Each ticket copies the policy duration at creation and calculates `slaDueAt`. Policy edits and priority changes do not change the copied duration or deadline. Without SLA, policy/duration/deadline are null and no pause records are created.

Each pause has `startedAt`, nullable `endedAt` and a reason. There is at most one open pause per ticket. Repeating a wait reason does not restart a pause. Resuming, directly resolving requester waiting or returning it to an unassigned queue closes and compensates that wait. Resolving opens `awaiting_closure`; reopening compensates that interval. Closing/cancelling closes the pause without extending the deadline.

| Time  | Event                          | Deadline                           |
| ----- | ------------------------------ | ---------------------------------- |
| 09:00 | Open with an eight-hour policy | 17:00                              |
| 11:00 | Wait for requester             | 17:00, paused                      |
| 13:00 | Requester replies              | 19:00                              |
| 16:00 | Resolve and await confirmation | 19:00; evaluation at 16:00         |
| 18:00 | Requester reopens              | 21:00                              |
| 20:00 | Resolve again                  | 21:00; within target               |
| 20:30 | Requester confirms             | 21:00; evaluation remains at 20:00 |

`isOverdue` is false for cancelled tickets or tickets without SLA. Resolved/closed tickets compare `resolvedAt` with `slaDueAt`. Active tickets compare the open pause's `startedAt`, or current time without a pause. An existing overdue state survives pausing and never blocks work.

`GET /tickets/:ticketId/sla-pauses` lists intervals; no manual pause/deadline editing route exists. Ticket changes, pause changes, deadline compensation and history are committed in one transaction, preventing double-counting.

## Attachments and history

Upload using `POST /tickets/:ticketId/attachments`. With `commentId`, the file inherits the accessible comment's visibility; without it, the file is public to authorized ticket participants. Internal files require an internal note. The composite foreign key ensures the comment belongs to the same ticket.

Metadata includes original name, MIME, normalized extension, size and uploader. Physical storage uses encrypted content and an unexposed random storage key. Download checks ticket/comment access and returns decrypted content. Soft-deleted files are excluded from normal lists/downloads. Transaction failure removes any newly stored file.

`GET /tickets/:ticketId/history` lists immutable workflow events. Internal events and payloads are filtered for requesters. `audit_log` records technical changes; `ticket_history` explains workflow events. Passwords, credential ciphertext, hashes and tokens are redacted from technical audit changes.

## Verification

Run `npm run build` and `npm test -- --runInBand`. HTTP integration tests require a dedicated PostgreSQL database with all migrations applied, `NODE_ENV=test`, authentication/encryption settings and a temporary upload directory. See [../TESTS.md](../TESTS.md). The test suite raises the request limit only inside tests.
