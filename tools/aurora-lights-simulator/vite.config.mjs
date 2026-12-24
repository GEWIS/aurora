import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';

const coreUrl = process.env.VITE_CORE_URL || 'http://localhost:3000';
const coreWsUrl = coreUrl.replace(/^http/, 'ws');

export default defineConfig({
  base: '/',
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
  server: {
    host: '0.0.0.0',
    port: 8082,
    proxy: {
      '/api': {
        target: coreUrl,
        changeOrigin: true,
        secure: false,
        ws: true,
      },
      '/socket.io': {
        target: coreWsUrl,
        ws: true,
      },
    },
  },
  build: {
    outDir: './dist',
  },
});
