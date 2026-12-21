import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath } from 'vite';
import { renderDocs } from './pages.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const output = path.resolve(root, '../../docs');
const searchId = '\0virtual:docs-index';
const staticFiles = ['logo.png', 'evidence.json'];
const templateFiles = ['home.html', 'layout.html', 'developer.txt', 'agent.txt', 'first-test.txt', ...staticFiles];

function documentation() {
  let site;
  const inputs = () => [...site.inputs, ...templateFiles.map(file => path.join(root, file))];
  return {
    name: 'xahau-documentation',
    buildStart() {
      site = renderDocs();
      for (const file of inputs()) this.addWatchFile(file);
    },
    resolveId(id) {
      if (id === 'virtual:docs-index') return searchId;
    },
    load(id) {
      if (id === searchId) return 'export default ' + JSON.stringify(site.index);
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        const page = url.pathname.slice(1) || 'index.html';
        if (!site?.rendered.has(page)) return next();
        try {
          const html = site.rendered.get(page)
            .replace('<link rel="stylesheet" href="site.css">', '')
            .replace('<script defer src="app.js">', '<script type="module" src="./app.js">');
          const result = await server.transformIndexHtml('/' + page, html);
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(result);
        } catch (error) {
          next(error);
        }
      });
    },
    handleHotUpdate({ file, server }) {
      if (!inputs().map(normalizePath).includes(normalizePath(file))) return;
      site = renderDocs();
      server.watcher.add(inputs());
      const index = server.moduleGraph.getModuleById(searchId);
      if (index) server.moduleGraph.invalidateModule(index);
      server.ws.send({ type: 'full-reload' });
      return [];
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        // Cache keys must reflect the final bytes, including Vite's inlined font and images.
        const versioned = new Map();
        for (const file of ['site.css', 'app.js', 'logo.png']) {
          const bytes = file === 'logo.png' ? fs.readFileSync(path.join(root, file))
            : bundle[file]?.code ?? bundle[file]?.source;
          if (!bytes) throw Error('Missing asset for cache key: ' + file);
          const key = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
          versioned.set(file, file + '?v=' + key);
        }
        for (const [fileName, html] of site.rendered) {
          const source = html.replace(/(href|src)="(site\.css|app\.js|logo\.png)"/g,
            (_, attribute, file) => attribute + '="' + versioned.get(file) + '"');
          this.emitFile({ type: 'asset', fileName, source });
        }
        this.emitFile({
          type: 'asset', fileName: 'onest-license.txt',
          source: fs.readFileSync(path.join(root, 'node_modules/@fontsource-variable/onest/LICENSE'))
        });
        for (const fileName of staticFiles)
          this.emitFile({ type: 'asset', fileName, source: fs.readFileSync(path.join(root, fileName)) });
      }
    }
  };
}

export default defineConfig({
  root,
  base: './',
  publicDir: false,
  appType: 'mpa',
  plugins: [documentation()],
  build: {
    outDir: output,
    emptyOutDir: true,
    // Bundle one shared script for all pages, including offline file:// use.
    lib: {
      entry: path.join(root, 'app.js'),
      name: 'XahauDocs',
      formats: ['iife'],
      fileName: () => 'app.js',
      cssFileName: 'site'
    }
  }
});
