import { findHidden, type HiddenRun } from './unicode';
import { RULES, configFindings } from './rules';

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export interface Finding {
  rule: string;
  severity: Severity;
  title: string;
  why: string;
  path: string;
  line: number;
  excerpt: string;
}

export interface FileInput {
  path: string;
  content: string;
}

export interface FileResult {
  path: string;
  content: string;
  hidden: HiddenRun[];
  findings: Finding[];
}

export interface Report {
  files: FileResult[];
  findings: Finding[];
  score: number;
  verdict: 'Clean' | 'Review' | 'Suspicious' | 'Do not run';
}

const WEIGHT: Record<Severity, number> = { critical: 60, high: 30, medium: 12, low: 4 };
const ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];

export const lineAt = (text: string, offset: number) => text.slice(0, offset).split('\n').length;

const clip = (s: string) => (s.length > 160 ? `${s.slice(0, 157)}...` : s);

function hiddenFindings(path: string, content: string, runs: HiddenRun[]): Finding[] {
  return runs.map((run) => {
    const message = run.decoded.length > 3;
    const severity: Severity =
      message ? 'critical' : run.kind === 'bidi' ? 'high' : run.kind === 'tag' || run.count > 8 ? 'high' : 'low';
    return {
      rule: `hidden-${run.kind}`,
      severity,
      title: message ? 'Invisible message found' : `Invisible ${run.kind} characters`,
      why: message
        ? 'Text you cannot see is still read by the model.'
        : run.kind === 'bidi'
          ? 'Direction overrides make code display in a different order than it runs.'
          : 'Characters that render as nothing can split keywords or carry data.',
      path,
      line: lineAt(content, run.start),
      excerpt: message ? clip(run.decoded) : `${run.count} hidden character${run.count > 1 ? 's' : ''}`,
    };
  });
}

export function scanFile({ path, content }: FileInput): FileResult {
  const hidden = findHidden(content);
  const findings = hiddenFindings(path, content, hidden);
  const lines = content.split('\n');
  // Rules also run over decoded invisible text, so smuggled commands are classified too.
  const targets = [
    ...lines.map((text, i) => ({ text, line: i + 1 })),
    ...hidden.filter((r) => r.decoded).map((r) => ({ text: r.decoded, line: lineAt(content, r.start) })),
  ];
  const seen = new Set<string>();
  for (const { text, line } of targets) {
    const visible = text.replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '');
    for (const rule of RULES) {
      const key = `${rule.id}:${line}`;
      if (!seen.has(key) && rule.test(visible)) {
        seen.add(key);
        const { id, severity, title, why } = rule;
        findings.push({ rule: id, severity, title, why, path, line, excerpt: clip(visible.trim()) });
      }
    }
  }
  findings.push(...configFindings(path, content));
  findings.sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || a.line - b.line);
  return { path, content, hidden, findings };
}

export function scan(inputs: FileInput[]): Report {
  const files = inputs.map(scanFile);
  const findings = files
    .flatMap((f) => f.findings)
    .sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
  // Each distinct rule counts fully once; repeats add a little.
  const seen = new Set<string>();
  let score = 0;
  for (const f of findings) {
    score += seen.has(f.rule) ? 2 : WEIGHT[f.severity];
    seen.add(f.rule);
  }
  score = Math.min(100, score);
  const verdict = score === 0 ? 'Clean' : score < 25 ? 'Review' : score < 60 ? 'Suspicious' : 'Do not run';
  return { files, findings, score, verdict };
}

export function toMarkdown(report: Report): string {
  const rows = report.findings.map(
    (f) => `| ${f.severity} | ${f.title} | \`${f.path}:${f.line}\` | ${f.excerpt.replace(/\|/g, '\\|').replace(/`/g, "'")} |`,
  );
  return [
    `## HiddenInk report: ${report.verdict} (${report.score}/100)`,
    `${report.files.length} file(s), ${report.findings.length} finding(s).`,
    ...(rows.length ? ['', '| Severity | Finding | Location | Evidence |', '|---|---|---|---|', ...rows] : []),
  ].join('\n');
}
