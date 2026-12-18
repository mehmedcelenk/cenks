import { defineConfig, loadEnv } from 'vite';
import { onRequestPost as narrate } from './functions/api/narrate.ts';
import { cpSync, existsSync, createReadStream, statSync, readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { libraryManifest } from './src/data/library-manifest.ts';
import { writeAssetManifest } from './scripts/release-assets.ts';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode || 'development', root, '');
  const serveNarration = async (req, res) => {
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.end();
      return;
    }
    const request = new Request('http://localhost' + req.url, {
      method: 'POST', headers: { Authorization: req.headers.authorization || '' },
    });
    const response = await narrate({ request, env });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  };
  const releaseId = randomUUID();

  return {
  define: { __APP_BUILD__: JSON.stringify(String(Math.floor(Date.now() / 1000))), __APP_RELEASE__: JSON.stringify(releaseId) },
  base: './',
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: ['es2020', 'safari14', 'chrome87', 'firefox78'],
    cssTarget: ['safari14', 'chrome87'],
    rollupOptions: {
      input: {
        app: path.resolve(root, 'src/main.js'),
        styles: path.resolve(root, 'src/styles/index.css'),
      },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
        manualChunks(id) {
          if (id.includes('node_modules/katex')) {
            return 'katex-vendor';
          }
          if (id.includes('vocab_dict.json') || id.includes('MEB_VOCAB_DICT.json')) {
            return 'vocab-dict';
          }
        },
      },
    },
  },
  plugins: [{
    name: 'study-assets-handler',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        if (!context.server) return html;
        return html.replace('./dist/assets/styles.css', './src/styles/index.css')
          .replace('./dist/assets/app.js', './src/main.js');
      },
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = (req.url || '').split('?')[0];
        if (rawUrl === '/api/narrate') return serveNarration(req, res);
        const cleanUrl = rawUrl.replace(/^\//, '');
        if (cleanUrl.startsWith('data/') || cleanUrl.startsWith('audio/')) {
          let filePath = path.join(root, cleanUrl);
          if (!existsSync(filePath) && cleanUrl.startsWith('audio/')) {
            filePath = path.join(root, 'archive', cleanUrl);
          }
          if (existsSync(filePath) && statSync(filePath).isFile()) {
            if (filePath.endsWith('.json')) {
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
            } else if (filePath.endsWith('.mp3')) {
              res.setHeader('Content-Type', 'audio/mpeg');
            }
            createReadStream(filePath).pipe(res);
            return;
          }
        }
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/narrate', serveNarration);
    },
    generateBundle(_options, bundle) {
      const app = Object.values(bundle).find(item => item.type === 'chunk' && item.isEntry && item.name === 'app');
      const styles = Object.values(bundle).find(item => item.type === 'asset' && /^assets\/styles-[^/]+\.css$/.test(item.fileName));
      if (!app || !styles) throw new Error('Üretim JavaScript veya CSS dosyası bulunamadı.');
      const source = readFileSync(`${root}index.html`, 'utf8');
      if (!source.includes('./dist/assets/styles.css') || !source.includes('./dist/assets/app.js')) {
        throw new Error('HTML giriş dosyası işaretçileri bulunamadı.');
      }
      const html = source.replace('./dist/assets/styles.css', `./${styles.fileName}`)
        .replace('./dist/assets/app.js', `./${app.fileName}`);
      this.emitFile({ type: 'asset', fileName: 'startup-recovery.js', source: readFileSync(`${root}startup-recovery.js`, 'utf8') });
      this.emitFile({ type: 'asset', fileName: 'index.html', source: html });
      this.emitFile({ type: 'asset', fileName: '200.html', source: html });
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ release: releaseId }) });
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: '/\n  Cache-Control: no-cache, no-store, must-revalidate\n/index.html\n  Cache-Control: no-cache, no-store, must-revalidate\n/200.html\n  Cache-Control: no-cache, no-store, must-revalidate\n/version.json\n  Cache-Control: no-cache, no-store, must-revalidate\n/sw.js\n  Cache-Control: no-cache, no-store, must-revalidate\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n',
      });
    },
    closeBundle() {
      // Sadece çalışma anında (runtime) tarayıcının ihtiyaç duyduğu veri ve varlıkları kopyala
      if (existsSync(`${root}data/subjects`)) {
        cpSync(`${root}data/subjects`, `${root}dist/data/subjects`, { recursive: true });
      }
      if (existsSync(`${root}data/games/variants`)) {
        cpSync(`${root}data/games/variants`, `${root}dist/data/games/variants`, { recursive: true });
      }
      if (existsSync(`${root}data/lessons`)) {
        cpSync(`${root}data/lessons`, `${root}dist/data/lessons`, { recursive: true });
      }
      for (const source of libraryManifest) {
        const src = path.join(root, source.path);
        if (!existsSync(src)) continue;
        const destination = path.join(root, 'dist', source.path);
        mkdirSync(path.dirname(destination), { recursive: true });
        cpSync(src, destination);
      }
      writeAssetManifest(`${root}dist`);
      for (const name of ['audio', 'CNAME', 'manifest.json', 'cenks-icon.svg', 'cenks-icon-192.png', 'cenks-icon-512.png', 'sw.js']) {
        if (existsSync(`${root}${name}`)) {
          cpSync(`${root}${name}`, `${root}dist/${name}`, { recursive: true });
        } else if (name === 'audio' && existsSync(`${root}archive/audio`)) {
          cpSync(`${root}archive/audio`, `${root}dist/audio`, { recursive: true });
        }
      }

    },
  }],
  };
});


