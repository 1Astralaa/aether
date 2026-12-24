import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Live reload adds its own scripts and styles. The built app keeps the strict policy in index.html. */
function relaxPolicyForDev(): Plugin {
  return {
    name: 'relax-policy-for-dev',
    apply: 'serve',
    transformIndexHtml: (html) =>
      html
        .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
        .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"),
  };
}

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react(), relaxPolicyForDev()],
  build: { outDir: '../../dist/renderer', emptyOutDir: true, assetsInlineLimit: 0 },
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
});
