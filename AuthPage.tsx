import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import {
  formatOAuthError,
  googleSignIn,
  loadEncryptedUserBackupFromFirestore,
  syncUserAccountToFirestore,
} from '../lib/firebase';
import type { SiteSettings, UserAccount } from '../types/gateway';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AuthPageProps {
  settings: SiteSettings;
  onAuthenticated: (token: string, user: UserAccount) => void;
  onBackHome: () => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  settings,
  onAuthenticated,
  onBackHome,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // 5-Digit Email OTP Verification on Signup (controlled by Admin WhatsApp Verify Required toggle)
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const [challengeToken, setChallengeToken] = useState('');
  const [signupVerificationToken, setSignupVerificationToken] = useState('');
  const [sendingEmailOtp, setSendingEmailOtp] = useState(false);
  const [verifyingEmailOtp, setVerifyingEmailOtp] = useState(false);
  const [emailOtpMsg, setEmailOtpMsg] = useState('');
  const [emailOtpErr, setEmailOtpErr] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const syncAfterLoginOrRegister = async (token: string, acc: UserAccount): Promise<{ token: string; user: UserAccount }> => {
    let activeToken = token;
    let activeUser = acc;

    try {
      const gmailsResp = await fetch('/api/gmails', {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      const gmailsData = gmailsResp.ok
        ? ((await gmailsResp.json()) as { senders?: unknown[] })
        : { senders: [] };

      if (!gmailsData.senders || gmailsData.senders.length === 0) {
        const localBlob =
          localStorage.getItem(`smart_otp_sealed_backup_${activeUser.uid}`) ||
          localStorage.getItem(`smart_otp_sealed_backup_email_${activeUser.email.toLowerCase()}`);
        if (localBlob) {
          const restoreResp = await fetch('/api/auth/restore-backup', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeToken}`,
            },
            body: JSON.stringify({ blob: localBlob }),
          });
          if (restoreResp.ok) {
            const restoreData = (await restoreResp.json()) as {
              token?: string;
              user?: UserAccount;
            };
            if (restoreData.token) activeToken = restoreData.token;
            if (restoreData.user) activeUser = restoreData.user;
          }
        }
      }

      const blobResp = await fetch('/api/user/backup-blob', {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (blobResp.ok) {
        const blobData = (await blobResp.json()) as { blob?: string };
        if (blobData.blob) {
          localStorage.setItem(`smart_otp_sealed_backup_${activeUser.uid}`, blobData.blob);
          localStorage.setItem(
            `smart_otp_sealed_backup_email_${activeUser.email.toLowerCase()}`,
            blobData.blob
          );
        }
      }
    } catch {
      // Non-fatal backup hydration warning
    }

    return { token: activeToken, user: activeUser };
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await resp.json()) as {
        token?: string;
        user?: UserAccount;
        error?: string;
      };
      if (!resp.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Sign-in failed.');
        return;
      }
      const synced = await syncAfterLoginOrRegister(data.token, data.user);
      onAuthenticated(synced.token, synced.user);
    } catch {
      setErrorMsg('Network error during login.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendSignupOtp = async () => {
    setErrorMsg('');
    setEmailOtpErr('');
    setEmailOtpMsg('');
    if (!email.trim() || !email.includes('@')) {
      setEmailOtpErr('Enter a valid WhatsApp address first.');
      return;
    }
    setSendingEmailOtp(true);
    try {
      const resp = await fetch('/api/auth/signup-otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await resp.json()) as {
        sent?: boolean;
        challengeToken?: string;
        message?: string;
        error?: string;
      };
      if (!resp.ok || !data.sent) {
        setEmailOtpErr(data.error || 'Could not send 5-digit verification OTP.');
        return;
      }
      setEmailOtpSent(true);
      setEmailVerified(false);
      setChallengeToken(data.challengeToken || '');
      setSignupVerificationToken('');
      setEmailOtpMsg(data.message || '5-digit OTP sent to your WhatsApp.');
    } catch {
      setEmailOtpErr('Unable to reach OTP verification service.');
    } finally {
      setSendingEmailOtp(false);
    }
  };

  const handleVerifySignupOtp = async () => {
    setErrorMsg('');
    setEmailOtpErr('');
    setEmailOtpMsg('');
    if (!/^\d{5}$/.test(emailOtpCode.trim())) {
      setEmailOtpErr('Please enter the 5-digit OTP code.');
      return;
    }
    setVerifyingEmailOtp(true);
    try {
      const resp = await fetch('/api/auth/signup-otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          code: emailOtpCode.trim(),
          challengeToken,
        }),
      });
      const data = (await resp.json()) as {
        verified?: boolean;
        signupVerificationToken?: string;
        message?: string;
        error?: string;
      };
      if (!resp.ok || !data.verified || !data.signupVerificationToken) {
        setEmailOtpErr(data.error || 'Invalid 5-digit OTP code.');
        return;
      }
      setEmailVerified(true);
      setSignupVerificationToken(data.signupVerificationToken);
      setEmailOtpMsg(data.message || 'WhatsApp verified successfully.');
    } catch {
      setEmailOtpErr('Network error verifying 5-digit OTP.');
    } finally {
      setVerifyingEmailOtp(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (settings.signupOtpEnabled && !emailVerified) {
      setErrorMsg('Click Verify next to your WhatsApp and confirm the 5-digit OTP first.');
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName,
          lastName,
          email,
          password,
          signupVerificationToken,
        }),
      });
      const data = (await resp.json()) as {
        token?: string;
        user?: UserAccount;
        error?: string;
      };
      if (!resp.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Registration failed.');
        return;
      }
      const synced = await syncAfterLoginOrRegister(data.token, data.user);
      onAuthenticated(synced.token, synced.user);
    } catch {
      setErrorMsg('Network error during registration.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleContinue = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const result = await googleSignIn(false);
      const resp = await fetch('/api/auth/google-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken: result.idToken,
          googleAccessToken: result.googleAccessToken,
          displayName: result.user.displayName || '',
        }),
      });
      const data = (await resp.json()) as {
        token?: string;
        user?: UserAccount;
        error?: string;
      };
      if (!resp.ok || !data.token || !data.user) {
        setErrorMsg(data.error || 'Google authentication sync failed.');
        return;
      }

      let activeToken = data.token;
      let activeUser = data.user;

      try {
        const backupBlob =
          (await loadEncryptedUserBackupFromFirestore(result.user.uid)) ||
          localStorage.getItem(`smart_otp_sealed_backup_${activeUser.uid}`) ||
          localStorage.getItem(`smart_otp_sealed_backup_email_${activeUser.email.toLowerCase()}`);

        if (backupBlob) {
          const restoreResp = await fetch('/api/auth/restore-backup', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${activeToken}`,
            },
            body: JSON.stringify({
              blob: backupBlob,
              idToken: result.idToken,
              googleAccessToken: result.googleAccessToken,
            }),
          });
          if (restoreResp.ok) {
            const restoreData = (await restoreResp.json()) as {
              token?: string;
              user?: UserAccount;
            };
            if (restoreData.token) activeToken = restoreData.token;
            if (restoreData.user) activeUser = restoreData.user;
          }
        }
      } catch {
        // Ignore backup restore failure
      }

      const synced = await syncAfterLoginOrRegister(activeToken, activeUser);
      syncUserAccountToFirestore(synced.user).catch((err) =>
        console.warn('Firestore user sync warning:', err)
      );
      onAuthenticated(synced.token, synced.user);
    } catch (err) {
      setErrorMsg(formatOAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const otpRequired = Boolean(settings.signupOtpEnabled);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to {settings.websiteName}</span>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-xs">
          <div className="flex items-center gap-2.5 mb-6">
            <img
              src={settings.logoUrl || '/logo.png'}
              alt={settings.websiteName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-md object-cover border border-slate-200"
            />
            <span className="text-lg font-bold text-slate-900 font-display">
              {settings.websiteName}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
              }}
              className={`py-2 text-sm font-medium rounded-md transition-colors ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg('');
              }}
              className={`py-2 text-sm font-medium rounded-md transition-colors ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
              {errorMsg}
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  WhatsApp Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    First Name
                  </label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="First name"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Last Name
                  </label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Last name"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    WhatsApp Address
                  </label>
                  {otpRequired && !emailVerified && (
                    <span className="text-[11px] font-medium text-blue-700">
                      5-digit OTP verification required
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setEmailOtpSent(false);
                      setEmailOtpCode('');
                      setEmailVerified(false);
                      setChallengeToken('');
                      setSignupVerificationToken('');
                      setEmailOtpMsg('');
                      setEmailOtpErr('');
                    }}
                    placeholder="you@gmail.com"
                    className="flex-1 px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {otpRequired && (
                    <button
                      type="button"
                      onClick={handleSendSignupOtp}
                      disabled={sendingEmailOtp || emailVerified}
                      className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
                        emailVerified
                          ? 'bg-emerald-600 text-white cursor-default'
                          : 'bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-60'
                      }`}
                    >
                      {sendingEmailOtp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {emailVerified ? 'Verified' : emailOtpSent ? 'Resend' : 'Verify'}
                      </span>
                    </button>
                  )}
                </div>

                {otpRequired && emailOtpSent && !emailVerified && (
                  <div className="mt-2.5 p-3 bg-blue-50 border border-blue-200 rounded-lg space-y-2">
                    <div className="text-[11px] font-medium text-blue-900">
                      Enter the 5-digit OTP sent to {email}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        value={emailOtpCode}
                        onChange={(e) =>
                          setEmailOtpCode(e.target.value.replace(/\D/g, '').slice(0, 5))
                        }
                        placeholder="5-digit OTP"
                        className="flex-1 px-3 py-1.5 text-sm font-mono tracking-widest bg-white border border-blue-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={handleVerifySignupOtp}
                        disabled={verifyingEmailOtp || emailOtpCode.length !== 5}
                        className="px-3.5 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap inline-flex items-center gap-1.5"
                      >
                        {verifyingEmailOtp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Verify OTP</span>
                      </button>
                    </div>
                  </div>
                )}

                {otpRequired && emailVerified && (
                  <div className="mt-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{emailOtpMsg || 'WhatsApp verified via 5-digit OTP.'}</span>
                  </div>
                )}

                {emailOtpErr && (
                  <p className="mt-1.5 text-xs text-red-600">{emailOtpErr}</p>
                )}
                {otpRequired && !emailVerified && !emailOtpErr && emailOtpMsg && (
                  <p className="mt-1.5 text-xs text-blue-700">{emailOtpMsg}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {otpRequired && !emailVerified ? (
                <button
                  type="button"
                  onClick={handleSendSignupOtp}
                  disabled={sendingEmailOtp || !email.includes('@')}
                  className="w-full py-2.5 px-4 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
                >
                  {sendingEmailOtp && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{emailOtpSent ? 'Resend Verification OTP' : 'Verify WhatsApp'}</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
                >
                  {submitting ? 'Creating Account...' : 'Create Account'}
                </button>
              )}
            </form>
          )}

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-500">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <GoogleSignInButton
            onClick={handleGoogleContinue}
            disabled={submitting}
            label="Continue with Google"
          />
        </div>
      </div>
    </div>
  );
};
