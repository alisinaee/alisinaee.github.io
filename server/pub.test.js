import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillPage, fillPaper, policy } from './page.js';
import { sample } from './sample.js';
import { downloadsOf, exact, freshen, packages } from '../src/shared/pub.js';
import { cleanContent } from '../src/shared/schema.js';

const answer = (/** @type {any} */ body, status = 200) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const withPackage = () => {
  const c = structuredClone(sample);
  Object.assign(c.projects[0], { pub: 'my_package', downloads: 1204 });
  return cleanContent(c);
};
const TEMPLATE = '<html data-paper="light"><head><!--head--></head><body><!--app--><!--content--><script type="module"></script></body></html>';

test('pub.dev is asked for one package, and nobody hears who asks', async () => {
  /** @type {any[]} */
  const seen = [];
  const n = await downloadsOf('my_package', async (url, o) => (seen.push(url, o.referrerPolicy), new Response('{"downloadCount30Days":66,"likeCount":1}')));
  assert.equal(n, 66);
  assert.deepEqual(seen, ['https://pub.dev/api/packages/my_package/score', 'no-referrer']);
});

test('without a real number there is none', async () => {
  for (const bad of [answer({ downloadCount30Days: null }), answer({ downloadCount30Days: '66' }), answer({ downloadCount30Days: -1 }), answer({}), answer('<html>', 200), answer('', 403), async () => Promise.reject(new Error('offline'))])
    assert.equal(await downloadsOf('my_package', bad), null);
});

test('the pages get the newest number, and keep the last one without an answer', () => {
  const html = '<span data-pub="my_package">1,204</span> <strong data-pub="my_package">1,204</strong> <span data-pub="other">7</span> 1,204';
  assert.equal(freshen(html, new Map([['my_package', 13500], ['other', null]])), '<span data-pub="my_package">13,500</span> <strong data-pub="my_package">13,500</strong> <span data-pub="other">7</span> 1,204');
  assert.equal(freshen(html, new Map()), html);
  assert.equal(exact(66), '66');
});

test('downloads stand on the row, on the page of the project and in the simple mode, but not on paper', () => {
  const c = withPackage();
  assert.deepEqual(packages(c), ['my_package']);
  const site = fillPage(TEMPLATE, c, 'https://sam.example', '/experience/one').html;
  assert.equal(site.match(/data-pub="my_package">1,204</g)?.length, 2);
  assert.match(site, /href="https:\/\/pub\.dev\/packages\/my_package\/score"/);
  assert.match(fillPaper(TEMPLATE, 'simple', c, '').html, /<strong data-pub="my_package">1,204<\/strong> downloads in the last 30 days/);
  assert.doesNotMatch(fillPaper(TEMPLATE, 'print', c, '').html.replace(/<script id="content"[\s\S]*?<\/script>/, ''), /data-pub|1,204/);
});

test('a page may only talk to pub.dev when a project has a package', () => {
  assert.match(policy(fillPage(TEMPLATE, withPackage(), '')), /connect-src 'self' https:\/\/pub\.dev;/);
  assert.match(policy(fillPage(TEMPLATE, sample, '')), /connect-src 'self';/);
  const both = withPackage();
  both.site.counter = 'sam';
  assert.match(policy(fillPage(TEMPLATE, both, '')), /connect-src 'self' https:\/\/sam\.goatcounter\.com https:\/\/pub\.dev;/);
});

test('something that is no package name is never asked for', () => {
  const c = structuredClone(sample);
  for (const pub of ['../../evil', 'a b', '"><img>', 'Upper']) {
    Object.assign(c.projects[0], { pub, downloads: 5 });
    assert.deepEqual(packages(cleanContent(c)), []);
    assert.doesNotMatch(fillPage(TEMPLATE, cleanContent(c), '').html.replace(/<script id="content"[\s\S]*?<\/script>/, ''), /data-pub/);
  }
});
