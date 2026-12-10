import { useEffect, useRef, useState } from 'react';
import type { GmailSender } from './gateway';

const COUNTRIES: [string, string][] = [
  ['Afghanistan', '93'],
  ['Albania', '355'],
  ['Algeria', '213'],
  ['Argentina', '54'],
  ['Armenia', '374'],
  ['Australia', '61'],
  ['Austria', '43'],
  ['Azerbaijan', '994'],
  ['Bahrain', '973'],
  ['Bangladesh', '880'],
  ['Belarus', '375'],
  ['Belgium', '32'],
  ['Bolivia', '591'],
  ['Bosnia', '387'],
  ['Brazil', '55'],
  ['Bulgaria', '359'],
  ['Cambodia', '855'],
  ['Cameroon', '237'],
  ['Canada', '1'],
  ['Chile', '56'],
  ['China', '86'],
  ['Colombia', '57'],
  ['Costa Rica', '506'],
  ['Croatia', '385'],
  ['Cuba', '53'],
  ['Cyprus', '357'],
  ['Czechia', '420'],
  ['Denmark', '45'],
  ['Dominican Rep.', '1809'],
  ['Ecuador', '593'],
  ['Egypt', '20'],
  ['El Salvador', '503'],
  ['Estonia', '372'],
  ['Ethiopia', '251'],
  ['Finland', '358'],
  ['France', '33'],
  ['Georgia', '995'],
  ['Germany', '49'],
  ['Ghana', '233'],
  ['Greece', '30'],
  ['Guatemala', '502'],
  ['Hong Kong', '852'],
  ['Hungary', '36'],
  ['Iceland', '354'],
  ['India', '91'],
  ['Indonesia', '62'],
  ['Iran', '98'],
  ['Iraq', '964'],
  ['Ireland', '353'],
  ['Israel', '972'],
  ['Italy', '39'],
  ['Ivory Coast', '225'],
  ['Jamaica', '1876'],
  ['Japan', '81'],
  ['Jordan', '962'],
  ['Kazakhstan', '7'],
  ['Kenya', '254'],
  ['Kuwait', '965'],
  ['Kyrgyzstan', '996'],
  ['Laos', '856'],
  ['Latvia', '371'],
  ['Lebanon', '961'],
  ['Libya', '218'],
  ['Lithuania', '370'],
  ['Luxembourg', '352'],
  ['Malaysia', '60'],
  ['Maldives', '960'],
  ['Mexico', '52'],
  ['Moldova', '373'],
  ['Mongolia', '976'],
  ['Morocco', '212'],
  ['Mozambique', '258'],
  ['Myanmar', '95'],
  ['Nepal', '977'],
  ['Netherlands', '31'],
  ['New Zealand', '64'],
  ['Nigeria', '234'],
  ['Norway', '47'],
  ['Oman', '968'],
  ['Pakistan', '92'],
  ['Palestine', '970'],
  ['Panama', '507'],
  ['Paraguay', '595'],
  ['Peru', '51'],
  ['Philippines', '63'],
  ['Poland', '48'],
  ['Portugal', '351'],
  ['Qatar', '974'],
  ['Romania', '40'],
  ['Russia', '7'],
  ['Saudi Arabia', '966'],
  ['Senegal', '221'],
  ['Serbia', '381'],
  ['Singapore', '65'],
  ['Slovakia', '421'],
  ['Slovenia', '386'],
  ['South Africa', '27'],
  ['South Korea', '82'],
  ['Spain', '34'],
  ['Sri Lanka', '94'],
  ['Sudan', '249'],
  ['Sweden', '46'],
  ['Switzerland', '41'],
  ['Syria', '963'],
  ['Taiwan', '886'],
  ['Tanzania', '255'],
  ['Thailand', '66'],
  ['Tunisia', '216'],
  ['Turkey', '90'],
  ['UAE', '971'],
  ['Uganda', '256'],
  ['UK', '44'],
  ['Ukraine', '380'],
  ['Uruguay', '598'],
  ['USA', '1'],
  ['Uzbekistan', '998'],
  ['Venezuela', '58'],
  ['Vietnam', '84'],
  ['Yemen', '967'],
  ['Zambia', '260'],
  ['Zimbabwe', '263'],
];

interface Props {
  token: string;
  onClose: () => void;
  onAdded: (sender: GmailSender) => void;
}

interface WaStatus {
  ready: boolean;
  qr: string | null;
  pairingCode: string | null;
  error: string;
  sender?: GmailSender;
}

export default function AddProviderModal({ token, onClose, onAdded }: Props) {
  const [mode, setMode] = useState<'qr' | 'pair'>('qr');
  const [title, setTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [dial, setDial] = useState('91');
  const fullPhone = (() => {
    const raw = phone.trim();
    const d = raw.replace(/\D/g, '');
    if (raw.startsWith('+') || raw.startsWith('00')) return d.replace(/^0+/, '');
    return dial + d.replace(/^0+/, '');
  })();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [providerId, setProviderId] = useState('');
  const [status, setStatus] = useState<WaStatus | null>(null);
  const doneRef = useRef(false);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  useEffect(() => {
    if (!providerId) return;
    const timer = setInterval(async () => {
      try {
        const r = await fetch(`/api/wa/providers/${providerId}/status`, { headers });
        if (!r.ok) return;
        const d = (await r.json()) as WaStatus;
        setStatus(d);
        if (d.ready && d.sender && !doneRef.current) {
          doneRef.current = true;
          clearInterval(timer);
          onAdded(d.sender);
          setTimeout(onClose, 1500);
        }
      } catch {
        /* keep polling */
      }
    }, 2500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerId]);

  const start = async () => {
    setError('');
    setBusy(true);
    try {
      const r = await fetch('/api/wa/providers', {
        method: 'POST',
        headers,
        body: JSON.stringify({ title, mode, phone: fullPhone }),
      });
      const d = (await r.json()) as { sender?: GmailSender; error?: string };
      if (!r.ok || !d.sender) {
        setError(d.error || 'Failed to start WhatsApp session.');
        return;
      }
      setProviderId(d.sender.id);
      setStatus({ ready: false, qr: null, pairingCode: null, error: '' });
    } finally {
      setBusy(false);
    }
  };

  const close = async () => {
    if (providerId && !doneRef.current) {
      try {
        await fetch(`/api/gmails/${providerId}`, { method: 'DELETE', headers });
      } catch {
        /* ignore */
      }
    }
    onClose();
  };

  const input =
    'w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-white';
  const tab = (active: boolean) =>
    `flex-1 py-2 text-sm font-semibold rounded-lg border ${
      active
        ? 'bg-emerald-600 text-white border-emerald-600'
        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
    }`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white font-display">
            Add WhatsApp Provider
          </h3>
          <button
            type="button"
            onClick={close}
            className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            Close
          </button>
        </div>

        {error && (
          <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg">
            {error}
          </div>
        )}

        {!providerId && (
          <div className="space-y-4">
            <div className="flex gap-2">
              <button type="button" className={tab(mode === 'qr')} onClick={() => setMode('qr')}>
                Login with QR
              </button>
              <button type="button" className={tab(mode === 'pair')} onClick={() => setMode('pair')}>
                Login with Number
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Provider Title
              </label>
              <input
                className={input}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Main WhatsApp"
              />
            </div>
            {mode === 'pair' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  WhatsApp Number (any country)
                </label>
                <div className="flex gap-2">
                  <select
                    className={input + ' !w-36 shrink-0'}
                    value={dial}
                    onChange={(e) => setDial(e.target.value)}
                  >
                    {COUNTRIES.map(([n, d]) => (
                      <option key={n} value={d}>
                        {n} (+{d})
                      </option>
                    ))}
                  </select>
                  <input
                    className={input}
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98765 43210"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Will link: +{fullPhone || '...'} (or type full number starting with +)
                </p>
              </div>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Use a separate WhatsApp number, not your personal one. Unofficial connection: keep
              volume low to avoid bans.
            </p>
            <button
              type="button"
              onClick={start}
              disabled={busy || (mode === 'pair' && fullPhone.length < 8)}
              className="w-full py-2.5 text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg"
            >
              {busy ? 'Starting...' : mode === 'qr' ? 'Generate QR Code' : 'Get Pairing Code'}
            </button>
          </div>
        )}

        {providerId && status && !status.ready && (
          <div className="space-y-3 text-center">
            {mode === 'qr' && status.qr && (
              <>
                <img
                  src={status.qr}
                  alt="WhatsApp QR"
                  className="mx-auto w-64 h-64 bg-white p-2 rounded-lg border border-slate-200"
                />
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  WhatsApp &rarr; Settings &rarr; Linked devices &rarr; Link a device &rarr; scan
                  this QR.
                </p>
              </>
            )}
            {mode === 'pair' && status.pairingCode && (
              <>
                <div className="text-3xl font-mono font-bold tracking-widest text-slate-900 dark:text-white py-3 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {status.pairingCode}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  On +{fullPhone}: WhatsApp &rarr; Linked devices &rarr; Link a
                  device &rarr; <b>Link with phone number instead</b> &rarr; enter this code.
                </p>
              </>
            )}
            {!status.qr && !status.pairingCode && !status.error && (
              <p className="text-sm text-slate-600 dark:text-slate-400 py-6">
                Connecting to WhatsApp... this can take up to 30 seconds.
              </p>
            )}
            {status.error && (
              <p className="text-xs text-red-600 dark:text-red-400">{status.error}</p>
            )}
            <p className="text-[11px] text-slate-500">Waiting for connection...</p>
          </div>
        )}

        {status?.ready && (
          <div className="text-center py-6 text-emerald-600 dark:text-emerald-400 font-semibold">
            Connected successfully!
          </div>
        )}
      </div>
    </div>
  );
}
