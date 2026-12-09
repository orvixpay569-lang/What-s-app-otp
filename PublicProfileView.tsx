import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { SiteSettings } from '../types/gateway';

interface PublicProfileData {
  profileSlug: string;
  displayName: string;
  telegramUsername: string;
  telegramVerified: boolean;
  otpsSentCount: number;
  createdAt: string;
}

interface PublicProfileViewProps {
  slug: string;
  settings: SiteSettings;
  onBack: () => void;
}

export const PublicProfileView: React.FC<PublicProfileViewProps> = ({
  slug,
  settings,
  onBack,
}) => {
  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/public-profile/${encodeURIComponent(slug)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error('Profile not found');
        return (await r.json()) as PublicProfileData;
      })
      .then(setProfile)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load profile'));
  }, [slug]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center p-6">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-2.5 pb-5 border-b border-slate-200">
            <img
              src={settings.logoUrl || '/logo.png'}
              alt={settings.websiteName}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-md object-cover border border-slate-200"
            />
            <span className="text-sm font-bold text-slate-900 font-display">
              {settings.websiteName} Verified Sender Profile
            </span>
          </div>

          {error ? (
            <p className="mt-6 text-sm text-red-600">{error}</p>
          ) : !profile ? (
            <p className="mt-6 text-sm text-slate-500">Loading public profile...</p>
          ) : (
            <div className="mt-6 space-y-4">
              <div>
                <div className="text-xs text-slate-500">Account Name</div>
                <div className="mt-1 text-xl font-bold text-slate-900 font-display">
                  {profile.displayName}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-sm">
                <div>
                  <div className="text-xs text-slate-500">Telegram Handle</div>
                  <div className="mt-1 font-mono text-slate-900 flex items-center gap-1">
                    <span>{profile.telegramUsername || 'Not linked'}</span>
                    {profile.telegramVerified && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500">OTPs Dispatched</div>
                  <div className="mt-1 font-mono tabular-nums font-bold text-slate-900">
                    {profile.otpsSentCount}
                  </div>
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                <span>
                  Public handle `/u/{profile.profileSlug}` · Member since{' '}
                  {new Date(profile.createdAt).toLocaleDateString()}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
