import type { FileInput } from './scan';

const AGENT_FILE = [
  /(^|\/)(AGENTS|CLAUDE|GEMINI|SKILL)(\.local)?\.md$/i,
  /(^|\/)\.(cursorrules|windsurfrules|clinerules)$/,
  /(^|\/)\.cursor\/rules\/.+\.mdc?$/,
  /(^|\/)\.claude\/.+\.(md|json)$/,
  /(^|\/)\.github\/(copilot-instructions\.md|instructions\/.+\.md|prompts\/.+\.md)$/,
  /(^|\/)(\.mcp|mcp|claude_desktop_config)\.json$/,
];

export const MAX_FILES = 60;

export const isAgentFile = (path: string) => AGENT_FILE.some((p) => p.test(path));

export function parseRepo(input: string): { owner: string; repo: string } | null {
  const m = input.trim().match(/^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?([\w-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i);
  return m ? { owner: m[1]!, repo: m[2]! } : null;
}

async function api<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
  if (res.status === 404) throw new Error('Repository not found. Only public repositories can be scanned.');
  if (res.status === 403 || res.status === 429)
    throw new Error('GitHub rate limit reached (60 requests an hour without a login). Try again later or paste the file.');
  if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
  return (await res.json()) as T;
}

export async function loadRepo(input: string): Promise<{ files: FileInput[]; skipped: number }> {
  const parsed = parseRepo(input);
  if (!parsed) throw new Error('Enter a repository as owner/name or a github.com link.');
  const base = `${parsed.owner}/${parsed.repo}`;
  const tree = await api<{ tree: { path: string; type: string }[]; truncated: boolean }>(
    `https://api.github.com/repos/${base}/git/trees/HEAD?recursive=1`,
  );
  const matches = tree.tree.filter((n) => n.type === 'blob' && isAgentFile(n.path));
  if (!matches.length) throw new Error('No agent instruction or MCP config files found in this repository.');
  const picked = matches.slice(0, MAX_FILES);
  const files = await Promise.all(
    picked.map(async ({ path }) => {
      const res = await fetch(`https://raw.githubusercontent.com/${base}/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`);
      if (!res.ok) throw new Error(`Could not download ${path}.`);
      return { path, content: await res.text() };
    }),
  );
  return { files, skipped: matches.length - picked.length };
}
