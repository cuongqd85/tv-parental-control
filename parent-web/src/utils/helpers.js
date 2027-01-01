export const LEARNING_PKGS = new Set([
  'com.duolingo',
  'org.khanacademy.android',
  'org.khankids.android',
  'us.zoom.videomeetings',
  'com.google.android.apps.classroom',
  'com.google.android.apps.meetings',
  'com.microsoft.teams',
  'com.quizlet.quizletandroid',
  'com.elsaspeak.android',
  'vn.vioedu.app',
  'com.earlystart.android.monkeyjunior',
  'com.earlystart.android.monkeystories',
  'com.babbel.mobile.android.en',
  'com.busuu.android.enc',
  'com.google.android.apps.books',
  'com.google.android.apps.docs',
  'vn.azota.app',
  'vn.olm.app',
  'com.edupia.babilala',
  'com.edupia.student'
]);

export const MEDIA_PKGS = new Set([
  'com.google.android.youtube.tv',
  'com.google.android.youtube',
  'com.google.android.apps.youtube.kids',
  'com.google.android.youtube.tvmusic',
  'io.gh.reisxd.tizentube.cobalt',
  'com.liskovsoft.smarttubetv',
  'com.liskovsoft.smarttubetv.beta',
  'com.netflix.ninja',
  'com.netflix.mediaclient',
  'vn.mytvnet.b2cott',
  'vn.vtv.vtvgotv',
  'com.fptplay.activity',
  'com.fptplay.androidtv',
  'com.vieon.tv',
  'com.vieon.android',
  'vn.tv360.tv',
  'vn.tv360.app',
  'org.xbmc.kodi',
  'com.stremio.one',
  'com.ss.android.ugc.trill',
  'com.zhiliaoapp.musically',
  'com.amazon.amazonvideo.livingroom',
  'com.disney.disneyplus',
  'com.spotify.tv.android',
  'com.spotify.music',
  'tv.twitch.android.app',
  'app.luxubu',
  'com.oxootv.spagreen',
  'com.sports.tv',
  'com.sportzx.live',
  'com.cloudpulse.music',
  'com.bilibili.app.in'
]);

export const BROWSER_SOCIAL_PKGS = new Set([
  'com.android.chrome',
  'com.lenovo.browser.hd',
  'com.tcl.browser',
  'org.mozilla.firefox',
  'com.microsoft.emmx',
  'com.opera.browser',
  'com.brave.browser',
  'com.sec.android.app.sbrowser',
  'com.puffin.tv',
  'com.facebook.katana',
  'com.facebook.lite',
  'com.facebook.orca',
  'com.instagram.android',
  'com.zing.zalo',
  'com.twitter.android',
  'com.discord',
  'org.telegram.messenger',
  'com.reddit.frontpage'
]);

export const GAME_PKGS = new Set([
  'com.roblox.client',
  'com.mojang.minecraftpe',
  'com.dts.freefireth',
  'com.dts.freefiremax',
  'com.garena.game.kgvn',
  'com.vng.pubgmobile',
  'com.tencent.ig',
  'com.kiloo.subwaysurf',
  'com.supercell.brawlstars',
  'com.supercell.clashofclans',
  'com.supercell.clashroyale',
  'com.innersloth.spacemafia',
  'com.outfit7.mytalkingtom2',
  'com.outfit7.mytalkingangela2',
  'com.playrix.gardenscapes',
  'com.king.candycrushsaga'
]);

export const SYSTEM_KEY_PKGS = new Set([
  'com.android.tv.settings',
  'com.android.settings',
  'com.android.vending'
]);

export const APP_CATEGORIES = [
  { key: 'video', icon: '🎬', title: 'Video & Giải trí', sub: 'YouTube, TizenTube, Netflix, TikTok, truyền hình...', bulkLockable: true },
  { key: 'game', icon: '🎮', title: 'Trò chơi (Games)', sub: 'Game giải trí cần giới hạn thời gian', bulkLockable: true },
  { key: 'browser', icon: '🌐', title: 'Trình duyệt & MXH', sub: 'Chrome, trình duyệt Web, Facebook, Zalo...', bulkLockable: true },
  { key: 'learning', icon: '📚', title: 'Học tập & Giáo dục', sub: 'Luôn mở trong Giờ học & không trừ quota chung', bulkLockable: false },
  { key: 'system_key', icon: '🛡️', title: 'Hệ thống quan trọng', sub: 'Cài đặt & Play Store — nên bật Hỏi MK chống gỡ', bulkLockable: false },
  { key: 'other', icon: '⚙️', title: 'Tiện ích & Hệ thống khác', sub: 'App hệ thống ít dùng — thu gọn mặc định', bulkLockable: false }
];

export const VW_DAD_TEMPLATES = [
  'Xem 15 phút rồi — đứng dậy nghỉ mắt ngay con nhé. Tắt máy vào bàn học bài xong rồi Bố thưởng thêm giờ xem cuối tuần sau!',
  'Bố nhắc lần cuối rồi đấy con! Tắt máy đi học bài ngay, đừng để Bố phải ra tận nơi tắt máy nhé!',
  'Bảo vệ đôi mắt nào con — Bố thấy con xem hơi lâu rồi đấy, tắt máy đi uống nước rồi học bài ngay nhé!'
];

export const VW_MOM_TEMPLATES = [
  'Dán mắt vào màn hình nãy giờ rồi con ơi. Tắt máy đi uống ngụm nước, nghỉ mắt rồi làm nốt bài tập trước khi Mẹ vào kiểm tra nhé!',
  'Mẹ thấy con xem quá giờ rồi đấy! Tắt ngay bây giờ đi học bài kẻo Mẹ thu máy luôn nhé!',
  'Mẹ thương mắt con lắm — xem lâu rồi, con tự giác tắt máy vào học bài cho Mẹ vui nhé!'
];

export const INSTANT_NOTICE_PRESETS = [
  { label: '🍚 Ra ăn cơm', title: 'Tắt máy ra ăn cơm ngay con ơi!', msg: 'Cả nhà đang đợi cơm rồi — con tắt máy cất gọn rồi ra rửa tay ăn cơm ngay nhé!' },
  { label: '📚 Đi học bài', title: 'Đến giờ học bài rồi con!', msg: 'Nghỉ xem ngay con nhé, tắt máy vào bàn làm hết bài tập rồi tối hoặc cuối tuần xem tiếp!' },
  { label: '👀 Nghỉ mắt', title: 'Đứng dậy nghỉ mắt ngay con!', msg: 'Xem lâu mỏi mắt lắm con ơi — đứng dậy đi lại, uống nước và nhìn ra xa 10 phút nhé!' },
  { label: '🌙 Đi ngủ ngay', title: 'Muộn rồi, tắt máy đi ngủ thôi con!', msg: 'Đến giờ đi ngủ để mai còn đi học sớm. Tắt máy đi đánh răng lên giường ngay nhé!' }
];

export const WARNING_SCOPES = [
  { key: 'ALL_DEVICE', icon: '🌐', label: 'Toàn bộ TV / Tablet ★', desc: 'Cảnh báo định kỳ khi dùng BẤT KỲ app nào (Video, Game, Web, Truyền hình, Home...)' },
  { key: 'ENTERTAINMENT', icon: '🎮', label: 'Mọi app Giải trí', desc: 'Áp dụng cho Video, Game và Trình duyệt; không tính màn hình chính' },
  { key: 'VIDEO_ONLY', icon: '🎬', label: 'Chỉ app Video', desc: 'Chỉ nhắc khi mở YouTube, TizenTube, Netflix, TikTok, FPT Play...' }
];

export const VIDEO_APP_LABELS = {
  'com.google.android.youtube.tv': 'YouTube TV',
  'com.google.android.youtube': 'YouTube',
  'com.google.android.apps.youtube.kids': 'YouTube Kids',
  'io.gh.reisxd.tizentube.cobalt': 'TizenTube',
  'com.liskovsoft.smarttubetv': 'SmartTube',
  'com.liskovsoft.smarttubetv.beta': 'SmartTube Beta',
  'com.android.chrome': 'Chrome',
  'com.lenovo.browser.hd': 'Lenovo Browser',
  'com.tcl.browser': 'TCL Browser',
  'com.ss.android.ugc.trill': 'TikTok',
  'com.zhiliaoapp.musically': 'TikTok'
};

export const MODE_LABELS = {
  COMBINED: 'Kết hợp D-pad + PIN',
  EITHER: 'D-pad hoặc PIN',
  DPAD_ONLY: 'Chỉ D-pad',
  PIN_ONLY: 'Chỉ PIN'
};

export const ARROWS = { U: '↑', D: '↓', L: '←', R: '→' };
export const LIMIT_PRESETS = [0, 1, 5, 15, 30, 45, 60, 90, 120];
export const VI_WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

export function classifyApp(app) {
  if (!app) return 'other';
  if (app.isLearningApp) return 'learning';
  const pkg = app.packageName || '';
  if (SYSTEM_KEY_PKGS.has(pkg)) return 'system_key';
  if (MEDIA_PKGS.has(pkg)) return 'video';
  if (LEARNING_PKGS.has(pkg)) return 'learning';
  if (BROWSER_SOCIAL_PKGS.has(pkg)) return 'browser';
  if (GAME_PKGS.has(pkg)) return 'game';
  if (app.category && app.category !== 'other') return app.category;

  const hay = `${pkg} ${app.appName || ''}`.toLowerCase();
  if (/youtube|netflix|tiktok|smarttube|tizentube|fptplay|vieon|vtvgo|mytv|tv360|movie|cinema|video/.test(hay)) return 'video';
  if (/browser|chrome|firefox|facebook|zalo|instagram|messenger/.test(hay)) return 'browser';
  if (/duolingo|khan|vioedu|classroom|monkey|learn|study|english/.test(hay)) return 'learning';
  if (/game|roblox|minecraft|freefire|pubg|garena|subway|clash|brawl/.test(hay)) return 'game';
  return 'other';
}

export function isAppRestricted(a) {
  return !!(a?.lockOnLaunch || a?.dailyLimitMinutes > 0 || (a?.weekendScheduleEnabled && a?.weekendLimitMinutes > 0) || a?.forceLocked || a?.customAuthEnabled || a?.safeChatCallOnly);
}

export function getLocalTodayDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function compressParentPortrait34(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được file ảnh'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File ảnh không hợp lệ'));
      img.onload = () => {
        const targetW = 360;
        const targetH = 480;
        const targetRatio = targetW / targetH;
        const srcRatio = img.width / img.height;
        let sx = 0, sy = 0, sw = img.width, sh = img.height;
        if (srcRatio > targetRatio) {
          sw = img.height * targetRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / targetRatio;
          sy = Math.max(0, (img.height - sh) * 0.25);
        }
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function getVideoAppLabel(pkg) {
  return VIDEO_APP_LABELS[pkg] || pkg || 'Video';
}

export function getDeviceIcon(type) {
  return type === 'tablet' ? '📱' : '📺';
}

export function getDeviceTypeLabel(type) {
  return type === 'tablet' ? 'Tablet' : 'TV';
}

export function fmtDuration(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}g ${m}p`;
  if (m > 0) return `${m}p ${s}s`;
  return `${s}s`;
}

export function fmtShortDuration(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  if (sec === 0) return '0p';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}g${m}p` : `${h}g`;
  if (m > 0) return `${m}p`;
  return `${sec}s`;
}

export function minToTime(total) {
  const h = String(Math.floor((total || 0) / 60) % 24).padStart(2, '0');
  const m = String((total || 0) % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export function timeToMin(str) {
  const [h, m] = (str || '21:30').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function isTodayWeekend() {
  const d = new Date().getDay();
  return d === 0 || d === 6;
}

export function getEffectiveAppLimit(app) {
  if (app?.weekendScheduleEnabled && isTodayWeekend()) {
    return app.weekendLimitMinutes || 0;
  }
  return app?.dailyLimitMinutes || 0;
}

export function parseDayInfo(dateStr) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3) return { dow: '--', shortDate: dateStr || '', isWeekend: false };
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const day = dt.getDay();
  return {
    dow: VI_WEEKDAYS[day] || '--',
    shortDate: `${String(parts[2]).padStart(2, '0')}/${String(parts[1]).padStart(2, '0')}`,
    isWeekend: day === 0 || day === 6
  };
}

export function summarizeDeviceLockState(st = {}, nowMs = Date.now()) {
  const safeSt = st && typeof st === 'object' ? st : {};
  const appsArr = safeSt.apps
    ? Array.isArray(safeSt.apps)
      ? safeSt.apps
      : Object.values(safeSt.apps)
    : [];

  const cleanUnlockActive = Boolean(safeSt.cleanUnlockActive);
  const cleanUnlockUntilMs = Number(safeSt.cleanUnlockUntilMs || 0);
  const cleanUnlockLabel =
    cleanUnlockUntilMs > nowMs && cleanUnlockUntilMs < 4102444800000
      ? `đến ${new Date(cleanUnlockUntilMs).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
      : 'Tự do';

  const fullReasons = [];
  if (safeSt.deviceForceLocked || safeSt.currentlyLockedPackage === '__DEVICE_SCREEN__') {
    fullReasons.push('Khóa toàn màn hình từ xa');
  }
  if (
    safeSt.studyModeEnabled &&
    (!safeSt.studyModeUntilMs || Number(safeSt.studyModeUntilMs) > nowMs)
  ) {
    fullReasons.push('Chế độ Học tập (chỉ mở app học)');
  }

  const lockedApps = [];
  for (const app of appsArr) {
    if (!app?.packageName) continue;
    let ruleType = '';
    let ruleLabel = '';
    if (app.forceLocked) {
      ruleType = 'force';
      ruleLabel = '⛔ Chặn mở';
    } else if (app.lockOnLaunch) {
      ruleType = 'pin';
      ruleLabel = '🔐 Khóa PIN';
    } else if ((Number(app.dailyLimitMinutes) || 0) > 0) {
      ruleType = 'limit';
      ruleLabel = `⏱️ Giới hạn ${app.dailyLimitMinutes}p/ngày`;
    } else if (app.safeChatCallOnly) {
      ruleType = 'safe_social';
      ruleLabel = '💬 Chỉ Nhắn & Gọi';
    }
    if (ruleType) {
      lockedApps.push({
        packageName: app.packageName,
        appName: app.appName || app.packageName,
        ruleType,
        ruleLabel,
        rawApp: app
      });
    }
  }

  const activeGuards = [];
  if (safeSt.contentFilter?.enabled && safeSt.contentFilter?.blockShorts !== false) {
    activeGuards.push('🛡️ Chặn Shorts / TikTok');
  }
  if (safeSt.contentFilter?.safeSocialEnabled) {
    activeGuards.push('💬 Chặn Video/Game trong MXH');
  }
  if (safeSt.bedtime?.enabled) {
    activeGuards.push('🌙 Đã bật lịch Giờ cấm');
  }

  let mode = 'OPEN';
  let tone = 'muted';
  let badgeText = '✅ Đang mở tự do';
  let shortBadge = '✅ Đang mở';
  let summaryLine = 'Chưa khóa ứng dụng hay khung giờ nào';

  if (cleanUnlockActive) {
    mode = 'CLEAN_UNLOCK';
    tone = 'ok';
    badgeText = `🔓 Đang mở khóa sạch (${cleanUnlockLabel})`;
    shortBadge = '🔓 Mở sạch';
    summaryLine = 'Tạm tắt mọi khóa & cảnh báo';
  } else if (fullReasons.length > 0) {
    mode = 'FULL_LOCK';
    tone = 'danger';
    badgeText = '⛔ Đang khóa toàn phần';
    shortBadge = '⛔ Khóa toàn phần';
    summaryLine = fullReasons.join(' • ');
  } else if (lockedApps.length > 0 || activeGuards.length > 0) {
    mode = 'PARTIAL_LOCK';
    tone = 'amber';
    badgeText = '🔒 Đang khóa 1 phần';
    shortBadge = '🔒 Khóa 1 phần';
    const parts = [];
    if (lockedApps.length > 0) {
      const sample = lockedApps.slice(0, 2).map((a) => a.appName).join(', ');
      parts.push(`${lockedApps.length} app (${sample}${lockedApps.length > 2 ? '...' : ''})`);
    }
    if (activeGuards.length > 0) {
      parts.push(`${activeGuards.length} lá chắn`);
    }
    summaryLine = parts.join(' • ');
  }

  return {
    mode,
    tone,
    badgeText,
    shortBadge,
    summaryLine,
    cleanUnlockLabel,
    fullReasons,
    lockedApps,
    activeGuards,
    totalLockedItems: fullReasons.length + lockedApps.length + activeGuards.length
  };
}
