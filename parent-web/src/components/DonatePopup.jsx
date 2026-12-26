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
      { amount: 0, label: { vi: '❤️ Tùy tâm', en: '❤️ Any' }, popular: true },
      { amount: 20000, label: '☕ 20k' },
      { amount: 50000, label: '🍜 50k' }
    ]
  },
  international: {
    providers: {
      kofi: { enabled: true, username: 'mrcqd85', label: 'Ko-fi' },
      paypal: { enabled: true, username: 'mrcqd85', label: 'PayPal.me' },
      githubSponsors: { enabled: true, username: 'cuongqd85', label: 'GitHub Sponsors' }
    }
  },
  legal: {
    disclaimer: {
      vi: 'Khoản ủng hộ là hoàn toàn tự nguyện nhằm duy trì và phát triển sản phẩm miễn phí.',
      en: 'Contributions are voluntary tips to support independent development.'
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
  const [open, setOpen] = useState(false);
  const [donated, setDonated] = useState(() => hasDonatedLocally());
  const [justThanked, setJustThanked] = useState(false);
  const [copiedField, setCopiedField] = useState('');
  const [hub, setHub] = useState(FALLBACK_HUB);
  const [amount, setAmount] = useState(0);
  const [qrFallback, setQrFallback] = useState(false);

  useEffect(() => {
    const onManualOpen = () => {
      setJustThanked(false);
      setOpen(true);
    };
    window.addEventListener('khcc:open-donate', onManualOpen);
    return () => window.removeEventListener('khcc:open-donate', onManualOpen);
  }, []);

  // Live sync from https://github.com/cuongqd85/support-hub (Single Source of Truth)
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
    if (!enabled || donated) return;
    try {
      if (sessionStorage.getItem(SESSION_SEEN_KEY) === '1') return;
    } catch {
      // Ignore
    }
    const timer = window.setTimeout(() => setOpen(true), 2200);
    return () => window.clearTimeout(timer);
  }, [enabled, donated]);

  if (!open) return null;

  const vn = hub?.vietnam || FALLBACK_HUB.vietnam;
  const intl = hub?.international?.providers || FALLBACK_HUB.international.providers;
  const memo = `${vn.memoPrefix || 'UNGHO'} ${SUPPORT_PROJECT_REF}`.trim();
  const tiers = Array.isArray(vn.tiers) && vn.tiers.length > 0 ? vn.tiers.slice(0, 4) : FALLBACK_HUB.vietnam.tiers;
  const qrSrc = qrFallback ? '/donate-qr.png' : buildVietQrUrl(vn, amount);

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(SESSION_SEEN_KEY, '1');
    } catch {
      // Ignore
    }
    setOpen(false);
  };

  const handleConfirmDonated = () => {
    try {
      localStorage.setItem(DONATED_STORAGE_KEY, '1');
      sessionStorage.setItem(SESSION_SEEN_KEY, '1');
    } catch {
      // Ignore
    }
    setDonated(true);
    setJustThanked(true);
    window.setTimeout(() => setOpen(false), 1500);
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

  return (
    <div
      onClick={handleDismiss}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999,
        background: 'rgba(2, 6, 23, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 380,
          maxHeight: '92vh',
          overflowY: 'auto',
          background: '#0f172a',
          border: '1px solid rgba(251, 191, 36, 0.45)',
          borderRadius: 18,
          padding: '16px 15px',
          textAlign: 'center',
          position: 'relative',
          boxShadow: '0 20px 48px rgba(0, 0, 0, 0.55)',
          color: '#f8fafc',
        }}
      >
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Đóng"
          style={{
            position: 'absolute',
            top: 10,
            right: 10,
            width: 30,
            height: 30,
            borderRadius: '50%',
            border: '1px solid rgba(148,163,184,0.3)',
            background: 'rgba(30,41,59,0.85)',
            color: '#cbd5e1',
            cursor: 'pointer',
            fontWeight: 700,
          }}
        >
          ✕
        </button>

        {justThanked ? (
          <div style={{ padding: '22px 8px' }}>
            <div style={{ fontSize: 38, marginBottom: 8 }}>❤️</div>
            <b style={{ fontSize: 17, display: 'block', marginBottom: 6 }}>Cảm ơn tấm lòng của bạn!</b>
            <div style={{ fontSize: 13, color: '#94a3b8' }}>
              Hộp thoại này đã được tắt tự động và sẽ không hiện lại trên thiết bị này.
            </div>
          </div>
        ) : (
          <>
            <div
              style={{
                display: 'inline-block',
                padding: '3px 10px',
                borderRadius: 999,
                background: 'rgba(245,158,11,0.16)',
                border: '1px solid rgba(245,158,11,0.4)',
                color: '#fde68a',
                fontSize: 11.5,
                fontWeight: 700,
                marginBottom: 7,
              }}
            >
              ☕ Support Hub • {hub?.creator?.brandName || 'MrC'}
            </div>

            <b style={{ fontSize: 16, display: 'block', lineHeight: 1.35 }}>
              Mời tác giả 1 ly cà phê duy trì {appName} 0 quảng cáo
            </b>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
              {hub?.creator?.tagline?.vi || 'Cho đi là nhận lại'} • Ủng hộ tùy tâm (0% phí VietQR)
            </div>

            {/* Tier Selector */}
            <div style={{ display: 'flex', gap: 5, justifyContent: 'center', flexWrap: 'wrap', marginTop: 10 }}>
              {tiers.map((tier) => {
                const lbl = typeof tier.label === 'object' ? (tier.label.vi || tier.label.en) : tier.label;
                return (
                  <button
                    key={tier.amount}
                    type="button"
                    className={`sm ${amount === tier.amount ? 'amber' : 'ghost'}`}
                    style={{ padding: '5px 9px', fontSize: 11.5 }}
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

            {/* VietQR Card */}
            <div
              style={{
                margin: '10px 0',
                padding: 11,
                borderRadius: 14,
                background: 'rgba(30,41,59,0.75)',
                border: '1px solid rgba(148,163,184,0.2)',
              }}
            >
              <img
                src={qrSrc}
                onError={() => setQrFallback(true)}
                alt="Mã VietQR ủng hộ TV Guard"
                style={{
                  width: 172,
                  height: 172,
                  objectFit: 'contain',
                  background: '#fff',
                  borderRadius: 12,
                  padding: 4,
                  display: 'block',
                  margin: '0 auto 8px',
                }}
              />
              <b style={{ fontSize: 12.5, display: 'block' }}>{vn.accountName} • {vn.bankName || vn.bankId}</b>
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 6 }}>
                <code
                  style={{
                    background: '#020617',
                    border: '1px solid rgba(56,189,248,0.35)',
                    padding: '3px 8px',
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
                  style={{ padding: '4px 8px', fontSize: 11 }}
                >
                  {copiedField === 'stk' ? '✓ Đã copy' : '📋 Copy STK'}
                </button>
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 5 }}>
                Nội dung: <b style={{ color: '#e2e8f0' }}>{memo}</b>
              </div>
            </div>

            {/* International & Support Hub Links (Synced from cuongqd85/support-hub) */}
            <div style={{ display: 'flex', gap: 6, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
              {intl?.kofi?.enabled && intl.kofi.username && (
                <a
                  href={`https://ko-fi.com/${intl.kofi.username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sm cyan"
                  style={{ textDecoration: 'none', padding: '5px 9px', fontSize: 11.5 }}
                >
                  💙 Ko-fi
                </a>
              )}
              {intl?.paypal?.enabled && intl.paypal.username && (
                <a
                  href={`https://paypal.me/${intl.paypal.username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sm cyan"
                  style={{ textDecoration: 'none', padding: '5px 9px', fontSize: 11.5 }}
                >
                  💳 PayPal
                </a>
              )}
              {intl?.githubSponsors?.enabled && intl.githubSponsors.username && (
                <a
                  href={`https://github.com/sponsors/${intl.githubSponsors.username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sm ghost"
                  style={{ textDecoration: 'none', padding: '5px 9px', fontSize: 11.5 }}
                >
                  ❤️ Sponsor
                </a>
              )}
              <a
                href={buildHubUrl('vn', 'vi', amount)}
                target="_blank"
                rel="noopener noreferrer"
                className="sm amber"
                style={{ textDecoration: 'none', padding: '5px 9px', fontSize: 11.5 }}
              >
                🌐 Support Hub ↗
              </a>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <button
                type="button"
                onClick={handleConfirmDonated}
                style={{
                  width: '100%',
                  padding: '9px 14px',
                  borderRadius: 11,
                  border: 'none',
                  background: 'linear-gradient(90deg, #e11d48, #db2777)',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                {donated ? '❤️ Đã ủng hộ — Đóng lại' : '❤️ Tôi đã ủng hộ (Tắt thông báo này)'}
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="sm ghost"
                style={{ width: '100%', padding: '7px 12px', fontSize: 12 }}
              >
                Để sau, tiếp tục điều khiển
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
