export type EmailThemeId =
  | 'dark'
  | 'white'
  | 'blue'
  | 'minimal'
  | 'neon'
  | 'corporate'
  | 'emerald'
  | 'sunset'
  | 'indigo'
  | 'slate'
  | 'aurora'
  | 'crimson'
  | 'ocean'
  | 'luxury'
  | 'terminal'
  | 'pastel';

export const EMAIL_THEME_IDS: EmailThemeId[] = [
  'dark',
  'white',
  'blue',
  'minimal',
  'neon',
  'corporate',
  'emerald',
  'sunset',
  'indigo',
  'slate',
  'aurora',
  'crimson',
  'ocean',
  'luxury',
  'terminal',
  'pastel',
];

export interface EmailThemeMeta {
  id: EmailThemeId;
  name: string;
  category: 'Dark' | 'Light' | 'Branded';
  tagline: string;
  otpPlacement: string;
  writingStyle: string;
  copyBtnLabel: string;
  copyBtnClass: string;
  accentHex: string;
  sampleOtp: string;
}

export const EMAIL_THEMES: EmailThemeMeta[] = [
  {
    id: 'dark',
    name: 'Obsidian Vault',
    category: 'Dark',
    tagline: 'Top-mounted obsidian vault OTP box immediately beneath the brand crest.',
    otpPlacement: 'Top Vault Card',
    writingStyle: 'Direct Security Brief',
    copyBtnLabel: 'Copy Vault Key',
    copyBtnClass:
      'rounded-md bg-slate-900 text-sky-400 border border-sky-500/60 hover:bg-slate-800 shadow-xs font-mono',
    accentHex: '#38bdf8',
    sampleOtp: '849201',
  },
  {
    id: 'white',
    name: 'Editorial Split',
    category: 'Light',
    tagline: 'Two-column editorial notice placing verification digits in a crisp right sidebar.',
    otpPlacement: 'Right Split Panel',
    writingStyle: 'Editorial Newspaper Serif',
    copyBtnLabel: 'Grab Passcode',
    copyBtnClass:
      'rounded-none bg-white text-slate-900 border-2 border-slate-900 hover:bg-slate-100 font-serif italic',
    accentHex: '#0f172a',
    sampleOtp: '519032',
  },
  {
    id: 'blue',
    name: 'Royal Cobalt',
    category: 'Branded',
    tagline: 'Full-width cobalt action card anchored below a welcoming confirmation message.',
    otpPlacement: 'Bottom Action Block',
    writingStyle: 'Friendly Brand Concierge',
    copyBtnLabel: 'Copy Cobalt OTP',
    copyBtnClass:
      'rounded-full bg-blue-700 text-white hover:bg-blue-800 shadow-sm font-semibold',
    accentHex: '#1d4ed8',
    sampleOtp: '730418',
  },
  {
    id: 'minimal',
    name: 'Swiss Minimalist',
    category: 'Light',
    tagline: 'Ultra-clean Swiss hairline grid with centered high-legibility digits.',
    otpPlacement: 'Centered Swiss Frame',
    writingStyle: 'Minimalist Grid Copy',
    copyBtnLabel: 'Copy Code',
    copyBtnClass:
      'rounded-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-300 dark:border-slate-600 hover:border-slate-900 tracking-wide uppercase text-[11px]',
    accentHex: '#2563eb',
    sampleOtp: '294810',
  },
  {
    id: 'neon',
    name: 'Cyber Pulse',
    category: 'Dark',
    tagline: 'Split glowing digit boxes in a dark cyber matrix for instant visual scanning.',
    otpPlacement: 'Center Glow Matrix',
    writingStyle: 'Sci-Fi Telemetry Brief',
    copyBtnLabel: 'Copy Pulse Token',
    copyBtnClass:
      'rounded-lg bg-slate-950 text-cyan-300 border border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.28)] hover:bg-cyan-950 font-mono',
    accentHex: '#06b6d4',
    sampleOtp: '904512',
  },
  {
    id: 'corporate',
    name: 'Enterprise Ledger',
    category: 'Branded',
    tagline: 'Structured financial notice with a left-anchored blue ledger bar.',
    otpPlacement: 'Left-Border Ledger',
    writingStyle: 'Executive Compliance Memo',
    copyBtnLabel: 'Copy Auth PIN',
    copyBtnClass:
      'rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-l-4 border-l-blue-700 border border-slate-300 dark:border-slate-700 hover:bg-slate-50',
    accentHex: '#1e3a8a',
    sampleOtp: '618309',
  },
  {
    id: 'emerald',
    name: 'FinTech Emerald',
    category: 'Branded',
    tagline: 'Bottom-mounted wallet trust strip tailored for payouts and banking flows.',
    otpPlacement: 'Bottom Trust Strip',
    writingStyle: 'Wallet Safety Notice',
    copyBtnLabel: 'Copy Wallet OTP',
    copyBtnClass:
      'rounded-xl bg-emerald-700 text-white hover:bg-emerald-800 border border-emerald-500 shadow-xs',
    accentHex: '#059669',
    sampleOtp: '375194',
  },
  {
    id: 'sunset',
    name: 'Amber Horizon',
    category: 'Light',
    tagline: 'Warm top-mounted verification banner paired with subtle conversational copy.',
    otpPlacement: 'Upper Warm Banner',
    writingStyle: 'Warm Hospitality Tone',
    copyBtnLabel: 'Copy Horizon Code',
    copyBtnClass:
      'rounded-full bg-amber-600 text-white hover:bg-amber-700 border border-amber-400',
    accentHex: '#d97706',
    sampleOtp: '482765',
  },
  {
    id: 'indigo',
    name: 'Midnight Indigo',
    category: 'Dark',
    tagline: 'Stacked hero verification layout with oversized readable digits at center.',
    otpPlacement: 'Stacked Hero Code',
    writingStyle: 'Modern SaaS Digest',
    copyBtnLabel: 'Copy Indigo Key',
    copyBtnClass:
      'rounded-lg bg-indigo-700 text-indigo-50 hover:bg-indigo-800 border border-indigo-400/50',
    accentHex: '#6366f1',
    sampleOtp: '640289',
  },
  {
    id: 'slate',
    name: 'Nordic Mono',
    category: 'Light',
    tagline: 'Precision developer strip framed inside a dashed technical border.',
    otpPlacement: 'Dashed Mono Strip',
    writingStyle: 'Technical Spec Sheet',
    copyBtnLabel: 'Yank Mono Code',
    copyBtnClass:
      'rounded-md bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-dashed border-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 font-mono',
    accentHex: '#334155',
    sampleOtp: '193847',
  },
  {
    id: 'aurora',
    name: 'Aurora Borealis',
    category: 'Branded',
    tagline: 'Top-right aurora ribbon header paired with a full-width frosted code card.',
    otpPlacement: 'Frosted Ribbon Box',
    writingStyle: 'Nordic Modern Prose',
    copyBtnLabel: 'Copy Aurora OTP',
    copyBtnClass:
      'rounded-xl bg-teal-600 text-white border border-teal-300 hover:bg-teal-700',
    accentHex: '#0d9488',
    sampleOtp: '726491',
  },
  {
    id: 'crimson',
    name: 'Crimson Shield',
    category: 'Branded',
    tagline: 'High-priority top-right alert stamp designed for sensitive security actions.',
    otpPlacement: 'Top-Right Alert Stamp',
    writingStyle: 'Urgent Security Alert',
    copyBtnLabel: 'Copy Alert PIN',
    copyBtnClass:
      'rounded-md bg-rose-700 text-white hover:bg-rose-800 border border-rose-400 uppercase tracking-wider text-[11px]',
    accentHex: '#e11d48',
    sampleOtp: '839104',
  },
  {
    id: 'ocean',
    name: 'Pacific Wave',
    category: 'Light',
    tagline: 'Floating rounded ocean card centered inside a soft coastal canvas.',
    otpPlacement: 'Floating Wave Card',
    writingStyle: 'Breezy Concise Guide',
    copyBtnLabel: 'Copy Wave OTP',
    copyBtnClass:
      'rounded-2xl bg-sky-600 text-white hover:bg-sky-700 border border-sky-300',
    accentHex: '#0284c7',
    sampleOtp: '551290',
  },
  {
    id: 'luxury',
    name: 'Atelier Gold',
    category: 'Dark',
    tagline: 'Private-client obsidian invitation with gold-bordered serif verification crest.',
    otpPlacement: 'Gold Crest Emblem',
    writingStyle: 'VIP Atelier Serif',
    copyBtnLabel: 'Copy Crest Code',
    copyBtnClass:
      'rounded-none bg-stone-950 text-amber-300 border border-amber-500/80 hover:bg-stone-900 font-serif tracking-wider',
    accentHex: '#d4af37',
    sampleOtp: '992041',
  },
  {
    id: 'terminal',
    name: 'Unix Terminal',
    category: 'Dark',
    tagline: 'Command-line shell prompt displaying the verification code inside a stdout block.',
    otpPlacement: 'CLI Stdout Block',
    writingStyle: 'Unix Shell Output',
    copyBtnLabel: '$ copy --otp',
    copyBtnClass:
      'rounded-sm bg-black text-lime-400 border border-lime-500/70 hover:bg-neutral-900 font-mono',
    accentHex: '#84cc16',
    sampleOtp: '408192',
  },
  {
    id: 'pastel',
    name: 'Rose Ticket Stub',
    category: 'Light',
    tagline: 'Perforated digital ticket stub placing the confirmation code inside a tear-off strip.',
    otpPlacement: 'Perforated Ticket Stub',
    writingStyle: 'Friendly Studio Note',
    copyBtnLabel: 'Copy Ticket Code',
    copyBtnClass:
      'rounded-xl bg-fuchsia-100 dark:bg-fuchsia-950/60 text-fuchsia-900 dark:text-fuchsia-200 border-2 border-dotted border-fuchsia-400 hover:bg-fuchsia-200',
    accentHex: '#c026d3',
    sampleOtp: '673415',
  },
];

export interface EmailThemeRenderParams {
  theme: EmailThemeId;
  campaignName: string;
  otpCode: string;
  expiryLabel: string;
  websiteName?: string;
  recipientEmail?: string;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderOtpEmailText(params: EmailThemeRenderParams): string {
  const campaign = params.campaignName || 'Account Verification';
  const brand = params.websiteName || 'Smart OTP API';
  const expiry = params.expiryLabel || '10m';
  return [
    `${brand} — ${campaign}`,
    '',
    `Your verification code is: ${params.otpCode}`,
    '',
    `Please enter this ${params.otpCode.length}-digit code within ${expiry} to confirm your request.`,
    '',
    `If you did not initiate this request for ${campaign}, you can safely ignore this message.`,
    '',
    `Sent by ${brand}`,
  ].join('\n');
}

const RESPONSIVE_EMAIL_CSS = `<style>
  @media only screen and (max-width: 600px) {
    .otp-outer { padding: 14px 10px !important; }
    .otp-shell { width: 100% !important; max-width: 100% !important; border-radius: 12px !important; }
    .otp-pad { padding: 20px 16px !important; }
    .otp-code-wrap { padding: 14px 12px !important; display: block !important; width: auto !important; }
    .otp-code { font-size: 26px !important; letter-spacing: 0.14em !important; }
    .otp-title { font-size: 19px !important; line-height: 1.3 !important; }
    .otp-stack { display: block !important; width: 100% !important; padding-right: 0 !important; padding-left: 0 !important; box-sizing: border-box !important; }
    .otp-stack-gap { margin-top: 14px !important; }
    .otp-hide-xs { display: none !important; }
  }
</style>`;

export function renderOtpEmailHtml(params: EmailThemeRenderParams): string {
  const campaign = escapeHtml(params.campaignName || 'Verification Campaign');
  const otp = escapeHtml(params.otpCode);
  const expiry = escapeHtml(params.expiryLabel || '10m');
  const brand = escapeHtml(params.websiteName || 'Smart OTP API');
  const digitSpans = otp
    .split('')
    .map(
      (ch) =>
        `<span style="display:inline-block;min-width:34px;padding:10px 6px;margin:2px;background-color:#0b1120;border:1px solid #06b6d4;border-radius:8px;font-family:'Courier New',monospace;font-size:26px;font-weight:800;color:#22d3ee;text-align:center;">${ch}</span>`
    )
    .join('');
  const preheader = `<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#ffffff;opacity:0;">${brand}: ${otp} is your ${campaign} verification code (${expiry}).</div>`;
  const head = `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><title>${brand} - ${campaign}</title>${RESPONSIVE_EMAIL_CSS}</head>`;

  switch (params.theme) {
    case 'minimal':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;margin:0 auto;border:1px solid #e2e8f0;background-color:#ffffff;">
    <tr>
      <td class="otp-pad" style="padding:32px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#2563eb;margin-bottom:8px;">01 / ${brand}</div>
        <h1 class="otp-title" style="margin:0 0 12px;font-size:22px;font-weight:700;color:#0f172a;letter-spacing:-0.02em;">${campaign}</h1>
        <p style="margin:0 0 22px;font-size:14px;color:#475569;line-height:1.65;">Confirm your session with the centered verification code below. Window: <strong>${expiry}</strong>.</p>
        <div class="otp-code-wrap" style="background-color:#f8fafc;border:1px solid #cbd5e1;padding:22px;text-align:center;margin-bottom:20px;">
          <div style="font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.12em;margin-bottom:8px;">Verification Digits</div>
          <div class="otp-code" style="font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:700;letter-spacing:0.22em;color:#0f172a;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
        <p style="margin:0;font-size:12px;color:#64748b;line-height:1.6;">Didn&apos;t request this for ${campaign}? Ignore safely.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'neon':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#020617;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#f8fafc;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#0f172a;border:1px solid #0891b2;border-radius:16px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:24px 30px;border-bottom:1px solid #1e293b;background-color:#090d1a;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#22d3ee;">SYNC // ${brand}</div>
        <h1 class="otp-title" style="margin:8px 0 0;font-size:21px;font-weight:700;color:#ffffff;">${campaign}</h1>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:30px 24px;text-align:center;">
        <p style="margin:0 0 18px;font-size:13px;color:#94a3b8;line-height:1.6;">Authorize <strong>${campaign}</strong> by entering each pulse digit below before TTL expires (<strong>${expiry}</strong>).</p>
        <div style="margin:12px 0 18px;user-select:all;-webkit-user-select:all;">${digitSpans}</div>
        <div style="font-size:11px;color:#22d3ee;letter-spacing:0.06em;">CODE: <strong style="user-select:all;-webkit-user-select:all;">${otp}</strong> · TTL ${expiry}</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'corporate':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#f8fafc;font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;color:#0f172a;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:20px 28px;background-color:#0f172a;color:#ffffff;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
          <td style="font-size:15px;font-weight:700;color:#ffffff;">${brand}</td>
          <td align="right" class="otp-hide-xs" style="font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;">Compliance Notice</td>
        </tr></table>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:28px;">
        <h2 class="otp-title" style="margin:0 0 8px;font-size:19px;color:#0f172a;">Authorization Required: ${campaign}</h2>
        <p style="margin:0 0 20px;font-size:14px;color:#334155;line-height:1.6;">To satisfy security policy for <strong>${campaign}</strong>, submit the ledger token shown on the left margin.</p>
        <div class="otp-code-wrap" style="background-color:#f1f5f9;border-left:5px solid #1e3a8a;padding:16px 20px;border-radius:0 8px 8px 0;margin-bottom:18px;">
          <div style="font-size:10px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.08em;">Ledger Authorization PIN</div>
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:32px;font-weight:700;color:#0f172a;letter-spacing:6px;margin-top:6px;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
        <p style="margin:0;font-size:12px;color:#475569;">Valid for <strong>${expiry}</strong> · Issued by ${brand}.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'emerald':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#f0fdf4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#064e3b;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #bbf7d0;border-radius:14px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:24px 30px;background-color:#065f46;color:#ffffff;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#a7f3d0;">${brand} · Verified Wallet</div>
        <h1 class="otp-title" style="margin:6px 0 0;font-size:21px;font-weight:700;color:#ffffff;">${campaign}</h1>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:24px 30px 14px;font-size:14px;line-height:1.65;color:#334155;">
        Keep your funds safe—only share or enter this passcode on the official <strong>${campaign}</strong> screen within <strong>${expiry}</strong>.
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:4px 30px 28px;">
        <div class="otp-code-wrap" style="background-color:#ecfdf5;border:1.5px solid #34d399;border-radius:12px;padding:20px;text-align:center;">
          <div style="font-size:11px;font-weight:700;color:#047857;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Wallet Security PIN</div>
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:36px;font-weight:700;letter-spacing:0.22em;color:#065f46;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'sunset':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#fffbeb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1c1917;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #fde68a;border-radius:14px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:24px 30px;background-color:#d97706;color:#ffffff;text-align:center;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#fef3c7;">${brand} Welcome Pass</div>
        <h1 class="otp-title" style="margin:6px 0 14px;font-size:21px;font-weight:700;color:#ffffff;">${campaign}</h1>
        <div class="otp-code-wrap" style="display:inline-block;padding:14px 28px;background-color:#ffffff;border-radius:999px;">
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:32px;font-weight:800;letter-spacing:0.18em;color:#92400e;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:24px 30px;text-align:center;">
        <p style="margin:0;font-size:14px;color:#44403c;line-height:1.65;">Good to see you! Use the horizon code above to finish <strong>${campaign}</strong>. Valid for <strong>${expiry}</strong>.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'indigo':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#eef2ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#f8fafc;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#1e1b4b;border:1px solid #4338ca;border-radius:16px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:24px 30px;background-color:#312e81;border-bottom:1px solid #4338ca;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#c7d2fe;">${brand} Workspace</div>
        <h1 class="otp-title" style="margin:6px 0 0;font-size:21px;font-weight:700;color:#ffffff;">${campaign}</h1>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:28px 30px;">
        <p style="margin:0 0 18px;font-size:14px;color:#e0e7ff;line-height:1.6;">Here is your single-use sign-in key for <strong>${campaign}</strong> (expires in <strong>${expiry}</strong>):</p>
        <div class="otp-code-wrap" style="background-color:#312e81;border:1px solid #818cf8;border-radius:12px;padding:22px;text-align:center;">
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:38px;font-weight:700;letter-spacing:0.24em;color:#ffffff;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
        <p style="margin:18px 0 0;font-size:12px;color:#a5b4fc;">Sent securely via ${brand}.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'slate':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:18px 28px;background-color:#f8fafc;border-bottom:1px solid #e2e8f0;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="font-size:13px;font-family:'Courier New',monospace;font-weight:700;color:#0f172a;">${brand}</td>
            <td align="right" style="font-size:11px;font-family:'Courier New',monospace;color:#64748b;">TTL: ${expiry}</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:26px 28px;">
        <h1 class="otp-title" style="margin:0 0 8px;font-size:19px;font-weight:700;color:#0f172a;">${campaign}</h1>
        <p style="margin:0 0 18px;font-size:13px;color:#475569;line-height:1.6;">Specification token generated for verification endpoint. Copy the monospace value below:</p>
        <div class="otp-code-wrap" style="background-color:#f8fafc;border:2px dashed #475569;border-radius:8px;padding:18px;text-align:center;">
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:0.22em;color:#0f172a;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'aurora':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#f0fdfa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#134e4a;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #99f6e4;border-radius:16px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:24px 28px;background:linear-gradient(135deg,#0f766e 0%,#0369a1 100%);background-color:#0f766e;color:#ffffff;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#ccfbf1;">${brand} · Aurora Auth</div>
        <h1 class="otp-title" style="margin:6px 0 0;font-size:21px;font-weight:700;color:#ffffff;">${campaign}</h1>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:28px;">
        <p style="margin:0 0 18px;font-size:14px;color:#334155;line-height:1.6;">Tap the frosted card below to copy your Nordic verification code for <strong>${campaign}</strong>.</p>
        <div class="otp-code-wrap" style="background-color:#f0fdfa;border:1px solid #2dd4bf;border-radius:14px;padding:20px;text-align:center;">
          <div style="font-size:11px;font-weight:700;color:#0f766e;margin-bottom:6px;">AURORA OTP KEY</div>
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:36px;font-weight:800;letter-spacing:0.22em;color:#0f766e;user-select:all;-webkit-user-select:all;">${otp}</div>
          <div style="margin-top:8px;font-size:11px;color:#0d9488;">Active for ${expiry}</div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'crimson':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#fff1f2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1f2937;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1.5px solid #fecdd3;border-radius:12px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:20px 26px;background-color:#be123c;color:#ffffff;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td class="otp-stack">
              <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#ffe4e6;">${brand} · Security Checkpoint</div>
              <div class="otp-title" style="font-size:19px;font-weight:700;color:#ffffff;margin-top:4px;">${campaign}</div>
            </td>
            <td class="otp-stack otp-stack-gap" align="right" valign="middle">
              <div style="display:inline-block;padding:8px 16px;background-color:#ffffff;color:#be123c;border-radius:8px;font-family:'Courier New',monospace;font-size:22px;font-weight:800;letter-spacing:0.14em;user-select:all;-webkit-user-select:all;">${otp}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:24px 26px;">
        <p style="margin:0 0 12px;font-size:14px;color:#374151;line-height:1.65;"><strong>Urgent Security Notice:</strong> Your confirmation stamp <strong style="color:#be123c;font-family:'Courier New',monospace;user-select:all;">${otp}</strong> was stamped in the top-right badge for <strong>${campaign}</strong>.</p>
        <p style="margin:0;font-size:12px;color:#6b7280;">Expires in <strong>${expiry}</strong>. Never share this stamp with support agents.</p>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'ocean':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#e0f2fe;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0c4a6e;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;margin:0 auto;background-color:#ffffff;border-radius:20px;border:1px solid #bae6fd;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:28px;text-align:center;">
        <div style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:#e0f2fe;color:#0369a1;font-size:11px;font-weight:700;margin-bottom:10px;">${brand}</div>
        <h1 class="otp-title" style="margin:0 0 10px;font-size:21px;font-weight:700;color:#0c4a6e;">${campaign}</h1>
        <p style="margin:0 0 22px;font-size:14px;color:#475569;line-height:1.6;">Quick verification! Pop this code into your screen within ${expiry}:</p>
        <div class="otp-code-wrap" style="background-color:#0284c7;border-radius:16px;padding:22px;color:#ffffff;margin-bottom:18px;">
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:36px;font-weight:800;letter-spacing:0.22em;color:#ffffff;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
        <div style="font-size:12px;color:#64748b;">Sent smoothly via ${brand}</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'luxury':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#1c1917;font-family:Georgia,'Times New Roman',serif;color:#f5f5f4;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#0c0a09;border:1px solid #d4af37;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:32px;text-align:center;">
        <div style="font-size:11px;letter-spacing:0.22em;text-transform:uppercase;color:#d4af37;margin-bottom:8px;">PRIVATE CLIENT INVITATION · ${brand}</div>
        <h1 class="otp-title" style="margin:0 0 14px;font-size:23px;font-weight:600;color:#fafaf9;">${campaign}</h1>
        <p style="margin:0 0 24px;font-size:14px;color:#d6d3d1;line-height:1.7;font-style:italic;">Please present your personal verification crest below to complete authentication within ${expiry}.</p>
        <div class="otp-code-wrap" style="border-top:1px solid #d4af37;border-bottom:1px solid #d4af37;padding:20px 16px;margin:0 auto 20px;background-color:#1c1917;">
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:0.26em;color:#facc15;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
        <div style="font-size:11px;letter-spacing:0.1em;color:#a8a29e;text-transform:uppercase;">Atelier Security · ${brand}</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'terminal':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#111827;font-family:'Courier New',Courier,monospace;color:#e5e7eb;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#030712;border:1px solid #374151;border-radius:10px;overflow:hidden;">
    <tr>
      <td style="padding:12px 18px;background-color:#111827;border-bottom:1px solid #374151;font-size:12px;color:#9ca3af;">
        ● ● ● &nbsp; ${brand} — tty1 (${campaign})
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:24px;">
        <div style="font-size:12px;color:#84cc16;margin-bottom:10px;">$ auth verify --campaign=&quot;${campaign}&quot; --ttl=${expiry}</div>
        <div class="otp-code-wrap" style="background-color:#0a0f18;border-left:3px solid #84cc16;padding:16px 18px;margin-bottom:14px;">
          <div style="font-size:11px;color:#9ca3af;margin-bottom:4px;">STDOUT OTP_TOKEN=</div>
          <div class="otp-code" style="font-size:34px;font-weight:700;letter-spacing:0.2em;color:#bef264;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
        <div style="font-size:12px;color:#9ca3af;"># Copy stdout code above. Session exits in ${expiry}.</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'pastel':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#fdf4ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#4a044e;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:550px;margin:0 auto;background-color:#ffffff;border:2px solid #f0abfc;border-radius:18px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:26px 28px 18px;">
        <div style="font-size:12px;font-weight:700;color:#c026d3;margin-bottom:6px;">${brand} · Studio Pass</div>
        <h1 class="otp-title" style="margin:0 0 10px;font-size:21px;font-weight:700;color:#3b0764;">${campaign}</h1>
        <p style="margin:0;font-size:14px;color:#6b21a8;line-height:1.6;">Here&apos;s your ticket stub to finish signing in! Valid for <strong>${expiry}</strong>.</p>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:18px 28px 26px;border-top:2px dashed #e879f9;background-color:#fae8ff;text-align:center;">
        <div style="font-size:11px;font-weight:700;color:#86198f;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:6px;">Tear-Off Ticket Code</div>
        <div class="otp-code" style="font-family:'Courier New',monospace;font-size:34px;font-weight:800;letter-spacing:0.2em;color:#701a75;user-select:all;-webkit-user-select:all;">${otp}</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'dark':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#f8fafc;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#0f172a;border:1px solid #1e293b;border-radius:14px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:24px 30px 18px;border-bottom:1px solid #1e293b;">
        <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#94a3b8;">${brand} Vault</div>
        <h1 class="otp-title" style="margin:6px 0 0;font-size:21px;font-weight:700;color:#ffffff;">${campaign}</h1>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:26px 30px;background-color:#0b1120;border-bottom:1px solid #1e293b;text-align:center;">
        <div style="font-size:11px;color:#94a3b8;margin-bottom:10px;text-transform:uppercase;letter-spacing:0.08em;">Top Vault Verification Key</div>
        <div class="otp-code-wrap" style="display:inline-block;padding:16px 26px;background-color:#1e293b;border:1px solid #38bdf8;border-radius:10px;">
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:0.22em;color:#38bdf8;user-select:all;-webkit-user-select:all;">${otp}</div>
        </div>
        <div style="margin-top:12px;font-size:12px;color:#94a3b8;">Expires in ${expiry}</div>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:22px 30px;font-size:14px;line-height:1.65;color:#cbd5e1;">
        Enter this vault key on your active screen for <strong>${campaign}</strong>. Disregard if unrequested.
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'white':
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#f1f5f9;font-family:Georgia,'Times New Roman',serif;color:#0f172a;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background-color:#ffffff;border:1px solid #cbd5e1;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:20px 30px;border-bottom:2px solid #0f172a;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="font-size:17px;font-weight:700;color:#0f172a;">${campaign}</td>
            <td align="right" class="otp-hide-xs" style="font-size:12px;color:#64748b;font-style:italic;">${brand}</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:26px 30px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td class="otp-stack" valign="top" style="padding-right:20px;width:54%;">
              <div style="font-size:17px;font-weight:700;color:#0f172a;margin-bottom:8px;">Editorial Confirmation</div>
              <p style="margin:0;font-size:14px;line-height:1.65;color:#475569;font-family:-apple-system,sans-serif;">Enter the digits in the right-hand box to complete <strong>${campaign}</strong>.</p>
              <p style="margin:12px 0 0;font-size:12px;color:#64748b;font-family:-apple-system,sans-serif;">Active ${expiry} · ${brand}</p>
            </td>
            <td class="otp-stack otp-stack-gap" valign="top" style="width:46%;background-color:#f8fafc;border:1.5px solid #0f172a;padding:18px;text-align:center;">
              <div style="font-size:10px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.08em;font-family:-apple-system,sans-serif;">Passcode</div>
              <div class="otp-code" style="margin:10px 0 6px;font-family:'Courier New',monospace;font-size:28px;font-weight:700;letter-spacing:0.16em;color:#0f172a;user-select:all;-webkit-user-select:all;">${otp}</div>
              <div style="font-size:11px;color:#475569;font-family:-apple-system,sans-serif;">Select to copy</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    case 'blue':
    default:
      return `<!doctype html>
<html lang="en">
${head}
<body class="otp-outer" style="margin:0;padding:32px 16px;background-color:#eff6ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0f172a;">
  ${preheader}
  <table role="presentation" class="otp-shell" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #bfdbfe;border-radius:14px;overflow:hidden;">
    <tr>
      <td class="otp-pad" style="padding:24px 30px;background-color:#1d4ed8;color:#ffffff;">
        <div style="font-size:12px;opacity:0.9;">${brand} · Identity Verification</div>
        <h1 class="otp-title" style="margin:6px 0 0;font-size:22px;font-weight:700;color:#ffffff;">${campaign}</h1>
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:24px 30px 14px;font-size:14px;line-height:1.65;color:#334155;">
        Hello! We received a verification request for <strong>${campaign}</strong>. Paste this cobalt code below within <strong>${expiry}</strong>.
      </td>
    </tr>
    <tr>
      <td class="otp-pad" style="padding:8px 30px 28px;">
        <div class="otp-code-wrap" style="background-color:#eff6ff;border:1px solid #93c5fd;border-radius:12px;padding:22px;text-align:center;">
          <div style="font-size:12px;font-weight:600;color:#1e40af;margin-bottom:8px;">One-Time Passcode</div>
          <div class="otp-code" style="font-family:'Courier New',monospace;font-size:36px;font-weight:700;letter-spacing:0.22em;color:#1d4ed8;user-select:all;-webkit-user-select:all;">${otp}</div>
          <div style="margin-top:10px;font-size:12px;color:#1e40af;">Valid for ${expiry}</div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
  }
}
