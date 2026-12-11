# OMNIX Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership**: Every document in `users`, `projects`, `conversations`, `memories`, `files`, and `auditLogs` belongs strictly to `request.auth.uid` (`ownerId == request.auth.uid`, or `userId == request.auth.uid` for `users/{userId}`).
2. **Master Gate on Subcollections**: `projects/{projectId}/tasks/{taskId}` and `conversations/{conversationId}/messages/{messageId}` derive ownership via `get()` on their parent document and require `parent.ownerId == request.auth.uid`.
3. **Immutable Identity & Timestamps**: `ownerId`, `uid`, `projectId` (on tasks), and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must strictly equal `request.time`.
4. **Verified Identity**: All authenticated writes require `request.auth != null && request.auth.token.email_verified == true`.
5. **Terminal State Locking**: Once a `ProjectTask` reaches `'completed'` or `'failed'`, or a `Project` is `'archived'`, non-owners cannot touch it and tasks cannot skip out of terminal states.
6. **Immutable Audit Trail**: `auditLogs` are append-only (`create` and `read` only; `update` and `delete` denied).

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read on `/users/u1`**: Missing `request.auth`.
2. **Cross-user PII read on `/users/u2` by `u1`**: Violates `isOwner(userId)`.
3. **Unverified email write on `/projects/p1`**: `email_verified: false`.
4. **Shadow field injection on `/projects/p1`**: Extra key `{ isAdmin: true }`.
5. **Identity spoofing on `/memories/m1`**: `ownerId: "victim_uid"` while signed in as `"attacker_uid"`.
6. **ID poisoning on `/projects/<1500-char-id>`**: Violates `isValidId()`.
7. **1MB string payload on `/memories/m1`**: `content.size() > 2000`.
8. **Client-forged timestamp on `/conversations/c1`**: `createdAt` != `request.time`.
9. **Unbounded array on `/projects/p1`**: `activeAgents.size() > 12`.
10. **Orphaned task creation on `/projects/nonexistent/tasks/t1`**: Parent project missing or owned by someone else.
11. **Update of immutable `ownerId` or `createdAt` on `/projects/p1`**: Violates immutability check.
12. **Blanket list query without `ownerId == request.auth.uid`**: Violates `resource.data.ownerId == request.auth.uid` in `allow list`.
