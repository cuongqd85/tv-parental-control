(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  let state = {
    env: null,
    deviceType: 'tv',
    activeMode: 'lan',
    coffeeAmount: 25000
  };

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3500);
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    const data = await res.json().catch(() => ({ ok: false, error: 'Lỗi đọc phản hồi JSON' }));
    if (!res.ok && data.ok !== false) data.ok = false;
    return data;
  }

  function renderQr(containerId, text) {
    const box = $(containerId);
    if (!text) {
      box.classList.remove('ready');
      box.textContent = 'Chưa có đường dẫn';
      return;
    }
    try {
      box.innerHTML = window.TVGuardQR.renderSvg(text, 200);
      box.classList.add('ready');
    } catch (e) {
      box.classList.remove('ready');
      box.textContent = 'Không thể tạo QR: ' + e.message;
    }
  }

  function encodeBase64UrlJson(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function renderLogs(boxId, logs) {
    const box = $(boxId);
    if (!logs || logs.length === 0) {
      box.style.display = 'none';
      return;
    }
    box.style.display = 'block';
    box.innerHTML = logs
      .map((l) => {
        const cls = l.status === 'ok' ? 'log-ok' : l.status === 'error' ? 'log-error' : l.status === 'warn' ? 'log-warn' : 'log-info';
        const icon = l.status === 'ok' ? '✅' : l.status === 'error' ? '❌' : l.status === 'warn' ? '⚠️' : '⏳';
        return `<div class="log-row"><span class="${cls}"><b>${icon} ${escapeHtml(l.step)}</b></span><span>${escapeHtml(l.msg)}</span></div>`;
      })
      .join('');
    box.scrollTop = box.scrollHeight;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function syncIpAcrossInputs(ip) {
    if (!ip) return;
    const bare = ip.split(':')[0];
    if (!$('inpLanIp').value) $('inpLanIp').value = bare;
    if (!$('inpPushIp').value) $('inpPushIp').value = bare;
    updateLanQr();
  }

  // ---- Init Environment ----
  async function loadEnv() {
    const data = await api('/api/env');
    if (!data.ok) {
      $('envBadge').textContent = 'Lỗi kết nối local server';
      return;
    }
    state.env = data;
    $('envBadge').textContent = `Node ${data.nodeVersion} • Sẵn sàng`;
    $('envBadge').className = 'badge green';

    $('statAdb').innerHTML = data.adbPath
      ? `<span class="log-ok">✓ Đã tìm thấy</span><br><small class="muted">${escapeHtml(data.adbPath)}</small>`
      : `<span class="log-warn">⚠️ Chưa thấy adb.exe</span><br><small class="muted">Đặt adb.exe vào setup-tool/adb/ hoặc cài Platform Tools</small>`;

    const sel = $('selApk');
    sel.innerHTML = '';
    if (data.apks && data.apks.length > 0) {
      data.apks.forEach((a) => {
        const opt = document.createElement('option');
        opt.value = a.path;
        opt.textContent = `${a.name} (${a.sizeMB} MB)`;
        sel.appendChild(opt);
      });
      $('statApk').innerHTML = `<span class="log-ok">✓ ${escapeHtml(data.apks[0].name)}</span> <small class="muted">(${data.apks[0].sizeMB} MB)</small>`;
    } else {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '(Chưa thấy file APK — đặt file .apk vào setup-tool/apk/)';
      sel.appendChild(opt);
      $('statApk').innerHTML = `<span class="log-warn">⚠️ Chưa tìm thấy APK</span>`;
    }

    const subnet = (data.subnets && data.subnets[0]) || '192.168.1';
    $('statSubnet').textContent = `${subnet}.x`;
    $('inpSharedWebUrl').value = data.defaultSharedWebUrl || 'https://tv-control-e1d8e.web.app';
    $('inpManagedUrl').value = data.defaultSharedWebUrl || 'https://tv-control-e1d8e.web.app';

    refreshAdbDevices();
  }

  // ---- Step 1: ADB & LAN Discovery ----
  function renderDiscovered(items) {
    const box = $('discoveredBox');
    if (!items || items.length === 0) {
      box.style.display = 'none';
      return;
    }
    box.style.display = 'flex';
    box.innerHTML = items
      .map((item) => {
        const badges = [];
        if (item.adbTarget) badges.push('<span class="badge live">ADB</span>');
        if (item.webOpen) badges.push('<span class="badge green">TV Guard :8787</span>');
        if (item.installed) badges.push('<span class="badge green">Đã cài</span>');
        if (item.tailscaleIp) badges.push(`<span class="badge purple">TS: ${escapeHtml(item.tailscaleIp)}</span>`);
        return `<button type="button" class="dev-chip" data-target="${escapeHtml(item.selectTarget)}" data-lan="${escapeHtml(item.lanIp || '')}" data-ts="${escapeHtml(item.tailscaleIp || '')}">
          <span>${item.isUsb ? '🔌' : '📶'} <b>${escapeHtml(item.label)}</b></span>
          ${badges.join('')}
        </button>`;
      })
      .join('');

    box.querySelectorAll('.dev-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-target');
        const lan = btn.getAttribute('data-lan');
        const ts = btn.getAttribute('data-ts');
        $('inpTarget').value = target;
        if (lan) {
          $('inpLanIp').value = lan;
          $('inpPushIp').value = lan;
          updateLanQr();
        }
        if (ts) {
          $('inpTailscaleIp').value = ts;
          updateTailscaleQr();
        }
        toast(`Đã chọn thiết bị: ${target}`);
      });
    });
  }

  async function refreshAdbDevices() {
    const data = await api('/api/adb/devices');
    if (!data.ok) return;
    const mapped = (data.devices || []).map((d) => ({
      label: `${d.model} (${d.serial})`,
      selectTarget: d.serial,
      adbTarget: d.serial,
      isUsb: !d.isWifi,
      installed: d.installed,
      lanIp: d.lanIp,
      tailscaleIp: d.tailscaleIp
    }));
    if (mapped.length > 0) {
      renderDiscovered(mapped);
      if (!$('inpTarget').value) $('inpTarget').value = mapped[0].selectTarget;
      if (mapped[0].lanIp) syncIpAcrossInputs(mapped[0].lanIp);
    }
  }

  $('btnRefreshAdb').addEventListener('click', async () => {
    toast('Đang quét thiết bị ADB USB / Wi-Fi...');
    await refreshAdbDevices();
    toast('Đã cập nhật danh sách ADB!');
  });

  $('btnScanLan').addEventListener('click', async () => {
    const btn = $('btnScanLan');
    btn.disabled = true;
    btn.textContent = '⏳ Đang quét LAN (~2s)...';
    try {
      const data = await api('/api/lan/scan', { method: 'POST', body: {} });
      if (data.ok) {
        const items = (data.hosts || []).map((h) => ({
          label: h.ip,
          selectTarget: h.adbTarget || h.ip,
          adbTarget: h.adbTarget,
          webOpen: h.webOpen,
          isUsb: false,
          lanIp: h.ip
        }));
        renderDiscovered(items);
        toast(items.length > 0 ? `Tìm thấy ${items.length} thiết bị trong mạng ${data.prefix}.x!` : `Không thấy thiết bị mở cổng 5555/8787 trong ${data.prefix}.x.`);
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '📡 Quét mạng LAN';
    }
  });

  $('deviceTypeSeg').querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('deviceTypeSeg').querySelectorAll('button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.deviceType = btn.getAttribute('data-type');
    });
  });

  $('btnInstallAdb').addEventListener('click', async () => {
    const target = $('inpTarget').value.trim();
    const apkPath = $('selApk').value;
    if (!target) return toast('Hãy nhập IP thiết bị (vd: 192.168.1.8) hoặc chọn từ danh sách!');
    const btn = $('btnInstallAdb');
    btn.disabled = true;
    btn.textContent = '⏳ Đang cài APK & cấp quyền...';
    renderLogs('installLogs', [{ step: 'Khởi chạy', status: 'info', msg: `Đang kết nối tới ${target}...` }]);
    try {
      const res = await api('/api/adb/install', {
        method: 'POST',
        body: { target, apkPath, deviceType: state.deviceType }
      });
      renderLogs('installLogs', res.logs || [{ step: 'Lỗi', status: 'error', msg: res.error || 'Thất bại' }]);
      if (res.ok) {
        toast('✅ Đã cài TV Guard & cấp đủ toàn bộ quyền thành công!');
        if (res.lanIp) {
          $('inpLanIp').value = res.lanIp;
          $('inpPushIp').value = res.lanIp;
          updateLanQr();
        }
        if (res.tailscaleIp) {
          $('inpTailscaleIp').value = res.tailscaleIp;
          updateTailscaleQr();
        }
      } else {
        toast('❌ ' + (res.error || 'Cài đặt chưa thành công'));
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 Cài APK & Cấp Toàn Bộ Quyền (1-Click)';
    }
  });

  // ---- Step 2: Mode Switching ----
  $('modeCards').querySelectorAll('.mode-card').forEach((card) => {
    card.addEventListener('click', () => {
      const mode = card.getAttribute('data-mode');
      state.activeMode = mode;
      $('modeCards').querySelectorAll('.mode-card').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      ['lan', 'byoc', 'tailscale', 'managed'].forEach((m) => {
        $(`panel-${m}`).style.display = m === mode ? 'block' : 'none';
      });
      if (mode === 'lan') updateLanQr();
      if (mode === 'tailscale') updateTailscaleQr();
      if (mode === 'managed') updateManagedQr();
    });
  });

  // ---- Mode 1: LAN ----
  function updateLanQr() {
    const ip = $('inpLanIp').value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!ip) {
      $('lanUrlBox').textContent = 'Chưa có IP thiết bị — hãy nhập IP hoặc chạy Bước 1.';
      renderQr('qrLan', '');
      return;
    }
    const url = ip.includes(':') ? `http://${ip}` : `http://${ip}:8787`;
    $('lanUrlBox').textContent = url;
    renderQr('qrLan', url);
  }
  $('btnGenLanQr').addEventListener('click', updateLanQr);
  $('btnOpenLan').addEventListener('click', () => {
    const url = $('lanUrlBox').textContent;
    if (url.startsWith('http')) api('/api/util/open-url', { method: 'POST', body: { url } });
  });

  // ---- Mode 2: BYOC Firebase ----
  function extractFirebaseSnippet(raw) {
    const pick = (k) => {
      const m = raw.match(new RegExp(`${k}\\s*[:=]\\s*["']([^"']+)["']`, 'i'));
      return m ? m[1].trim() : '';
    };
    const apiKey = pick('apiKey');
    const projectId = pick('projectId');
    const databaseURL = pick('databaseURL') || pick('databaseUrl');
    const appId = pick('appId');
    if (apiKey) $('fbApiKey').value = apiKey;
    if (projectId) $('fbProjectId').value = projectId;
    if (databaseURL) $('fbDatabaseUrl').value = databaseURL;
    if (appId) $('fbAppId').value = appId;
  }

  $('txtFbSnippet').addEventListener('input', (e) => {
    extractFirebaseSnippet(e.target.value);
  });

  $('btnFbStatus').addEventListener('click', async () => {
    const btn = $('btnFbStatus');
    btn.disabled = true;
    btn.textContent = '⏳ Đang kiểm tra...';
    try {
      const res = await api('/api/firebase/status');
      if (res.loggedIn) {
        $('fbAccountLine').innerHTML = `<span class="log-ok">✓ Đã đăng nhập Firebase: <b>${escapeHtml(res.emails.join(', '))}</b></span> (${res.projects.length} project)`;
        const sel = $('selFbProject');
        sel.innerHTML = '<option value="">-- Tạo project mới bên cạnh --</option>';
        (res.projects || []).forEach((p) => {
          const opt = document.createElement('option');
          opt.value = p.projectId;
          opt.textContent = `${p.displayName} (${p.projectId})`;
          sel.appendChild(opt);
        });
      } else {
        $('fbAccountLine').innerHTML = `<span class="log-warn">⚠️ Chưa đăng nhập Firebase CLI. Bấm "🔑 Đăng nhập Google (Firebase)" để đăng nhập qua trình duyệt chính chủ.</span>`;
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '🔄 Kiểm tra tài khoản';
    }
  });

  $('btnFbLogin').addEventListener('click', async () => {
    const res = await api('/api/firebase/login', { method: 'POST', body: {} });
    toast(res.message || res.error || 'Đã mở cửa sổ đăng nhập');
  });

  $('btnFbAutoSetup').addEventListener('click', async () => {
    const existingId = $('selFbProject').value.trim();
    const newId = $('inpNewFbProject').value.trim();
    const createNew = !existingId;
    const projectId = existingId || newId;

    const btn = $('btnFbAutoSetup');
    btn.disabled = true;
    btn.textContent = '⏳ Đang dựng Firebase (~15–30s)...';
    renderLogs('fbLogs', [{ step: 'Firebase CLI', status: 'info', msg: 'Đang cấu hình Project, Web App, RTDB Singapore và Security Rules...' }]);
    try {
      const res = await api('/api/firebase/auto-setup', {
        method: 'POST',
        body: { projectId, createNew }
      });
      renderLogs('fbLogs', res.logs || [{ step: 'Lỗi', status: 'error', msg: res.error || 'Thất bại' }]);
      if (res.ok && res.firebaseConfig) {
        $('fbApiKey').value = res.firebaseConfig.apiKey || '';
        $('fbProjectId').value = res.firebaseConfig.projectId || '';
        $('fbDatabaseUrl').value = res.firebaseConfig.databaseURL || '';
        $('fbAppId').value = res.firebaseConfig.appId || '';
        const linkBox = $('fbConsoleLinks');
        linkBox.style.display = 'flex';
        linkBox.innerHTML = `
          <span class="hint">Bước cuối trên Firebase Console (1 cú click): bật <b>Email/Password</b> &amp; <b>Anonymous</b> tại:</span>
          <button type="button" class="sm amber" id="btnOpenFbAuth">🔐 Mở trang bật Auth</button>
          <button type="button" class="sm ghost" id="btnOpenFbDb">🗄️ Xem RTDB</button>
        `;
        $('btnOpenFbAuth').addEventListener('click', () => api('/api/util/open-url', { method: 'POST', body: { url: res.authConsoleUrl } }));
        $('btnOpenFbDb').addEventListener('click', () => api('/api/util/open-url', { method: 'POST', body: { url: res.rtdbConsoleUrl } }));
        toast('✅ Đã tự động lấy firebaseConfig & đẩy Security Rules!');
      } else {
        toast('❌ ' + (res.error || 'Chưa dựng được Firebase tự động'));
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '⚡ Tự động dựng RTDB + Rules + Lấy Config';
    }
  });

  function getFormFirebaseConfig() {
    const projectId = $('fbProjectId').value.trim();
    return {
      apiKey: $('fbApiKey').value.trim(),
      authDomain: projectId ? `${projectId}.firebaseapp.com` : '',
      databaseURL: $('fbDatabaseUrl').value.trim(),
      projectId,
      appId: $('fbAppId').value.trim()
    };
  }

  $('btnPushCloud').addEventListener('click', async () => {
    const ip = $('inpPushIp').value.trim();
    const pin = $('inpMasterPin').value.trim();
    const dpad = $('inpMasterDpad').value.trim();
    const firebaseConfig = getFormFirebaseConfig();
    if (!ip) return toast('Nhập IP LAN của TV/Tablet trước!');
    if (!firebaseConfig.apiKey || !firebaseConfig.databaseURL) return toast('Hãy điền đủ firebaseConfig (hoặc chạy Bước 2A)!');

    const btn = $('btnPushCloud');
    btn.disabled = true;
    btn.textContent = '⏳ Đang bơm xuống TV/Tablet...';
    $('pushStatus').textContent = 'Đang gửi cấu hình xuống thiết bị và chờ kết nối Cloud 4G...';
    try {
      const res = await api('/api/device/push-cloud', {
        method: 'POST',
        body: { ip, pin, dpad, firebaseConfig }
      });
      if (res.ok) {
        if (res.pairingCode) $('inpPairCode').value = res.pairingCode;
        $('pushStatus').innerHTML = `<span class="log-ok">✅ Đã nạp Cloud 4G xuống ${escapeHtml(res.baseUrl)}! ${res.pairingCode ? `Mã ghép nối: <b>${escapeHtml(res.pairingCode)}</b>` : 'Kiểm tra mã ghép nối trên màn hình TV/Tablet.'}</span>`;
        generateByocMagicQr();
        toast('✅ Đã bơm cấu hình Cloud 4G thành công!');
      } else {
        $('pushStatus').innerHTML = `<span class="log-error">❌ ${escapeHtml(res.error)}</span>`;
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '📡 Bơm Config xuống TV/Tablet';
    }
  });

  function generateByocMagicQr() {
    const base = $('inpSharedWebUrl').value.trim().replace(/\/+$/, '');
    const cfg = getFormFirebaseConfig();
    if (!base) return toast('Nhập URL trang Web PWA dùng chung!');
    if (!cfg.apiKey || !cfg.projectId || !cfg.databaseURL || !cfg.appId) {
      return toast('Cần đủ 4 trường apiKey, projectId, databaseURL, appId để tạo QR 1-Click!');
    }
    const pair = $('inpPairCode').value.trim().toUpperCase();
    const hashParams = new URLSearchParams();
    hashParams.set('cfg', encodeBase64UrlJson(cfg));
    if (pair) hashParams.set('pair', pair);
    const magicUrl = `${base}/#${hashParams.toString()}`;
    $('byocUrlBox').style.display = 'block';
    $('byocUrlBox').textContent = magicUrl;
    renderQr('qrByoc', magicUrl);
    toast('✨ Đã tạo Mã QR 1-Click BYOC! Quét trên điện thoại là tự nạp Cloud riêng.');
  }

  $('btnGenByocQr').addEventListener('click', generateByocMagicQr);

  // ---- Mode 3: Tailscale ----
  function updateTailscaleQr() {
    const ip = $('inpTailscaleIp').value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!ip) {
      $('tailscaleStatus').textContent = 'Chưa có IP Tailscale — hãy bấm kiểm tra hoặc nhập tay IP 100.x.y.z từ app Tailscale.';
      renderQr('qrTailscale', '');
      return;
    }
    const url = ip.includes(':') ? `http://${ip}` : `http://${ip}:8787`;
    $('tailscaleStatus').textContent = url;
    renderQr('qrTailscale', url);
  }

  $('btnGenTailscaleQr').addEventListener('click', updateTailscaleQr);
  $('btnOpenTailscaleWeb').addEventListener('click', () => {
    api('/api/util/open-url', { method: 'POST', body: { url: 'https://tailscale.com/download' } });
  });

  $('btnCheckTailscale').addEventListener('click', async () => {
    const target = $('inpTarget').value.trim() || $('inpLanIp').value.trim();
    if (!target) return toast('Hãy chọn hoặc nhập IP thiết bị ở Bước 1 trước!');
    const res = await api('/api/adb/tailscale-check', { method: 'POST', body: { target } });
    if (!res.ok) return toast('❌ ' + (res.error || 'Không kiểm tra được Tailscale'));
    if (res.tailscaleIp) {
      $('inpTailscaleIp').value = res.tailscaleIp;
      updateTailscaleQr();
      toast(`✅ Đã thấy Tailscale IP: ${res.tailscaleIp}`);
    } else if (res.tailscaleInstalled) {
      $('tailscaleStatus').textContent = '✓ Tailscale đã cài trên thiết bị nhưng chưa bấm Connect (chưa có IP 100.x). Hãy mở app Tailscale trên TV/Tablet và bật VPN.';
    } else {
      $('tailscaleStatus').textContent = '⚠️ Thiết bị chưa cài Tailscale. Hãy cài Tailscale từ Play Store / tailscale.com rồi bấm Kiểm tra lại.';
    }
  });

  // ---- Mode 4: Managed Cloud ----
  function updateManagedQr() {
    const base = $('inpManagedUrl').value.trim().replace(/\/+$/, '');
    const pair = $('inpManagedPair').value.trim().toUpperCase();
    if (!base) {
      renderQr('qrManaged', '');
      return;
    }
    const url = pair ? `${base}/?pair=${encodeURIComponent(pair)}` : base;
    $('managedUrlBox').textContent = url;
    renderQr('qrManaged', url);
  }
  $('btnGenManagedQr').addEventListener('click', updateManagedQr);
  $('btnOpenManaged').addEventListener('click', () => {
    const url = $('managedUrlBox').textContent;
    if (url.startsWith('http')) api('/api/util/open-url', { method: 'POST', body: { url } });
  });

  // ---- Coffee Modal ----
  function renderCoffeeModal() {
    const c = (state.env && state.env.coffee) || {};
    const body = $('coffeeBody');
    const hasQr = Boolean(c.bankId && c.accountNo);

    let html = `<p class="muted" style="margin-bottom:12px">Nếu TV Guard &amp; Tool 1-Click giúp gia đình bạn quản lý TV/Tablet nhẹ nhàng hơn, một ly cà phê là động lực để tác giả tiếp tục duy trì &amp; cập nhật cho các dòng thiết bị mới!</p>`;

    if (hasQr) {
      const qrParams = new URLSearchParams();
      if (state.coffeeAmount > 0) qrParams.set('amount', String(state.coffeeAmount));
      if (c.transferNote) qrParams.set('addInfo', c.transferNote);
      if (c.accountName) qrParams.set('accountName', c.accountName);
      const qrImg = `https://img.vietqr.io/image/${encodeURIComponent(c.bankId)}-${encodeURIComponent(c.accountNo)}-compact2.png?${qrParams.toString()}`;

      html += `
        <div class="row" style="margin-bottom:8px">
          ${[[25000, '☕ 1 ly (25k)'], [50000, '☕☕ 2 ly (50k)'], [0, '🍰 Tùy tâm']].map(([amt, lbl]) =>
            `<button type="button" class="sm ${state.coffeeAmount === amt ? 'amber' : 'ghost'}" data-camt="${amt}">${lbl}</button>`
          ).join('')}
        </div>
        <div class="coffee-qr-grid">
          <div class="coffee-qr-img"><img src="${qrImg}" alt="VietQR" /></div>
          <div class="coffee-info">
            <div><span class="muted">Ngân hàng:</span> <b>${escapeHtml(c.bankLabel || c.bankId)}</b></div>
            <div><span class="muted">Số tài khoản:</span> <b style="color:var(--cyan)">${escapeHtml(c.accountNo)}</b></div>
            ${c.accountName ? `<div><span class="muted">Chủ TK:</span> <b>${escapeHtml(c.accountName)}</b></div>` : ''}
            <div><span class="muted">Nội dung:</span> <code>${escapeHtml(c.transferNote || 'CAFE TVGUARD')}</code></div>
            <button type="button" class="sm cyan" id="btnCopyStk">📋 Sao chép STK</button>
          </div>
        </div>`;
    } else {
      html += `
        <div class="sub-box">
          <b style="color:#fcd34d">🛠️ Tự động hiện VietQR của bạn (0% phí)</b>
          <p class="muted" style="margin-top:4px">Chỉ cần điền thông tin tài khoản vào <code>parent-web/.env</code> là cả Parent Web lẫn Setup Tool đều tự động hiện mã VietQR:</p>
          <pre class="coffee-code">VITE_COFFEE_BANK_ID=MB
VITE_COFFEE_ACCOUNT_NO=0123456789
VITE_COFFEE_ACCOUNT_NAME=TEN CUA BAN
VITE_COFFEE_NOTE=CAFE TVGUARD</pre>
        </div>`;
    }

    if (c.kofiUrl || c.paypalUrl || c.githubSponsorsUrl || c.supportHubUrl) {
      html += `<div class="row" style="margin-top:12px">
        ${c.kofiUrl ? `<button type="button" class="sm cyan" id="btnKofi">💙 Ko-fi (0% phí)</button>` : ''}
        ${c.paypalUrl ? `<button type="button" class="sm cyan" id="btnPaypal">💳 PayPal.me</button>` : ''}
        ${c.githubSponsorsUrl ? `<button type="button" class="sm amber" id="btnGhSp">❤️ GitHub Sponsors</button>` : ''}
        ${c.supportHubUrl ? `<button type="button" class="sm amber" id="btnSupportHub">🌐 Mở Support Hub</button>` : ''}
      </div>`;
    }

    body.innerHTML = html;
    body.querySelectorAll('[data-camt]').forEach((b) => {
      b.addEventListener('click', () => {
        state.coffeeAmount = Number(b.getAttribute('data-camt'));
        renderCoffeeModal();
      });
    });
    if ($('btnCopyStk')) {
      $('btnCopyStk').addEventListener('click', () => {
        navigator.clipboard?.writeText(c.accountNo);
        toast('Đã sao chép số tài khoản!');
      });
    }
    if ($('btnKofi')) $('btnKofi').addEventListener('click', () => api('/api/util/open-url', { method: 'POST', body: { url: c.kofiUrl } }));
    if ($('btnPaypal')) $('btnPaypal').addEventListener('click', () => api('/api/util/open-url', { method: 'POST', body: { url: c.paypalUrl } }));
    if ($('btnGhSp')) $('btnGhSp').addEventListener('click', () => api('/api/util/open-url', { method: 'POST', body: { url: c.githubSponsorsUrl } }));
    if ($('btnSupportHub')) $('btnSupportHub').addEventListener('click', () => api('/api/util/open-url', { method: 'POST', body: { url: c.supportHubUrl } }));
  }

  function openCoffee() {
    renderCoffeeModal();
    $('coffeeModal').style.display = 'flex';
  }
  $('btnOpenCoffee').addEventListener('click', openCoffee);
  $('btnBannerCoffee').addEventListener('click', openCoffee);
  $('btnCloseCoffee').addEventListener('click', () => { $('coffeeModal').style.display = 'none'; });
  $('coffeeModal').addEventListener('click', (e) => {
    if (e.target === $('coffeeModal')) $('coffeeModal').style.display = 'none';
  });

  loadEnv();
})();
