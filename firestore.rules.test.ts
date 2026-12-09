/**
 * Adversarial Dirty Dozen verification test specification for firestore.rules.
 * Run against Firebase Rules Unit Testing / Emulator when available.
 */
export const DIRTY_DOZEN_CASES = [
  {
    name: '01. Self-Admin Escalation on /users/{uid}',
    path: '/users/user_1',
    operation: 'create',
    payload: { uid: 'user_1', role: 'admin', status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02. Ghost Field Injection on /gmail_senders/{id}',
    path: '/gmail_senders/sender_1',
    operation: 'create',
    payload: { id: 'sender_1', ownerId: 'user_1', isAdminOverride: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03. Cross-Owner List Scraping on /otp_logs',
    path: '/otp_logs',
    operation: 'list',
    payload: { queryWithoutOwnerFilter: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04. PII Cross-Read on /users/{victimUid}',
    path: '/users/victim_1',
    operation: 'get',
    payload: { authUid: 'attacker_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05. Path ID Poisoning on /gmail_senders/{badId}',
    path: '/gmail_senders/bad$id',
    operation: 'create',
    payload: { id: 'bad$id', ownerId: 'user_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06. Immutability Tampering on /otp_logs/{id}',
    path: '/otp_logs/otp_1',
    operation: 'update',
    payload: { ownerId: 'another_user' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07. Timestamp Forgery on /otp_logs/{id}',
    path: '/otp_logs/otp_1',
    operation: 'create',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08. Terminal State Reversal on /otp_logs/{id}',
    path: '/otp_logs/otp_1',
    operation: 'update',
    payload: { status: 'sent' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09. Unverified Email Spoofing on Admin Access',
    path: '/site_settings/global',
    operation: 'update',
    payload: { email: 'mrbattle1234@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Settings Defacement by Non-Admin',
    path: '/site_settings/global',
    operation: 'update',
    payload: { websiteName: 'Hacked' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Notification Spoofing by Non-Admin',
    path: '/notifications/notif_1',
    operation: 'create',
    payload: { targetUid: 'all', title: 'Phishing' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Type Poisoning on User Theme Update',
    path: '/users/user_1',
    operation: 'update',
    payload: { activeTheme: 'neon_invalid' },
    expected: 'PERMISSION_DENIED',
  },
];
