export {
  decryptSecret,
  DEFAULT_DB,
  encryptSecret,
  flushCloudStore,
  getDatabaseDriverInfo,
  hashPassword,
  hydrateDbFromCloud,
  isCloudStoreConfigured,
  loadDb,
  maskSecretHint,
  sanitizeSender,
  sanitizeUser,
  saveDb,
  signToken,
  verifyPassword,
  verifyToken,
} from './database.js';

export type {
  GatewayDatabase,
  StoredGmailSender,
  StoredNotification,
  StoredOtpLog,
  StoredSiteSettings,
  StoredUser,
  StoredWebhook,
} from './database.js';
