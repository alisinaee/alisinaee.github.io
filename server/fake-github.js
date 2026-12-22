// A pretend GitHub for the tests: one repository in memory, with the same answers as the real one.
import { createHash } from 'node:crypto';

const sha1 = (...parts) => parts.reduce((h, p) => h.update(p), createHash('sha1')).digest('hex');
/** The name git gives to a file with this content. */
export const nameOf = (data) => sha1(`blob ${Buffer.byteLength(data)}\0`, data);

/** @param {{ repo: string, files: Record<string, string | Buffer>, branch?: string }} o */
export function fakeGitHub({ repo, files, branch = 'main' }) {
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const tokens = { 'may-write': true, 'may-read': false };
  const user = { id: 7, login: 'sam', name: 'Sam Sample', email: 'private@home.example' };
  let head = '';

  const addBlob = (data) => {
    const sha = nameOf(data);
    blobs.set(sha, Buffer.from(data));
    return sha;
  };
  const addTree = (entries) => {
    const sha = sha1(JSON.stringify(Object.entries(entries).sort()));
    trees.set(sha, entries);
    return sha;
  };
  const addCommit = (commit) => {
    const sha = sha1(JSON.stringify(commit), String(commits.size));
    commits.set(sha, commit);
    return sha;
  };
  /** Somebody else puts files into the repository. */
  const push = (more, message = 'By hand') => {
    const before = head ? trees.get(commits.get(head).tree) : {};
    const added = Object.fromEntries(Object.entries(more).map(([path, data]) => [path, addBlob(data)]));
    head = addCommit({ message, tree: addTree({ ...before, ...added }), parents: head ? [head] : [] });
  };
  push(files, 'First');

  const has = (from, wanted) => from === wanted || (commits.get(from)?.parents ?? []).some((p) => has(p, wanted));
  const gone = [404, { message: 'Not Found' }];
  const wrong = (message) => [422, { message }];

  const at = `/repos/${repo}`;
  const git = {
    /** what was asked, for the tests to look at */
    log: [],
    /** runs before every request */
    before: async (_method, _path) => {},
    push,
    user,
    history: () => {
      const list = [];
      for (let sha = head; sha; sha = commits.get(sha).parents[0]) list.push({ sha, ...commits.get(sha) });
      return list;
    },
    paths: () => Object.keys(trees.get(commits.get(head).tree)).sort(),
    file: (path) => blobs.get(trees.get(commits.get(head).tree)[path]),

    /** Takes the place of fetch. */
    async fetch(url, { method = 'GET', headers = {}, body } = {}) {
      const { origin, pathname, searchParams } = new URL(url);
      if (origin !== 'https://api.github.com') throw new Error(`Nothing else may be asked: ${url}`);
      const data = body === undefined ? undefined : JSON.parse(body);
      await git.before(method, pathname);
      git.log.push({ method, path: pathname, data });
      const [status, out] = answer(method, pathname, searchParams, data, new Headers(headers).get('authorization')?.replace('Bearer ', ''));
      return new Response(JSON.stringify(out), { status, headers: { 'Content-Type': 'application/json' } });
    },
  };

  function answer(method, path, query, data, token) {
    if (!(token in tokens)) return [401, { message: 'Bad credentials' }];
    if (method !== 'GET' && !tokens[token]) return [403, { message: 'Resource not accessible by personal access token' }];
    if (path === '/user') return [200, user];
    if (path === `/users/${user.login}/repos`) return [200, [{ full_name: `${user.login}/tool`, name: 'my-tool', html_url: `https://github.com/${user.login}/tool`, stargazers_count: 5, description: null, language: 'Dart' }]];
    switch (`${method} ${path.replace(at, '')}`) {
      case `GET /branches/${branch}`:
        return [200, { name: branch, commit: { sha: head, commit: { tree: { sha: commits.get(head).tree } } } }];
      case 'POST /git/blobs':
        return [201, { sha: addBlob(Buffer.from(data.content, data.encoding === 'base64' ? 'base64' : 'utf8')) }];
      case 'POST /git/trees': {
        if (!trees.has(data.base_tree)) return wrong('base_tree is not a tree');
        if (data.tree.some((f) => !blobs.has(f.sha) || f.mode !== '100644' || f.type !== 'blob')) return wrong('tree.sha is not a blob');
        return [201, { sha: addTree({ ...trees.get(data.base_tree), ...Object.fromEntries(data.tree.map((f) => [f.path, f.sha])) }) }];
      }
      case 'POST /git/commits':
        if (!trees.has(data.tree) || !data.parents.every((p) => commits.has(p))) return wrong('Object does not exist');
        return [201, { sha: addCommit(data) }];
      case `PATCH /git/refs/heads/${branch}`:
        if (!commits.has(data.sha)) return wrong('Object does not exist');
        if (!data.force && !has(data.sha, head)) return wrong('Update is not a fast forward');
        head = data.sha;
        return [200, { ref: `refs/heads/${branch}`, object: { sha: head } }];
    }
    const file = method === 'GET' && path.startsWith(`${at}/contents/`) ? path.slice(`${at}/contents/`.length) : '';
    const commit = commits.get(query.get('ref') === branch ? head : query.get('ref'));
    const sha = file && commit ? trees.get(commit.tree)[file] : undefined;
    // GitHub breaks this text into lines.
    return sha ? [200, { sha, encoding: 'base64', content: blobs.get(sha).toString('base64').replace(/.{60}/g, '$&\n') }] : gone;
  }
  return git;
}
