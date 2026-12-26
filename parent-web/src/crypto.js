const SALT = 'tvguard_tcl_v1_salt_2026';

export async function hashSecret(raw) {
  const text = `${SALT}:${String(raw || '').trim()}`;
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function encodePkgKey(pkg) {
  return String(pkg || '').replace(/\./g, '__');
}

export function normalizeDpad(list) {
  return (list || []).filter((x) => ['U', 'D', 'L', 'R'].includes(x)).join(',');
}
