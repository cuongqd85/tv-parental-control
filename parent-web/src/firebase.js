import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const STORAGE_KEY = 'tvguard_firebase_config_v1';

export function getSavedFirebaseConfig() {
  const envCfg = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || ''
  };
  if (envCfg.apiKey && envCfg.databaseURL && envCfg.projectId && envCfg.appId) {
    return envCfg;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed.apiKey && parsed.databaseURL && parsed.projectId && parsed.appId) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveFirebaseConfig(cfg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

export function clearFirebaseConfig() {
  localStorage.removeItem(STORAGE_KEY);
}

let cached = null;

export function getFirebaseServices() {
  if (cached) return cached;
  const cfg = getSavedFirebaseConfig();
  if (!cfg) return null;
  const app = getApps().length ? getApps()[0] : initializeApp(cfg);
  const auth = getAuth(app);
  const db = getDatabase(app);
  cached = { app, auth, db, config: cfg };
  return cached;
}
