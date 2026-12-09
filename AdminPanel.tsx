import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  Bell,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Moon,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  auth,
  formatOAuthError,
  googleSignIn,
  loadAdminFirestoreSnapshot,
  loadEncryptedAdminBackupFromFirestore,
  saveEncryptedAdminBackupToFirestore,
} from '../lib/firebase';
import type {
  GmailSender,
  NotificationItem,
  OtpLog,
  SiteSettings,
  UserAccount,
  WebhookRecord,
} from '../types/gateway';

type AdminTab =
  | 'dashboard'
  | 'users'
  | 'apis'
  | 'otps'
  | 'webhooks'
  | 'gmails'
  | 'notifications'
  | 'settings';

interface AdminPanelProps {
  token: string;
  adminEmail: string;
  settings: SiteSettings;
  onSettingsUpdated: (settings: SiteSettings) => void;
  onOpenUserPanel?: () => void;
  onLogout: () => void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  token,
  adminEmail,
  settings,
  onSettingsUpdated,
  onOpenUserPanel,
  onLogout,
}) => {
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() =>
    document.documentElement.classList.contains('dark')
  );

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [otps, setOtps] = useState<OtpLog[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([]);
  const [gmails, setGmails] = useState<GmailSender[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState('');

  // Search & filters
  const [userSearch, setUserSearch] = useState('');
  const [apiSearch, setApiSearch] = useState('');
  const [apiFilter, setApiFilter] = useState<'all' | 'active' | 'banned'>('all');
  const [otpSearch, setOtpSearch] = useState('');
  const [otpStatusFilter, setOtpStatusFilter] = useState<'all' | 'sent' | 'verified' | 'expired' | 'failed'>('all');
  const [webhookSearch, setWebhookSearch] = useState('');
  const [gmailSearch, setGmailSearch] = useState('');
  const [syncingFirestore, setSyncingFirestore] = useState(false);

  // Add New User Modal state
  const [showAddUser, setShowAddUser] = useState(false);
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [showNewUserPass, setShowNewUserPass] = useState(false);
  const [newUserTelegram, setNewUserTelegram] = useState('');
  const [newUserRole, setNewUserRole] = useState<'user' | 'admin'>('user');
  const [newUserStatus, setNewUserStatus] = useState<'active' | 'suspended'>('active');
  const [creatingUser, setCreatingUser] = useState(false);
  const [addUserError, setAddUserError] = useState('');

  // API keys reveal & copy state
  const [revealedApiKeys, setRevealedApiKeys] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string>('');

  // WhatsApp App Password reveal cache
  const [revealedAppPasswords, setRevealedAppPasswords] = useState<Record<string, string>>({});
  const [loadingAppPassId, setLoadingAppPassId] = useState<string | null>(null);

  // Notification Composer
  const [notifTarget, setNotifTarget] = useState('all');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [sendingNotif, setSendingNotif] = useState(false);

  // Website Settings & Signup Verification WhatsApp + App Password Form
  const [websiteName, setWebsiteName] = useState(settings.websiteName);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl);
  const [defaultExpiry, setDefaultExpiry] = useState(settings.defaultExpiry);
  const [defaultDigits, setDefaultDigits] = useState<4 | 5 | 6>(settings.defaultDigits);
  const [telegramBotToken, setTelegramBotToken] = useState('');
  const [signupOtpSenderEmail, setSignupOtpSenderEmail] = useState(
    settings.signupOtpSenderEmail || ''
  );
  const [signupOtpAppPassword, setSignupOtpAppPassword] = useState('');
  const [showSignupAppPass, setShowSignupAppPass] = useState(false);
  const [pastedSignupAppPass, setPastedSignupAppPass] = useState(false);
  const [signupOtpEnabled, setSignupOtpEnabled] = useState(Boolean(settings.signupOtpEnabled));
  const [savingSettings, setSavingSettings] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('smart_otp_dark_mode', next ? '1' : '0');
    } catch {
      // ignore storage failure
    }
  };

  const copyText = async (id: string, value: string, label = 'Copied') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      showToast(label);
      setTimeout(() => setCopiedId(''), 1800);
    } catch {
      showToast('Copy failed. Select and copy manually.');
    }
  };

  const syncEncryptedAdminBackup = async () => {
    try {
      const resp = await fetch('/api/admin/backup-blob', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const data = (await resp.json()) as { blob?: string };
        if (data.blob) {
          try {
            localStorage.setItem('smart_otp_admin_sealed_backup', data.blob);
          } catch {
            // ignore storage quota errors
          }
          if (auth.currentUser) {
            await saveEncryptedAdminBackupToFirestore(data.blob);
          }
        }
      }
    } catch {
      // Non-fatal backup sync warning
    }
  };

  const applyOverviewPayload = async (data: {
    users?: UserAccount[];
    otps?: OtpLog[];
    webhooks?: WebhookRecord[];
    gmails?: GmailSender[];
    notifications?: NotificationItem[];
    settings?: SiteSettings;
  }) => {
    setUsers(data.users || []);
    setOtps(data.otps || []);
    setWebhooks(data.webhooks || []);
    setGmails(data.gmails || []);
    setNotifications(data.notifications || []);
    if (data.settings) {
      let activeSettings = data.settings;
      if (!activeSettings.signupOtpSenderEmail) {
        try {
          const backupBlob =
            (auth.currentUser ? await loadEncryptedAdminBackupFromFirestore() : null) ||
            localStorage.getItem('smart_otp_admin_sealed_backup');
          if (backupBlob) {
            const restoreResp = await fetch('/api/admin/restore-settings-backup', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ blob: backupBlob }),
            });
            if (restoreResp.ok) {
              const restored = (await restoreResp.json()) as { settings?: SiteSettings };
              if (restored.settings) activeSettings = restored.settings;
            }
          }
        } catch {
          // Keep existing settings if restore fails
        }
      }
      onSettingsUpdated(activeSettings);
      setWebsiteName(activeSettings.websiteName);
      setLogoUrl(activeSettings.logoUrl);
      setDefaultExpiry(activeSettings.defaultExpiry);
      setDefaultDigits(activeSettings.defaultDigits);
      setSignupOtpSenderEmail(activeSettings.signupOtpSenderEmail || '');
      setSignupOtpEnabled(Boolean(activeSettings.signupOtpEnabled));
    }
  };

  const fetchOverview = async (silent = false) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const resp = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          users: UserAccount[];
          otps: OtpLog[];
          webhooks: WebhookRecord[];
          gmails: GmailSender[];
          notifications: NotificationItem[];
          settings: SiteSettings;
        };
        await applyOverviewPayload(data);

        // If Owner Admin is signed into Firebase Auth, automatically pull & merge live Firestore collections
        if ((auth.currentUser?.email || '').toLowerCase() === 'pmirajmolla786@gmail.com') {
          const fsSnap = await loadAdminFirestoreSnapshot();
          if (
            fsSnap &&
            (fsSnap.users.length > 0 ||
              fsSnap.gmailSenders.length > 0 ||
              fsSnap.webhooks.length > 0 ||
              fsSnap.otpLogs.length > 0)
          ) {
            const syncResp = await fetch('/api/admin/sync-firestore', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(fsSnap),
            });
            if (syncResp.ok) {
              const mergedData = (await syncResp.json()) as typeof data;
              await applyOverviewPayload(mergedData);
            }
          }
        }
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void fetchOverview();
  }, [token]);

  // Analytics derivations
  const analytics = useMemo(() => {
    const totalOtps = otps.length;
    const verifiedCount = otps.filter((o) => o.status === 'verified').length;
    const failedCount = otps.filter((o) => o.status === 'failed').length;
    const activeSentCount = otps.filter((o) => o.status === 'sent').length;
    const successDeliveries = totalOtps - failedCount;
    const deliveryRate = totalOtps > 0 ? Math.round((successDeliveries / totalOtps) * 100) : 100;
    const verificationRate = totalOtps > 0 ? Math.round((verifiedCount / totalOtps) * 100) : 0;

    const latencies = otps.map((o) => o.dispatchMs).filter((ms): ms is number => typeof ms === 'number' && ms > 0);
    const avgLatencyMs =
      latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;

    const activeUsers = users.filter((u) => u.status === 'active').length;
    const bannedApis = users.filter((u) => u.apiStatus === 'banned').length;
    const activeApis = users.length - bannedApis;
    const oauthGmails = gmails.filter((g) => g.method === 'oauth').length;
    const appPassGmails = gmails.filter((g) => g.method === 'app_password').length;
    const activeGmails = gmails.filter((g) => g.isActive).length;

    // 7-day breakdown
    const days: { key: string; label: string; sent: number; verified: number; failed: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { weekday: 'short' });
      days.push({ key, label, sent: 0, verified: 0, failed: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    const otpCountByUser = new Map<string, number>();

    for (const o of otps) {
      otpCountByUser.set(o.ownerId, (otpCountByUser.get(o.ownerId) || 0) + 1);
      const dayKey = o.createdAt.slice(0, 10);
      const bucket = dayMap.get(dayKey);
      if (bucket) {
        if (o.status === 'failed') bucket.failed += 1;
        else bucket.sent += 1;
        if (o.status === 'verified') bucket.verified += 1;
      }
    }

    const maxDayVol = Math.max(1, ...days.map((d) => d.sent + d.failed));

    const topDevelopers = users
      .map((u) => ({
        uid: u.uid,
        name: `${u.firstName} ${u.lastName}`.trim(),
        email: u.email,
        count: otpCountByUser.get(u.uid) || 0,
        apiStatus: u.apiStatus || 'active',
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const gmailsCountByUser = new Map<string, number>();
    for (const g of gmails) {
      gmailsCountByUser.set(g.ownerId, (gmailsCountByUser.get(g.ownerId) || 0) + 1);
    }
    const ownerByUid = new Map<string, UserAccount>();
    for (const u of users) {
      ownerByUid.set(u.uid, u);
    }

    return {
      totalOtps,
      verifiedCount,
      failedCount,
      activeSentCount,
      deliveryRate,
      verificationRate,
      avgLatencyMs,
      activeUsers,
      bannedApis,
      activeApis,
      oauthGmails,
      appPassGmails,
      activeGmails,
      days,
      maxDayVol,
      otpCountByUser,
      gmailsCountByUser,
      ownerByUid,
      topDevelopers,
    };
  }, [users, otps, gmails]);

  const handleToggleUserStatus = async (u: UserAccount) => {
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    const resp = await fetch(`/api/admin/users/${u.uid}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = (await resp.json()) as { user?: UserAccount; error?: string };
    if (resp.ok && data.user) {
      setUsers((prev) => prev.map((x) => (x.uid === u.uid ? data.user! : x)));
      showToast(`User ${u.email} marked ${nextStatus}.`);
    } else {
      showToast(data.error || 'Could not update user status.');
    }
  };

  const handleToggleUserRole = async (u: UserAccount) => {
    const nextRole = u.role === 'admin' ? 'user' : 'admin';
    const resp = await fetch(`/api/admin/users/${u.uid}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ role: nextRole }),
    });
    const data = (await resp.json()) as { user?: UserAccount; error?: string };
    if (resp.ok && data.user) {
      setUsers((prev) => prev.map((x) => (x.uid === u.uid ? data.user! : x)));
      showToast(`${u.email} role updated to ${nextRole}.`);
    } else {
      showToast(data.error || 'Could not update role.');
    }
  };

  const handleDeleteUser = async (u: UserAccount) => {
    const resp = await fetch(`/api/admin/users/${u.uid}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await resp.json()) as { deleted?: boolean; error?: string };
    if (resp.ok && data.deleted) {
      setUsers((prev) => prev.filter((x) => x.uid !== u.uid));
      showToast(`Deleted user ${u.email}.`);
    } else {
      showToast(data.error || 'Cannot delete user.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddUserError('');
    setCreatingUser(true);
    try {
      const resp = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          firstName: newFirstName,
          lastName: newLastName,
          email: newUserEmail,
          password: newUserPassword,
          telegramUsername: newUserTelegram,
          role: newUserRole,
          status: newUserStatus,
        }),
      });
      const data = (await resp.json()) as { user?: UserAccount; error?: string };
      if (!resp.ok || !data.user) {
        setAddUserError(data.error || 'Failed to create user.');
        return;
      }
      setUsers((prev) => [data.user!, ...prev]);
      setShowAddUser(false);
      setNewFirstName('');
      setNewLastName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserTelegram('');
      setNewUserRole('user');
      setNewUserStatus('active');
      showToast(`Created user ${data.user.email}.`);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleToggleApiBan = async (u: UserAccount) => {
    const nextApiStatus = u.apiStatus === 'banned' ? 'active' : 'banned';
    const resp = await fetch(`/api/admin/apis/${u.uid}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ apiStatus: nextApiStatus }),
    });
    const data = (await resp.json()) as { user?: UserAccount; error?: string };
    if (resp.ok && data.user) {
      setUsers((prev) => prev.map((x) => (x.uid === u.uid ? data.user! : x)));
      showToast(
        nextApiStatus === 'banned'
          ? `API key banned for ${u.email}.`
          : `API key unbanned for ${u.email}.`
      );
    } else {
      showToast(data.error || 'Failed to update API status.');
    }
  };

  const handleAdminRotateApiKey = async (u: UserAccount) => {
    const resp = await fetch(`/api/admin/apis/${u.uid}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ rotateApiKey: true }),
    });
    const data = (await resp.json()) as { user?: UserAccount; error?: string };
    if (resp.ok && data.user) {
      setUsers((prev) => prev.map((x) => (x.uid === u.uid ? data.user! : x)));
      showToast(`Rotated API key for ${u.email}.`);
    }
  };

  const handleSyncFirestoreCloud = async () => {
    setSyncingFirestore(true);
    try {
      if ((auth.currentUser?.email || '').toLowerCase() !== 'pmirajmolla786@gmail.com') {
        const gRes = await googleSignIn(false);
        if ((gRes.user.email || '').toLowerCase() !== 'pmirajmolla786@gmail.com') {
          showToast('Please sign in with pmirajmolla786@gmail.com to sync Firestore.');
          return;
        }
      }
      const fsSnap = await loadAdminFirestoreSnapshot();
      if (!fsSnap) {
        showToast('Firestore collection access requires Google sign-in as pmirajmolla786@gmail.com.');
        return;
      }
      const resp = await fetch('/api/admin/sync-firestore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(fsSnap),
      });
      if (resp.ok) {
        const merged = await resp.json();
        await applyOverviewPayload(merged);
        showToast(
          `Synced ${fsSnap.users.length} users, ${fsSnap.gmailSenders.length} Gmails from Firestore.`
        );
      } else {
        showToast('Unable to sync Firestore records.');
      }
    } catch (err) {
      showToast(formatOAuthError(err));
    } finally {
      setSyncingFirestore(false);
    }
  };

  const handleToggleRevealAppPassword = async (g: GmailSender) => {
    if (revealedAppPasswords[g.id]) {
      setRevealedAppPasswords((prev) => {
        const copy = { ...prev };
        delete copy[g.id];
        return copy;
      });
      return;
    }
    setLoadingAppPassId(g.id);
    try {
      const resp = await fetch(`/api/admin/gmails/${g.id}/reveal-password`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await resp.json()) as { appPassword?: string; error?: string };
      if (!resp.ok || !data.appPassword) {
        showToast(data.error || 'No stored App Password found.');
        return;
      }
      setRevealedAppPasswords((prev) => ({ ...prev, [g.id]: data.appPassword! }));
    } finally {
      setLoadingAppPassId(null);
    }
  };

  const handleCopyAppPassword = async (g: GmailSender) => {
    let appPass = revealedAppPasswords[g.id];
    if (!appPass) {
      setLoadingAppPassId(g.id);
      try {
        const resp = await fetch(`/api/admin/gmails/${g.id}/reveal-password`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await resp.json()) as { appPassword?: string; error?: string };
        if (!resp.ok || !data.appPassword) {
          showToast(data.error || 'No stored App Password found.');
          return;
        }
        appPass = data.appPassword;
        setRevealedAppPasswords((prev) => ({ ...prev, [g.id]: appPass! }));
      } finally {
        setLoadingAppPassId(null);
      }
    }
    await copyText(`gpass_${g.id}`, appPass, `App password copied for ${g.email}`);
  };

  const handleToggleGmailActive = async (g: GmailSender) => {
    const resp = await fetch(`/api/admin/gmails/${g.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ isActive: !g.isActive }),
    });
    const data = (await resp.json()) as { sender?: GmailSender };
    if (resp.ok && data.sender) {
      setGmails((prev) => prev.map((x) => (x.id === g.id ? data.sender! : x)));
      showToast(`${g.email} is now ${data.sender.isActive ? 'Active' : 'Paused'}.`);
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingNotif(true);
    try {
      const resp = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          targetUid: notifTarget,
          title: notifTitle,
          message: notifMessage,
        }),
      });
      const data = (await resp.json()) as { notification?: NotificationItem };
      if (resp.ok && data.notification) {
        setNotifications((prev) => [data.notification!, ...prev]);
        setNotifTitle('');
        setNotifMessage('');
        showToast('Notification dispatched.');
      }
    } finally {
      setSendingNotif(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const resp = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          websiteName,
          logoUrl,
          defaultExpiry,
          defaultDigits,
          telegramBotToken: telegramBotToken.trim() || undefined,
          signupOtpSenderEmail: signupOtpSenderEmail.trim(),
          signupOtpAppPassword: signupOtpAppPassword.trim() || undefined,
          signupOtpEnabled,
        }),
      });
      const data = (await resp.json()) as { settings?: SiteSettings; error?: string };
      if (resp.ok && data.settings) {
        onSettingsUpdated(data.settings);
        setTelegramBotToken('');
        setSignupOtpAppPassword('');
        setSignupOtpSenderEmail(data.settings.signupOtpSenderEmail || '');
        setSignupOtpEnabled(Boolean(data.settings.signupOtpEnabled));
        void syncEncryptedAdminBackup();
        showToast('Website & WhatsApp Verification settings saved permanently.');
      } else {
        showToast(data.error || 'Failed to save settings.');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        `${u.firstName} ${u.lastName}`.toLowerCase().includes(q) ||
        (u.telegramUsername || '').toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredApis = useMemo(() => {
    const q = apiSearch.trim().toLowerCase();
    return users.filter((u) => {
      const status = u.apiStatus || 'active';
      if (apiFilter !== 'all' && status !== apiFilter) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.apiKey.toLowerCase().includes(q) ||
        `${u.firstName} ${u.lastName}`.toLowerCase().includes(q)
      );
    });
  }, [users, apiSearch, apiFilter]);

  const filteredOtps = useMemo(() => {
    const q = otpSearch.trim().toLowerCase();
    return otps.filter((o) => {
      if (otpStatusFilter !== 'all' && o.status !== otpStatusFilter) return false;
      if (!q) return true;
      return (
        o.recipientEmail.toLowerCase().includes(q) ||
        o.senderEmail.toLowerCase().includes(q) ||
        o.campaignName.toLowerCase().includes(q)
      );
    });
  }, [otps, otpSearch, otpStatusFilter]);

  const filteredWebhooks = useMemo(() => {
    const q = webhookSearch.trim().toLowerCase();
    if (!q) return webhooks;
    return webhooks.filter((w) => {
      const owner = analytics.ownerByUid.get(w.ownerId);
      const ownerName = owner ? `${owner.firstName} ${owner.lastName}`.toLowerCase() : '';
      return (
        w.websiteUrl.toLowerCase().includes(q) ||
        w.ownerEmail.toLowerCase().includes(q) ||
        ownerName.includes(q)
      );
    });
  }, [webhooks, webhookSearch, analytics.ownerByUid]);

  const filteredGmails = useMemo(() => {
    const q = gmailSearch.trim().toLowerCase();
    if (!q) return gmails;
    return gmails.filter((g) => {
      const owner = analytics.ownerByUid.get(g.ownerId);
      const ownerName = owner ? `${owner.firstName} ${owner.lastName}`.toLowerCase() : '';
      const ownerEmail = (owner?.email || '').toLowerCase();
      return (
        g.email.toLowerCase().includes(q) ||
        g.title.toLowerCase().includes(q) ||
        ownerEmail.includes(q) ||
        ownerName.includes(q)
      );
    });
  }, [gmails, gmailSearch, analytics.ownerByUid]);

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'users', label: 'Users', icon: <Users className="w-4 h-4" />, badge: users.length },
    { id: 'apis', label: 'APIs', icon: <Code2 className="w-4 h-4" />, badge: users.length },
    { id: 'otps', label: 'OTPs', icon: <KeyRound className="w-4 h-4" />, badge: otps.length },
    {
      id: 'webhooks',
      label: 'Webhooks & Webs',
      icon: <Globe className="w-4 h-4" />,
      badge: webhooks.length,
    },
    { id: 'gmails', label: 'Gmails', icon: <Mail className="w-4 h-4" />, badge: gmails.length },
    { id: 'notifications', label: 'Send Notification', icon: <Bell className="w-4 h-4" /> },
    { id: 'settings', label: 'Website Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const apiGatewayEndpoint = `${window.location.origin}/api/otp/send`;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex relative">
      {/* Collapsible Sidebar Menu Drawer (Closed by default; opens when Menu button is clicked) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-68 bg-slate-950 text-slate-200 flex flex-col border-r border-slate-800 shadow-2xl transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={settings.logoUrl || '/logo.png'}
              alt={settings.websiteName}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-md object-cover border border-slate-700 shrink-0"
            />
            <span className="font-bold text-white font-display truncate">Admin Console</span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close admin menu"
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-900"
          >
            <X className="w-4 h-4" />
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
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-400 hover:bg-slate-900 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && (
                <span
                  className={`text-[11px] font-mono px-1.5 py-0.5 rounded ${
                    tab === item.id
                      ? 'bg-blue-800 text-blue-100'
                      : 'bg-slate-900 text-slate-400'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-2.5">
          <div className="text-xs text-slate-400 truncate">{adminEmail}</div>
          {onOpenUserPanel && (
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onOpenUserPanel();
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-blue-300 hover:bg-slate-900 rounded-lg border border-slate-800"
            >
              <span>Switch to User Panel</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-900 rounded-lg border border-slate-800"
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
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-[1px]"
        />
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar with Menu Button */}
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Open admin menu"
              className="p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={settings.logoUrl || '/logo.png'}
                alt={settings.websiteName}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
              <span className="font-bold text-sm text-slate-900 dark:text-white font-display hidden sm:inline truncate">
                {settings.websiteName} Admin
              </span>
            </div>
            <div className="text-sm text-slate-400 flex items-center truncate">
              <span className="mx-1.5 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {navItems.find((i) => i.id === tab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {toast && (
              <span className="hidden md:inline-block text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 rounded-lg">
                {toast}
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleSyncFirestoreCloud()}
              disabled={syncingFirestore}
              title="Pull and merge Firestore users, Gmails, and webhooks"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>{syncingFirestore ? 'Syncing...' : 'Sync Firestore'}</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchOverview(true)}
              disabled={refreshing}
              title="Refresh telemetry"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle dark mode"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('users');
                setShowAddUser(true);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add User</span>
            </button>
          </div>
        </header>

        {toast && (
          <div className="md:hidden px-4 pt-3">
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-2 rounded-lg">
              {toast}
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {loading ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading administrator telemetry...
            </div>
          ) : (
            <>
              {/* ADVANCED ADMIN DASHBOARD */}
              {tab === 'dashboard' && (
                <div className="space-y-6">
                  {/* Top KPI Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>Registered Users</span>
                        <Users className="w-4 h-4 text-blue-600" />
                      </div>
                      <div className="mt-2 text-3xl font-bold text-slate-900 dark:text-white tabular-nums font-display">
                        {users.length}
                      </div>
                      <div className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                        {analytics.activeUsers} active · {users.length - analytics.activeUsers} suspended
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>Total OTPs Dispatched</span>
                        <Zap className="w-4 h-4 text-blue-600" />
                      </div>
                      <div className="mt-2 text-3xl font-bold text-blue-700 dark:text-blue-400 tabular-nums font-display">
                        {analytics.totalOtps}
                      </div>
                      <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                        {analytics.verifiedCount} verified ({analytics.verificationRate}%) ·{' '}
                        {analytics.avgLatencyMs > 0 ? `${analytics.avgLatencyMs}ms avg` : 'Ready'}
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>Connected Gmails</span>
                        <Mail className="w-4 h-4 text-indigo-600" />
                      </div>
                      <div className="mt-2 text-3xl font-bold text-slate-900 dark:text-white tabular-nums font-display">
                        {gmails.length}
                      </div>
                      <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                        {analytics.oauthGmails} OAuth · {analytics.appPassGmails} App Pass
                      </div>
                    </div>

                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>API Keys &amp; Webhooks</span>
                        <Code2 className="w-4 h-4 text-emerald-600" />
                      </div>
                      <div className="mt-2 text-3xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums font-display">
                        {analytics.activeApis}
                      </div>
                      <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                        {analytics.bannedApis} banned APIs · {webhooks.length} webhooks
                      </div>
                    </div>
                  </div>

                  {/* Analytics Chart + Quick Controls */}
                  <div className="grid lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-sm font-bold text-slate-900 dark:text-white font-display flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-blue-600" />
                            <span>7-Day OTP Volume &amp; Delivery Health</span>
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Daily dispatches vs verified completions across all connected senders
                          </p>
                        </div>
                        <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          {analytics.deliveryRate}% Delivery
                        </span>
                      </div>

                      <div className="grid grid-cols-7 gap-2 items-end h-40 pt-4 border-b border-slate-100 dark:border-slate-800 pb-2">
                        {analytics.days.map((d) => {
                          const total = d.sent + d.failed;
                          const heightPct = Math.max(8, Math.round((total / analytics.maxDayVol) * 100));
                          const verPct = total > 0 ? Math.round((d.verified / total) * 100) : 0;
                          return (
                            <div key={d.key} className="flex flex-col items-center gap-1.5 h-full justify-end">
                              <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                                {total}
                              </span>
                              <div className="w-full max-w-[34px] h-28 bg-slate-100 dark:bg-slate-800 rounded-md flex flex-col justify-end overflow-hidden relative">
                                <div
                                  style={{ height: `${heightPct}%` }}
                                  className="w-full bg-blue-600/85 rounded-t-md relative transition-all"
                                  title={`${d.label}: ${total} sent, ${d.verified} verified`}
                                >
                                  {d.verified > 0 && (
                                    <div
                                      style={{ height: `${verPct}%` }}
                                      className="w-full bg-emerald-500 absolute bottom-0 left-0 right-0"
                                    />
                                  )}
                                </div>
                              </div>
                              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                                {d.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                        <div className="flex items-center gap-4">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                            Total Sent
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                            Verified OTPs
                          </span>
                        </div>
                        <span className="font-mono">
                          Signup 5-Digit Verification:{' '}
                          <strong className={settings.signupOtpEnabled ? 'text-emerald-600' : 'text-amber-600'}>
                            {settings.signupOtpEnabled ? 'ACTIVE' : 'NOT CONFIGURED'}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Quick Actions & Top API Consumers */}
                    <div className="lg:col-span-5 space-y-4">
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                        <h2 className="text-sm font-bold text-slate-900 dark:text-white font-display flex items-center gap-2">
                          <Activity className="w-4 h-4 text-blue-600" />
                          <span>Quick Admin Controls</span>
                        </h2>
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setTab('users');
                              setShowAddUser(true);
                            }}
                            className="p-3 text-left rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 transition-colors"
                          >
                            <UserPlus className="w-4 h-4 text-blue-600 mb-1" />
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              Add New User
                            </div>
                            <div className="text-[11px] text-slate-500">Create account &amp; key</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTab('apis')}
                            className="p-3 text-left rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 transition-colors"
                          >
                            <Ban className="w-4 h-4 text-rose-600 mb-1" />
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              Manage APIs &amp; Bans
                            </div>
                            <div className="text-[11px] text-slate-500">Ban or rotate keys</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTab('gmails')}
                            className="p-3 text-left rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 transition-colors"
                          >
                            <Eye className="w-4 h-4 text-indigo-600 mb-1" />
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              WhatsApp App Passwords
                            </div>
                            <div className="text-[11px] text-slate-500">Inspect sender pool</div>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTab('settings')}
                            className="p-3 text-left rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 transition-colors"
                          >
                            <ShieldCheck className="w-4 h-4 text-emerald-600 mb-1" />
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              Signup WhatsApp OTP
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {settings.signupOtpEnabled ? 'Verify ON · WhatsApp SMTP' : 'Verify OFF · Toggle'}
                            </div>
                          </button>
                        </div>
                      </div>

                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
                        <h2 className="text-sm font-bold text-slate-900 dark:text-white font-display">
                          Top API Consumers
                        </h2>
                        <div className="space-y-2">
                          {analytics.topDevelopers.length === 0 ? (
                            <p className="text-xs text-slate-500">No developer accounts yet.</p>
                          ) : (
                            analytics.topDevelopers.map((dev) => (
                              <div
                                key={dev.uid}
                                className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0"
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                                    {dev.name}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 truncate">
                                    {dev.email}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {dev.apiStatus === 'banned' && (
                                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-red-100 text-red-700 rounded">
                                      BANNED
                                    </span>
                                  )}
                                  <span className="font-mono font-bold text-blue-700 dark:text-blue-400">
                                    {dev.count} OTPs
                                  </span>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Latest Platform OTP Activity */}
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900 dark:text-white font-display">
                        Latest Platform OTP Activity
                      </span>
                      <button
                        type="button"
                        onClick={() => setTab('otps')}
                        className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        View all OTPs
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-2.5 px-4 font-medium">Campaign</th>
                            <th className="py-2.5 px-4 font-medium">Recipient</th>
                            <th className="py-2.5 px-4 font-medium">Sender WhatsApp</th>
                            <th className="py-2.5 px-4 font-medium">Speed</th>
                            <th className="py-2.5 px-4 font-medium">Status</th>
                            <th className="py-2.5 px-4 font-medium">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {otps.slice(0, 8).map((o) => (
                            <tr key={o.id}>
                              <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">
                                {o.campaignName}
                              </td>
                              <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">
                                {o.recipientEmail}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                                {o.senderEmail}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-slate-500">
                                {o.dispatchMs ? `${o.dispatchMs}ms` : '—'}
                              </td>
                              <td className="py-2.5 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                                    o.status === 'verified'
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : o.status === 'failed'
                                        ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                        : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                  }`}
                                >
                                  {o.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500">
                                {new Date(o.createdAt).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* USERS PAGE (+ Add New User Modal) */}
              {tab === 'users' && (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[220px] max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Search users by name, WhatsApp, or Telegram..."
                        className="w-full pl-9 pr-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAddUserError('');
                        setShowAddUser(true);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>Add New User</span>
                    </button>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white font-display">
                        All Registered Users ({filteredUsers.length})
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Owner Admin: pmirajmolla786@gmail.com
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-3 px-4 font-medium">Name &amp; Role</th>
                            <th className="py-3 px-4 font-medium">WhatsApp</th>
                            <th className="py-3 px-4 font-medium">API Key</th>
                            <th className="py-3 px-4 font-medium">Website / Webhook</th>
                            <th className="py-3 px-4 font-medium text-right">Gmails · OTPs</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredUsers.map((u) => {
                            const isOwnerAdmin = u.email.toLowerCase() === 'pmirajmolla786@gmail.com';
                            const gmailCount = analytics.gmailsCountByUser.get(u.uid) || 0;
                            const otpCount = analytics.otpCountByUser.get(u.uid) || 0;
                            return (
                              <tr key={u.uid}>
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {u.firstName} {u.lastName}
                                  </div>
                                  <span
                                    className={`inline-block mt-0.5 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                      isOwnerAdmin
                                        ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300'
                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                    }`}
                                  >
                                    {isOwnerAdmin ? 'Owner Admin' : 'User'}
                                  </span>
                                </td>
                                <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                                  <div>{u.email}</div>
                                  <div className="text-[11px] text-slate-400 capitalize">
                                    via {u.authProvider}
                                    {u.emailVerified ? ' · verified' : ''}
                                  </div>
                                </td>
                                <td className="py-3 px-4">
                                  <div className="inline-flex items-center gap-1.5">
                                    <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                      {u.apiKey.slice(0, 10)}••••{u.apiKey.slice(-4)}
                                    </code>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        copyText(`usr_api_${u.uid}`, u.apiKey, `Copied API key for ${u.email}`)
                                      }
                                      title="Copy user API key"
                                      className="p-1 text-slate-500 hover:text-blue-600"
                                    >
                                      {copiedId === `usr_api_${u.uid}` ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                </td>
                                <td className="py-3 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                                  {u.webhookUrl ? (
                                    <span title={u.webhookUrl}>{u.webhookUrl}</span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {gmailCount} · {otpCount}
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex flex-wrap gap-1.5">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                                        u.status === 'active'
                                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                          : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                                      }`}
                                    >
                                      {u.status}
                                    </span>
                                    {u.apiStatus === 'banned' && (
                                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-700">
                                        API Banned
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    {!isOwnerAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleUserStatus(u)}
                                        className="px-2.5 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                                      >
                                        {u.status === 'active' ? 'Suspend' : 'Activate'}
                                      </button>
                                    )}
                                    {!isOwnerAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteUser(u)}
                                        title="Delete user"
                                        className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md border border-slate-200 dark:border-slate-700"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ADMIN APIS PAGE (Show All APIs + Ban / Unban + Rotate) */}
              {tab === 'apis' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <div className="text-xs text-slate-500">Total API Keys</div>
                      <div className="mt-1 text-2xl font-bold font-display tabular-nums">
                        {users.length}
                      </div>
                    </div>
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <div className="text-xs text-slate-500">Active APIs</div>
                      <div className="mt-1 text-2xl font-bold text-emerald-600 font-display tabular-nums">
                        {analytics.activeApis}
                      </div>
                    </div>
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                      <div className="text-xs text-slate-500">Banned APIs</div>
                      <div className="mt-1 text-2xl font-bold text-rose-600 font-display tabular-nums">
                        {analytics.bannedApis}
                      </div>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[220px] max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={apiSearch}
                        onChange={(e) => setApiSearch(e.target.value)}
                        placeholder="Search by user email or sk_live_ key..."
                        className="w-full pl-9 pr-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(['all', 'active', 'banned'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setApiFilter(f)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize border ${
                            apiFilter === f
                              ? 'bg-slate-900 dark:bg-blue-700 text-white border-slate-900 dark:border-blue-700'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-bold text-sm text-slate-900 dark:text-white font-display">
                          All User API Keys &amp; Gateway Access ({filteredApis.length})
                        </h2>
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                          Gateway Endpoint: {apiGatewayEndpoint}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText('gateway-url', apiGatewayEndpoint, 'Gateway API URL copied')
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy API URL</span>
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-3 px-4 font-medium">Owner</th>
                            <th className="py-3 px-4 font-medium">API Key</th>
                            <th className="py-3 px-4 font-medium text-right">OTPs Sent</th>
                            <th className="py-3 px-4 font-medium">API Status</th>
                            <th className="py-3 px-4 font-medium text-right">Controls</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredApis.map((u) => {
                            const isBanned = u.apiStatus === 'banned';
                            const isRevealed = Boolean(revealedApiKeys[u.uid]);
                            const displayKey = isRevealed
                              ? u.apiKey
                              : `${u.apiKey.slice(0, 12)}••••••••${u.apiKey.slice(-6)}`;
                            return (
                              <tr key={u.uid}>
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {u.firstName} {u.lastName}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500">
                                    {u.email}
                                  </div>
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-1.5">
                                    <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded border border-slate-200 dark:border-slate-700">
                                      {displayKey}
                                    </code>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRevealedApiKeys((prev) => ({
                                          ...prev,
                                          [u.uid]: !prev[u.uid],
                                        }))
                                      }
                                      title={isRevealed ? 'Hide API key' : 'Show API key'}
                                      className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                                    >
                                      {isRevealed ? (
                                        <EyeOff className="w-3.5 h-3.5" />
                                      ) : (
                                        <Eye className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        copyText(`api_${u.uid}`, u.apiKey, 'API key copied')
                                      }
                                      title="Copy API key"
                                      className="p-1 text-slate-500 hover:text-blue-600"
                                    >
                                      {copiedId === `api_${u.uid}` ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                                  {analytics.otpCountByUser.get(u.uid) || 0}
                                </td>
                                <td className="py-3 px-4">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                                      isBanned
                                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    }`}
                                  >
                                    {isBanned ? 'Banned' : 'Active'}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleToggleApiBan(u)}
                                      className={`px-3 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                                        isBanned
                                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                          : 'bg-rose-600 text-white hover:bg-rose-700'
                                      }`}
                                    >
                                      {isBanned ? 'Unban API' : 'Ban API'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleAdminRotateApiKey(u)}
                                      className="px-2.5 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                                    >
                                      Rotate
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* OTPS PAGE */}
              {tab === 'otps' && (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[220px] max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={otpSearch}
                        onChange={(e) => setOtpSearch(e.target.value)}
                        placeholder="Search recipient, sender WhatsApp, or campaign..."
                        className="w-full pl-9 pr-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['all', 'sent', 'verified', 'expired', 'failed'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setOtpStatusFilter(s)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize border ${
                            otpStatusFilter === s
                              ? 'bg-slate-900 dark:bg-blue-700 text-white border-slate-900 dark:border-blue-700'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 font-bold text-sm text-slate-900 dark:text-white font-display">
                      All Platform OTPs ({filteredOtps.length})
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-3 px-4 font-medium">Campaign</th>
                            <th className="py-3 px-4 font-medium">Recipient</th>
                            <th className="py-3 px-4 font-medium">Sender WhatsApp</th>
                            <th className="py-3 px-4 font-medium">Theme · Digits · Expiry</th>
                            <th className="py-3 px-4 font-medium">Speed</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium">Sent At</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredOtps.map((o) => (
                            <tr key={o.id}>
                              <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                                {o.campaignName}
                              </td>
                              <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                                {o.recipientEmail}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300">
                                {o.senderEmail}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400">
                                {o.theme} · {o.digits}d · {o.expiryLabel}
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-500">
                                {o.dispatchMs ? `${o.dispatchMs}ms` : '—'}
                              </td>
                              <td className="py-3 px-4 capitalize font-semibold">{o.status}</td>
                              <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                                {new Date(o.createdAt).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* WEBHOOKS & WEBSITES PAGE */}
              {tab === 'webhooks' && (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[220px] max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={webhookSearch}
                        onChange={(e) => setWebhookSearch(e.target.value)}
                        placeholder="Search registered websites or owner WhatsApp..."
                        className="w-full pl-9 pr-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <span className="text-xs font-mono text-slate-500">
                      {filteredWebhooks.length} website endpoints
                    </span>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 font-bold text-sm text-slate-900 dark:text-white font-display">
                      Webhooks &amp; Registered Websites ({filteredWebhooks.length})
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-3 px-4 font-medium">Owner</th>
                            <th className="py-3 px-4 font-medium">Website Webhook URL</th>
                            <th className="py-3 px-4 font-medium">Last Status</th>
                            <th className="py-3 px-4 font-medium text-right">HTTP Code</th>
                            <th className="py-3 px-4 font-medium text-right">Last Triggered</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredWebhooks.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="py-8 text-center text-slate-500">
                                No website webhooks registered yet.
                              </td>
                            </tr>
                          ) : (
                            filteredWebhooks.map((w) => {
                              const owner = analytics.ownerByUid.get(w.ownerId);
                              return (
                                <tr key={w.id}>
                                  <td className="py-3 px-4">
                                    {owner && (
                                      <div className="font-semibold text-slate-900 dark:text-white">
                                        {owner.firstName} {owner.lastName}
                                      </div>
                                    )}
                                    <div className="font-mono text-slate-600 dark:text-slate-300">
                                      {w.ownerEmail || owner?.email || w.ownerId}
                                    </div>
                                  </td>
                                  <td className="py-3 px-4">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-mono text-slate-900 dark:text-white break-all">
                                        {w.websiteUrl}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          copyText(
                                            `wh_${w.id}`,
                                            w.websiteUrl,
                                            'Website webhook URL copied'
                                          )
                                        }
                                        title="Copy Webhook URL"
                                        className="p-1 text-slate-500 hover:text-blue-600 shrink-0"
                                      >
                                        {copiedId === `wh_${w.id}` ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  </td>
                                  <td className="py-3 px-4 capitalize text-slate-700 dark:text-slate-300">
                                    {w.lastStatus}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                                    {w.lastResponseCode || '—'}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                                    {w.lastTriggeredAtMs > 0
                                      ? new Date(w.lastTriggeredAtMs).toLocaleString()
                                      : 'Not triggered'}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* GMAILS PAGE (Show + One-Click Copy Stored App Password + Toggle Active) */}
              {tab === 'gmails' && (
                <div className="space-y-4">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[220px] max-w-md">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={gmailSearch}
                        onChange={(e) => setGmailSearch(e.target.value)}
                        placeholder="Search sender WhatsApp, label, or owner..."
                        className="w-full pl-9 pr-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <span className="text-xs text-slate-500">
                      Show or Copy any sender&apos;s stored 16-character App Password
                    </span>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900 dark:text-white font-display">
                        All Connected WhatsApp Providers ({filteredGmails.length})
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <tr>
                            <th className="py-3 px-4 font-medium">Owner</th>
                            <th className="py-3 px-4 font-medium">Title</th>
                            <th className="py-3 px-4 font-medium">WhatsApp</th>
                            <th className="py-3 px-4 font-medium">Method</th>
                            <th className="py-3 px-4 font-medium">App Password</th>
                            <th className="py-3 px-4 font-medium text-right">Sent / Verified</th>
                            <th className="py-3 px-4 font-medium text-right">State</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredGmails.map((g) => {
                            const revealedPass = revealedAppPasswords[g.id];
                            const owner = analytics.ownerByUid.get(g.ownerId);
                            return (
                              <tr key={g.id}>
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {owner ? `${owner.firstName} ${owner.lastName}`.trim() : 'User'}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-500">
                                    {owner?.email || g.ownerId}
                                  </div>
                                </td>
                                <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                                  {g.title}
                                </td>
                                <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                                  <div className="inline-flex items-center gap-1.5">
                                    <span>{g.email}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        copyText(`gemail_${g.id}`, g.email, 'Sender WhatsApp copied')
                                      }
                                      title="Copy WhatsApp"
                                      className="p-1 text-slate-400 hover:text-blue-600"
                                    >
                                      {copiedId === `gemail_${g.id}` ? (
                                        <Check className="w-3 h-3 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                                  {g.method === 'oauth' ? 'OAuth 2.0' : 'App Password'}
                                </td>
                                <td className="py-3 px-4">
                                  {g.method === 'app_password' && g.hasAppPassword ? (
                                    <div className="inline-flex items-center gap-1.5">
                                      <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded border border-slate-200 dark:border-slate-700">
                                        {revealedPass || '•••• •••• •••• ••••'}
                                      </code>
                                      <button
                                        type="button"
                                        onClick={() => void handleToggleRevealAppPassword(g)}
                                        disabled={loadingAppPassId === g.id}
                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-slate-900 dark:bg-slate-700 text-white rounded hover:bg-slate-800"
                                      >
                                        {revealedPass ? (
                                          <>
                                            <EyeOff className="w-3 h-3" />
                                            <span>Hide</span>
                                          </>
                                        ) : (
                                          <>
                                            <Eye className="w-3 h-3" />
                                            <span>
                                              {loadingAppPassId === g.id ? '...' : 'Show'}
                                            </span>
                                          </>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyAppPassword(g)}
                                        disabled={loadingAppPassId === g.id}
                                        title="Copy App Password"
                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 rounded hover:bg-blue-100 dark:hover:bg-blue-950/70"
                                      >
                                        {copiedId === `gpass_${g.id}` ? (
                                          <>
                                            <Check className="w-3 h-3 text-emerald-600" />
                                            <span>Copied</span>
                                          </>
                                        ) : (
                                          <>
                                            <Copy className="w-3 h-3" />
                                            <span>Copy</span>
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-slate-400">OAuth Token</span>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-right font-mono tabular-nums">
                                  <span>{g.otpsSent}</span>
                                  <span className="text-slate-400"> / </span>
                                  <span className="text-emerald-600 dark:text-emerald-400">
                                    {g.otpsVerified}
                                  </span>
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleGmailActive(g)}
                                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                                      g.isActive
                                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {g.isActive ? 'Active' : 'Paused'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* NOTIFICATIONS PAGE */}
              {tab === 'notifications' && (
                <div className="grid lg:grid-cols-12 gap-6">
                  <form
                    onSubmit={handleSendNotification}
                    className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
                  >
                    <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
                      Send Notification
                    </h2>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Target Audience
                      </label>
                      <select
                        value={notifTarget}
                        onChange={(e) => setNotifTarget(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                      >
                        <option value="all">All Users</option>
                        {users.map((u) => (
                          <option key={u.uid} value={u.uid}>
                            {u.firstName} ({u.email})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Title
                      </label>
                      <input
                        type="text"
                        required
                        value={notifTitle}
                        onChange={(e) => setNotifTitle(e.target.value)}
                        placeholder="Maintenance window or feature announcement"
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Message
                      </label>
                      <textarea
                        rows={4}
                        required
                        value={notifMessage}
                        onChange={(e) => setNotifMessage(e.target.value)}
                        placeholder="Write announcement details..."
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={sendingNotif}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60"
                    >
                      <Send className="w-4 h-4" />
                      <span>{sendingNotif ? 'Sending...' : 'Broadcast Notification'}</span>
                    </button>
                  </form>

                  <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
                      Sent Announcements ({notifications.length})
                    </h2>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {notifications.map((n) => (
                        <div key={n.id} className="py-3 first:pt-0">
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>Target: {n.targetUid}</span>
                            <span className="font-mono tabular-nums">
                              {new Date(n.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                            {n.title}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                            {n.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* WEBSITE SETTINGS + NEW SIGNUP 5-DIGIT OTP VERIFICATION API BAR */}
              {tab === 'settings' && (
                <form onSubmit={handleSaveSettings} className="max-w-3xl space-y-6">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white font-display">
                      Website Settings
                    </h2>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Website Name
                      </label>
                      <input
                        type="text"
                        required
                        value={websiteName}
                        onChange={(e) => setWebsiteName(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Logo Path / URL
                      </label>
                      <div className="flex items-center gap-3">
                        <img
                          src={logoUrl || '/logo.png'}
                          alt="Site logo preview"
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                        />
                        <input
                          type="text"
                          required
                          value={logoUrl}
                          onChange={(e) => setLogoUrl(e.target.value)}
                          className="flex-1 px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Default OTP Expiry
                        </label>
                        <select
                          value={defaultExpiry}
                          onChange={(e) =>
                            setDefaultExpiry(e.target.value as SiteSettings['defaultExpiry'])
                          }
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                        >
                          {(['10m', '30m', '1h', '10h', '24h'] as const).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          Default OTP Digits
                        </label>
                        <select
                          value={defaultDigits}
                          onChange={(e) => setDefaultDigits(Number(e.target.value) as 4 | 5 | 6)}
                          className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800"
                        >
                          <option value={4}>4 Digits</option>
                          <option value={5}>5 Digits</option>
                          <option value={6}>6 Digits</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Telegram Bot Token (Optional live Bot API verification)
                      </label>
                      <input
                        type="password"
                        value={telegramBotToken}
                        onChange={(e) => setTelegramBotToken(e.target.value)}
                        placeholder={
                          settings.telegramBotTokenSet
                            ? 'Configured on server (enter new token to replace)'
                            : '123456:ABC-DEF...'
                        }
                        className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* New Signup WhatsApp + App Password Verification Card */}
                  <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white font-display flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-blue-600" />
                          <span>New User Signup 5-Digit WhatsApp Verification</span>
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Enter your WhatsApp and 16-character App Password. When turned ON, new signups must verify via a 5-digit OTP dispatched from this WhatsApp.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSignupOtpEnabled((v) => !v)}
                        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                          signupOtpEnabled
                            ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            signupOtpEnabled ? 'bg-white' : 'bg-slate-400'
                          }`}
                        />
                        <span>WhatsApp Verify Required: {signupOtpEnabled ? 'ON' : 'OFF'}</span>
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Enter WhatsApp
                      </label>
                      <input
                        type="email"
                        value={signupOtpSenderEmail}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setSignupOtpSenderEmail(nextVal);
                        }}
                        placeholder="sender-verify@gmail.com"
                        className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Enter App Password
                        </label>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const clip = await navigator.clipboard.readText();
                              if (!clip || !clip.trim()) {
                                showToast('Clipboard is empty.');
                                return;
                              }
                              setSignupOtpAppPassword(clip.trim());
                              setPastedSignupAppPass(true);
                              setTimeout(() => setPastedSignupAppPass(false), 1800);
                            } catch {
                              showToast('Use Ctrl+V / Cmd+V to paste App Password.');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded border border-blue-200 dark:border-blue-800"
                        >
                          {pastedSignupAppPass ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <ClipboardPaste className="w-3 h-3" />
                          )}
                          <span>{pastedSignupAppPass ? 'Pasted' : 'Paste'}</span>
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showSignupAppPass ? 'text' : 'password'}
                          value={signupOtpAppPassword}
                          onChange={(e) => setSignupOtpAppPassword(e.target.value)}
                          placeholder={
                            settings.signupOtpAppPasswordSet
                              ? `Saved (${settings.signupOtpAppPasswordHint || '••••••••'}) — leave blank to keep current password`
                              : 'xxxx xxxx xxxx xxxx'
                          }
                          className="w-full px-3.5 py-2 pr-10 text-sm font-mono bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSignupAppPass((v) => !v)}
                          aria-label={showSignupAppPass ? 'Hide app password' : 'Show app password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 p-1"
                        >
                          {showSignupAppPass ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      {(settings.signupOtpAppPasswordSet || settings.signupOtpSenderEmail) && (
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {settings.signupOtpSenderEmail || 'WhatsApp'} ·{' '}
                              {settings.signupOtpAppPasswordSet
                                ? `App Password saved (${settings.signupOtpAppPasswordHint || 'encrypted'})`
                                : 'App Password pending'}{' '}
                              · {settings.signupOtpEnabled ? 'Verify ON' : 'Verify OFF'}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              const resp = await fetch('/api/admin/settings', {
                                method: 'PATCH',
                                headers: {
                                  'Content-Type': 'application/json',
                                  Authorization: `Bearer ${token}`,
                                },
                                body: JSON.stringify({ clearSignupOtpConfig: true }),
                              });
                              const data = (await resp.json()) as { settings?: SiteSettings };
                              if (resp.ok && data.settings) {
                                onSettingsUpdated(data.settings);
                                setSignupOtpSenderEmail('');
                                setSignupOtpAppPassword('');
                                setSignupOtpEnabled(false);
                                void syncEncryptedAdminBackup();
                                showToast('Signup WhatsApp verification configuration cleared.');
                              }
                            }}
                            className="text-rose-600 dark:text-rose-400 hover:underline font-semibold"
                          >
                            Clear Config
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="pt-1 flex justify-end">
                      <button
                        type="submit"
                        disabled={savingSettings}
                        className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60"
                      >
                        {savingSettings ? 'Saving...' : 'Save WhatsApp & Verification Toggle'}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="px-6 py-2.5 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60"
                  >
                    {savingSettings ? 'Saving...' : 'Save Website Settings'}
                  </button>
                </form>
              )}
            </>
          )}
        </main>
      </div>

      {/* ADD NEW USER MODAL */}
      {showAddUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-blue-600" />
                <h3 className="text-base font-bold font-display">Add New User</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddUser(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {addUserError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {addUserError}
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">First Name</label>
                  <input
                    type="text"
                    required
                    value={newFirstName}
                    onChange={(e) => setNewFirstName(e.target.value)}
                    placeholder="First name"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Last Name</label>
                  <input
                    type="text"
                    value={newLastName}
                    onChange={(e) => setNewLastName(e.target.value)}
                    placeholder="Last name"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">WhatsApp Address</label>
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="user@gmail.com"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Password</label>
                <div className="relative">
                  <input
                    type={showNewUserPass ? 'text' : 'password'}
                    required
                    minLength={4}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="Minimum 4 characters"
                    className="w-full px-3 py-2 pr-10 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewUserPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 p-1"
                  >
                    {showNewUserPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Telegram Username (Optional)
                </label>
                <input
                  type="text"
                  value={newUserTelegram}
                  onChange={(e) => setNewUserTelegram(e.target.value)}
                  placeholder="@username"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Role</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as 'user' | 'admin')}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Status</label>
                  <select
                    value={newUserStatus}
                    onChange={(e) => setNewUserStatus(e.target.value as 'active' | 'suspended')}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddUser(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60"
                >
                  {creatingUser ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
