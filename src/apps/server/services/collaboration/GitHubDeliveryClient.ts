import { CollaborationInput } from './CollaborationInput.ts';

/** GitHub REST adapter. Tokens never enter persisted records, URLs or error bodies. */
export class GitHubDeliveryClient {
  private readonly shutdown = new AbortController();
  public constructor(private readonly request: typeof fetch = fetch) {}
  public close(): void { this.shutdown.abort('host shutdown'); }
  public async call(token: string, path: string, method = 'GET', body?: Record<string, unknown>, allowMissing = false): Promise<unknown> {
    if (!path.startsWith('/repos/') || path.includes('..')) throw new Error('Invalid GitHub resource');
    const result = await this.request('https://api.github.com' + path, { method, headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2026-03-10', 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.any([this.shutdown.signal, AbortSignal.timeout(30000)]), redirect: 'error' });
    if (allowMissing && result.status === 404) return undefined;
    if (!result.ok) throw new Error('GitHub request rejected (' + result.status + '); review permissions, branch rules or rate limits');
    const length = result.headers.get('content-length');
    if (length && Number(length) > 4_000_000) throw new Error('GitHub response too large');
    const text = await result.text(); if (text.length > 4_000_000) throw new Error('GitHub response too large');
    return text ? JSON.parse(text) as unknown : {};
  }
  public async list(token: string, path: string, key?: string): Promise<Record<string, unknown>[]> {
    const result: Record<string, unknown>[] = [];
    for (let page = 1; page <= 10; page++) {
      const value = await this.call(token, path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page);
      const rows = key ? CollaborationInput.record(value)[key] : value;
      if (!Array.isArray(rows)) throw new Error('Invalid GitHub collection');
      result.push(...rows.map((item) => CollaborationInput.record(item)));
      if (rows.length < 100) return result;
    }
    throw new Error('GitHub collection exceeds safe synchronization limit');
  }
}
