# Security Specification (Phase 0) — Sangkhlaburi Hospital AR System

## 1. Data Invariants
1. **Identity & Email Verification**: All read and write operations require `request.auth != null` and `request.auth.token.email_verified == true`.
2. **No Self-Assigned Admin/Role Escalation**: A non-bootstrapped user creating their own `/users/{uid}` document cannot set `role == 'admin'` or elevate their role above an admin-created `/user_invites/{inviteId}` record; uninvited self-registrations are strictly locked to `role: 'claim'` and `status: 'pending'`.
3. **PII Isolation**: `/users/{uid}` documents contain staff emails and are readable (`get`) only by the owner (`uid == request.auth.uid`) or an `admin`. Listing `/users` is strictly restricted to `admin`.
4. **Master Gate & Relational Integrity**:
   - Every `/debtors/{debtorId}/attachments/{attachmentId}` requires the parent `/debtors/{debtorId}` document to exist.
   - Every `/payments/{paymentId}` requires the referenced `debtorId` to exist in `/debtors/{debtorId}` and must update the parent debtor atomically (`getAfter`).
5. **Terminal State Locking**: Once a debtor record reaches `status == 'paid'` or `'cancelled'`, non-admin claim officers cannot modify its amount or details; only `admin` can override or correct terminal states.
6. **Temporal & Immutability Integrity**: `createdAt` and `createdBy` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
7. **Volumetric Bounds**: Every string has strict `.size()` limits, attachment `dataUrl` is capped at 600,000 bytes, and all document IDs match `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Spoof**: User with `email: "sellexrmunswysud@gmail.com"` and `email_verified: false` tries to write `/users/{uid}` -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin**: Non-admin user creates `/users/{uid}` with `role: "admin", status: "active"` -> `PERMISSION_DENIED`.
3. **Role Escalation Update**: Active `claim` user updates their own `/users/{uid}` to set `role: "director"` -> `PERMISSION_DENIED`.
4. **PII Scraping**: `finance` user tries to `list` `/users` or `get` another staff member's `/users/{otherUid}` -> `PERMISSION_DENIED`.
5. **Shadow Ghost Field on Debtor**: Authenticated `claim` user creates `/debtors/{id}` with extra field `isApproved: true` -> `PERMISSION_DENIED`.
6. **Identity Spoofing on Debtor**: `claim` user creates `/debtors/{id}` with `createdBy: "other_uid"` -> `PERMISSION_DENIED`.
7. **Client Timestamp Tampering**: `claim` user creates `/debtors/{id}` with backdated `createdAt` != `request.time` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: User creates `/debtors/bad$id..hack` or 1.5KB ID string -> `PERMISSION_DENIED`.
9. **Payment Without Atomic Parent Update**: `finance` user creates `/payments/{id}` without updating parent `/debtors/{debtorId}` `paidAmount`/`updatedAt` in the same batch -> `PERMISSION_DENIED`.
10. **Claim Officer Recording Fake Payment**: `claim` user tries to update `paidAmount` on `/debtors/{id}` -> `PERMISSION_DENIED`.
11. **Terminal State Mutation**: `claim` user tries to edit `amount` on a `debtor` whose `status == 'paid'` -> `PERMISSION_DENIED`.
12. **Oversized Attachment / Orphaned Attachment**: User creates `/debtors/nonexistent/attachments/att1` or attaches `dataUrl` > 600KB -> `PERMISSION_DENIED`.
