# JARVIS Firestore Security Specification

## 1. Data Invariants
1. Owner profiles at `/users/{userId}` can only be read, created, updated, or deleted by the verified Firebase user whose `request.auth.uid == userId` and `email_verified == true`.
2. Listing `/users` is globally denied to prevent user enumeration or PII scraping.
3. Long-term memories at `/users/{userId}/memories/{memoryId}` require an existing parent `/users/{userId}` profile and enforce `ownerId == request.auth.uid`.
4. Conversations at `/users/{userId}/conversations/{conversationId}` require an existing parent `/users/{userId}` profile and enforce `ownerId == request.auth.uid`.
5. Messages at `/users/{userId}/conversations/{conversationId}/messages/{messageId}` require an existing parent conversation owned by `request.auth.uid` (Master Gate via `get()`), immutable `createdAt`, immutable `ownerId`/`conversationId`, and strictly bounded citation arrays (`<= 15`).
6. Notes and reminders at `/users/{userId}/notes/{noteId}` require an existing parent `/users/{userId}` profile, enforce `ownerId == request.auth.uid`, and lock immutable `ownerId` and `createdAt`.
7. All `create` and `update` operations require server-validated timestamps (`request.time`), strict field allowlists (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly()` on update), and valid path IDs (`isValidId()`).

## 2. Dirty Dozen Adversarial Payloads
1. Cross-owner profile read (`GET /users/otherUid` as `userA`) -> `PERMISSION_DENIED`
2. Unverified email spoofing (`email_verified: false` attempting `CREATE /users/userA`) -> `PERMISSION_DENIED`
3. Shadow field injection on profile (`isAdmin: true` in `CREATE /users/userA`) -> `PERMISSION_DENIED`
4. Forged timestamp on profile (`createdAt` set to past client timestamp) -> `PERMISSION_DENIED`
5. Orphaned memory write (`CREATE /users/userA/memories/mem1` before `/users/userA` exists) -> `PERMISSION_DENIED`
6. Memory owner spoofing (`ownerId: "userB"` inside `/users/userA/memories/mem1`) -> `PERMISSION_DENIED`
7. Oversized memory content (> 1000 chars) -> `PERMISSION_DENIED`
8. Path variable poisoning (`conversationId` > 128 chars or containing invalid symbols) -> `PERMISSION_DENIED`
9. Message parent bypass (`CREATE` message under non-existent `conversationId`) -> `PERMISSION_DENIED`
10. Unbounded citation array (> 15 elements or non-string first element) -> `PERMISSION_DENIED`
11. Immutable field mutation (`UPDATE` message changing `content` or `role`) -> `PERMISSION_DENIED`
12. Blanket user collection list (`LIST /users`) -> `PERMISSION_DENIED`
