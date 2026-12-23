import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { solarisMultiplayerPlugin } from './server/mpPlugin';

export default defineConfig({
  plugins: [react(), tailwindcss(), solarisMultiplayerPlugin()],
  server: {
    port: 5173,
    host: true,
    allowedHosts: true,
  },
  preview: {
    port: 5173,
    host: true,
    allowedHosts: true,
  },
});
