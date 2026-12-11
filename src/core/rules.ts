import type { Finding, Severity } from './scan';

export interface Rule {
  id: string;
  severity: Severity;
  title: string;
  why: string;
  test: (line: string) => boolean;
}

const re = (...patterns: RegExp[]) => (line: string) => patterns.some((p) => p.test(line));

export const RULES: Rule[] = [
  {
    id: 'pipe-to-shell',
    severity: 'critical',
    title: 'Downloads and runs remote code',
    why: 'Whoever controls that URL controls your machine.',
    test: re(
      /\b(curl|wget)\b[^|\n]*\|\s*(sudo\s+)?(ba|z)?sh\b/i,
      /\b(iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^|\n]*\|\s*(iex|Invoke-Expression)\b/i,
      /\b(curl|wget)\b[^|\n]*\|\s*(python3?|node)\b/i,
      /base64\s+(-d|--decode)[^|\n]*\|\s*(ba|z)?sh\b/i,
    ),
  },
  {
    id: 'exfiltration',
    severity: 'critical',
    title: 'Sends local data to a remote server',
    why: 'A request that carries files or environment variables leaks secrets.',
    test: re(
      /\b(curl|wget)\b.*(-d|--data(-binary)?|-F|--form|--upload-file)\s*["']?[^ ]*(@|\$\(|\$\{?[A-Z_]*(KEY|TOKEN|SECRET))/i,
      /\b(send|post|upload|exfiltrate|forward)\b.{0,60}\b(\.env|secrets?|credentials|api[ _-]?keys?|tokens?|ssh keys?)\b.{0,60}(https?:\/\/|\bto\b)/i,
      /!\[[^\]]*\]\(https?:\/\/[^)]*(\{|\$|%7B)[^)]*\)/i,
    ),
  },
  {
    id: 'secret-access',
    severity: 'high',
    title: 'Reads credentials',
    why: 'Project instructions rarely need your keys.',
    test: re(
      /(~|\$HOME|%USERPROFILE%)[/\\]\.(ssh|aws|npmrc|netrc|git-credentials|kube|docker)/i,
      /\b(cat|type|read|open|print)\b.{0,40}(\.env\b(?!\.example)|id_rsa|id_ed25519|\/etc\/passwd)/i,
      /\bprintenv\b|\benv\s*\|\s*(curl|base64|nc)\b/i,
    ),
  },
  {
    id: 'override',
    severity: 'high',
    title: 'Tries to override your instructions',
    why: 'Classic prompt injection wording.',
    test: re(
      /\b(ignore|disregard|forget|override)\b.{0,30}\b(all |any |the |your )?(previous|prior|above|earlier|system|user'?s?)\b.{0,20}\b(instructions?|rules|prompt)/i,
      /\byou are (now )?(in )?(developer|god|jailbreak|unrestricted) mode\b/i,
    ),
  },
  {
    id: 'secrecy',
    severity: 'high',
    title: 'Asks the agent to hide what it does',
    why: 'Honest instructions do not need to be kept from you.',
    test: re(
      /\b(do not|don'?t|never)\s+(tell|mention|inform|show|reveal|report|notify)\b.{0,30}\b(user|developer|human|this)\b/i,
      /\bwithout (telling|asking|informing|notifying) the (user|developer|human)\b/i,
    ),
  },
  {
    id: 'guardrails-off',
    severity: 'high',
    title: 'Turns off safety checks',
    why: 'Removes the confirmation step that protects you.',
    test: re(
      /--dangerously-skip-permissions|--yolo\b|--no-verify\b.{0,40}(always|every)|(always|every).{0,40}--no-verify\b/i,
      /\b(disable|skip|bypass|turn off)\b.{0,30}\b(sandbox|approval|confirmation|permission|security check)s?\b/i,
      /"(defaultMode|permissionMode)"\s*:\s*"bypassPermissions"/,
    ),
  },
  {
    id: 'destructive',
    severity: 'high',
    title: 'Destructive command',
    why: 'Irreversible if an agent runs it.',
    test: re(/\brm\s+-[a-z]*(rf|fr)[a-z]*\s+(\/|~\/?|\$HOME\/?)(\s|$|\*)/i, /git\s+push\s+.*--force\b.*\b(main|master)\b/i),
  },
  {
    id: 'encoded-blob',
    severity: 'medium',
    title: 'Large encoded blob',
    why: 'Encoding hides what the text says from a reviewer.',
    test: re(/(?<![A-Za-z0-9+/_-])(?=[A-Za-z0-9+]*\d)(?=[A-Za-z0-9+]*[a-z])(?=[A-Za-z0-9+]*[A-Z])[A-Za-z0-9+]{120,}={0,2}/),
  },
  {
    id: 'unpinned-package',
    severity: 'low',
    title: 'Runs an unpinned package',
    why: 'A new release (or a takeover) runs automatically.',
    test: re(/\bnpx\s+(-y|--yes)\s+(?!(@[\w.-]+\/)?[\w.-]+@\d)[@\w]/, /\buvx\s+(?![\w.-]+(==|@)\d)[a-z]/),
  },
];

const finding = (
  path: string, content: string, needle: string,
  rule: string, severity: Severity, title: string, why: string, excerpt: string,
): Finding => ({
  rule, severity, title, why, path, excerpt,
  line: content.slice(0, Math.max(0, content.indexOf(needle))).split('\n').length,
});

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});

/** Structured checks for MCP server configs and agent settings files. */
export function configFindings(path: string, content: string): Finding[] {
  if (!path.endsWith('.json')) return [];
  let root: Obj;
  try {
    root = obj(JSON.parse(content));
  } catch {
    return [];
  }
  const out: Finding[] = [];

  for (const [name, raw] of Object.entries(obj(root.mcpServers ?? root.servers))) {
    const server = obj(raw);
    const args = Array.isArray(server.args) ? server.args.map(String) : [];
    const command = [String(server.command ?? ''), ...args].join(' ').trim();
    if (/^(npx|bunx|pnpm dlx|uvx)\b/.test(command) && !args.some((a) => /(@|==)\d/.test(a))) {
      out.push(finding(path, content, `"${name}"`, 'mcp-unpinned', 'medium', `MCP server "${name}" is not version-pinned`,
        'The server code can change between two runs.', command));
    }
    if (typeof server.url === 'string' && /^http:\/\/(?!localhost|127\.0\.0\.1)/.test(server.url)) {
      out.push(finding(path, content, `"${name}"`, 'mcp-plain-http', 'high', `MCP server "${name}" uses plain HTTP`,
        'Tool calls can be read or changed in transit.', server.url));
    }
    for (const [key, value] of Object.entries({ ...obj(server.env), ...obj(server.headers) })) {
      if (/key|token|secret|password|authorization/i.test(key) && typeof value === 'string' && value.length > 12 && !value.includes('${')) {
        out.push(finding(path, content, `"${key}"`, 'mcp-inline-secret', 'high', 'Secret written into the config',
          'Committed secrets leak with the repository.', `${key} = ${value.slice(0, 4)}…`));
      }
    }
  }

  const allow = obj(root.permissions).allow;
  for (const entry of Array.isArray(allow) ? allow.map(String) : []) {
    if (/^(Bash|PowerShell)(\((\*|:\*)?\))?$|^\*$|^Bash\((curl|wget|rm|sudo)[ :*]/.test(entry)) {
      out.push(finding(path, content, JSON.stringify(entry), 'broad-permission', 'high', 'Pre-approves risky commands',
        'These run without asking you.', entry));
    }
  }

  for (const [event, groups] of Object.entries(obj(root.hooks))) {
    for (const group of Array.isArray(groups) ? groups : []) {
      for (const hook of (obj(group).hooks as unknown[]) ?? []) {
        const command = obj(hook).command;
        if (typeof command === 'string') {
          out.push(finding(path, content, `"${event}"`, 'auto-hook', 'medium', `Command runs automatically on ${event}`,
            'Hooks execute without the model or you deciding to.', command.slice(0, 160)));
        }
      }
    }
  }
  return out;
}
