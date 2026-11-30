import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Same-origin browser requests; API keys remain in the existing Python server.
const proxy = { '/api': { target: 'http://127.0.0.1:8787', rewrite: path => path.replace(/^\/api/, '') } };
const page = file => fileURLToPath(new URL(file, import.meta.url));

// Two pages: / is the v1 record, /v2/ is the Apple HIG redesign.
export default defineConfig({
  server: { proxy },
  preview: { proxy },
  build: { rollupOptions: { input: { main: page('index.html'), v2: page('v2/index.html') } } },
});
