import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
    proxy: { '/api': 'http://127.0.0.1:8787', '/basic': 'http://127.0.0.1:8787' },
  },
  preview: { port: 4173, host: '127.0.0.1' },
  build: {
    target: 'es2020',
    sourcemap: false,
    // Never inline fonts as data: URLs; the Content-Security-Policy only allows fonts from 'self'.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/qrcode')) return 'qr';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler') || id.includes('react-router')) return 'react';
        },
      },
    },
  },
});
