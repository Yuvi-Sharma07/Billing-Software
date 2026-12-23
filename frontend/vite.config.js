import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  build: {
    // Also run on the newest browsers Windows 7 can have (Chrome 109,
    // Edge 109, Firefox 115), since the app supports Windows 7 PCs.
    target: ['chrome109', 'edge109', 'firefox115', 'safari15'],
  },
  resolve: {
    alias: {
      // The live demo (npm run build:demo) answers API requests inside the
      // browser; every other build gets an empty stand-in instead.
      '#demo': fileURLToPath(new URL(
        mode === 'demo' ? './src/demo/browser-api.js' : './src/demo/not-in-this-build.js',
        import.meta.url
      )),
    },
  },
  server: {
    // The live demo imports the shared API code from ../backend/core
    fs: { allow: ['..'] },
    // Forward API calls to the backend during development (npm run dev)
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
}))
