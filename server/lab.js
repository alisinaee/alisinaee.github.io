import { json, reply, sameSite } from './api.js';
import { Looks } from './looks.js';

/**
 * The server side of the test page at /lab, the playground without the admin panel around it.
 * It needs no password, so it only exists during development and only answers this computer.
 */
export function createLab({ store, looks = new Looks(store) }) {
  const local = (req) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '') && sameSite(req);

  const routes = {
    'GET /lab/look': async () => ({ saved: (await store.read()).content.look, draft: await looks.draft(), kept: await looks.kept() }),
    /** Keeps what is being tried, so nothing is lost and it can be picked up from the file. */
    'PUT /lab/draft': async (req) => (await looks.setDraft((await json(req)).look), { ok: true }),
    /** Puts the look on the site. The version before stays in data/backups. */
    'PUT /lab/look': async (req) => {
      const { look } = await json(req);
      const { content } = await store.read();
      return { saved: (await store.write({ ...content, look })).content.look };
    },
    'POST /lab/kept': async (req) => ({ kept: await looks.keep((await json(req)).look) }),
    'DELETE /lab/kept': async (_req, url) => ({ kept: await looks.drop(url.searchParams.get('name')) }),
  };

  return async (req, res) => {
    const url = new URL(req.url, 'http://local');
    if (!url.pathname.startsWith('/lab/')) return false;
    const run = routes[`${req.method} ${url.pathname}`];
    if (!run) return false;
    if (!local(req)) reply(res, 403, { error: 'The test page only works on the computer it runs on.' });
    else {
      try {
        reply(res, 200, await run(req, url));
      } catch (err) {
        if (!err.status && !err.path) console.error(err);
        reply(res, err.status ?? 400, { error: err.message });
      }
    }
    return true;
  };
}
