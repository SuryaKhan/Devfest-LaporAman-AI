# Security Specification — LaporAman AI Command Center

## 1. Data Invariants
1. **Authenticated & Verified Writes**: Every write to `reports`, `activity`, or `admins` requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **Identity Integrity**: Every newly created `InfrastructureReport` must set `reporterId == request.auth.uid`, and `ReportActivity` must set `actorId == request.auth.uid`.
3. **Immutability**: `reporterId` and `createdAt` on `InfrastructureReport` can never be altered after creation. `ReportActivity` entries are append-only (no `update` or `delete`).
4. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation, and `updatedAt == request.time` on update.
5. **RBAC Isolation**:
   - Only verified admins (`khanayakevin@gmail.com` or UID present in `/admins/{uid}`) can list all reports, update status/department/priority/notes, or delete reports.
   - Non-admin authenticated users can only create reports attributed to themselves and read/list reports where `resource.data.reporterId == request.auth.uid`.
6. **PII Isolation**: No email addresses, phone numbers, or street addresses of reporters are stored inside `/reports/{reportId}`.
7. **Strict Schema & Bounds**: Every string field enforces `.size()` limits, enums are explicitly allowlisted, IDs match `^[a-zA-Z0-9_\\-]+$`, and `keys().hasOnly(...)` rejects shadow/ghost fields.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated List Scrape**: Unauthenticated client runs `getDocs(collection(db, 'reports'))`.
2. **Non-Admin Blanket List**: Authenticated non-admin (`user@example.com`) runs `getDocs(collection(db, 'reports'))` without `where('reporterId', '==', uid)`.
3. **Identity Spoofing on Create**: Authenticated user creates a report with `reporterId: 'other-uid-999'`.
4. **Shadow Field Injection**: User creates a report including an extra ghost field `isVerifiedByGov: true`.
5. **Unverified Email Spoofing**: Token has `email: 'khanayakevin@gmail.com'` but `email_verified: false` attempting admin list or update.
6. **Non-Admin Status Escalation**: Regular user attempts `updateDoc` to change `status` from `'received'` to `'resolved'`.
7. **Immutable Field Tampering**: Admin or user attempts `updateDoc` altering `reporterId` or `createdAt`.
8. **Backdated Timestamp Attack**: Client sends `createdAt: new Date('2020-01-01')` instead of `serverTimestamp()`.
9. **Resource Exhaustion (1MB String Poisoning)**: Client attempts to create a report with a 5,000-character `title` or malformed 500-char `reportId`.
10. **Invalid Enum Value Poisoning**: Admin or user attempts to set `priority: 'critical_max'` or `status: 'deleted'`.
11. **Orphaned Activity Log**: User creates `/reports/nonexistent-id/activity/act1` without a valid parent report.
12. **Self-Privilege Escalation**: Non-admin attempts `setDoc(doc(db, 'admins', myUid), { role: 'admin', ... })`.
