import React, { useEffect, useState } from 'react';
import { hasDonatedLocally, openDonatePopup } from './DonatePopup';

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
      tagline: 'Thí nghiệm 3–5 phút 0 đồng & tải miễn phí Phiếu STEM A4',
      badge: 'YouTube & Web',
      url: 'https://khoahoccungcon.pages.dev/',
      cta: 'Mở kho thí nghiệm',
      featured: true,
    },
    {
      id: 'family-game',
      slug: 'game-gia-dinh',
      name: 'Thế Giới Game Gia Đình',
      emoji: '🏰',
      tagline: '19 trò chơi gia đình & Đoán 195 quốc kỳ (không quảng cáo)',
      badge: 'Web App Miễn phí',
      url: 'https://family-mini-game.vercel.app/',
      cta: 'Chơi cùng con',
      featured: true,
    },
    {
      id: 'gia-pha-os',
      slug: 'gia-pha',
      name: 'Gia Phả OS',
      emoji: '🌳',
      tagline: 'Quản lý gia phả dòng họ, lịch giỗ Âm lịch & bản đồ Từ đường',
      badge: 'Web App Miễn phí',
      url: 'https://giapha-dong-ho.vercel.app/',
      cta: 'Mở Gia Phả OS',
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

export default function EcosystemCard() {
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
      .catch(() => {
        // Offline / fallback silently preserved
      });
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

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <b style={{ fontSize: 15 }}>🧪 Tắt TV rồi chơi gì cùng con?</b>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            Hệ sinh thái kênh học vui &amp; ứng dụng gia đình miễn phí (tự đồng bộ)
          </div>
        </div>
        <a
          href={appendUtm(ytUrl)}
          target="_blank"
          rel="noopener noreferrer"
          className="sm"
          style={{
            background: '#dc2626',
            color: '#fff',
            textDecoration: 'none',
            padding: '5px 10px',
            borderRadius: 999,
            fontWeight: 700,
            fontSize: 12,
          }}
        >
          ▶ YouTube {ytHandle}
        </a>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {apps.slice(0, 3).map((app) => (
          <a
            key={app.id}
            href={appendUtm(app.url)}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '9px 12px',
              borderRadius: 10,
              background: 'rgba(15,23,42,.45)',
              border: '1px solid var(--border)',
              textDecoration: 'none',
              color: 'inherit',
            }}
          >
            <div className="row" style={{ gap: 10, alignItems: 'center' }}>
              <span style={{ fontSize: 20 }}>{app.emoji || '✨'}</span>
              <div>
                <b style={{ fontSize: 13.5, display: 'block' }}>{app.name}</b>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{app.tagline}</div>
              </div>
            </div>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--cyan)', whiteSpace: 'nowrap' }}>
              {app.cta || 'Mở'} ↗
            </span>
          </a>
        ))}
      </div>

      <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={openDonatePopup}
          className="sm ghost"
          style={{ padding: '4px 10px', fontSize: 11.5, color: '#fda4af', borderColor: 'rgba(244,63,94,0.35)' }}
        >
          ❤️ {hasDonatedLocally() ? 'Cảm ơn đã ủng hộ' : 'Ủng hộ tác giả (Tùy tâm)'}
        </button>
        <a
          href={appendUtm(hubUrl)}
          target="_blank"
          rel="noopener noreferrer"
          style={{ fontSize: 12, color: 'var(--cyan)', textDecoration: 'none', fontWeight: 600 }}
        >
          Xem tất cả ứng dụng gia đình &amp; Phiếu STEM A4 →
        </a>
      </div>
    </div>
  );
}
