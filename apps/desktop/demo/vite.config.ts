// The staged product demo (`demo/`): the window's real React UI in a plain browser, with Tauri's
// IPC and the local channel scripted, composed on a Mac-like stage and recorded by `record.mjs`.
// Never part of a build of the app.
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // The app's own folder, so `/src/...` and `/demo/...` both resolve.
  root: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [react()],
  clearScreen: false,
  cacheDir: 'node_modules/.vite-demo',
  // Bundled before the first page, so no page reloads halfway through a recording.
  optimizeDeps: {
    entries: ['demo/stage.html', 'demo/app.html', 'demo/notch.html'],
    include: [
      'react',
      'react-dom/client',
      'react/jsx-dev-runtime',
      'react/jsx-runtime',
      '@tauri-apps/api/core',
      '@tauri-apps/api/event',
      '@tauri-apps/api/mocks',
    ],
  },
  server: {
    port: 1431,
    strictPort: true,
    // No hot reload: the recording drives the page's clock itself.
    hmr: false,
    watch: { ignored: ['**/src-tauri/**'] },
  },
});
