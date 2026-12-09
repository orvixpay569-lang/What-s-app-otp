import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Mail,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import { EMAIL_THEMES, EmailThemeId, renderOtpEmailHtml } from '../lib/emailThemes';
import type { SiteSettings } from '../types/gateway';

interface LandingPageProps {
  settings: SiteSettings;
  onGetStarted: () => void;
  onOpenAdminLogin: () => void;
}

const UPLOADED_LOGO_PATH = '/assets/aistudio/file_00000000ba40821184036019682baf97_84206089.png';
const UPLOADED_BANNER_PATH = '/assets/aistudio/file_00000000e898821191137872f193bc08_87915f14.png';

export const LandingPage: React.FC<LandingPageProps> = ({
  settings,
  onGetStarted,
  onOpenAdminLogin,
}) => {
  const [previewTheme, setPreviewTheme] = useState<EmailThemeId>('blue');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [sdkLang, setSdkLang] = useState<'php' | 'js' | 'python'>('php');
  const [copiedSdk, setCopiedSdk] = useState(false);

  const logoSrc = settings.logoUrl || UPLOADED_LOGO_PATH;
  const activeThemeMeta = EMAIL_THEMES.find((t) => t.id === previewTheme) || EMAIL_THEMES[0];

  const previewHtml = renderOtpEmailHtml({
    theme: previewTheme,
    campaignName: 'Merchant Checkout Verification',
    otpCode: activeThemeMeta.sampleOtp,
    expiryLabel: '10m',
    websiteName: settings.websiteName,
  });

  const sdkSnippets: Record<'php' | 'js' | 'python', string> = {
    php: `<?php
$ch = curl_init('${window.location.origin}/api/otp/send');
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    'Content-Type: application/json',
    'x-api-key: sk_live_your_api_key'
  ],
  CURLOPT_POSTFIELDS => json_encode([
    'recipient' => 'customer@example.com',
    'campaignName' => 'Checkout Login',
    'digits' => 6,
    'expiry' => '10m',
    'theme' => 'blue'
  ])
]);
$response = curl_exec($ch);`,
    js: `const response = await fetch('${window.location.origin}/api/otp/send', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': 'sk_live_your_api_key',
  },
  body: JSON.stringify({
    recipient: 'customer@example.com',
    campaignName: 'Checkout Login',
    digits: 6,
    expiry: '10m',
    theme: 'dark',
  }),
});
const data = await response.json();`,
    python: `import requests

res = requests.post(
    '${window.location.origin}/api/otp/send',
    headers={'x-api-key': 'sk_live_your_api_key'},
    json={
        'recipient': 'customer@example.com',
        'campaignName': 'Checkout Login',
        'digits': 6,
        'expiry': '10m',
        'theme': 'white',
    },
    timeout=10,
)
print(res.json())`,
  };

  const handleCopySdk = async () => {
    await navigator.clipboard.writeText(sdkSnippets[sdkLang]);
    setCopiedSdk(true);
    setTimeout(() => setCopiedSdk(false), 1800);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            <img
              src={logoSrc}
              alt={settings.websiteName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover bg-slate-950 border border-slate-200"
            />
            <span>{settings.websiteName}</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#capabilities"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#architecture"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <a
              href="#templates"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Templates
            </a>
            <a
              href="#developers"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Developer API
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onGetStarted}
              className="px-5 py-2.5 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              Get Started
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section featuring Uploaded Website Banner (c80) */}
      <section id="top" className="max-w-7xl mx-auto px-6 pt-12 pb-16">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between py-2">
            <div>
              <p className="text-xs font-semibold text-blue-700 mb-3 tracking-wide">
                Multi-WhatsApp OTP Gateway · OAuth &amp; Pooled SMTP
              </p>
              <h1
                className="font-display font-extrabold tracking-tight text-slate-900 leading-[1.07]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', textWrap: 'balance' }}
              >
                Primary Inbox OTP delivery across rotating WhatsApp providers.
              </h1>
              <p className="mt-5 text-base text-slate-600 leading-relaxed max-w-xl">
                Connect multiple WhatsApp accounts with Google OAuth or encrypted App Passwords, rotate
                outbound traffic automatically across active nodes, and verify users via clean
                templates, REST endpoints, and signed webhooks.
              </p>
            </div>

            <div className="mt-8 space-y-6">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onGetStarted}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
                >
                  <span>Get Started</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#developers"
                  className="px-4 py-3 text-sm font-medium text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap border border-slate-200 bg-white rounded-lg"
                >
                  Read API Docs
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                <span>Primary Inbox MIME headers</span>
                <span aria-hidden="true">·</span>
                <span>1-click Google OAuth &amp; App Passwords</span>
                <span aria-hidden="true">·</span>
                <span>PHP, Node.js &amp; Python SDKs</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[320px] bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 flex items-center justify-center shadow-xs overflow-hidden">
              <img
                src={UPLOADED_BANNER_PATH}
                alt="Smart WP OTP fast, secure, and reliable OTP gateway banner"
                referrerPolicy="no-referrer"
                className="w-full h-full max-h-[380px] object-contain"
              />
            </div>
          </div>
        </div>

        {/* Quantified Metric Strip */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
          <div className="bg-white p-6">
            <div className="text-2xl font-bold text-slate-900 tabular-nums font-display">
              1 → 2 → 3
            </div>
            <div className="mt-1 text-xs text-slate-600">Sequential round-robin WhatsApp rotation</div>
          </div>
          <div className="bg-white p-6">
            <div className="text-2xl font-bold text-blue-700 tabular-nums font-display">
              &lt; 250ms
            </div>
            <div className="mt-1 text-xs text-slate-600">Pooled SMTP &amp; WhatsApp API dispatch</div>
          </div>
          <div className="bg-white p-6">
            <div className="text-2xl font-bold text-slate-900 tabular-nums font-display">
              4 / 5 / 6
            </div>
            <div className="mt-1 text-xs text-slate-600">Configurable OTP digits &amp; 10m–24h TTL</div>
          </div>
          <div className="bg-white p-6">
            <div className="text-2xl font-bold text-slate-900 tabular-nums font-display">
              HMAC-SHA256
            </div>
            <div className="mt-1 text-xs text-slate-600">Signed non-blocking delivery webhooks</div>
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Bento Grid */}
      <section id="capabilities" className="max-w-7xl mx-auto px-6 py-14 border-t border-slate-200">
        <div className="max-w-2xl mb-10">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 font-display">
            Built for Primary Inbox placement and zero downtime
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Every stage—from fast WhatsApp verification to pooled round-robin dispatch
            and signed webhook callbacks—runs inside one clean gateway.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-7">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-medium text-slate-500">
                01. Round-Robin Sender Pool
              </span>
              <RefreshCw className="w-4 h-4 text-blue-700" />
            </div>
            <h3 className="text-lg font-bold text-slate-900 font-display">
              Rotate automatically across every connected WhatsApp account
            </h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
              Instead of exhausting daily quota on one mailbox, the gateway advances the pointer on
              every API call—dispatching through your 1st, 2nd, and 3rd WhatsApp accounts sequentially.
            </p>
            <div className="mt-6 grid sm:grid-cols-3 gap-4 pt-5 border-t border-slate-100">
              <div>
                <div className="text-xs text-slate-500">Dispatch #1</div>
                <div className="mt-1 text-sm font-mono font-medium text-slate-900">
                  auth-01@gmail.com
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Dispatch #2</div>
                <div className="mt-1 text-sm font-mono font-medium text-slate-900">
                  otp-02@gmail.com
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Dispatch #3</div>
                <div className="mt-1 text-sm font-mono font-medium text-slate-900">
                  verify-03@gmail.com
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-medium text-slate-500">02. Dual Auth Senders</span>
                <Mail className="w-4 h-4 text-blue-700" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                OAuth or App Password
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Link Google accounts via 1-click WhatsApp OAuth permission or paste a 16-character
                Google App Password protected with AES-256-GCM encryption.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
              Live sent &amp; verified telemetry per sender
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-medium text-slate-500">03. Signup Shield</span>
                <ShieldCheck className="w-4 h-4 text-blue-700" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 font-display">
                5-Digit WhatsApp Signup OTP Gate
              </h3>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                Toggle 5-digit WhatsApp verification on or off from your admin console using any
                configured sender WhatsApp and App Password—no Telegram handle required.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
              Instant onboarding &amp; shareable `/u/slug` link
            </div>
          </div>

          {/* Brand Emblem Dark Showcase Card (f97 on matching dark obsidian surface) */}
          <div
            id="architecture"
            className="md:col-span-2 bg-slate-950 text-white border border-slate-800 rounded-xl p-7 grid sm:grid-cols-12 gap-6 items-center"
          >
            <div className="sm:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-sky-400">
                <Zap className="w-3.5 h-3.5" />
                <span>04. Primary Inbox Engineering</span>
              </div>
              <h3 className="text-xl font-bold text-white font-display">
                Engineered to land in All Mail &amp; Primary Inbox
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Clean RFC-compliant multipart MIME formatting lets WhatsApp assign authentic
                DKIM-aligned message IDs over persistent pooled TLS sockets—keeping verification
                emails out of Spam and delivering codes rapidly.
              </p>
            </div>
            <div className="sm:col-span-5 bg-black border border-slate-800 rounded-xl p-4 flex items-center justify-center">
              <img
                src={UPLOADED_LOGO_PATH}
                alt="Smart WP OTP Gateway security emblem"
                referrerPolicy="no-referrer"
                className="w-full max-w-[230px] h-auto object-contain"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 16-Theme Email Showcase */}
      <section id="templates" className="max-w-7xl mx-auto px-6 py-14 border-t border-slate-200">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 font-display">
              {EMAIL_THEMES.length} inbox-ready OTP email themes
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Each theme features its own OTP placement layout, writing style, and distinct Copy OTP
              action button on both desktop and mobile inboxes.
            </p>
          </div>
          <div className="flex items-center gap-2 p-1 bg-slate-200/70 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setPreviewDevice('desktop')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                previewDevice === 'desktop'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Desktop</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice('mobile')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                previewDevice === 'mobile'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-200/70 rounded-lg mb-5">
          {EMAIL_THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              onClick={() => setPreviewTheme(theme.id)}
              className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                previewTheme === theme.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: theme.accentHex }}
              />
              <span>{theme.name}</span>
            </button>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          {/* Simulated Email Client Header Chrome */}
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-900">
                {activeThemeMeta.sampleOtp} is your Merchant Checkout Verification code
              </div>
              <div className="text-slate-500">
                From: <span className="font-medium text-slate-700">{settings.websiteName}</span>{' '}
                &lt;auth@gmail.com&gt; · {activeThemeMeta.otpPlacement} ·{' '}
                <span className="text-slate-700 font-medium">{activeThemeMeta.writingStyle}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(activeThemeMeta.sampleOtp);
                  setCopiedSdk(true);
                  setTimeout(() => setCopiedSdk(false), 1600);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors ${activeThemeMeta.copyBtnClass}`}
              >
                <Copy className="w-3.5 h-3.5" />
                <span>
                  {activeThemeMeta.copyBtnLabel} ({activeThemeMeta.sampleOtp})
                </span>
              </button>
              <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                Primary Inbox
              </span>
            </div>
          </div>

          <div className="bg-slate-100 p-4 flex justify-center">
            <iframe
              title={`${previewTheme} OTP template preview`}
              srcDoc={previewHtml}
              className={`h-[400px] border-0 rounded-lg bg-white transition-all duration-200 ${
                previewDevice === 'mobile' ? 'w-[375px] shadow-sm' : 'w-full'
              }`}
              sandbox=""
            />
          </div>
        </div>
      </section>

      {/* Developer Integration Docs */}
      <section id="developers" className="max-w-7xl mx-auto px-6 py-14 border-t border-slate-200">
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 font-display">
              Integrate with PHP, JavaScript, or Python
            </h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Authenticate every request with your <code className="font-mono">x-api-key</code>{' '}
              header, specify campaign name, digit count (4, 5, or 6), expiry window (10m to 24h),
              and email theme.
            </p>
            <div className="mt-6">
              <button
                type="button"
                onClick={onGetStarted}
                className="px-5 py-2.5 text-sm font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 transition-colors"
              >
                Create API Credentials
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 bg-slate-950 text-slate-100 rounded-xl border border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <div className="flex items-center gap-1">
                {(['php', 'js', 'python'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setSdkLang(lang)}
                    className={`px-3 py-1 text-xs font-mono rounded-md uppercase transition-colors ${
                      sdkLang === lang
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
                onClick={handleCopySdk}
                className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-300 hover:text-white rounded-md border border-slate-700"
              >
                {copiedSdk ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSdk ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-5 text-xs font-mono leading-relaxed overflow-x-auto text-slate-200">
              <code>{sdkSnippets[sdkLang]}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2.5">
            <img
              src={logoSrc}
              alt={settings.websiteName}
              referrerPolicy="no-referrer"
              className="w-5 h-5 rounded object-cover bg-slate-950"
            />
            <span>{settings.websiteName} · Multi-WhatsApp OTP Delivery Gateway</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={onGetStarted}
              className="hover:text-slate-900 transition-colors"
            >
              User Console
            </button>
            <button
              type="button"
              onClick={onOpenAdminLogin}
              className="hover:text-slate-900 transition-colors"
            >
              Admin Login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
