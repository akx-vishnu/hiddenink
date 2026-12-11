import type { ReactNode } from 'react';
import type { FileResult } from '../core/scan';

/** The file as a printed page. Under the lamp, invisible runs are drawn as glowing ink. */
export function Document({ file, lamp, focus }: { file: FileResult; lamp: boolean; focus: number | null }) {
  const flagged = new Map<number, string>();
  for (const f of file.findings) if (!flagged.has(f.line)) flagged.set(f.line, f.severity);

  let offset = 0;
  const lines = file.content.split('\n').map((text, i) => {
    const start = offset;
    const end = start + text.length;
    offset = end + 1;
    const parts: ReactNode[] = [];
    let cursor = start;
    for (const run of file.hidden) {
      if (run.start < start || run.start > end) continue;
      parts.push(file.content.slice(cursor, run.start));
      parts.push(
        <mark key={run.start} className="ink" title={`${run.count} ${run.kind} characters`}>
          {lamp ? run.decoded || `⟨${run.kind} ×${run.count}⟩` : ''}
        </mark>,
      );
      cursor = run.end;
    }
    parts.push(file.content.slice(cursor, end));
    const severity = flagged.get(i + 1);
    return (
      <li key={i} id={`L${i + 1}`} className={`${severity ? `hit ${severity}` : ''} ${focus === i + 1 ? 'focus' : ''}`}>
        <span>{parts}</span>
      </li>
    );
  });

  return (
    <ol className="page" aria-label={`Contents of ${file.path}`} tabIndex={0}>
      {lines}
    </ol>
  );
}
