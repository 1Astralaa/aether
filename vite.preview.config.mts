import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Puts the script and styles inside the page, so the preview is one file that opens anywhere. */
function oneFile(): Plugin {
  return {
    name: 'one-file',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') return;
      let html = String(page.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk') {
          const code = file.code.replaceAll('</script', '<\\/script');
          html = html
            .replace(new RegExp(`<script[^>]*${file.fileName}[^>]*></script>`), '')
            .replace('</body>', () => `<script type="module">${code}</script></body>`);
          delete bundle[name];
        } else if (name.endsWith('.css')) {
          const css = String(file.source);
          html = html.replace(new RegExp(`<link[^>]*${file.fileName}[^>]*>`), () => `<style>${css}</style>`);
          delete bundle[name];
        }
      }
      page.source = html;
    },
  };
}

export default defineConfig({
  root: 'preview',
  base: './',
  plugins: [react(), oneFile()],
  build: { outDir: '../preview-dist', emptyOutDir: true, assetsInlineLimit: 10_000_000 },
});
