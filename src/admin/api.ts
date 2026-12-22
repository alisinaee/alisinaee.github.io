/** Something that was refused. `path` names the field that is wrong. */
export class ApiError extends Error {
  readonly status: number;
  readonly path?: string;
  constructor(message: string, status: number, path?: string) {
    super(message);
    this.status = status;
    this.path = path;
  }
}

/** Where the panel reads and saves: the server of the site, or GitHub. Both know the same addresses. */
export type Api = <T = any>(method: string, url: string, data?: unknown) => Promise<T>;

export const server: Api = async (method, url, data) => {
  const raw = data instanceof Blob;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: data === undefined ? {} : { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' },
      body: data === undefined ? undefined : raw ? data : JSON.stringify(data),
    });
  } catch {
    throw new ApiError('The server did not answer. Check that it is running and try again.', 0);
  }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(out.error ?? 'Something went wrong.', res.status, out.path);
  return out;
};
