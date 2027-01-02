import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

function formatVnBuildTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value || '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`;
}

export default defineConfig({
  plugins: [react()],
  worker: {
    format: 'es'
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version || '9.7.0'),
    __BUILD_TIME__: JSON.stringify(formatVnBuildTime())
  },
  build: {
    outDir: 'dist',
    sourcemap: false
  }
});
