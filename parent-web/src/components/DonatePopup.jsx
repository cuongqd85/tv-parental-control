import React, { useEffect, useState } from 'react';

const SUPPORT_HUB_URL = 'https://cuongqd85.github.io/support-hub';
const SUPPORT_PROJECT_REF = 'control-children';
const SUPPORT_CONFIG_URL = `${SUPPORT_HUB_URL}/support.config.json`;
const DONATED_STORAGE_KEY = 'khcc_donated_tvguard_v1';
const SESSION_SEEN_KEY = 'khcc_donate_seen_tvguard';

const FALLBACK_HUB = {
  hubUrl: SUPPORT_HUB_URL,
  creator: {
    brandName: 'MrC',
    tagline: { vi: 'Cho đi là nhận lại', en: 'Giving is receiving' }
  },
  vietnam: {
    enabled: true,
    bankId: 'VCB',
    bankName: 'Vietcombank (VCB)',
    accountNo: '1020003906',
    accountName: 'NGUYEN HOANG CUONG',
    qrTemplate: 'compact2',
    memoPrefix: 'UNGHO',
    tiers: [
      { amount: 0, label: { vi: 'Tùy tâm', en: 'Any' }, popular: true },
      { amount: 20000, label: '20k' },
      { amount: 50000, label: '50k' }
    ]
  },
  international: {
    providers: {
      kofi: { enabled: true, username: 'mrcqd85', label: 'Ko-fi' },
      paypal: { enabled: true, username: 'mrcqd85', label: 'PayPal.me' },
      githubSponsors: { enabled: true, username: 'cuongqd85', label: 'GitHub Sponsors' }
    }
  }
};

export function openDonatePopup() {
  window.dispatchEvent(new CustomEvent('khcc:open-donate'));
}

export function hasDonatedLocally() {
  try {
    return localStorage.getItem(DONATED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function buildHubUrl(tab = 'vn', lang = 'vi', amount = 0) {
  const u = new URL(SUPPORT_HUB_URL);
  u.searchParams.set('ref', SUPPORT_PROJECT_REF);
  u.searchParams.set('tab', tab);
  u.searchParams.set('lang', lang);
  u.searchParams.set('theme', 'dark');
  if (amount > 0) u.searchParams.set('amount', String(amount));
  return u.toString();
}

function buildVietQrUrl(vn, amount = 0) {
  if (!vn?.bankId || !vn?.accountNo) return '/donate-qr.png';
  const tpl = vn.qrTemplate || 'compact2';
  const memo = `${vn.memoPrefix || 'UNGHO'} ${SUPPORT_PROJECT_REF}`.trim();
  const base = `https://img.vietqr.io/image/${encodeURIComponent(vn.bankId)}-${encodeURIComponent(vn.accountNo)}-${encodeURIComponent(tpl)}.png`;
  const params = new URLSearchParams();
  if (amount > 0) params.set('amount', String(amount));
  if (memo) params.set('addInfo', memo);
  if (vn.accountName) params.set('accountName', vn.accountName);
  return `${base}?${params.toString()}`;
}

export default function DonatePopup({ enabled = true, appName = 'TV Guard' }) {
  // 'closed' | 'pill' (tiny corner pill) | 'card' (compact STK/QR drawer)
  const [view, setView] = useState('closed');
  const [showQr, setShowQr] = useState(false);
  const [neverShow, setNeverShow] = useState(() => hasDonatedLocally());
  const [copiedField, setCopiedField] = useState('');
  const [hub, setHub] = useState(FALLBACK_HUB);
  const [amount, setAmount] = useState(0);
  const [qrFallback, setQrFallback] = useState(false);

  useEffect(() => {
    const onManualOpen = () => {
      setShowQr(false);
      setView('card');
    };
    window.addEventListener('khcc:open-donate', onManualOpen);
    return () => window.removeEventListener('khcc:open-donate', onManualOpen);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(SUPPORT_CONFIG_URL, { mode: 'cors', cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json && (json.vietnam || json.international)) {
          setHub(json);
        }
      })
      .catch(() => {
        // Offline fallback kept
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!enabled || neverShow) return;
    try {
      if (sessionStorage.getItem(SESSION_SEEN_KEY) === '1') return;
    } catch {
      // Ignore
    }
    const timer = window.setTimeout(() => {
      setView((v) => (v === 'closed' ? 'pill' : v));
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [enabled, neverShow]);

  if (view === 'closed') return null;

  const vn = hub?.vietnam || FALLBACK_HUB.vietnam;
  const intl = hub?.international?.providers || FALLBACK_HUB.international.providers;
  const memo = `${vn.memoPrefix || 'UNGHO'} ${SUPPORT_PROJECT_REF}`.trim();
  const tiers = Array.isArray(vn.tiers) && vn.tiers.length > 0 ? vn.tiers.slice(0, 3) : FALLBACK_HUB.vietnam.tiers;
  const qrSrc = qrFallback ? '/donate-qr.png' : buildVietQrUrl(vn, amount);

  const handleDismissSession = () => {
    try {
      sessionStorage.setItem(SESSION_SEEN_KEY, '1');
    } catch {
      // Ignore
    }
    setView('closed');
  };

  const handleNeverShowAgain = () => {
    try {
      localStorage.setItem(DONATED_STORAGE_KEY, '1');
      sessionStorage.setItem(SESSION_SEEN_KEY, '1');
    } catch {
      // Ignore
    }
    setNeverShow(true);
    setView('closed');
  };

  const handleToggleNeverShow = (checked) => {
    setNeverShow(checked);
    try {
      if (checked) {
        localStorage.setItem(DONATED_STORAGE_KEY, '1');
      } else {
        localStorage.removeItem(DONATED_STORAGE_KEY);
      }
    } catch {
      // Ignore
    }
  };

  const handleCopy = async (val, key) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(key);
      window.setTimeout(() => setCopiedField(''), 1800);
    } catch {
      // Ignore
    }
  };

  // Stage 1: Tiny corner pill above bottom nav bar (never blocks controls)
  if (view === 'pill') {
    return (
      <div
        style={{
          position: 'fixed',
          right: 12,
          bottom: 72,
          zIndex: 990,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          padding: '6px 10px',
          borderRadius: 999,
          background: 'rgba(15, 23, 42, 0.94)',
          border: '1px solid rgba(251, 191, 36, 0.45)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          color: '#e2e8f0',
          fontSize: 12,
          backdropFilter: 'blur(8px)',
        }}
      >
        <span style={{ fontWeight: 600 }}>☕ 0 QC</span>
        <button
          type="button"
          onClick={() => {
            setShowQr(false);
            setView('card');
          }}
          style={{
            border: 'none',
            borderRadius: 999,
            background: '#e11d48',
            color: '#fff',
            fontWeight: 700,
            fontSize: 11.5,
            padding: '4px 10px',
            cursor: 'pointer',
          }}
        >
          ❤️ Ủng hộ
        </button>
        <button
          type="button"
          onClick={handleNeverShowAgain}
          title="Nhớ tắt, không hiện lại"
          aria-label="Không hiện lại"
          style={{
            border: 'none',
            background: 'transparent',
            color: '#94a3b8',
            fontSize: 11,
            cursor: 'pointer',
            padding: '2px 4px',
          }}
        >
          Ẩn luôn
        </button>
        <button
          type="button"
          onClick={handleDismissSession}
          title="Đóng tạm"
          aria-label="Đóng"
          style={{
            border: 'none',
            background: 'transparent',
            color: '#94a3b8',
            fontSize: 13,
            cursor: 'pointer',
            padding: '0 2px',
          }}
        >
          ✕
        </button>
      </div>
    );
  }

  // Stage 2: Compact Support Card (STK visible, QR toggleable on demand)
  return (
    <div
      onClick={handleDismissSession}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999,
        background: 'rgba(2, 6, 23, 0.58)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: 12,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 320,
          marginBottom: 'auto',
          marginTop: 'auto',
          background: '#0f172a',
          border: '1px solid rgba(251, 191, 36, 0.45)',
          borderRadius: 16,
          padding: 14,
          textAlign: 'left',
          position: 'relative',
          boxShadow: '0 16px 40px rgba(0, 0, 0, 0.55)',
          color: '#f8fafc',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div>
            <b style={{ fontSize: 14, display: 'block', lineHeight: 1.25 }}>☕ Ủng hộ {appName}</b>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Tùy tâm • Miễn phí 0 quảng cáo</div>
          </div>
          <button
            type="button"
            onClick={handleDismissSession}
            aria-label="Đóng"
            style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              border: '1px solid rgba(148,163,184,0.28)',
              background: 'rgba(30,41,59,0.85)',
              color: '#cbd5e1',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            marginTop: 10,
            padding: 10,
            borderRadius: 12,
            background: 'rgba(30,41,59,0.78)',
            border: '1px solid rgba(148,163,184,0.22)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10, color: '#94a3b8', textTransform: 'uppercase' }}>{vn.bankName || vn.bankId}</div>
              <b style={{ fontSize: 12, display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {vn.accountName}
              </b>
            </div>
            <button
              type="button"
              onClick={() => setShowQr((v) => !v)}
              className="sm amber"
              style={{ padding: '4px 8px', fontSize: 11, flexShrink: 0 }}
            >
              {showQr ? 'Ẩn QR' : '📷 Hiện QR'}
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 7 }}>
            <code
              style={{
                flex: 1,
                background: '#020617',
                border: '1px solid rgba(56,189,248,0.35)',
                padding: '4px 8px',
                borderRadius: 8,
                fontSize: 12,
                color: '#7dd3fc',
              }}
            >
              {vn.accountNo}
            </code>
            <button
              type="button"
              onClick={() => handleCopy(vn.accountNo, 'stk')}
              className="sm cyan"
              style={{ padding: '4px 9px', fontSize: 11, flexShrink: 0 }}
            >
              {copiedField === 'stk' ? '✓ Đã copy' : 'Copy'}
            </button>
          </div>

          <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 5 }}>
            Nội dung: <b style={{ color: '#e2e8f0' }}>{memo}</b>
          </div>

          {showQr && (
            <div style={{ marginTop: 8, textAlign: 'center' }}>
              <div style={{ display: 'flex', gap: 4, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 7 }}>
                {tiers.map((tier) => {
                  const lbl = typeof tier.label === 'object' ? (tier.label.vi || tier.label.en) : tier.label;
                  return (
                    <button
                      key={tier.amount}
                      type="button"
                      className={`sm ${amount === tier.amount ? 'amber' : 'ghost'}`}
                      style={{ padding: '3px 7px', fontSize: 10.5 }}
                      onClick={() => {
                        setQrFallback(false);
                        setAmount(tier.amount);
                      }}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              <img
                src={qrSrc}
                onError={() => setQrFallback(true)}
                alt="Mã VietQR ủng hộ TV Guard"
                style={{
                  width: 140,
                  height: 140,
                  objectFit: 'contain',
                  background: '#fff',
                  borderRadius: 10,
                  padding: 4,
                  display: 'block',
                  margin: '0 auto',
                }}
              />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
          {intl?.kofi?.enabled && intl.kofi.username && (
            <a
              href={`https://ko-fi.com/${intl.kofi.username}`}
              target="_blank"
              rel="noopener noreferrer"
              className="sm ghost"
              style={{ textDecoration: 'none', padding: '3px 7px', fontSize: 10.5 }}
            >
              Ko-fi
            </a>
          )}
          <a
            href={buildHubUrl('vn', 'vi', amount)}
            target="_blank"
            rel="noopener noreferrer"
            className="sm ghost"
            style={{ textDecoration: 'none', padding: '3px 7px', fontSize: 10.5 }}
          >
            Support Hub ↗
          </a>
        </div>

        <div
          style={{
            marginTop: 10,
            paddingTop: 8,
            borderTop: '1px solid rgba(148,163,184,0.16)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11.5,
              color: '#cbd5e1',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <input
              type="checkbox"
              checked={neverShow}
              onChange={(e) => handleToggleNeverShow(e.target.checked)}
              style={{ accentColor: '#e11d48', cursor: 'pointer' }}
            />
            <span>Không hiện lại</span>
          </label>
          <button
            type="button"
            onClick={handleDismissSession}
            className="sm ghost"
            style={{ padding: '4px 10px', fontSize: 11.5 }}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
