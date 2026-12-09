import AddProviderModal from './AddProviderModal';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Maximize2,
  Menu,
  Monitor,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Trash2,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import { EMAIL_THEMES, EmailThemeId, renderOtpEmailHtml } from '../lib/emailThemes';
import {
  auth,
  connectGmailOAuthAccount,
  firebaseLogout,
  getCachedGmailAccessTokenForEmail,
  loadEncryptedUserBackupFromFirestore,
  saveEncryptedUserBackupToFirestore,
  syncGmailSenderToFirestore,
  syncUserAccountToFirestore,
} from '../lib/firebase';
import type {
  GmailSender,
  NotificationItem,
  OtpLog,
  SiteSettings,
  UserAccount,
} from '../types/gateway';
import { GoogleSignInButton } from './GoogleSignInButton';

type UserTab = 'dashboard' | 'apis' | 'gmails' | 'otps' | 'themes' | 'profile';

interface UserPanelProps {
  token: string;
  user: UserAccount;
  settings: SiteSettings;
  onUserUpdated: (user: UserAccount) => void;
  onLogout: () => void;
  onViewPublicProfile: (slug: string) => void;
}

export const UserPanel: React.FC<UserPanelProps> = ({
  token,
  user,
  settings,
  onUserUpdated,
  onLogout,
  onViewPublicProfile,
}) => {
  const [tab, setTab] = useState<UserTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const [senders, setSenders] = useState<GmailSender[]>(() => {
    try {
      const cached =
        localStorage.getItem('smart_otp_senders_' + user.uid) ||
        localStorage.getItem('smart_otp_senders_email_' + user.email.toLowerCase());
      if (cached) {
        const parsed = JSON.parse(cached) as GmailSender[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage read error
    }
    return [];
  });
  const updateAndCacheSenders = (nextSenders: GmailSender[] | ((prev: GmailSender[]) => GmailSender[])) => {
    setSenders((prev) => {
      const resolved = typeof nextSenders === 'function' ? nextSenders(prev) : nextSenders;
      try {
        const serialized = JSON.stringify(resolved);
        localStorage.setItem('smart_otp_senders_' + user.uid, serialized);
        localStorage.setItem('smart_otp_senders_email_' + user.email.toLowerCase(), serialized);
      } catch {
        // ignore storage quota errors
      }
      return resolved;
    });
  };
  const [otps, setOtps] = useState<OtpLog[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [toast, setToast] = useState<string>('');

  // APIs state
  const [webhookUrlInput, setWebhookUrlInput] = useState(user.webhookUrl || '');
  const [apiDocLang, setApiDocLang] = useState<'php' | 'js' | 'python'>('php');
  const [copiedField, setCopiedField] = useState<string>('');
  const [savingApi, setSavingApi] = useState(false);

  // Add WhatsApp multi-step modal state
  const [showAddGmail, setShowAddGmail] = useState(false);
  const [gmailStep, setGmailStep] = useState<'title' | 'method' | 'app_password' | 'oauth'>('title');
  const [newGmailTitle, setNewGmailTitle] = useState('');
  const [newGmailEmail, setNewGmailEmail] = useState('');
  const [newGmailAppPassword, setNewGmailAppPassword] = useState('');
  const [showAppPassword, setShowAppPassword] = useState(false);
  const [pastedAppPass, setPastedAppPass] = useState(false);
  const [addingGmail, setAddingGmail] = useState(false);
  const [reconnectingSenderId, setReconnectingSenderId] = useState<string | null>(null);
  const [gmailError, setGmailError] = useState('');

  // OTP Management state
  const [campaignName, setCampaignName] = useState(user.defaultCampaignName || 'Account Login OTP');
  const [expiryLabel, setExpiryLabel] = useState<'10m' | '30m' | '1h' | '10h' | '24h'>(
    user.defaultExpiry || settings.defaultExpiry || '10m'
  );
  const [digits, setDigits] = useState<4 | 5 | 6>(
    user.defaultDigits || settings.defaultDigits || 6
  );
  const [senderDisplayName, setSenderDisplayName] = useState(
    user.senderDisplayName || settings.websiteName || 'Smart WP OTP'
  );
  const [customSubjectTemplate, setCustomSubjectTemplate] = useState(
    user.customSubjectTemplate || '{otp} is your {campaign} verification code'
  );
  const [showAdvancedOtpSettings, setShowAdvancedOtpSettings] = useState(false);
  const [savingOtpSettings, setSavingOtpSettings] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [lastPreviewHtml, setLastPreviewHtml] = useState('');
  const [lastSentOtpId, setLastSentOtpId] = useState('');
  const [lastDispatchMs, setLastDispatchMs] = useState<number | null>(null);

  // OTP logs filters
  const [otpSearchQuery, setOtpSearchQuery] = useState('');
  const [otpStatusFilter, setOtpStatusFilter] = useState<
    'all' | 'sent' | 'verified' | 'expired' | 'failed'
  >('all');

  // Explicit User Confirmation Modal for WhatsApp OAuth Send
  const [pendingOAuthConfirm, setPendingOAuthConfirm] = useState<{
    senderEmail: string;
    recipient: string;
    campaignName: string;
    theme?: EmailThemeId;
  } | null>(null);

  // Verify OTP test form
  const [verifyTargetEmail, setVerifyTargetEmail] = useState('');
  const [verifyTargetOtpId, setVerifyTargetOtpId] = useState('');
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifyResultMsg, setVerifyResultMsg] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  // Themes Studio state
  const [themeCampaignPreview, setThemeCampaignPreview] = useState(
    user.defaultCampaignName || 'Login Verification'
  );
  const [themeCategoryFilter, setThemeCategoryFilter] = useState<'All' | 'Dark' | 'Light' | 'Branded'>(
    'All'
  );
  const [themePreviewDevice, setThemePreviewDevice] = useState<'desktop' | 'mobile'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 'mobile' : 'desktop'
  );
  const [themeSampleDigits, setThemeSampleDigits] = useState<4 | 5 | 6>(6);
  const [themeSampleExpiry, setThemeSampleExpiry] = useState<'10m' | '30m' | '1h'>('10m');
  const [copiedThemeOtp, setCopiedThemeOtp] = useState<string>('');
  const [copiedThemeHtml, setCopiedThemeHtml] = useState<string>('');
  const [expandedThemeId, setExpandedThemeId] = useState<EmailThemeId | null>(null);
  const [themeQuickRecipient, setThemeQuickRecipient] = useState('');
  const [sendingThemeId, setSendingThemeId] = useState<EmailThemeId | null>(null);

  // Profile state
  const [tgHandleEdit, setTgHandleEdit] = useState(user.telegramUsername || '');
  const [verifyingProfileTg, setVerifyingProfileTg] = useState(false);
  const [tgProfileInfo, setTgProfileInfo] = useState<{
    name?: string;
    userId?: string;
    photoUrl?: string;
  } | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    if (next) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3400);
  };

  const copyValue = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(''), 1800);
  };

  const syncEncryptedUserBackup = async () => {
    try {
      const resp = await fetch('/api/user/backup-blob', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const data = (await resp.json()) as { blob?: string };
        if (data.blob) {
          try {
            localStorage.setItem(`smart_otp_sealed_backup_${user.uid}`, data.blob);
            localStorage.setItem(
              `smart_otp_sealed_backup_email_${user.email.toLowerCase()}`,
              data.blob
            );
          } catch {
            // ignore storage quota errors
          }
          if (auth.currentUser && auth.currentUser.uid === user.uid) {
            await saveEncryptedUserBackupToFirestore(user.uid, data.blob);
          }
        }
      }
    } catch {
      // Non-fatal backup sync warning
    }
  };

  const restoreUserFromSealedBackup = async (): Promise<GmailSender[] | null> => {
    try {
      const firestoreBlob =
        auth.currentUser?.uid === user.uid
          ? await loadEncryptedUserBackupFromFirestore(user.uid)
          : null;
      const backupBlob =
        firestoreBlob ||
        localStorage.getItem(`smart_otp_sealed_backup_${user.uid}`) ||
        localStorage.getItem(`smart_otp_sealed_backup_email_${user.email.toLowerCase()}`);

      if (!backupBlob) return null;

      const restoreResp = await fetch('/api/auth/restore-backup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ blob: backupBlob }),
      });
      if (!restoreResp.ok) return null;

      const restored = (await restoreResp.json()) as {
        user?: UserAccount;
        senders?: GmailSender[];
      };
      if (restored.user) onUserUpdated(restored.user);
      return Array.isArray(restored.senders) ? restored.senders : null;
    } catch {
      return null;
    }
  };

  const refreshPanelData = async () => {
    setLoadingData(true);
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [meResp, gmailsResp, otpsResp] = await Promise.all([
        fetch('/api/auth/me', { headers }),
        fetch('/api/gmails', { headers }),
        fetch('/api/otps', { headers }),
      ]);

      if (meResp.ok) {
        const meData = (await meResp.json()) as {
          user?: UserAccount;
          notifications?: NotificationItem[];
        };
        if (meData.user) {
          onUserUpdated(meData.user);
          setWebhookUrlInput(meData.user.webhookUrl || '');
          if (meData.user.defaultCampaignName) setCampaignName(meData.user.defaultCampaignName);
          if (meData.user.defaultExpiry) setExpiryLabel(meData.user.defaultExpiry);
          if (meData.user.defaultDigits) setDigits(meData.user.defaultDigits);
          if (meData.user.senderDisplayName) setSenderDisplayName(meData.user.senderDisplayName);
          if (meData.user.customSubjectTemplate) {
            setCustomSubjectTemplate(meData.user.customSubjectTemplate);
          }
        }
        if (meData.notifications) setNotifications(meData.notifications);
      }

      let resolvedSenders: GmailSender[] = [];
      let serverRespondedAuthoritatively = false;
      if (gmailsResp.ok) {
        const gData = (await gmailsResp.json()) as { senders?: GmailSender[] };
        resolvedSenders = gData.senders || [];
        serverRespondedAuthoritatively = true;
      }

      // If server cold-restarted and has empty senders (or 404 user), re-hydrate permanently from sealed backup
      if (!meResp.ok || resolvedSenders.length === 0) {
        const restoredSenders = await restoreUserFromSealedBackup();
        if (restoredSenders && restoredSenders.length > 0) {
          resolvedSenders = restoredSenders;
          serverRespondedAuthoritatively = true;
        } else if (resolvedSenders.length === 0) {
          try {
            const cachedLocal =
              localStorage.getItem('smart_otp_senders_' + user.uid) ||
              localStorage.getItem('smart_otp_senders_email_' + user.email.toLowerCase());
            if (cachedLocal) {
              const parsedLocal = JSON.parse(cachedLocal) as GmailSender[];
              if (Array.isArray(parsedLocal) && parsedLocal.length > 0) {
                resolvedSenders = parsedLocal;
              }
            }
          } catch {
            // ignore storage parse failure
          }
        }
      }

      if (resolvedSenders.length > 0) {
        updateAndCacheSenders(resolvedSenders);
        void syncEncryptedUserBackup();
      } else if (serverRespondedAuthoritatively && senders.length === 0) {
        updateAndCacheSenders([]);
      }

      if (otpsResp.ok) {
        const oData = (await otpsResp.json()) as { logs?: OtpLog[] };
        setOtps(oData.logs || []);
      }
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    void refreshPanelData();
  }, [token]);

  const totalSent = otps.length;
  const totalVerified = otps.filter((o) => o.status === 'verified').length;
  const activeSendersCount = senders.filter((s) => s.isActive).length;
  const verifyRate = totalSent > 0 ? Math.round((totalVerified / totalSent) * 100) : 0;

  const activeQueueSenders = useMemo(() => {
    return senders
      .filter((s) => s.isActive)
      .sort((a, b) => a.lastUsedAtMs - b.lastUsedAtMs || a.rotationOrder - b.rotationOrder);
  }, [senders]);

  const nextSenderInQueue = activeQueueSenders[0] || null;

  const filteredOtps = useMemo(() => {
    const q = otpSearchQuery.trim().toLowerCase();
    return otps.filter((o) => {
      if (otpStatusFilter !== 'all' && o.status !== otpStatusFilter) return false;
      if (!q) return true;
      return (
        o.recipientEmail.toLowerCase().includes(q) ||
        o.campaignName.toLowerCase().includes(q) ||
        o.senderEmail.toLowerCase().includes(q)
      );
    });
  }, [otps, otpSearchQuery, otpStatusFilter]);

  const filteredThemes = useMemo(() => {
    if (themeCategoryFilter === 'All') return EMAIL_THEMES;
    return EMAIL_THEMES.filter((t) => t.category === themeCategoryFilter);
  }, [themeCategoryFilter]);

  const handleSaveWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingApi(true);
    try {
      const resp = await fetch('/api/user/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ webhookUrl: webhookUrlInput }),
      });
      const data = (await resp.json()) as { user?: UserAccount; error?: string };
      if (!resp.ok || !data.user) {
        showToast(data.error || 'Failed to update webhook URL.');
        return;
      }
      onUserUpdated(data.user);
      void syncEncryptedUserBackup();
      syncUserAccountToFirestore(data.user).catch(() => {});
      showToast('Webhook URL saved.');
    } finally {
      setSavingApi(false);
    }
  };

  const handleTestWebhook = async () => {
    setSavingApi(true);
    try {
      const resp = await fetch('/api/webhooks/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await resp.json()) as {
        result?: { status: string; code: number };
        error?: string;
      };
      if (!resp.ok) {
        showToast(data.error || 'Webhook test failed.');
        return;
      }
      showToast(
        `Webhook ping ${data.result?.status || 'done'} (HTTP ${data.result?.code ?? 0}).`
      );
    } finally {
      setSavingApi(false);
    }
  };

  const handleRotateSecret = async (field: 'rotateApiKey' | 'rotateWebhookSecret') => {
    const resp = await fetch('/api/user/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ [field]: true }),
    });
    const data = (await resp.json()) as { user?: UserAccount };
    if (resp.ok && data.user) {
      onUserUpdated(data.user);
      void syncEncryptedUserBackup();
      showToast(field === 'rotateApiKey' ? 'API key rotated.' : 'Webhook secret rotated.');
    }
  };

  const handleAddAppPasswordGmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setGmailError('');
    setAddingGmail(true);
    try {
      const resp = await fetch('/api/gmails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: newGmailTitle,
          email: newGmailEmail,
          method: 'app_password',
          appPassword: newGmailAppPassword,
        }),
      });
      const data = (await resp.json()) as {
        sender?: GmailSender;
        note?: string;
        error?: string;
      };
      if (!resp.ok || !data.sender) {
        setGmailError(data.error || 'Failed to add WhatsApp provider.');
        return;
      }
      updateAndCacheSenders((prev) => {
        const exists = prev.some((s) => s.id === data.sender!.id);
        return exists
          ? prev.map((s) => (s.id === data.sender!.id ? data.sender! : s))
          : [...prev, data.sender!];
      });
      syncGmailSenderToFirestore(data.sender).catch(() => {});
      void syncEncryptedUserBackup();
      setShowAddGmail(false);
      setNewGmailTitle('');
      setNewGmailEmail('');
      setNewGmailAppPassword('');
      setGmailStep('title');
      showToast(data.note ? `WhatsApp added (${data.note}).` : 'WhatsApp provider added.');
    } finally {
      setAddingGmail(false);
    }
  };

  const handleAddOAuthGmail = async () => {
    setGmailError('');
    setAddingGmail(true);
    try {
      const { email, accessToken } = await connectGmailOAuthAccount();
      const resp = await fetch('/api/gmails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: newGmailTitle.trim() || `${email} (OAuth)`,
          email,
          method: 'oauth',
          oauthAccessToken: accessToken,
        }),
      });
      const data = (await resp.json()) as { sender?: GmailSender; note?: string; error?: string };
      if (!resp.ok || !data.sender) {
        setGmailError(data.error || 'Failed to connect WhatsApp OAuth sender.');
        return;
      }
      updateAndCacheSenders((prev) => {
        const exists = prev.some((s) => s.id === data.sender!.id);
        return exists
          ? prev.map((s) => (s.id === data.sender!.id ? data.sender! : s))
          : [...prev, data.sender!];
      });
      syncGmailSenderToFirestore(data.sender).catch(() => {});
      void syncEncryptedUserBackup();
      setShowAddGmail(false);
      setNewGmailTitle('');
      setGmailStep('title');
      showToast(`Connected ${email} via Google OAuth.`);
    } catch (err) {
      setGmailError(
        err instanceof Error
          ? err.message
          : 'Google OAuth permission failed or was cancelled.'
      );
    } finally {
      setAddingGmail(false);
    }
  };

  const handleReconnectOAuth = async (sender: GmailSender) => {
    setReconnectingSenderId(sender.id);
    try {
      const { accessToken } = await connectGmailOAuthAccount(sender.email);
      const resp = await fetch(`/api/gmails/${sender.id}/oauth-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ oauthAccessToken: accessToken }),
      });
      const data = (await resp.json()) as { sender?: GmailSender; error?: string };
      if (!resp.ok || !data.sender) {
        showToast(data.error || 'Could not refresh OAuth token.');
        return;
      }
      updateAndCacheSenders((prev) => prev.map((s) => (s.id === sender.id ? data.sender! : s)));
      void syncEncryptedUserBackup();
      showToast(`OAuth refreshed for ${sender.email}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'OAuth refresh cancelled.');
    } finally {
      setReconnectingSenderId(null);
    }
  };

  const handleToggleSender = async (sender: GmailSender) => {
    const resp = await fetch(`/api/gmails/${sender.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ isActive: !sender.isActive }),
    });
    const data = (await resp.json()) as { sender?: GmailSender };
    if (resp.ok && data.sender) {
      updateAndCacheSenders((prev) => prev.map((s) => (s.id === sender.id ? data.sender! : s)));
      void syncEncryptedUserBackup();
    }
  };

  const handleDeleteSender = async (senderId: string) => {
    const resp = await fetch(`/api/gmails/${senderId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (resp.ok) {
      updateAndCacheSenders((prev) => prev.filter((s) => s.id !== senderId));
      void syncEncryptedUserBackup();
      showToast('WhatsApp provider removed.');
    }
  };

  const handleSaveOtpSettings = async () => {
    setSavingOtpSettings(true);
    setOtpError('');
    try {
      const resp = await fetch('/api/user/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          defaultCampaignName: campaignName.trim() || 'Account Login OTP',
          defaultExpiry: expiryLabel,
          defaultDigits: digits,
          senderDisplayName: senderDisplayName.trim(),
          customSubjectTemplate: customSubjectTemplate.trim(),
        }),
      });
      const data = (await resp.json()) as { user?: UserAccount; error?: string };
      if (!resp.ok || !data.user) {
        setOtpError(data.error || 'Failed to save OTP settings.');
        return;
      }
      onUserUpdated(data.user);
      void syncEncryptedUserBackup();
      showToast('OTP settings saved successfully.');
    } finally {
      setSavingOtpSettings(false);
    }
  };

  const executeOtpSend = async (
    overrideRecipient?: string,
    overrideCampaign?: string,
    overrideTheme?: EmailThemeId
  ) => {
    const targetRecipient = (overrideRecipient ?? recipientEmail).trim();
    const targetCampaign = (overrideCampaign ?? campaignName).trim();
    const targetTheme = overrideTheme ?? user.activeTheme;
    setOtpError('');
    setSendingOtp(true);
    try {
      let gmailAccessToken = nextSenderInQueue
        ? getCachedGmailAccessTokenForEmail(nextSenderInQueue.email)
        : null;
      if (
        nextSenderInQueue?.method === 'oauth' &&
        !gmailAccessToken &&
        !nextSenderInQueue.hasOAuthToken
      ) {
        const res = await connectGmailOAuthAccount(nextSenderInQueue.email);
        gmailAccessToken = res.accessToken;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      if (gmailAccessToken) {
        headers['x-gmail-access-token'] = gmailAccessToken;
      }

      let resp = await fetch('/api/otp/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          recipient: targetRecipient,
          campaignName: targetCampaign,
          digits,
          expiry: expiryLabel,
          theme: targetTheme,
        }),
      });
      let data = (await resp.json()) as {
        success?: boolean;
        otp?: OtpLog;
        previewHtml?: string;
        senderUsed?: GmailSender;
        dispatchMs?: number;
        error?: string;
      };

      // If serverless cold start lost senders/user in memory while client holds sealed backup, restore and retry once
      if (
        !resp.ok &&
        (resp.status === 401 ||
          resp.status === 404 ||
          (data.error || '').toLowerCase().includes('no active gmail'))
      ) {
        const restoredSenders = await restoreUserFromSealedBackup();
        if (restoredSenders && restoredSenders.length > 0) {
          updateAndCacheSenders(restoredSenders);
          resp = await fetch('/api/otp/send', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              recipient: targetRecipient,
              campaignName: targetCampaign,
              digits,
              expiry: expiryLabel,
              theme: targetTheme,
            }),
          });
          data = (await resp.json()) as typeof data;
        }
      }

      if (data.otp) {
        setOtps((prev) => [data.otp!, ...prev]);
        setLastSentOtpId(data.otp.id);
        setVerifyTargetEmail(data.otp.recipientEmail);
        setVerifyTargetOtpId(data.otp.id);
      }
      if (data.senderUsed) {
        updateAndCacheSenders((prev) =>
          prev.map((s) => (s.id === data.senderUsed!.id ? data.senderUsed! : s))
        );
      }
      if (data.previewHtml) setLastPreviewHtml(data.previewHtml);
      if (typeof data.dispatchMs === 'number') setLastDispatchMs(data.dispatchMs);

      if (!resp.ok || !data.success) {
        setOtpError(data.error || 'Failed to dispatch OTP email.');
        return;
      }
      void syncEncryptedUserBackup();
      showToast(
        `OTP sent in ${data.dispatchMs ?? '<200'}ms via ${data.otp?.senderEmail || 'WhatsApp'}`
      );
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Unable to send OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSendOtpClick = (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError('');
    if (!/^\d{8,15}$/.test(recipientEmail.replace(/\D/g, ''))) {
      setOtpError('Enter a valid WhatsApp number with country code (e.g. 919876543210).');
      return;
    }
    if (!nextSenderInQueue) {
      setOtpError('Add and activate at least one WhatsApp provider first.');
      return;
    }
    if (nextSenderInQueue.method === 'oauth') {
      setPendingOAuthConfirm({
        senderEmail: nextSenderInQueue.email,
        recipient: recipientEmail,
        campaignName,
      });
      return;
    }
    void executeOtpSend();
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyResultMsg('');
    setVerifyingOtp(true);
    try {
      const resp = await fetch('/api/otp/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          otpId: verifyTargetOtpId || lastSentOtpId || undefined,
          recipient: verifyTargetEmail,
          code: verifyCodeInput,
        }),
      });
      const data = (await resp.json()) as {
        verified?: boolean;
        otp?: OtpLog;
        error?: string;
      };
      if (!resp.ok || !data.verified) {
        setVerifyResultMsg(data.error || 'Verification failed.');
        return;
      }
      setVerifyResultMsg('OTP verified successfully.');
      setVerifyCodeInput('');
      await refreshPanelData();
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredOtps.length === 0) return;
    const headers = ['ID', 'Campaign', 'Recipient', 'Sender', 'Theme', 'Digits', 'Expiry', 'Status', 'DispatchMs', 'SentAt'];
    const rows = filteredOtps.map((o) => [
      o.id,
      `"${o.campaignName.replace(/"/g, '""')}"`,
      o.recipientEmail,
      o.senderEmail,
      o.theme,
      o.digits,
      o.expiryLabel,
      o.status,
      o.dispatchMs ?? '',
      o.createdAt,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-otp-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectTheme = async (theme: EmailThemeId) => {
    const resp = await fetch('/api/user/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ activeTheme: theme }),
    });
    const data = (await resp.json()) as { user?: UserAccount };
    if (resp.ok && data.user) {
      onUserUpdated(data.user);
      syncUserAccountToFirestore(data.user).catch(() => {});
      void syncEncryptedUserBackup();
      const themeName = EMAIL_THEMES.find((t) => t.id === theme)?.name || theme;
      showToast(`Active email theme set to ${themeName}.`);
    }
  };

  const handleProfileVerifyTelegram = async () => {
    setVerifyingProfileTg(true);
    try {
      const tgResp = await fetch('/api/telegram/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: tgHandleEdit }),
      });
      const tgData = (await tgResp.json()) as {
        verified?: boolean;
        username?: string;
        name?: string;
        userId?: string;
        photoUrl?: string;
        message?: string;
      };
      if (!tgResp.ok || !tgData.verified) {
        showToast(tgData.message || 'Telegram verification failed.');
        return;
      }
      setTgProfileInfo({
        name: tgData.name,
        userId: tgData.userId,
        photoUrl: tgData.photoUrl,
      });
      const updResp = await fetch('/api/user/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          telegramUsername: tgData.username || tgHandleEdit,
          telegramVerified: true,
        }),
      });
      const updData = (await updResp.json()) as { user?: UserAccount };
      if (updResp.ok && updData.user) {
        onUserUpdated(updData.user);
        setTgHandleEdit(updData.user.telegramUsername);
        void syncEncryptedUserBackup();
        showToast('Telegram verification successful.');
      }
    } finally {
      setVerifyingProfileTg(false);
    }
  };

  const handleLogoutClick = async () => {
    await firebaseLogout();
    onLogout();
  };

  const apiEndpointUrl = `${window.location.origin}/api/otp/send`;
  const profileLinkUrl = `${window.location.origin}/u/${user.profileSlug}`;

  const docSnippets: Record<'php' | 'js' | 'python', string> = {
    php: `<?php
$ch = curl_init('${apiEndpointUrl}');
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    'Content-Type: application/json',
    'x-api-key: ${user.apiKey}'
  ],
  CURLOPT_POSTFIELDS => json_encode([
    'recipient' => '919876543210',
    'campaignName' => '${campaignName}',
    'digits' => ${digits},
    'expiry' => '${expiryLabel}',
    'theme' => '${user.activeTheme}'
  ])
]);
$res = json_decode(curl_exec($ch), true);`,
    js: `const res = await fetch('${apiEndpointUrl}', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': '${user.apiKey}'
  },
  body: JSON.stringify({
    recipient: '919876543210',
    campaignName: '${campaignName}',
    digits: ${digits},
    expiry: '${expiryLabel}',
    theme: '${user.activeTheme}'
  })
});
const data = await res.json();`,
    python: `import requests

res = requests.post(
    '${apiEndpointUrl}',
    headers={'x-api-key': '${user.apiKey}'},
    json={
        'recipient': '919876543210',
        'campaignName': '${campaignName}',
        'digits': ${digits},
        'expiry': '${expiryLabel}',
        'theme': '${user.activeTheme}',
    },
    timeout=10,
)
print(res.json())`,
  };

  const navItems: { id: UserTab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'apis', label: 'APIs', icon: <Code2 className="w-4 h-4" /> },
    { id: 'gmails', label: 'Gmails', icon: <Mail className="w-4 h-4" /> },
    { id: 'otps', label: 'OTP Management', icon: <KeyRound className="w-4 h-4" /> },
    { id: 'themes', label: 'Themes', icon: <Palette className="w-4 h-4" /> },
    { id: 'profile', label: 'Profile', icon: <UserIcon className="w-4 h-4" /> },
  ];

  const activeThemeMeta = EMAIL_THEMES.find((t) => t.id === user.activeTheme) || EMAIL_THEMES[0];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex relative">
      {/* Collapsible / Toggleable Sidebar Menu Bar (Closed by default, toggled via menu button) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 shadow-xl ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src={settings.logoUrl || '/logo.png'}
              alt={settings.websiteName}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-md object-cover border border-slate-200 dark:border-slate-700"
            />
            <span className="font-bold text-slate-900 dark:text-white font-display truncate">
              {settings.websiteName}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
            className="p-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</div>
          <button
            type="button"
            onClick={handleLogoutClick}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          role="presentation"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[1px]"
        />
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header with Menu Button, Dark Mode, and Notification Bar */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle menu"
              className="p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-slate-200 dark:border-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <img
                src={settings.logoUrl || '/logo.png'}
                alt={settings.websiteName}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded object-cover border border-slate-200 dark:border-slate-700"
              />
              <span className="font-bold text-sm text-slate-900 dark:text-white font-display hidden sm:inline">
                {settings.websiteName}
              </span>
            </div>
            <div className="text-sm text-slate-400 hidden md:flex items-center">
              <span className="mx-2">/</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {navItems.find((i) => i.id === tab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {toast && (
              <span className="hidden sm:inline-block text-xs font-medium text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 rounded-lg">
                {toast}
              </span>
            )}

            {/* Notification Bell Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifications((v) => !v)}
                aria-label="Notifications"
                className="relative p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Bell className="w-5 h-5" />
                {notifications.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-600" />
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-4 z-50 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-bold text-slate-900 dark:text-white font-display">
                      Platform Notifications
                    </span>
                    <span className="text-xs text-slate-500">{notifications.length} total</span>
                  </div>
                  <div className="space-y-3 max-h-64 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-500 py-3 text-center">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className="text-xs pb-2.5 border-b border-slate-100 dark:border-slate-800 last:border-0"
                        >
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {n.title}
                          </div>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                            {n.message}
                          </p>
                          <div className="mt-1 text-[10px] text-slate-400 font-mono">
                            {new Date(n.createdAt).toLocaleTimeString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Dark Mode Button */}
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? (
                <Sun className="w-5 h-5 text-amber-400" />
              ) : (
                <Moon className="w-5 h-5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('otps')}
              className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 whitespace-nowrap"
            >
              Send OTP
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {tab === 'dashboard' && (
            <div className="space-y-6">
              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Total OTPs Sent</div>
                  <div className="mt-2 text-3xl font-bold text-slate-900 dark:text-white tabular-nums font-display">
                    {totalSent}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Total OTPs Verified
                  </div>
                  <div className="mt-2 text-3xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums font-display">
                    {totalVerified}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Active Gmails</div>
                  <div className="mt-2 text-3xl font-bold text-slate-900 dark:text-white tabular-nums font-display">
                    {activeSendersCount}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Verification Rate
                  </div>
                  <div className="mt-2 text-3xl font-bold text-blue-700 dark:text-blue-400 tabular-nums font-display">
                    {verifyRate}%
                  </div>
                </div>
              </div>

              <div className="grid lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      Recent OTP Dispatches
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('otps')}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Open OTP Manager
                    </button>
                  </div>
                  {loadingData ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      Loading records...
                    </div>
                  ) : otps.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      No OTPs sent yet. Connect a WhatsApp provider and trigger your first verification
                      code.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-2.5 px-4 font-medium">Campaign</th>
                            <th className="py-2.5 px-4 font-medium">Recipient</th>
                            <th className="py-2.5 px-4 font-medium">Sender WhatsApp</th>
                            <th className="py-2.5 px-4 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {otps.slice(0, 6).map((item) => (
                            <tr
                              key={item.id}
                              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">
                                {item.campaignName}
                              </td>
                              <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                                {item.recipientEmail}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                                {item.senderEmail}
                              </td>
                              <td className="py-2.5 px-4 capitalize font-medium text-slate-800 dark:text-slate-200">
                                {item.status}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      Gateway Summary
                    </h2>
                    <Bell className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="text-xs space-y-2 text-slate-600 dark:text-slate-300 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      Next in Rotation:{' '}
                      <span className="font-mono text-slate-900 dark:text-white">
                        {nextSenderInQueue ? nextSenderInQueue.email : 'None connected'}
                      </span>
                    </div>
                    <div>
                      Active Mail Theme:{' '}
                      <span className="font-medium text-slate-900 dark:text-white">
                        {activeThemeMeta.name}
                      </span>
                    </div>
                    <div>
                      Telegram Handle:{' '}
                      <span className="font-mono text-slate-900 dark:text-white">
                        {user.telegramUsername || 'Not set'}
                      </span>{' '}
                      · {user.telegramVerified ? 'Verified' : 'Unverified'}
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Announcements
                    </div>
                    {notifications.slice(0, 3).map((n) => (
                      <div
                        key={n.id}
                        className="text-xs border-b border-slate-100 dark:border-slate-800 pb-2.5 last:border-0"
                      >
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {n.title}
                        </div>
                        <p className="mt-0.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                          {n.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'apis' && (
            <div className="space-y-6">
              <div className="grid md:grid-cols-2 gap-6">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
                    API Credentials &amp; Endpoint
                  </h2>

                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                      API Endpoint URL
                    </div>
                    <div className="flex gap-2">
                      <input
                        readOnly
                        value={apiEndpointUrl}
                        className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => copyValue('url', apiEndpointUrl)}
                        className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {copiedField === 'url' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>

                  <div>
                    {user.apiStatus === 'banned' && (
                      <div className="mb-2.5 p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
                        Your API key has been banned by the platform administrator. External API requests using this key will be rejected.
                      </div>
                    )}
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                      <span>API Key (`x-api-key`)</span>
                      <button
                        type="button"
                        onClick={() => handleRotateSecret('rotateApiKey')}
                        className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                      >
                        Rotate Key
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        readOnly
                        value={user.apiKey}
                        className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => copyValue('apiKey', user.apiKey)}
                        className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {copiedField === 'apiKey' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                      <span>Webhook Signing Secret (`X-SmartOTP-Signature`)</span>
                      <button
                        type="button"
                        onClick={() => handleRotateSecret('rotateWebhookSecret')}
                        className="text-blue-700 dark:text-blue-400 hover:underline font-medium"
                      >
                        Rotate Secret
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        readOnly
                        value={user.webhookSecret}
                        className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => copyValue('whSecret', user.webhookSecret)}
                        className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {copiedField === 'whSecret' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={handleSaveWebhook}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
                    Enter Website Webhook URL
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Receive real-time HMAC-SHA256 signed POST callbacks when OTPs are sent or
                    verified.
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Webhook Destination URL
                    </label>
                    <input
                      type="url"
                      value={webhookUrlInput}
                      onChange={(e) => setWebhookUrlInput(e.target.value)}
                      placeholder="https://yoursite.com/api/webhooks/smart-otp"
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      disabled={savingApi}
                      className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60"
                    >
                      Save Webhook URL
                    </button>
                    <button
                      type="button"
                      onClick={handleTestWebhook}
                      disabled={savingApi || !user.webhookUrl}
                      className="px-4 py-2 text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      Send Test Ping
                    </button>
                  </div>
                </form>
              </div>

              <div className="bg-slate-950 text-slate-100 border border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-300 mr-2">
                      Integration Docs
                    </span>
                    {(['php', 'js', 'python'] as const).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setApiDocLang(lang)}
                        className={`px-3 py-1 text-xs font-mono rounded-md transition-colors ${
                          apiDocLang === lang
                            ? 'bg-blue-700 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {lang === 'js' ? 'JavaScript' : lang.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyValue('doc', docSnippets[apiDocLang])}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-300 border border-slate-700 rounded-md hover:text-white"
                  >
                    {copiedField === 'doc' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedField === 'doc' ? 'Copied' : 'Copy Code'}</span>
                  </button>
                </div>
                <pre className="p-5 text-xs font-mono leading-relaxed overflow-x-auto text-slate-200">
                  <code>{docSnippets[apiDocLang]}</code>
                </pre>
              </div>
            </div>
          )}

          {tab === 'gmails' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
                    Connected WhatsApp Providers &amp; Round-Robin Pool
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    Connect multiple WhatsApp accounts via Google OAuth or App Passwords. When 2 or
                    more are active, OTPs rotate sequentially (1st → 2nd → 3rd).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddGmail(true);
                    setGmailStep('title');
                    setGmailError('');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Provider</span>
                </button>
              </div>

              {senders.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    No WhatsApp provider connected yet. Add a provider with QR code or phone number to start sending OTPs on WhatsApp.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddGmail(true);
                      setGmailStep('title');
                      setGmailError('');
                    }}
                    className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                  >
                    Connect First WhatsApp
                  </button>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="py-3 px-4 font-medium">Order</th>
                          <th className="py-3 px-4 font-medium">Title</th>
                          <th className="py-3 px-4 font-medium">WhatsApp Address</th>
                          <th className="py-3 px-4 font-medium">Method &amp; Token</th>
                          <th className="py-3 px-4 font-medium text-right">OTPs Sent</th>
                          <th className="py-3 px-4 font-medium text-right">OTPs Verified</th>
                          <th className="py-3 px-4 font-medium">State</th>
                          <th className="py-3 px-4 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {senders.map((s) => (
                          <tr
                            key={s.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                              #{s.rotationOrder}
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                              {s.title}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                              {s.email ? `+${s.email}` : 'Linking...'}
                            </td>
                            <td className="py-3 px-4">
                              {s.method === 'oauth' ? (
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`font-medium ${
                                      s.hasOAuthToken
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                    }`}
                                  >
                                    {s.hasOAuthToken ? 'Google OAuth Ready' : 'OAuth Needs Auth'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleReconnectOAuth(s)}
                                    disabled={reconnectingSenderId === s.id}
                                    className="px-2 py-0.5 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    {reconnectingSenderId === s.id ? 'Linking...' : 'Reconnect'}
                                  </button>
                                </div>
                              ) : (
                                <span
                                  className={`font-medium ${
                                    s.waConnected
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-600 dark:text-amber-400'
                                  }`}
                                >
                                  {s.waConnected ? '● WhatsApp Connected' : '○ Offline / Reconnecting'}
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                              {s.otpsSent}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                              {s.otpsVerified}
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => handleToggleSender(s)}
                                className={`text-xs font-medium ${
                                  s.isActive
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {s.isActive ? 'Active' : 'Paused'}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteSender(s.id)}
                                aria-label={`Remove ${s.email}`}
                                className="p-1.5 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'otps' && (
            <div className="space-y-6">
              {/* Rotation Queue Live Bar */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <Zap className="w-4 h-4 text-blue-600" />
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Round-Robin Pool ({activeQueueSenders.length} active):
                  </span>
                  {activeQueueSenders.length === 0 ? (
                    <span className="text-amber-600 dark:text-amber-400">
                      No active WhatsApp providers — add one in Gmails tab.
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      {activeQueueSenders.map((s, idx) => (
                        <span
                          key={s.id}
                          className={`px-2 py-0.5 rounded font-mono text-[11px] border ${
                            idx === 0
                              ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-800 text-blue-800 dark:text-blue-300 font-semibold'
                              : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {idx === 0 ? `NEXT → ${s.email}` : `#${idx + 1} ${s.email}`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {lastDispatchMs !== null && (
                  <span className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    Last dispatch: {lastDispatchMs}ms
                  </span>
                )}
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handleSendOtpClick}
                  className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
                      Configure &amp; Send OTP
                    </h2>
                    <button
                      type="button"
                      onClick={() => setShowAdvancedOtpSettings((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>{showAdvancedOtpSettings ? 'Hide Advanced' : 'Sender & Subject'}</span>
                    </button>
                  </div>

                  {otpError && (
                    <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg">
                      {otpError}
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Campaign Name
                      </label>
                      <input
                        type="text"
                        required
                        value={campaignName}
                        onChange={(e) => setCampaignName(e.target.value)}
                        placeholder="e.g. Checkout Verification"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Recipient WhatsApp Number
                      </label>
                      <input
                        type="tel"
                        required
                        value={recipientEmail}
                        onChange={(e) => setRecipientEmail(e.target.value)}
                        placeholder="919876543210"
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        OTP Expiry Time
                      </label>
                      <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                        {(['10m', '30m', '1h', '10h', '24h'] as const).map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setExpiryLabel(opt)}
                            className={`py-1.5 text-xs font-mono rounded-md transition-colors ${
                              expiryLabel === opt
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        OTP Digits
                      </label>
                      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                        {([4, 5, 6] as const).map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setDigits(d)}
                            className={`py-1.5 text-xs font-mono rounded-md transition-colors ${
                              digits === d
                                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {d} Digits
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {showAdvancedOtpSettings && (
                    <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Sender Display Brand
                        </label>
                        <input
                          type="text"
                          value={senderDisplayName}
                          onChange={(e) => setSenderDisplayName(e.target.value)}
                          placeholder="Smart WP OTP"
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Subject Template (`{'{otp}'}`, `{'{campaign}'}`)
                        </label>
                        <input
                          type="text"
                          value={customSubjectTemplate}
                          onChange={(e) => setCustomSubjectTemplate(e.target.value)}
                          placeholder="{otp} is your {campaign} verification code"
                          className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                        />
                      </div>
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Theme: <strong>{activeThemeMeta.name}</strong> · {activeSendersCount}{' '}
                      active sender(s)
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleSaveOtpSettings}
                        disabled={savingOtpSettings}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 whitespace-nowrap"
                      >
                        {savingOtpSettings ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4" />
                        )}
                        <span>{savingOtpSettings ? 'Saving...' : 'Save Settings'}</span>
                      </button>

                      <button
                        type="submit"
                        disabled={sendingOtp}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                      >
                        {sendingOtp ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        <span>{sendingOtp ? 'Sending...' : 'Send OTP'}</span>
                      </button>
                    </div>
                  </div>
                </form>

                <form
                  onSubmit={handleVerifyOtp}
                  className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
                >
                  <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
                    Verify OTP
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Validate an active OTP code received in the recipient inbox.
                  </p>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Recipient WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      required
                      value={verifyTargetEmail}
                      onChange={(e) => {
                        setVerifyTargetEmail(e.target.value);
                        setVerifyTargetOtpId('');
                      }}
                      placeholder="919876543210"
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      OTP Code
                    </label>
                    <input
                      type="text"
                      required
                      value={verifyCodeInput}
                      onChange={(e) => setVerifyCodeInput(e.target.value)}
                      placeholder="Enter 4–6 digit code"
                      className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={verifyingOtp}
                    className="w-full py-2.5 text-sm font-semibold bg-slate-900 dark:bg-slate-800 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60"
                  >
                    {verifyingOtp ? 'Checking...' : 'Verify Code'}
                  </button>
                  {verifyResultMsg && (
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200 pt-1">
                      {verifyResultMsg}
                    </div>
                  )}
                </form>
              </div>

              {lastPreviewHtml && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <span>Last Rendered Dispatched Email (Primary Inbox Multipart)</span>
                    <button
                      type="button"
                      onClick={() => setLastPreviewHtml('')}
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                    >
                      Close Preview
                    </button>
                  </div>
                  <iframe
                    title="Dispatched OTP email"
                    srcDoc={lastPreviewHtml}
                    className="w-full h-72 border-0"
                    sandbox=""
                  />
                </div>
              )}

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                      All Sent OTPs ({filteredOtps.length})
                    </h2>
                    <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      {(['all', 'sent', 'verified', 'expired', 'failed'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setOtpStatusFilter(st)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize transition-colors ${
                            otpStatusFilter === st
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={otpSearchQuery}
                        onChange={(e) => setOtpSearchQuery(e.target.value)}
                        placeholder="Search recipient or campaign..."
                        className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      disabled={filteredOtps.length === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void refreshPanelData()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="py-3 px-4 font-medium">Campaign &amp; Delivery</th>
                        <th className="py-3 px-4 font-medium">Recipient</th>
                        <th className="py-3 px-4 font-medium">Sender WhatsApp</th>
                        <th className="py-3 px-4 font-medium">Specs</th>
                        <th className="py-3 px-4 font-medium">Sent At</th>
                        <th className="py-3 px-4 font-medium">Status</th>
                        <th className="py-3 px-4 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredOtps.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-500">
                            No matching OTP records found.
                          </td>
                        </tr>
                      ) : (
                        filteredOtps.map((o) => (
                          <tr
                            key={o.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-3 px-4">
                              <div className="font-medium text-slate-900 dark:text-white">
                                {o.campaignName}
                              </div>
                              {o.deliveryNote && (
                                <div
                                  className={`mt-0.5 text-[11px] max-w-xs truncate ${
                                    o.status === 'failed'
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                  title={o.deliveryNote}
                                >
                                  {o.deliveryNote}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                              {o.recipientEmail}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                              {o.senderEmail}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {o.digits}d · {o.expiryLabel}
                              {o.dispatchMs ? ` · ${o.dispatchMs}ms` : ''}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {new Date(o.createdAt).toLocaleString()}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={`font-semibold capitalize ${
                                  o.status === 'verified'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : o.status === 'failed' || o.status === 'expired'
                                      ? 'text-red-700 dark:text-red-400'
                                      : 'text-blue-700 dark:text-blue-400'
                                }`}
                              >
                                {o.status}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                              {o.status === 'sent' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVerifyTargetEmail(o.recipientEmail);
                                    setVerifyTargetOtpId(o.id);
                                    setVerifyResultMsg('');
                                  }}
                                  className="px-2 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  Verify
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setRecipientEmail(o.recipientEmail);
                                  setCampaignName(o.campaignName);
                                  if (nextSenderInQueue?.method === 'oauth') {
                                    setPendingOAuthConfirm({
                                      senderEmail: nextSenderInQueue.email,
                                      recipient: o.recipientEmail,
                                      campaignName: o.campaignName,
                                    });
                                  } else {
                                    void executeOtpSend(o.recipientEmail, o.campaignName);
                                  }
                                }}
                                title="Resend OTP"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded hover:bg-blue-50 dark:hover:bg-blue-950/50"
                              >
                                <RotateCw className="w-3 h-3" />
                                <span>Resend</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'themes' && (
            <div className="space-y-6">
              {/* Theme Studio Spotlight & Controls */}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
                        Email Theme Studio
                      </h2>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {EMAIL_THEMES.length} Mobile-Ready Inbox Themes
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      Responsive HTML5 templates—each with a distinct OTP placement, tailored
                      writing style, and custom Copy OTP button UI for desktop and mobile.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: activeThemeMeta.accentHex }}
                      />
                      <div className="text-xs whitespace-nowrap">
                        <span className="text-slate-500 dark:text-slate-400">Active: </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {activeThemeMeta.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedThemeId(activeThemeMeta.id)}
                        className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline ml-1 whitespace-nowrap"
                      >
                        Inspect
                      </button>
                    </div>

                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setThemePreviewDevice('desktop')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          themePreviewDevice === 'desktop'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        <span>Desktop</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setThemePreviewDevice('mobile')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          themePreviewDevice === 'mobile'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>Mobile</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-900/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Category Filter
                    </label>
                    <div className="grid grid-cols-4 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                      {(['All', 'Dark', 'Light', 'Branded'] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setThemeCategoryFilter(cat)}
                          className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                            themeCategoryFilter === cat
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Preview Campaign Name
                    </label>
                    <input
                      type="text"
                      value={themeCampaignPreview}
                      onChange={(e) => setThemeCampaignPreview(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Sample OTP Digits
                    </label>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                      {([4, 5, 6] as const).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setThemeSampleDigits(d)}
                          className={`py-1.5 text-xs font-mono rounded-md ${
                            themeSampleDigits === d
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {d}d
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Sample Expiry
                    </label>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                      {(['10m', '30m', '1h'] as const).map((exp) => (
                        <button
                          key={exp}
                          type="button"
                          onClick={() => setThemeSampleExpiry(exp)}
                          className={`py-1.5 text-xs font-mono rounded-md ${
                            themeSampleExpiry === exp
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {exp}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Quick Test Recipient WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      value={themeQuickRecipient}
                      onChange={(e) => setThemeQuickRecipient(e.target.value)}
                      placeholder="919876543210"
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Theme Cards Grid with Mobile-Friendly Mail-Client Chrome */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
                {filteredThemes.map((item) => {
                  const formattedSampleOtp = item.sampleOtp.slice(0, themeSampleDigits);
                  const previewCampaign = themeCampaignPreview || 'Verification Campaign';
                  const brandTitle = senderDisplayName || settings.websiteName;
                  const html = renderOtpEmailHtml({
                    theme: item.id,
                    campaignName: previewCampaign,
                    otpCode: formattedSampleOtp,
                    expiryLabel: themeSampleExpiry,
                    websiteName: brandTitle,
                  });
                  const isActive = user.activeTheme === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`bg-white dark:bg-slate-900 rounded-xl border overflow-hidden flex flex-col transition-all duration-200 hover:shadow-md ${
                        isActive
                          ? 'border-blue-600 ring-2 ring-blue-600/20'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {/* Top Color Accent Bar */}
                      <div className="h-1 w-full" style={{ backgroundColor: item.accentHex }} />

                      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: item.accentHex }}
                            />
                            <h3 className="text-base font-bold text-slate-900 dark:text-white font-display truncate">
                              {item.name}
                            </h3>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium">
                              {item.category}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300 font-medium">
                              {item.otpPlacement}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                              {item.writingStyle}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 pt-0.5">
                            {item.tagline}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setExpandedThemeId(item.id)}
                          title="Expand full inbox preview"
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Simulated Inbox Envelope Chrome */}
                      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                        <div className="truncate text-slate-600 dark:text-slate-300">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {brandTitle}
                          </span>{' '}
                          <span aria-hidden="true">—</span>{' '}
                          <span>
                            {formattedSampleOtp} is your {previewCampaign} verification code
                          </span>
                        </div>
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium shrink-0">
                          Primary Inbox
                        </span>
                      </div>

                      {/* Responsive Desktop or Smartphone Frame Preview */}
                      <div className="bg-slate-100 dark:bg-slate-950 p-3 sm:p-4 flex justify-center">
                        {themePreviewDevice === 'mobile' ? (
                          <div className="w-full max-w-[340px] rounded-[22px] border-[3px] border-slate-800 dark:border-slate-700 bg-slate-900 p-1.5 shadow-md">
                            <div className="h-3 flex items-center justify-center mb-1">
                              <div className="w-14 h-1 rounded-full bg-slate-700" />
                            </div>
                            <iframe
                              title={`${item.name} mobile preview`}
                              srcDoc={html}
                              className="w-full h-80 border-0 rounded-[14px] bg-white"
                              sandbox=""
                            />
                          </div>
                        ) : (
                          <iframe
                            title={item.name}
                            srcDoc={html}
                            className="w-full h-80 border border-slate-200/80 dark:border-slate-800 rounded-lg bg-white"
                            sandbox=""
                          />
                        )}
                      </div>

                      {/* Mobile-Friendly Action Bar with Theme-Specific Copy OTP Button UI, Copy HTML, Test Send & Activate */}
                      <div className="p-3.5 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(formattedSampleOtp);
                              setCopiedThemeOtp(item.id);
                              showToast(`Copied OTP code ${formattedSampleOtp}`);
                              setTimeout(() => setCopiedThemeOtp(''), 1800);
                            }}
                            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs transition-colors whitespace-nowrap ${item.copyBtnClass}`}
                          >
                            {copiedThemeOtp === item.id ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {copiedThemeOtp === item.id
                                ? 'Copied!'
                                : `${item.copyBtnLabel} · ${formattedSampleOtp}`}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              await navigator.clipboard.writeText(html);
                              setCopiedThemeHtml(item.id);
                              showToast(`Copied ${item.name} responsive HTML.`);
                              setTimeout(() => setCopiedThemeHtml(''), 1800);
                            }}
                            title="Copy responsive HTML template"
                            className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                          >
                            {copiedThemeHtml === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Code2 className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedThemeHtml === item.id ? 'HTML Copied' : 'HTML'}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2 ml-auto">
                          {themeQuickRecipient.includes('@') && (
                            <button
                              type="button"
                              disabled={sendingOtp}
                              onClick={async () => {
                                if (!nextSenderInQueue) {
                                  showToast('Connect & activate a WhatsApp provider first.');
                                  return;
                                }
                                if (nextSenderInQueue.method === 'oauth') {
                                  setPendingOAuthConfirm({
                                    senderEmail: nextSenderInQueue.email,
                                    recipient: themeQuickRecipient.trim(),
                                    campaignName: previewCampaign,
                                    theme: item.id,
                                  });
                                  return;
                                }
                                setSendingThemeId(item.id);
                                await executeOtpSend(
                                  themeQuickRecipient.trim(),
                                  previewCampaign,
                                  item.id
                                );
                                setSendingThemeId(null);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap"
                            >
                              {sendingThemeId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Send className="w-3.5 h-3.5" />
                              )}
                              <span>Test Send</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleSelectTheme(item.id)}
                            disabled={isActive}
                            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                              isActive
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 cursor-default'
                                : 'bg-blue-700 text-white hover:bg-blue-800'
                            }`}
                          >
                            {isActive ? 'Active Theme' : 'Use Theme'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="max-w-3xl space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
                      {user.firstName} {user.lastName}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {user.email} · Joined {new Date(user.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyValue('profileLink', profileLinkUrl)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 whitespace-nowrap"
                    >
                      {copiedField === 'profileLink' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedField === 'profileLink' ? 'Profile Link Copied' : 'Copy Profile Link'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onViewPublicProfile(user.profileSlug)}
                      className="px-3.5 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Preview
                    </button>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">First Name</div>
                    <div className="mt-1 font-medium text-slate-900 dark:text-white">
                      {user.firstName}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Last Name</div>
                    <div className="mt-1 font-medium text-slate-900 dark:text-white">
                      {user.lastName || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">WhatsApp Address</div>
                    <div className="mt-1 font-mono text-slate-900 dark:text-white">{user.email}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Public Profile URL
                    </div>
                    <div className="mt-1 font-mono text-xs text-slate-700 dark:text-slate-300 break-all">
                      {profileLinkUrl}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Account Status</div>
                    <div className="mt-1 capitalize font-medium text-emerald-700 dark:text-emerald-400">
                      {user.status}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Total OTPs Sent
                    </div>
                    <div className="mt-1 font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                      {totalSent}
                    </div>
                  </div>
                </div>

                <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Telegram Username Verification
                  </label>
                  <div className="flex gap-2 max-w-md">
                    <input
                      type="text"
                      value={tgHandleEdit}
                      onChange={(e) => setTgHandleEdit(e.target.value)}
                      placeholder="@username"
                      className="flex-1 px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={handleProfileVerifyTelegram}
                      disabled={verifyingProfileTg}
                      className="px-4 py-2 text-xs font-semibold bg-slate-900 dark:bg-slate-800 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 inline-flex items-center gap-1.5"
                    >
                      {verifyingProfileTg && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Verify</span>
                    </button>
                  </div>

                  {(user.telegramVerified || tgProfileInfo) && (
                    <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg flex items-center gap-3">
                      {tgProfileInfo?.photoUrl && (
                        <img
                          src={tgProfileInfo.photoUrl}
                          alt="Telegram Avatar"
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-emerald-300"
                        />
                      )}
                      <div className="text-xs">
                        <div className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Verification Successful</span>
                        </div>
                        <div className="text-slate-800 dark:text-slate-200 font-medium mt-0.5">
                          {tgProfileInfo?.name || user.telegramUsername}
                        </div>
                        {tgProfileInfo?.userId && (
                          <div className="text-slate-500 dark:text-slate-400 font-mono">
                            ID: {tgProfileInfo.userId}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Set / Update Account Password */}
                <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Account Login Password (Optional)
                    </label>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Set or update a password to sign in using WhatsApp + Password in addition to Google Sign-In.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 max-w-md">
                    <div className="relative flex-1 min-w-[200px]">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        minLength={6}
                        value={newPasswordInput}
                        onChange={(e) => setNewPasswordInput(e.target.value)}
                        placeholder="New password (6+ characters)"
                        className="w-full px-3.5 py-2 pr-10 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((v) => !v)}
                        aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 p-1"
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={savingPassword || newPasswordInput.length < 6}
                      onClick={async () => {
                        setSavingPassword(true);
                        try {
                          const resp = await fetch('/api/user/profile', {
                            method: 'PATCH',
                            headers: {
                              'Content-Type': 'application/json',
                              Authorization: `Bearer ${token}`,
                            },
                            body: JSON.stringify({ newPassword: newPasswordInput }),
                          });
                          const data = (await resp.json()) as { user?: UserAccount; error?: string };
                          if (!resp.ok || !data.user) {
                            showToast(data.error || 'Could not save password.');
                            return;
                          }
                          onUserUpdated(data.user);
                          setNewPasswordInput('');
                          void syncEncryptedUserBackup();
                          showToast('Account password updated.');
                        } finally {
                          setSavingPassword(false);
                        }
                      }}
                      className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {savingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Save Password</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {showAddGmail && (
        <AddProviderModal
          token={token}
          onClose={() => setShowAddGmail(false)}
          onAdded={(sender) => {
            updateAndCacheSenders((prev) => {
              const exists = prev.some((x) => x.id === sender.id);
              return exists ? prev.map((x) => (x.id === sender.id ? sender : x)) : [...prev, sender];
            });
            void syncEncryptedUserBackup();
            showToast('WhatsApp provider connected.');
          }}
        />
      )}

      {/* Full Theme Preview Modal */}
      {expandedThemeId && (() => {
        const modalMeta = EMAIL_THEMES.find((t) => t.id === expandedThemeId) || EMAIL_THEMES[0];
        const modalOtp = modalMeta.sampleOtp.slice(0, themeSampleDigits);
        const modalCampaign = themeCampaignPreview || 'Verification Campaign';
        const modalHtml = renderOtpEmailHtml({
          theme: expandedThemeId,
          campaignName: modalCampaign,
          otpCode: modalOtp,
          expiryLabel: themeSampleExpiry,
          websiteName: senderDisplayName || settings.websiteName,
        });
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-3xl w-full overflow-hidden shadow-2xl">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-display">
                    {modalMeta.name} — Inbox Preview
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {modalMeta.otpPlacement} · {modalMeta.writingStyle} · {modalMeta.tagline}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(modalOtp);
                      setCopiedThemeOtp(`modal-${expandedThemeId}`);
                      showToast(`Copied OTP code ${modalOtp}`);
                      setTimeout(() => setCopiedThemeOtp(''), 1800);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors ${modalMeta.copyBtnClass}`}
                  >
                    {copiedThemeOtp === `modal-${expandedThemeId}` ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedThemeOtp === `modal-${expandedThemeId}`
                        ? 'Copied!'
                        : `${modalMeta.copyBtnLabel} (${modalOtp})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await handleSelectTheme(expandedThemeId);
                      setExpandedThemeId(null);
                    }}
                    disabled={user.activeTheme === expandedThemeId}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg ${
                      user.activeTheme === expandedThemeId
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-blue-700 text-white hover:bg-blue-800'
                    }`}
                  >
                    {user.activeTheme === expandedThemeId ? 'Active Theme' : 'Use This Theme'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpandedThemeId(null)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <div className="bg-slate-100 dark:bg-slate-950 p-3 sm:p-5 flex justify-center">
                <iframe
                  title="Expanded theme preview"
                  srcDoc={modalHtml}
                  className={`h-[440px] border-0 rounded-xl bg-white transition-all ${
                    themePreviewDevice === 'mobile' ? 'w-full max-w-[360px] shadow-lg' : 'w-full'
                  }`}
                  sandbox=""
                />
              </div>
            </div>
          </div>
        );
      })()}

      {/* Explicit User Confirmation Dialog Before Sending via Google Workspace WhatsApp OAuth */}
      {pendingOAuthConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <ShieldCheck className="w-5 h-5 text-blue-700" />
              <h3 className="text-base font-bold font-display">Confirm Sending OTP Email</h3>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Send a verification code email from your connected WhatsApp account{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {pendingOAuthConfirm.senderEmail}
              </strong>{' '}
              to{' '}
              <strong className="font-mono text-slate-900 dark:text-white">
                {pendingOAuthConfirm.recipient}
              </strong>{' '}
              for campaign <strong>{pendingOAuthConfirm.campaignName}</strong>?
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingOAuthConfirm(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingOAuthConfirm;
                  setPendingOAuthConfirm(null);
                  void executeOtpSend(target.recipient, target.campaignName, target.theme);
                }}
                className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
              >
                Confirm &amp; Send Email
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
