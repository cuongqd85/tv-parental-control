import React, { useMemo, useState } from 'react';
import { fmtDuration, fmtShortDuration, getLocalTodayDate, parseDayInfo } from '../utils/helpers';

export default function WeeklyStatsPanel({ tvState, deviceIcon, deviceTypeLabel }) {
  const rawHistory = useMemo(() => {
    const h = tvState?.weeklyHistory;
    if (Array.isArray(h) && h.length > 0) {
      return h.map((item) => ({
        date: item.date || '',
        totalSeconds: Number(item.totalSeconds || 0),
        topApps: Array.isArray(item.topApps)
          ? item.topApps
          : item.topApps
          ? Object.values(item.topApps)
          : []
      }));
    }
    const today = tvState?.today || getLocalTodayDate();
    const appsArr = tvState?.apps ? Object.values(tvState.apps) : [];
    const topApps = appsArr
      .filter((a) => (a.usedSeconds || 0) > 0)
      .sort((a, b) => (b.usedSeconds || 0) - (a.usedSeconds || 0))
      .slice(0, 3)
      .map((a) => ({ packageName: a.packageName, appName: a.appName, usedSeconds: a.usedSeconds || 0 }));
    return [{ date: today, totalSeconds: Number(tvState?.totalUsedSecondsToday || 0), topApps }];
  }, [tvState]);

  const [selectedIdx, setSelectedIdx] = useState(null);
  const activeIdx = selectedIdx !== null && selectedIdx < rawHistory.length ? selectedIdx : rawHistory.length - 1;
  const activeDay = rawHistory[activeIdx] || null;

  const totalWeekSec = rawHistory.reduce((acc, d) => acc + (d.totalSeconds || 0), 0);
  const avgSec = rawHistory.length > 0 ? Math.round(totalWeekSec / rawHistory.length) : 0;
  const maxDay = rawHistory.reduce((best, d) => (d.totalSeconds > (best?.totalSeconds || -1) ? d : best), null);
  const maxSec = Math.max(60, ...rawHistory.map((d) => d.totalSeconds || 0));

  const aggregatedTopApps = useMemo(() => {
    const byPkg = new Map();
    for (const day of rawHistory) {
      for (const app of day.topApps || []) {
        const key = app.packageName || app.appName;
        if (!key) continue;
        const prev = byPkg.get(key) || { packageName: app.packageName, appName: app.appName || key, usedSeconds: 0 };
        prev.usedSeconds += Number(app.usedSeconds || 0);
        if (app.appName) prev.appName = app.appName;
        byPkg.set(key, prev);
      }
    }
    return Array.from(byPkg.values())
      .filter((a) => a.usedSeconds > 0)
      .sort((a, b) => b.usedSeconds - a.usedSeconds)
      .slice(0, 6);
  }, [rawHistory]);

  const maxAggSec = Math.max(1, aggregatedTopApps[0]?.usedSeconds || 1);
  const svgW = 560;
  const svgH = 210;
  const padTop = 28;
  const padBottom = 44;
  const chartH = svgH - padTop - padBottom;
  const colW = svgW / Math.max(1, rawHistory.length);
  const barW = Math.min(44, Math.max(22, colW * 0.54));

  return (
    <>
      <div className="card">
        <div style={{ marginBottom: 12 }}>
          <b style={{ fontSize: 15.5 }}>📊 Thời gian xem {deviceIcon} {deviceTypeLabel} (7 ngày gần nhất)</b>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Chạm từng cột để xem chi tiết ngày • Cột cam là cuối tuần</div>
        </div>

        <div className="hero-grid">
          <div className="stat-box">
            <div className="stat-label">Tổng 7 ngày</div>
            <div className="stat-val cyan">{fmtDuration(totalWeekSec)}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Trung bình/ngày</div>
            <div className="stat-val">{fmtDuration(avgSec)}</div>
          </div>
          <div className="stat-box">
            <div className="stat-label">Xem nhiều nhất</div>
            <div className="stat-val" style={{ color: 'var(--amber)' }}>
              {maxDay && maxDay.totalSeconds > 0
                ? `${parseDayInfo(maxDay.date).dow} • ${fmtShortDuration(maxDay.totalSeconds)}`
                : 'Chưa có'}
            </div>
          </div>
        </div>

        <div className="chart-wrap">
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="chart-svg" role="img" aria-label="Biểu đồ 7 ngày">
            <defs>
              <linearGradient id="barWeekday" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#6366f1" />
              </linearGradient>
              <linearGradient id="barWeekend" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#f97316" />
              </linearGradient>
            </defs>

            {[0, 0.5, 1].map((ratio) => {
              const y = padTop + chartH * (1 - ratio);
              return (
                <line key={ratio} x1={10} x2={svgW - 10} y1={y} y2={y} stroke="var(--border)" strokeDasharray={ratio === 0 ? undefined : '4 4'} strokeWidth={1} />
              );
            })}

            {rawHistory.map((day, idx) => {
              const info = parseDayInfo(day.date);
              const isSelected = idx === activeIdx;
              const isToday = day.date === tvState?.today || idx === rawHistory.length - 1;
              const h = day.totalSeconds > 0 ? Math.max(6, Math.round((day.totalSeconds / maxSec) * chartH)) : 3;
              const cx = idx * colW + colW / 2;
              const x = cx - barW / 2;
              const y = padTop + (chartH - h);
              const fill = day.totalSeconds > 0 ? (info.isWeekend ? 'url(#barWeekend)' : 'url(#barWeekday)') : '#263559';

              return (
                <g key={day.date || idx} className="chart-day-btn" onClick={() => setSelectedIdx(idx)}>
                  {isSelected && (
                    <rect x={x - 5} y={padTop - 4} width={barW + 10} height={chartH + 8} rx={10} fill="rgba(56,189,248,0.09)" stroke="rgba(56,189,248,0.45)" strokeWidth={1.2} />
                  )}
                  <text x={cx} y={Math.max(14, y - 7)} textAnchor="middle" fontSize="11" fontWeight="700" fill={isSelected ? 'var(--text)' : 'var(--muted)'}>
                    {fmtShortDuration(day.totalSeconds)}
                  </text>
                  <rect x={x} y={y} width={barW} height={h} rx={7} fill={fill} />
                  <text x={cx} y={padTop + chartH + 18} textAnchor="middle" fontSize="12" fontWeight={isSelected || isToday ? '800' : '600'} fill={info.isWeekend ? 'var(--accent-amber-text)' : isSelected ? 'var(--accent-cyan-text)' : 'var(--text)'}>
                    {isToday ? 'Hôm nay' : info.dow}
                  </text>
                  <text x={cx} y={padTop + chartH + 34} textAnchor="middle" fontSize="10.5" fill="var(--muted)">
                    {info.shortDate}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {activeDay && (
          <div className="schedule-box" style={{ marginBottom: 0 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <b style={{ fontSize: 14 }}>📅 {parseDayInfo(activeDay.date).dow} ({parseDayInfo(activeDay.date).shortDate})</b>
              <span className="badge live">Tổng: {fmtDuration(activeDay.totalSeconds)}</span>
            </div>
            {(!activeDay.topApps || activeDay.topApps.length === 0) ? (
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Chưa có dữ liệu sử dụng trong ngày này.</div>
            ) : (
              activeDay.topApps.map((app, i) => {
                const pct = activeDay.totalSeconds > 0 ? Math.min(100, Math.round((app.usedSeconds / activeDay.totalSeconds) * 100)) : 0;
                return (
                  <div key={app.packageName || i} style={{ marginBottom: i < activeDay.topApps.length - 1 ? 8 : 0 }}>
                    <div className="top-app-head">
                      <span><b>#{i + 1}</b> {app.appName || app.packageName}</span>
                      <span style={{ color: 'var(--cyan)', fontWeight: 700 }}>{fmtDuration(app.usedSeconds)} ({pct}%)</span>
                    </div>
                    <div className="bar-bg" style={{ marginBottom: 0 }}>
                      <div className="bar-fill ok" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      <div className="card">
        <b style={{ fontSize: 15.5, display: 'block', marginBottom: 10 }}>🏆 Top ứng dụng xem nhiều (7 ngày)</b>
        {aggregatedTopApps.length === 0 ? (
          <div style={{ color: 'var(--muted)', fontSize: 13 }}>Chưa có dữ liệu lịch sử 7 ngày.</div>
        ) : (
          aggregatedTopApps.map((app, idx) => {
            const pct = Math.min(100, Math.round((app.usedSeconds / maxAggSec) * 100));
            return (
              <div key={app.packageName || idx} className="top-app-row">
                <div className="top-app-head">
                  <b style={{ color: idx === 0 ? 'var(--accent-amber-text)' : 'var(--text)' }}>#{idx + 1} {app.appName}</b>
                  <b style={{ color: 'var(--cyan)' }}>{fmtDuration(app.usedSeconds)}</b>
                </div>
                <div className="bar-bg" style={{ marginBottom: 0 }}>
                  <div className={`bar-fill ${idx === 0 ? 'warn' : 'ok'}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
