# Security Specification — Smart OTP API Firestore Rules

## 1. Data Invariants
1. A `UserAccount` document at `/users/{uid}` may only be created by the matching authenticated user (`request.auth.uid == uid`), with `role == 'user'` and `status == 'active'` enforced to prevent privilege escalation.
2. PII (`email`, `apiKey`, `webhookSecret`) in `/users/{uid}` is readable strictly by the owning user (`request.auth.uid == uid`) or a verified Admin.
3. Public shareable links read from `/public_profiles/{profileSlug}` which contains zero PII (no email, no API keys, no webhook secrets).
4. A `GmailSender`, `OtpLog`, or `WebhookConfig` document must bind `ownerId == request.auth.uid` on creation, and `ownerId` and `createdAt` are immutable across updates.
5. `OtpLog` terminal state locking: once `status` transitions to `'verified'` or `'expired'`, non-admin users cannot revert or alter the outcome.
6. Only verified Admins (`isAdmin()`) may create `notifications`, modify `site_settings`, or manage `/admins/{uid}`.
7. Every `createdAt` / `updatedAt` timestamp must equal `request.time`.

## 2. The Dirty Dozen Adversarial Payloads
1. **Self-Admin Escalation**: Creating `/users/attacker` with `{ role: 'admin', ... }` -> `PERMISSION_DENIED`.
2. **Ghost Field Injection**: Creating `/gmail_senders/s1` with an extra shadow key `{ isAdminOverride: true }` -> `PERMISSION_DENIED`.
3. **Cross-Owner List Scraping**: Listing `/otp_logs` without filtering by `ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
4. **PII Cross-Read**: Reading `/users/victimUid` as another authenticated user -> `PERMISSION_DENIED`.
5. **Path ID Poisoning**: Creating `/gmail_senders/bad$id/../../../etc` or 200-char ID -> `PERMISSION_DENIED`.
6. **Immutability Tampering**: Updating `/otp_logs/otp1` to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Creating `/otp_logs/otp1` with a backdated `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
8. **Terminal State Reversal**: Non-admin updating an `OtpLog` from `status: 'verified'` back to `'sent'` -> `PERMISSION_DENIED`.
9. **Unverified Email Spoofing**: Token claiming admin email with `email_verified: false` -> `PERMISSION_DENIED`.
10. **Settings Defacement**: Non-admin writing to `/site_settings/global` -> `PERMISSION_DENIED`.
11. **Notification Spoofing**: Non-admin creating `/notifications/n1` -> `PERMISSION_DENIED`.
12. **Type Poisoning**: Updating `activeTheme` to an invalid string `'neon'` or `123` -> `PERMISSION_DENIED`.
