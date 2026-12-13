import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { offlineShell } from './offline-shell'

const disableNativeWebStorage = '--no-experimental-webstorage'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), offlineShell()],
  test: {
    // Avoid overlapping JSDOM/import work on shared qualification workers (#751).
    maxWorkers: 1,
    environment: 'jsdom',
    // Let jsdom provide storage for each test window on Node versions that define it globally.
    execArgv: process.allowedNodeEnvironmentFlags.has(disableNativeWebStorage)
      ? [disableNativeWebStorage]
      : [],
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['**/node_modules/**', 'e2e/**', 'test-results/**'],
  },
  server: {
    host: '0.0.0.0',
    port: parseInt(process.env.FRONTEND_PORT || '3004'),
    proxy: {
      '/api': {
        target: `http://${process.env.BACKEND_HOST || 'localhost'}:${process.env.BACKEND_PORT || '8000'}`,
        changeOrigin: true,
        secure: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
  },
})
