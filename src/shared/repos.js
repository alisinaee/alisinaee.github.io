/**
 * The public repositories of an account, ready to become projects.
 * @param {string} user @param {Record<string, string>} [headers]
 */
export async function listRepos(user, headers = {}) {
  const bad = (/** @type {number} */ status, /** @type {string} */ message) => Object.assign(new Error(message), { status });
  if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(user)) throw bad(400, 'That is not a GitHub user name.');
  let res;
  try {
    res = await fetch(`https://api.github.com/users/${user}/repos?per_page=100&sort=pushed`, {
      headers: { Accept: 'application/vnd.github+json', ...headers },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw bad(502, 'GitHub did not answer. Check the connection and try again.');
  }
  if (res.status === 404) throw bad(404, `GitHub has no user called ${user}.`);
  if (res.status === 403 || res.status === 429) throw bad(503, 'GitHub got too many questions. Try again later.');
  if (!res.ok) throw bad(502, `GitHub answered with an error (${res.status}).`);
  /** @type {any[]} */
  const repos = await res.json();
  return repos
    .filter((r) => !r.private && !r.fork && !r.archived && r.name.toLowerCase() !== user.toLowerCase())
    .map((r) => ({
      repo: r.full_name,
      name: r.name.replace(/[-_]+/g, ' '),
      url: r.html_url,
      stars: r.stargazers_count,
      summary: r.description ?? '',
      stack: r.language ? [r.language] : [],
    }));
}
