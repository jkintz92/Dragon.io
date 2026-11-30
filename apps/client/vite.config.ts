import { defineConfig } from 'vite';

const server = 'http://127.0.0.1:' + (process.env.DRAGON_PORT ?? '8787');
export default defineConfig({
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: {
      '/world': { target: server, ws: true },
      '/health': { target: server },
      '/guest': { target: server }
    }
  }
});
