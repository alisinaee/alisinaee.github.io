import { Auth } from './auth.js';
import { createApi } from './api.js';
import { createLab } from './lab.js';
import { Looks } from './looks.js';
import { announce, fillPage } from './page.js';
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
      server.middlewares.use((req, res, next) => {
        api(req, res)
          .then((done) => done || lab(req, res))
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
        return fillPage(html, content, '', ctx.originalUrl ?? '/');
      },
    },
  };
}
