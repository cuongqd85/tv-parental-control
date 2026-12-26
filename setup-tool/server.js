const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const { execFile, spawn } = require('child_process');

const PORT = Number(process.env.TVGUARD_SETUP_PORT || 4747);
const HOST = '127.0.0.1';
const SETUP_DIR = __dirname;
const PROJECT_ROOT = path.resolve(SETUP_DIR, '..');
const PUBLIC_DIR = path.join(SETUP_DIR, 'public');
const PKG_NAME = 'com.tvguard.parental';
const ACC_SERVICE = `${PKG_NAME}/${PKG_NAME}.service.AppMonitorAccessibilityService`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function runExec(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      {
        timeout: opts.timeout || 30000,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
        cwd: opts.cwd || PROJECT_ROOT,
        shell: !!opts.shell
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          code: err && typeof err.code === 'number' ? err.code : err ? 1 : 0,
          stdout: String(stdout || ''),
          stderr: String(stderr || ''),
          error: err ? err.message : ''
        });
      }
    );
  });
}

function findAdbPath() {
  const candidates = [
    path.join(SETUP_DIR, 'adb', 'adb.exe'),
    path.join(PROJECT_ROOT, 'adb', 'adb.exe'),
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', 'adb.exe') : '',
    'C:\\platform-tools\\adb.exe'
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }

  // Fallback to PATH lookup
  const pathDirs = (process.env.PATH || '').split(path.delimiter);
  for (const dir of pathDirs) {
    const full = path.join(dir, process.platform === 'win32' ? 'adb.exe' : 'adb');
    if (fs.existsSync(full)) return full;
  }
  return '';
}

function findApkCandidates() {
  const list = [];
  const searchDirs = [
    path.join(SETUP_DIR, 'apk'),
    path.join(PROJECT_ROOT, 'tv-agent', 'app', 'build', 'outputs', 'apk', 'release'),
    path.join(PROJECT_ROOT, 'tv-agent', 'app', 'build', 'outputs', 'apk', 'debug'),
    path.join(PROJECT_ROOT, 'releases')
  ];
  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (f.toLowerCase().endsWith('.apk')) {
        const full = path.join(dir, f);
        try {
          const stat = fs.statSync(full);
          list.push({
            name: f,
            path: full,
            sizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
            mtimeMs: stat.mtimeMs
          });
        } catch {
          // ignore
        }
      }
    }
  }
  list.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return list;
}

function readCoffeeEnv() {
  const result = {
    authorName: 'MrC',
    supportHubUrl: 'https://cuongqd85.github.io/support-hub?ref=control-children&theme=dark',
    bankId: 'VCB',
    bankLabel: 'Vietcombank (VCB)',
    accountNo: '1020003906',
    accountName: 'NGUYEN HOANG CUONG',
    transferNote: 'UNGHO control-children',
    kofiUrl: 'https://ko-fi.com/mrcqd85',
    paypalUrl: 'https://paypal.me/mrcqd85',
    githubSponsorsUrl: 'https://github.com/sponsors/cuongqd85',
    bmcUrl: ''
  };
  const envFile = path.join(PROJECT_ROOT, 'parent-web', '.env');
  if (!fs.existsSync(envFile)) return result;
  try {
    const lines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/);
    const map = {};
    for (const line of lines) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) map[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
    }
    if (map.VITE_COFFEE_AUTHOR) result.authorName = map.VITE_COFFEE_AUTHOR;
    if (map.VITE_COFFEE_BANK_ID) result.bankId = map.VITE_COFFEE_BANK_ID;
    if (map.VITE_COFFEE_BANK_LABEL) result.bankLabel = map.VITE_COFFEE_BANK_LABEL;
    if (map.VITE_COFFEE_ACCOUNT_NO) result.accountNo = map.VITE_COFFEE_ACCOUNT_NO;
    if (map.VITE_COFFEE_ACCOUNT_NAME) result.accountName = map.VITE_COFFEE_ACCOUNT_NAME;
    if (map.VITE_COFFEE_NOTE) result.transferNote = map.VITE_COFFEE_NOTE;
    if (map.VITE_COFFEE_KOFI_URL) result.kofiUrl = map.VITE_COFFEE_KOFI_URL;
    if (map.VITE_COFFEE_BMC_URL) result.bmcUrl = map.VITE_COFFEE_BMC_URL;
  } catch {
    // ignore
  }
  return result;
}

function getLocalSubnets() {
  const nets = os.networkInterfaces();
  const prefixes = new Set();
  for (const entries of Object.values(nets)) {
    for (const e of entries || []) {
      if (e.family === 'IPv4' && !e.internal && !e.address.startsWith('169.254.')) {
        const parts = e.address.split('.');
        if (parts.length === 4) prefixes.add(`${parts[0]}.${parts[1]}.${parts[2]}`);
      }
    }
  }
  return Array.from(prefixes);
}

function checkTcpPort(ip, port, timeoutMs = 350) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (open) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, ip);
  });
}

async function scanSubnet(prefix) {
  const ips = [];
  for (let i = 1; i <= 254; i++) ips.push(`${prefix}.${i}`);
  const found = [];
  const concurrency = 42;
  let idx = 0;

  async function worker() {
    while (idx < ips.length) {
      const ip = ips[idx++];
      const [adbOpen, webOpen] = await Promise.all([
        checkTcpPort(ip, 5555, 320),
        checkTcpPort(ip, 8787, 320)
      ]);
      if (adbOpen || webOpen) {
        found.push({
          ip,
          adbOpen,
          webOpen,
          adbTarget: adbOpen ? `${ip}:5555` : '',
          lanUrl: webOpen ? `http://${ip}:8787` : ''
        });
      }
    }
  }

  const workers = [];
  for (let w = 0; w < concurrency; w++) workers.push(worker());
  await Promise.all(workers);
  found.sort((a, b) => Number(a.ip.split('.')[3]) - Number(b.ip.split('.')[3]));
  return found;
}

async function getDeviceIpInfo(adbPath, target) {
  const out = await runExec(adbPath, [
    '-s',
    target,
    'shell',
    'ip -4 addr show 2>/dev/null || ifconfig 2>/dev/null'
  ]);
  const text = out.stdout || '';
  let lanIp = '';
  let tailscaleIp = '';

  const tailMatch = text.match(/tailscale0[\s\S]{0,220}?inet\s+(100\.\d+\.\d+\.\d+)/);
  if (tailMatch) tailscaleIp = tailMatch[1];

  const wlanMatch = text.match(/(?:wlan0|eth0)[\s\S]{0,240}?inet\s+(\d+\.\d+\.\d+\.\d+)/);
  if (wlanMatch && !wlanMatch[1].startsWith('127.')) lanIp = wlanMatch[1];

  if (!lanIp) {
    const anyIp = text.match(/inet\s+(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)/);
    if (anyIp) lanIp = anyIp[1];
  }
  if (!lanIp && /^\d+\.\d+\.\d+\.\d+(?::\d+)?$/.test(target)) {
    lanIp = target.split(':')[0];
  }
  return { lanIp, tailscaleIp };
}

async function listAdbDevices(adbPath) {
  if (!adbPath) return [];
  const res = await runExec(adbPath, ['devices', '-l'], { timeout: 10000 });
  if (!res.ok) return [];
  const lines = res.stdout.split(/\r?\n/).slice(1);
  const devices = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    const serial = parts[0];
    const state = parts[1] || 'unknown';
    const modelMatch = trimmed.match(/model:([^\s]+)/);
    const model = modelMatch ? modelMatch[1].replace(/_/g, ' ') : serial;
    const dev = {
      serial,
      state,
      model,
      isWifi: serial.includes(':'),
      installed: false,
      lanIp: '',
      tailscaleIp: ''
    };
    if (state === 'device') {
      const [pkgCheck, ipInfo] = await Promise.all([
        runExec(adbPath, ['-s', serial, 'shell', `pm path ${PKG_NAME}`], { timeout: 6000 }),
        getDeviceIpInfo(adbPath, serial)
      ]);
      dev.installed = pkgCheck.ok && pkgCheck.stdout.includes('package:');
      dev.lanIp = ipInfo.lanIp;
      dev.tailscaleIp = ipInfo.tailscaleIp;
    }
    devices.push(dev);
  }
  return devices;
}

async function handleAdbInstall(body) {
  const adbPath = findAdbPath();
  if (!adbPath) {
    return { ok: false, error: 'Không tìm thấy adb.exe trên máy. Hãy cài Android Platform Tools hoặc đặt adb.exe vào thư mục setup-tool/adb/.' };
  }

  const deviceType = body.deviceType === 'tablet' ? 'tablet' : 'tv';
  let target = String(body.target || '').trim();
  if (!target) {
    return { ok: false, error: 'Vui lòng nhập IP thiết bị (ví dụ 192.168.1.8) hoặc chọn thiết bị USB.' };
  }
  // If user entered bare IPv4, append :5555
  if (/^\d+\.\d+\.\d+\.\d+$/.test(target)) {
    target = `${target}:5555`;
  }

  let apkPath = String(body.apkPath || '').trim();
  if (!apkPath) {
    const cands = findApkCandidates();
    if (cands.length > 0) apkPath = cands[0].path;
  }
  if (!apkPath || !fs.existsSync(apkPath)) {
    return { ok: false, error: `Không tìm thấy file APK tại: ${apkPath || '(trống)'}. Hãy build APK hoặc đặt file .apk vào thư mục setup-tool/apk/.` };
  }

  const logs = [];
  const log = (step, status, msg) => logs.push({ step, status, msg, time: new Date().toLocaleTimeString('vi-VN') });

  // 1. Connect if Wi-Fi target
  if (target.includes(':')) {
    log('Kết nối ADB Wi-Fi', 'info', `Đang kết nối tới ${target}...`);
    const conn = await runExec(adbPath, ['connect', target], { timeout: 12000 });
    const outText = (conn.stdout + ' ' + conn.stderr).trim();
    if (!conn.ok || /unable to connect|cannot connect|failed/i.test(outText)) {
      log('Kết nối ADB Wi-Fi', 'error', outText || 'Không thể kết nối ADB. Hãy bật USB Debugging / Gỡ lỗi mạng trên TV/Tablet.');
      return { ok: false, logs, error: 'Không kết nối được ADB Wi-Fi.' };
    }
    log('Kết nối ADB Wi-Fi', 'ok', outText || `Đã kết nối ${target}`);
  }

  const stateRes = await runExec(adbPath, ['-s', target, 'get-state'], { timeout: 8000 });
  if (!stateRes.stdout.includes('device')) {
    log('Kiểm tra trạng thái', 'error', `Thiết bị chưa sẵn sàng (${(stateRes.stdout || stateRes.stderr).trim()}). Nếu TV/Tablet hiện bảng "Cho phép gỡ lỗi USB?", hãy bấm Cho phép.`);
    return { ok: false, logs, error: 'Thiết bị chưa được ủy quyền ADB (unauthorized / offline).' };
  }

  // 2. Install APK
  log('Cài đặt APK', 'info', `Đang cài ${path.basename(apkPath)} (tự cấp quyền cơ bản -g)...`);
  const inst = await runExec(adbPath, ['-s', target, 'install', '-r', '-g', apkPath], { timeout: 90000 });
  if (!inst.ok || !/Success/i.test(inst.stdout + inst.stderr)) {
    log('Cài đặt APK', 'error', (inst.stderr || inst.stdout || inst.error).trim());
    return { ok: false, logs, error: 'Cài đặt APK thất bại.' };
  }
  log('Cài đặt APK', 'ok', 'Đã cài TV Guard APK thành công!');

  // 3. Grant Usage Stats, Overlay, Battery Whitelist, Auto-start
  log('Cấp quyền hệ thống', 'info', 'Cấp Usage Stats, Overlay, miễn tối ưu pin & tự khởi động...');
  await runExec(adbPath, ['-s', target, 'shell', `appops set ${PKG_NAME} GET_USAGE_STATS allow`]);
  await runExec(adbPath, ['-s', target, 'shell', `appops set ${PKG_NAME} SYSTEM_ALERT_WINDOW allow`]);
  await runExec(adbPath, ['-s', target, 'shell', `dumpsys deviceidle whitelist +${PKG_NAME}`]);
  await runExec(adbPath, ['-s', target, 'shell', `appops set ${PKG_NAME} APP_AUTO_START allow 2>/dev/null; appops set ${PKG_NAME} AUTO_START allow 2>/dev/null; true`]);
  // Best-effort notification listener if declared in APK
  await runExec(adbPath, ['-s', target, 'shell', `cmd notification allow_listener ${PKG_NAME}/${PKG_NAME}.service.MediaNotificationListenerService 2>/dev/null; true`]);
  log('Cấp quyền hệ thống', 'ok', 'Đã cấp Usage Stats, Overlay & Doze Whitelist.');

  // 4. Enable AccessibilityService safely
  log('Bật Accessibility', 'info', 'Đang kích hoạt dịch vụ giám sát ứng dụng (giữ nguyên dịch vụ cũ)...');
  const existingRes = await runExec(adbPath, ['-s', target, 'shell', 'settings get secure enabled_accessibility_services']);
  const existing = (existingRes.stdout || '').trim();
  let newVal = ACC_SERVICE;
  if (existing && existing !== 'null') {
    const parts = existing.split(':').filter(Boolean);
    if (!parts.includes(ACC_SERVICE)) parts.push(ACC_SERVICE);
    newVal = parts.join(':');
  }
  await runExec(adbPath, ['-s', target, 'shell', `settings put secure enabled_accessibility_services '${newVal}'`]);
  await runExec(adbPath, ['-s', target, 'shell', 'settings put secure accessibility_enabled 1']);
  log('Bật Accessibility', 'ok', 'Đã bật AccessibilityService thành công.');

  // 5. Launch app & inspect network
  log('Khởi động TV Guard', 'info', `Đang khởi chạy ứng dụng trên ${deviceType === 'tablet' ? 'Tablet' : 'Android TV'}...`);
  const category = deviceType === 'tablet' ? 'android.intent.category.LAUNCHER' : 'android.intent.category.LEANBACK_LAUNCHER';
  await runExec(adbPath, ['-s', target, 'shell', `monkey -p ${PKG_NAME} -c ${category} 1`]);
  // Fallback generic activity launch if leanback launcher wasn't used
  await runExec(adbPath, ['-s', target, 'shell', `am start -n ${PKG_NAME}/${PKG_NAME}.ui.MainActivity 2>/dev/null; true`]);
  await new Promise((r) => setTimeout(r, 2000));

  const pidRes = await runExec(adbPath, ['-s', target, 'shell', `pidof ${PKG_NAME}`]);
  const ipInfo = await getDeviceIpInfo(adbPath, target);
  const lanUrl = ipInfo.lanIp ? `http://${ipInfo.lanIp}:8787` : '';
  const tailscaleUrl = ipInfo.tailscaleIp ? `http://${ipInfo.tailscaleIp}:8787` : '';
  const webAlive = ipInfo.lanIp ? await checkTcpPort(ipInfo.lanIp, 8787, 1200) : false;

  log(
    'Hoàn tất cài đặt',
    'ok',
    `PID: ${(pidRes.stdout || '').trim() || 'đang khởi tạo'} • LAN: ${lanUrl || 'chưa rõ'}${webAlive ? ' (Web LAN 8787 đang chạy ✓)' : ''}`
  );

  return {
    ok: true,
    logs,
    target,
    deviceType,
    lanIp: ipInfo.lanIp,
    lanUrl,
    tailscaleIp: ipInfo.tailscaleIp,
    tailscaleUrl,
    webAlive
  };
}

async function handlePushCloudToDevice(body) {
  const ip = String(body.ip || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!ip) return { ok: false, error: 'Thiếu địa chỉ IP LAN của TV/Tablet (ví dụ 192.168.1.8).' };
  const baseUrl = ip.includes(':') ? `http://${ip}` : `http://${ip}:8787`;
  const pin = String(body.pin || '').trim();
  const dpad = String(body.dpad || '').trim();
  const cfg = body.firebaseConfig || {};

  if (!cfg.apiKey || !cfg.projectId || !(cfg.databaseURL || cfg.databaseUrl) || !cfg.appId) {
    return { ok: false, error: 'Thiếu thông tin firebaseConfig (cần apiKey, projectId, databaseURL, appId).' };
  }

  try {
    // 1. Authenticate against LocalControlServer
    const authRes = await fetch(`${baseUrl}/api/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin, dpad }),
      signal: AbortSignal.timeout(6000)
    });
    const authJson = await authRes.json();
    if (!authRes.ok || !authJson.ok || !authJson.token) {
      return {
        ok: false,
        error: authJson.error || 'Sai mật khẩu Master (PIN hoặc D-pad) trên TV/Tablet.'
      };
    }

    // 2. Push cloud config
    const pushRes = await fetch(`${baseUrl}/api/cloud/config`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-auth-token': authJson.token
      },
      body: JSON.stringify({
        enabled: true,
        apiKey: String(cfg.apiKey).trim(),
        appId: String(cfg.appId).trim(),
        projectId: String(cfg.projectId).trim(),
        databaseUrl: String(cfg.databaseURL || cfg.databaseUrl).trim()
      }),
      signal: AbortSignal.timeout(8000)
    });
    const pushJson = await pushRes.json();
    if (!pushRes.ok || !pushJson.ok) {
      return { ok: false, error: pushJson.error || 'Không thể lưu cấu hình Cloud xuống thiết bị.' };
    }

    // 3. Wait 2.5s and read pairing code from /api/state
    await new Promise((r) => setTimeout(r, 2500));
    let pairingCode = '';
    let cloudStatus = pushJson.cloudStatus || '';
    try {
      const stateRes = await fetch(`${baseUrl}/api/state`, {
        headers: { 'x-auth-token': authJson.token },
        signal: AbortSignal.timeout(6000)
      });
      if (stateRes.ok) {
        const st = await stateRes.json();
        pairingCode = st.pairingCode || st.cloud?.pairingCode || '';
        cloudStatus = st.cloudStatus || st.cloud?.status || cloudStatus;
      }
    } catch {
      // ignore read-back error
    }

    return {
      ok: true,
      cloudStatus,
      pairingCode,
      baseUrl
    };
  } catch (err) {
    return {
      ok: false,
      error: `Không gọi được Web LAN tại ${baseUrl} (${err.message}). Hãy chắc chắn PC và TV/Tablet cùng Wi-Fi và TV Guard đang chạy.`
    };
  }
}

async function handleFirebaseStatus() {
  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const loginRes = await runExec(npxCmd, ['-y', 'firebase-tools', 'login:list'], { timeout: 25000, shell: true });
  const text = (loginRes.stdout + '\n' + loginRes.stderr).trim();
  const emails = Array.from(new Set(text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []));
  let projects = [];
  if (emails.length > 0) {
    const pRes = await runExec(npxCmd, ['-y', 'firebase-tools', 'projects:list', '--json'], { timeout: 30000, shell: true });
    try {
      const parsed = JSON.parse(pRes.stdout);
      const arr = Array.isArray(parsed.result) ? parsed.result : [];
      projects = arr.map((p) => ({
        projectId: p.projectId,
        displayName: p.displayName || p.projectId
      }));
    } catch {
      // ignore parse errors
    }
  }
  return {
    ok: true,
    loggedIn: emails.length > 0,
    emails,
    projects,
    raw: text
  };
}

function handleFirebaseLoginLaunch() {
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/c', 'start', 'TV Guard - Dang nhap Firebase', 'cmd', '/k', 'npx.cmd -y firebase-tools login --reauth'], {
      cwd: PROJECT_ROOT,
      detached: true,
      stdio: 'ignore'
    });
    child.unref();
    return { ok: true, message: 'Đã mở cửa sổ đăng nhập Google chính chủ của Firebase CLI. Sau khi đăng nhập xong trong trình duyệt, hãy bấm "🔄 Kiểm tra lại".' };
  }
  return { ok: false, error: 'Vui lòng chạy lệnh: npx firebase-tools login' };
}

async function handleFirebaseAutoSetup(body) {
  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const logs = [];
  const log = (step, status, msg) => logs.push({ step, status, msg });

  let projectId = String(body.projectId || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const createNew = !!body.createNew;
  const displayName = String(body.displayName || 'TV Guard Home').trim();

  if (!projectId) {
    const rnd = Math.random().toString(36).slice(2, 7);
    projectId = `tv-guard-${rnd}`;
  }

  if (createNew) {
    log('Tạo Firebase Project', 'info', `Đang tạo project mới "${projectId}"...`);
    const cr = await runExec(
      npxCmd,
      ['-y', 'firebase-tools', 'projects:create', projectId, '--display-name', displayName, '--non-interactive'],
      { timeout: 60000, shell: true }
    );
    if (!cr.ok && !/already exists/i.test(cr.stderr + cr.stdout)) {
      log('Tạo Firebase Project', 'error', (cr.stderr || cr.stdout).trim());
      return { ok: false, logs, error: 'Không tạo được project Firebase mới. Thử đổi ID project hoặc chọn project có sẵn.' };
    }
    log('Tạo Firebase Project', 'ok', `Project "${projectId}" đã sẵn sàng.`);
  } else {
    log('Chọn Firebase Project', 'ok', `Sử dụng project có sẵn: ${projectId}`);
  }

  // Ensure Web App exists and get sdkconfig
  log('Lấy Web Config', 'info', 'Đang kiểm tra / tạo Web App trong project...');
  let sdkJson = null;
  const listApps = await runExec(
    npxCmd,
    ['-y', 'firebase-tools', 'apps:list', 'WEB', '--project', projectId, '--json'],
    { timeout: 30000, shell: true }
  );
  let webAppId = '';
  try {
    const parsed = JSON.parse(listApps.stdout);
    if (Array.isArray(parsed.result) && parsed.result.length > 0) {
      webAppId = parsed.result[0].appId;
    }
  } catch {
    // ignore
  }

  if (!webAppId) {
    const mkApp = await runExec(
      npxCmd,
      ['-y', 'firebase-tools', 'apps:create', 'WEB', 'TV Guard Web', '--project', projectId, '--json'],
      { timeout: 45000, shell: true }
    );
    try {
      const parsed = JSON.parse(mkApp.stdout);
      webAppId = parsed.result?.appId || '';
    } catch {
      // ignore
    }
  }

  if (webAppId) {
    const sdkRes = await runExec(
      npxCmd,
      ['-y', 'firebase-tools', 'apps:sdkconfig', 'WEB', webAppId, '--project', projectId, '--json'],
      { timeout: 30000, shell: true }
    );
    try {
      const parsed = JSON.parse(sdkRes.stdout);
      sdkJson = parsed.result?.sdkConfig || null;
    } catch {
      // ignore
    }
  }

  // Ensure Singapore RTDB instance & deploy rules
  log('Realtime Database', 'info', 'Đang kiểm tra RTDB khu vực Singapore (asia-southeast1)...');
  const dbList = await runExec(
    npxCmd,
    ['-y', 'firebase-tools', 'database:instances:list', '--project', projectId, '--json'],
    { timeout: 30000, shell: true }
  );
  let databaseURL = sdkJson?.databaseURL || '';
  try {
    const parsed = JSON.parse(dbList.stdout);
    const instances = Array.isArray(parsed.result) ? parsed.result : [];
    if (instances.length > 0 && instances[0].databaseUrl) {
      databaseURL = instances[0].databaseUrl;
    }
  } catch {
    // ignore
  }

  if (!databaseURL) {
    const instName = `${projectId}-default-rtdb`;
    const mkDb = await runExec(
      npxCmd,
      ['-y', 'firebase-tools', 'database:instances:create', instName, '--location', 'asia-southeast1', '--project', projectId, '--json'],
      { timeout: 45000, shell: true }
    );
    try {
      const parsed = JSON.parse(mkDb.stdout);
      if (parsed.result?.databaseUrl) databaseURL = parsed.result.databaseUrl;
    } catch {
      // ignore
    }
    if (!databaseURL) {
      databaseURL = `https://${instName}.asia-southeast1.firebasedatabase.app`;
    }
  }
  log('Realtime Database', 'ok', `Database URL: ${databaseURL}`);

  // Deploy database rules from project
  const rulesFile = path.join(PROJECT_ROOT, 'firebase', 'database.rules.json');
  if (fs.existsSync(rulesFile)) {
    log('Đẩy Security Rules', 'info', 'Đang đẩy file firebase/database.rules.json...');
    const dep = await runExec(
      npxCmd,
      ['-y', 'firebase-tools', 'deploy', '--only', 'database', '--project', projectId, '--non-interactive'],
      { timeout: 45000, shell: true }
    );
    if (dep.ok) {
      log('Đẩy Security Rules', 'ok', 'Đã triển khai database.rules.json thành công!');
    } else {
      log('Đẩy Security Rules', 'warn', 'Chưa đẩy tự động được rules (có thể RTDB vừa mới tạo). Bạn có thể bấm lại hoặc dán nhanh trên Console.');
    }
  }

  const firebaseConfig = {
    apiKey: sdkJson?.apiKey || '',
    authDomain: sdkJson?.authDomain || `${projectId}.firebaseapp.com`,
    databaseURL,
    projectId,
    appId: sdkJson?.appId || webAppId || ''
  };

  return {
    ok: true,
    logs,
    projectId,
    firebaseConfig,
    authConsoleUrl: `https://console.firebase.google.com/project/${projectId}/authentication/providers`,
    rtdbConsoleUrl: `https://console.firebase.google.com/project/${projectId}/database`
  };
}

async function handleTailscaleCheck(body) {
  const adbPath = findAdbPath();
  if (!adbPath) return { ok: false, error: 'Chưa tìm thấy adb.exe.' };
  let target = String(body.target || '').trim();
  if (!target) return { ok: false, error: 'Vui lòng chọn thiết bị hoặc nhập IP ADB.' };
  if (/^\d+\.\d+\.\d+\.\d+$/.test(target)) target = `${target}:5555`;
  if (target.includes(':')) {
    await runExec(adbPath, ['connect', target], { timeout: 8000 });
  }

  const pkgCheck = await runExec(adbPath, ['-s', target, 'shell', 'pm path com.tailscale.ipn'], { timeout: 6000 });
  const installed = pkgCheck.ok && pkgCheck.stdout.includes('package:');
  const ipInfo = await getDeviceIpInfo(adbPath, target);

  return {
    ok: true,
    target,
    tailscaleInstalled: installed,
    tailscaleIp: ipInfo.tailscaleIp,
    tailscaleUrl: ipInfo.tailscaleIp ? `http://${ipInfo.tailscaleIp}:8787` : '',
    lanIp: ipInfo.lanIp
  };
}

function openExternalUrl(url) {
  if (!/^https?:\/\//i.test(url)) return false;
  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' });
    child.unref();
    return true;
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = parsedUrl.pathname;

  try {
    if (req.method === 'GET' && pathname === '/api/env') {
      const adbPath = findAdbPath();
      const apks = findApkCandidates();
      const subnets = getLocalSubnets();
      const coffee = readCoffeeEnv();
      const rulesExists = fs.existsSync(path.join(PROJECT_ROOT, 'firebase', 'database.rules.json'));
      return sendJson(res, 200, {
        ok: true,
        nodeVersion: process.version,
        adbPath,
        apks,
        subnets,
        rulesExists,
        coffee,
        defaultSharedWebUrl: 'https://tv-control-e1d8e.web.app'
      });
    }

    if (req.method === 'GET' && pathname === '/api/adb/devices') {
      const adbPath = findAdbPath();
      const devices = await listAdbDevices(adbPath);
      return sendJson(res, 200, { ok: true, adbPath, devices });
    }

    if (req.method === 'POST' && pathname === '/api/lan/scan') {
      const body = await readBody(req);
      const subnets = getLocalSubnets();
      const prefix = String(body.subnet || subnets[0] || '192.168.1').replace(/\.$/, '');
      const hosts = await scanSubnet(prefix);
      return sendJson(res, 200, { ok: true, prefix, hosts });
    }

    if (req.method === 'POST' && pathname === '/api/adb/install') {
      const body = await readBody(req);
      const result = await handleAdbInstall(body);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'POST' && pathname === '/api/adb/tailscale-check') {
      const body = await readBody(req);
      const result = await handleTailscaleCheck(body);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'POST' && pathname === '/api/device/push-cloud') {
      const body = await readBody(req);
      const result = await handlePushCloudToDevice(body);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'GET' && pathname === '/api/firebase/status') {
      const result = await handleFirebaseStatus();
      return sendJson(res, 200, result);
    }

    if (req.method === 'POST' && pathname === '/api/firebase/login') {
      const result = handleFirebaseLoginLaunch();
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'POST' && pathname === '/api/firebase/auto-setup') {
      const body = await readBody(req);
      const result = await handleFirebaseAutoSetup(body);
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === 'POST' && pathname === '/api/util/open-url') {
      const body = await readBody(req);
      const opened = openExternalUrl(String(body.url || ''));
      return sendJson(res, 200, { ok: opened });
    }

    // Static files
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const safePath = path.normalize(path.join(PUBLIC_DIR, relPath));
    if (!safePath.startsWith(PUBLIC_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(safePath).pipe(res);
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n==================================================`);
  console.log(`  TV Guard 1-Click Setup Wizard dang chay tai:`);
  console.log(`  http://${HOST}:${PORT}`);
  console.log(`==================================================\n`);
});
