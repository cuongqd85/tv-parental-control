import React, { useEffect, useState } from 'react';

const ECOSYSTEM_API_URL = 'https://khoahoccungcon.pages.dev/ecosystem.json';

const FALLBACK_ECOSYSTEM = {
  hub_url: 'https://khoahoccungcon.pages.dev/ung-dung/',
  channels: {
    youtube_vn_sub: 'https://www.youtube.com/@khoahoccungcon?sub_confirmation=1',
    youtube_vn_handle: '@khoahoccungcon',
  },
  apps: [
    {
      id: 'khoahoc-cung-con',
      slug: 'khoahoc',
      name: 'Khoa Học Cùng Con',
      emoji: '🧪',
      tagline: 'Thí nghiệm 3–5 phút 0đ & Phiếu STEM A4',
      url: 'https://khoahoccungcon.pages.dev/',
      cta: 'Mở',
      featured: true,
    },
    {
      id: 'family-game',
      slug: 'game-gia-dinh',
      name: 'Thế Giới Game Gia Đình',
      emoji: '🏰',
      tagline: '19 trò chơi gia đình & 195 quốc kỳ (0 quảng cáo)',
      url: 'https://family-mini-game.vercel.app/',
      cta: 'Chơi',
      featured: true,
    },
    {
      id: 'gia-pha-os',
      slug: 'gia-pha',
      name: 'Gia Phả OS',
      emoji: '🌳',
      tagline: 'Phả đồ dòng họ, lịch giỗ Âm lịch & bản đồ',
      url: 'https://giapha-dong-ho.vercel.app/',
      cta: 'Mở',
      featured: true,
    },
  ],
};

function appendUtm(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (!u.searchParams.has('utm_source')) {
      u.searchParams.set('utm_source', 'tv_guard');
      u.searchParams.set('utm_medium', 'parent_web');
      u.searchParams.set('utm_campaign', 'ecosystem_sync');
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

/**
 * Compact, collapsed-by-default Ecosystem row content (Donate button cleanly separated into SettingsTab).
 */
export default function EcosystemCard({ inlineDrawer = false }) {
  const [data, setData] = useState(FALLBACK_ECOSYSTEM);

  useEffect(() => {
    let active = true;
    fetch(ECOSYSTEM_API_URL, { mode: 'cors' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json && Array.isArray(json.apps)) {
          setData(json);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const ytUrl = data.channels?.youtube_vn_sub || FALLBACK_ECOSYSTEM.channels.youtube_vn_sub;
  const ytHandle = data.channels?.youtube_vn_handle || '@khoahoccungcon';
  const hubUrl = data.hub_url || FALLBACK_ECOSYSTEM.hub_url;
  const apps = (data.apps || FALLBACK_ECOSYSTEM.apps).filter(
    (a) => a.id !== 'tv-guard' && a.featured !== false
  );

  const content = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {apps.slice(0, 4).map((app) => (
        <a
          key={app.id}
          href={appendUtm(app.url)}
          target="_blank"
          rel="noopener noreferrer"
          className="eco-mini-row"
        >
          <span style={{ fontSize: 18, flexShrink: 0 }}>{app.emoji || '✨'}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {app.name}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {app.tagline}
            </div>
          </div>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--cyan)', whiteSpace: 'nowrap', flexShrink: 0 }}>
            {app.cta || 'Mở'} ↗
          </span>
        </a>
      ))}

      <div className="row" style={{ justifyContent: 'space-between', marginTop: 4, gap: 6 }}>
        <a
          href={appendUtm(ytUrl)}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            background: '#dc2626',
            color: '#fff',
            textDecoration: 'none',
            padding: '4px 9px',
            borderRadius: 999,
            fontWeight: 700,
            fontSize: 11.5,
          }}
        >
          ▶ YouTube {ytHandle}
        </a>
        <a
          href={appendUtm(hubUrl)}
          target="_blank"
          rel="noopener noreferrer"
          style={{ fontSize: 11.5, color: 'var(--cyan)', textDecoration: 'none', fontWeight: 700 }}
        >
          Xem tất cả →
        </a>
      </div>
    </div>
  );

  if (inlineDrawer) return content;
  return <div className="card compact-card">{content}</div>;
}
