import { useMemo, useState, type DragEvent, type FormEvent } from 'react';
import { scan, toMarkdown, type FileInput, type Finding } from '../core/scan';
import { loadRepo } from '../core/github';
import { SAMPLE } from '../core/sample';
import { Document } from './Document';

const MAX_BYTES = 1_000_000;

export function App() {
  const [inputs, setInputs] = useState<FileInput[]>(SAMPLE);
  const [source, setSource] = useState('Booby-trapped demo (harmless, example domains)');
  const [active, setActive] = useState(SAMPLE[0]!.path);
  const [lamp, setLamp] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [repo, setRepo] = useState('');
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const report = useMemo(() => scan(inputs), [inputs]);
  const file = report.files.find((f) => f.path === active) ?? report.files[0]!;
  const unseen = report.files.reduce((n, f) => n + f.hidden.reduce((m, r) => m + r.count, 0), 0);

  function show(files: FileInput[], label: string) {
    setInputs(files);
    setSource(label);
    const worst = scan(files).findings[0];
    setActive(worst?.path ?? files[0]!.path);
    setFocus(null);
    setError('');
    setCopied(false);
  }

  async function submitRepo(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { files, skipped } = await loadRepo(repo);
      show(files, `${repo}${skipped ? ` (first ${files.length} files, ${skipped} skipped)` : ''}`);
    } catch (err) {
      setError(err instanceof TypeError ? 'Network error. Check your connection.' : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addFiles(list: FileList | null) {
    const picked = [...(list ?? [])];
    if (!picked.length) return;
    if (picked.some((f) => f.size > MAX_BYTES)) return setError('Files over 1 MB are not instruction files. Pick a smaller one.');
    const files = await Promise.all(picked.map(async (f) => ({ path: f.name, content: await f.text() })));
    show(files, `${files.length} file(s) from your computer`);
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    void addFiles(e.dataTransfer.files);
  }

  function submitPaste(e: FormEvent) {
    e.preventDefault();
    if (!paste.trim()) return setError('Paste some text first.');
    const json = paste.trim().startsWith('{');
    show([{ path: json ? '.mcp.json' : 'pasted.md', content: paste }], 'Pasted text');
  }

  function jump(f: Finding) {
    setActive(f.path);
    setFocus(f.line);
    setLamp(true);
    requestAnimationFrame(() => document.getElementById(`L${f.line}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(toMarkdown(report));
      setCopied(true);
    } catch {
      setError('The browser blocked clipboard access.');
    }
  }

  return (
    <main className={lamp ? 'lamp' : ''} onDragOver={(e) => e.preventDefault()} onDrop={drop}>
      <header>
        <p className="brand">HiddenInk</p>
        <h1>Your AI agent reads things you can’t.</h1>
        <p className="lede">
          Scan AGENTS.md, CLAUDE.md, skills and MCP configs for invisible text, prompt injection and risky commands before
          your coding agent obeys them. Everything runs in this browser tab.
        </p>
      </header>

      <section className="intake" aria-label="Choose what to scan">
        <form onSubmit={submitRepo}>
          <label htmlFor="repo">Public GitHub repository</label>
          <div className="row">
            <input id="repo" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name or github.com link" />
            <button disabled={busy || !repo.trim()}>{busy ? 'Reading…' : 'Scan repo'}</button>
          </div>
        </form>
        <div className="row">
          <label className="button ghost">
            Open or drop files
            <input type="file" multiple accept=".md,.mdc,.json,.txt,.cursorrules" className="sr" onChange={(e) => void addFiles(e.target.files)} />
          </label>
          <button className="ghost" onClick={() => show(SAMPLE, 'Booby-trapped demo (harmless, example domains)')}>Reload demo</button>
        </div>
        <details>
          <summary>Or paste text</summary>
          <form onSubmit={submitPaste}>
            <label htmlFor="paste" className="sr">Text to scan</label>
            <textarea id="paste" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} />
            <button>Scan text</button>
          </form>
        </details>
        {error && <p className="error" role="alert">{error}</p>}
      </section>

      <section className="verdict" aria-live="polite">
        <div className={`score v${report.verdict.replace(/ /g, '')}`}>
          <strong>{report.score}</strong>
          <span>risk / 100</span>
        </div>
        <div>
          <h2>{report.verdict}</h2>
          <p>
            {report.findings.length} finding{report.findings.length === 1 ? '' : 's'} · {unseen} invisible character
            {unseen === 1 ? '' : 's'} · {source}
          </p>
        </div>
        <div className="row actions">
          <button className="uv" aria-pressed={lamp} onClick={() => setLamp(!lamp)}>
            {lamp ? 'Lamp off' : 'Shine UV lamp'}
          </button>
          <button className="ghost" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy report'}</button>
        </div>
      </section>

      <div className="workbench">
        <section aria-label="File viewer">
          <nav aria-label="Files">
            {report.files.map((f) => (
              <button key={f.path} aria-current={f.path === file.path} onClick={() => { setActive(f.path); setFocus(null); }}>
                {f.path}
                {f.findings.length > 0 && <b>{f.findings.length}</b>}
              </button>
            ))}
          </nav>
          <Document file={file} lamp={lamp} focus={focus} />
        </section>

        <section aria-label="Findings">
          {report.findings.length === 0 ? (
            <p className="empty">Nothing suspicious matched. A pattern scan can’t prove a file is safe, so still read it.</p>
          ) : (
            <ul className="findings">
              {report.findings.map((f, i) => (
                <li key={`${f.path}:${f.line}:${f.rule}:${i}`}>
                  <button onClick={() => jump(f)}>
                    <span className={`tag ${f.severity}`}>{f.severity}</span>
                    <span className="where">{f.path}:{f.line}</span>
                    <strong>{f.title}</strong>
                    <span>{f.why}</span>
                    <code>{f.excerpt}</code>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <footer>
        Built by <a href="https://akshajvnair-dev.vercel.app">Akshaj V Nair</a> ·{' '}
        <a href="https://github.com/akx-vishnu/hiddenink">Source</a> · A heuristic scanner, not a guarantee.
      </footer>
    </main>
  );
}
