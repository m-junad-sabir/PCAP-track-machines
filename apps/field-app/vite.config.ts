import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';

// HTTPS is required for GPS + camera on phones. The /api proxy keeps API calls same-origin (no mixed content).
export default defineConfig({
  plugins: [
    react(), tailwindcss(), basicSsl(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: { name: 'PCAP Field App', short_name: 'PCAP', theme_color: '#008045', background_color: '#f6f9f7', display: 'standalone', start_url: '/' },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff,woff2,jpg,jpeg}'],
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  server: { host: true, port: 5173, proxy: { '/api': 'http://localhost:3000' } },
});
