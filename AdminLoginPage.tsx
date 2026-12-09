import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { formatOAuthError, googleSignIn } from '../lib/firebase';
import type { SiteSettings } from '../types/gateway';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AdminLoginPageProps {
  settings: SiteSettings;
  onAdminAuthenticated: (token: string, adminEmail: string) => void;
  onBackHome: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  settings,
  onAdminAuthenticated,
  onBackHome,
}) => {
  const [needsSetup, setNeedsSetup] = useState(false);
  const [expectedEmail, setExpectedEmail] = useState('pmirajmolla786@gmail.com');
  const [email, setEmail] = useState('pmirajmolla786@gmail.com');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    fetch('/api/admin/auth-status')
      .then((r) => r.json())
      .then((data: { needsFirstRunSetup?: boolean; adminEmail?: string }) => {
        setNeedsSetup(Boolean(data.needsFirstRunSetup));
        if (data.adminEmail) {
          setExpectedEmail(data.adminEmail);
          setEmail(data.adminEmail);
        }
      })
      .finally(() => setLoadingStatus(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/admin/bootstrap' : '/api/admin/login';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await resp.json()) as {
        token?: string;
        admin?: { email: string };
        error?: string;
      };
      if (!resp.ok || !data.token || !data.admin) {
        setErrorMsg(data.error || 'Admin login failed.');
        return;
      }
      onAdminAuthenticated(data.token, data.admin.email);
    } catch {
      setErrorMsg('Unable to connect to administrator authentication service.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      const gRes = await googleSignIn(false);
      const resp = await fetch('/api/admin/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken: gRes.idToken,
          googleAccessToken: gRes.googleAccessToken,
        }),
      });
      const data = (await resp.json()) as {
        token?: string;
        admin?: { email: string };
        error?: string;
      };
      if (!resp.ok || !data.token || !data.admin) {
        setErrorMsg(data.error || 'Google account is not authorized as administrator.');
        return;
      }
      onAdminAuthenticated(data.token, data.admin.email);
    } catch (err) {
      setErrorMsg(formatOAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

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

        <div className="bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 font-display">
                {needsSetup ? 'Initialize Admin Password' : 'Admin Panel Login'}
              </h1>
              <p className="text-xs text-slate-500">{settings.websiteName} · Restricted Access</p>
            </div>
          </div>

          {needsSetup && !loadingStatus && (
            <div className="mt-4 p-3.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 leading-relaxed flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-blue-700" />
              <span>
                First-run setup: claim the administrator password for{' '}
                <strong className="font-mono">{expectedEmail}</strong> (for example, set your
                configured admin passcode) to lock and activate Admin access.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Admin WhatsApp
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="pmirajmolla786@gmail.com"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {needsSetup ? 'Set Admin Password' : 'Password'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter administrator password"
                  className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 p-1"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {submitting
                ? 'Verifying...'
                : needsSetup
                  ? 'Claim Admin Access'
                  : 'Open Admin Panel'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs text-slate-500">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <GoogleSignInButton
            onClick={handleGoogleAdminLogin}
            disabled={submitting}
            label="Sign in with Google (Owner)"
          />
        </div>
      </div>
    </div>
  );
};
