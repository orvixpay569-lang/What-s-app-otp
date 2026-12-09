import type { EmailThemeId } from '../lib/emailThemes';

export interface UserAccount {
  uid: string;
  firstName: string;
  lastName: string;
  email: string;
  telegramUsername: string;
  telegramVerified: boolean;
  apiKey: string;
  webhookSecret: string;
  webhookUrl: string;
  profileSlug: string;
  activeTheme: EmailThemeId;
  defaultCampaignName?: string;
  defaultExpiry?: '10m' | '30m' | '1h' | '10h' | '24h';
  defaultDigits?: 4 | 5 | 6;
  senderDisplayName?: string;
  customSubjectTemplate?: string;
  status: 'active' | 'suspended';
  apiStatus?: 'active' | 'banned';
  emailVerified?: boolean;
  role: 'user' | 'admin';
  authProvider: 'password' | 'google';
  createdAt: string;
  updatedAt: string;
}

export interface GmailSender {
  id: string;
  ownerId: string;
  title: string;
  email: string;
  method: 'oauth' | 'app_password' | 'whatsapp';
  waConnected?: boolean;
  hasOAuthToken?: boolean;
  hasAppPassword?: boolean;
  isActive: boolean;
  rotationOrder: number;
  otpsSent: number;
  otpsVerified: number;
  lastUsedAtMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface OtpLog {
  id: string;
  ownerId: string;
  senderId: string;
  senderEmail: string;
  campaignName: string;
  recipientEmail: string;
  maskedCode: string;
  digits: 4 | 5 | 6;
  expiryLabel: '10m' | '30m' | '1h' | '10h' | '24h';
  expiresAtMs: number;
  theme: EmailThemeId;
  status: 'sent' | 'verified' | 'expired' | 'failed';
  deliveryNote?: string;
  dispatchMs?: number;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  websiteUrl: string;
  lastStatus: string;
  lastResponseCode: number;
  lastTriggeredAtMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  targetUid: string;
  title: string;
  message: string;
  createdBy: string;
  createdAt: string;
}

export interface SiteSettings {
  websiteName: string;
  logoUrl: string;
  defaultExpiry: '10m' | '30m' | '1h' | '10h' | '24h';
  defaultDigits: 4 | 5 | 6;
  telegramBotTokenSet: boolean;
  signupOtpSenderEmail?: string;
  signupOtpAppPasswordSet?: boolean;
  signupOtpAppPasswordHint?: string;
  signupOtpEnabled?: boolean;
  signupOtpApiUrl?: string;
  signupOtpApiKeySet?: boolean;
  signupOtpApiKeyHint?: string;
  updatedAt: string;
}
