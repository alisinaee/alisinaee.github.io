import { Auth } from './auth.js';
import { createApi } from './api.js';
import { createLab } from './lab.js';
import { Looks } from './looks.js';
import { announce, fillPage, fillPaper, PAPERS } from './page.js';
import { pdfOf } from './pdf.js';
import { sendPdf } from './site.js';
import { Store } from './store.js';

/** Runs the real API and page rendering inside `npm run dev`. */
export function resume() {
  const store = new Store();
  const auth = new Auth(store.dir);
  const looks = new Looks(store);
  return {
    name: 'resume',
    configureServer(server) {
      const api = createApi({ store, auth, looks });
      const lab = createLab({ store, looks });
      // Made anew every time, because the page behind it can change here as well.
      const pdf = sendPdf(store, (page) => pdfOf(store)(page));
      server.middlewares.use((req, res, next) => {
        // Vite only knows these pages without the last slash.
        req.url = req.url.replace(/^(\/(?:simple|print|admin))\/(?=$|\?)/, '$1');
        api(req, res)
          .then((done) => done || lab(req, res))
          .then((done) => done || pdf(req, res))
          .then((done) => done || next(), next);
      });
      server.httpServer?.once('listening', () => {
        const at = server.httpServer.address();
        setTimeout(() => announce(auth, `http://localhost:${at.port}`), 100);
      });
    },
    transformIndexHtml: {
      order: 'post',
      async handler(html, ctx) {
        if (!ctx.server || !html.includes('<!--app-->')) return html;
        const { content } = await store.read();
        const kind = PAPERS[ctx.path.replace(/\.html$/, '')];
        return (kind ? fillPaper(html, kind, content, '') : fillPage(html, content, '', ctx.originalUrl ?? '/')).html;
      },
    },
  };
}
