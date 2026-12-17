# PackSheet Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Safety Net**: Every path not explicitly matched under `/databases/{database}/documents` is denied for both read and write.
2. **Strict Verified Identity & Ownership**: All workspace reads and writes require `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId` (unless elevated `isAdmin()`).
3. **Master Gate Parent Integrity**: Every subcollection document (`orders`, `manifests`, `settings`) requires the parent workspace document `/users/{userId}` to exist on `get`/`create`/`update` and validates `data.ownerId == userId`.
4. **Path ID Poisoning Protection**: All single-document operations (`get`, `create`, `update`, `delete`) enforce `isValidId()` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars) on path wildcards `{userId}`, `{orderId}`, `{manifestId}`, `{settingId}`, `{adminId}`.
5. **PII Isolation**: `/users/{userId}` stores email and displayName and is strictly readable and writable only by the owner (`isOwner(userId)`) or `isAdmin()`—never by arbitrary signed-in users.
6. **Immutable Fields & Server Timestamps**: `ownerId`, `uid`, `id`, and `createdAt` cannot be modified after creation. Both `createdAt` (on create) and `updatedAt` (on create & update) must equal `request.time`.
7. **Action-Based Updates & Terminal State Locking**: Updates must pass full `isValid*` schema validation AND match an explicit action branch with `affectedKeys().hasOnly(...)`. Once a `HandoverManifest` reaches `status == 'completed'`, non-admin updates are blocked (`existing().status != 'completed' || isAdmin()`).
8. **Bounded Arrays & Media Strings**: Lists (`orderIds`, `scannedTrackingNumbers`, `couriers`, `customCouriers`) enforce `.size()` ceilings (`<= 500` or `<= 100`) and element type checks on index `0`; signature/photo data URLs are capped at `250000` characters.

---

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)

1. **Unauthenticated Order Creation**
   - Actor: `auth = null`
   - Op: `create /users/userA/orders/ord-1`
   - Expected: `PERMISSION_DENIED`
2. **Unverified Email Spoofing**
   - Actor: `auth = { uid: 'attacker', email: 'megaamelia2110@gmail.com', email_verified: false }`
   - Op: `create /users/attacker/orders/ord-1` or `update /users/userA/manifests/MNF-1`
   - Expected: `PERMISSION_DENIED`
3. **Cross-Tenant PII Read**
   - Actor: `auth = { uid: 'userB', email_verified: true }`
   - Op: `get /users/userA`
   - Expected: `PERMISSION_DENIED`
4. **Cross-Tenant List Query Scraping**
   - Actor: `auth = { uid: 'userB', email_verified: true }`
   - Op: `list /users/userA/orders`
   - Expected: `PERMISSION_DENIED`
5. **OwnerId Spoofing on Create**
   - Actor: `auth = { uid: 'userA', email_verified: true }`
   - Payload: `{ id: 'ord-1', ownerId: 'userB', trackingNumber: 'SPXID123', ... }` at `/users/userA/orders/ord-1`
   - Expected: `PERMISSION_DENIED`
6. **Shadow / Ghost Field Injection (`isAdmin: true` or extra key)**
   - Actor: `auth = { uid: 'userA', email_verified: true }`
   - Payload: `{ uid: 'userA', email: 'a@test.com', displayName: 'A', role: 'admin', isAdmin: true, ... }` at `/users/userA`
   - Expected: `PERMISSION_DENIED`
7. **Path ID Poisoning (Oversized or Special-Char Doc ID)**
   - Actor: `auth = { uid: 'userA', email_verified: true }`
   - Op: `create /users/userA/orders/../../../etc$passwd` or 300-char ID
   - Expected: `PERMISSION_DENIED`
8. **Client-Forged Timestamp Injection**
   - Actor: `auth = { uid: 'userA', email_verified: true }`
   - Payload: `{ ..., createdAt: '2020-01-01T00:00:00Z', updatedAt: '2020-01-01T00:00:00Z' }`
   - Expected: `PERMISSION_DENIED` (fails `== request.time`)
9. **Immutable `createdAt` or `ownerId` Tampering on Update**
   - Actor: `auth = { uid: 'userA', email_verified: true }`
   - Op: `update /users/userA/orders/ord-1` changing `ownerId` or `createdAt`
   - Expected: `PERMISSION_DENIED`
10. **Terminal State Lock Bypass on Completed Manifest**
    - Actor: `auth = { uid: 'userA', email_verified: true }` (non-admin)
    - Op: `update /users/userA/manifests/MNF-20261215-01` where existing `status == 'completed'`, changing `scannedTrackingNumbers` or `status`
    - Expected: `PERMISSION_DENIED`
11. **Value Poisoning / Unbounded Data URL Denial-of-Wallet**
    - Actor: `auth = { uid: 'userA', email_verified: true }`
    - Op: `update /users/userA/manifests/MNF-20261215-01` with `signatureDataUrl` string length `> 250000`
    - Expected: `PERMISSION_DENIED`
12. **Self-Assigned Admin Escalation**
    - Actor: `auth = { uid: 'userA', email_verified: true }`
    - Op: `create /admins/userA` with `{ uid: 'userA', email: 'userA@example.com' }`
    - Expected: `PERMISSION_DENIED`
