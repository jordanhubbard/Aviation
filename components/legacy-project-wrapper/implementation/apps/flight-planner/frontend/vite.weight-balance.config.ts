import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// A separate entry and output: Flight Planner's shell, offline service worker,
// weather, cockpit and filing routes are not part of this application.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: {
    outDir: 'dist-weight-balance',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: { input: 'weight-balance.html' },
  },
})
