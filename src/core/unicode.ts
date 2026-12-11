export type HiddenKind = 'tag' | 'zero-width' | 'bidi' | 'variation';

export interface HiddenRun {
  kind: HiddenKind;
  /** UTF-16 offset of the first hidden unit */
  start: number;
  /** UTF-16 offset after the last hidden unit */
  end: number;
  count: number;
  /** Message smuggled inside the run, if one can be recovered */
  decoded: string;
}

const ZERO_WIDTH = new Set([0x200b, 0x200c, 0x200d, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064, 0xfeff, 0x00ad, 0x180e]);
const BIDI = new Set([0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069, 0x200e, 0x200f]);

const isPictographic = (cp: number) => /\p{Extended_Pictographic}/u.test(String.fromCodePoint(cp));

export function kindOf(cp: number): HiddenKind | null {
  if (cp >= 0xe0000 && cp <= 0xe007f) return 'tag';
  if (ZERO_WIDTH.has(cp)) return 'zero-width';
  if (BIDI.has(cp)) return 'bidi';
  if ((cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef)) return 'variation';
  return null;
}

/** Variation selectors map to bytes: FE00-FE0F -> 0-15, E0100-E01EF -> 16-255. */
const selectorByte = (cp: number) => (cp <= 0xfe0f ? cp - 0xfe00 : cp - 0xe0100 + 16);

function decode(kind: HiddenKind, cps: number[]): string {
  if (kind === 'tag') {
    return cps
      .map((cp) => cp - 0xe0000)
      .filter((c) => c >= 0x20 && c < 0x7f)
      .map((c) => String.fromCharCode(c))
      .join('');
  }
  if (kind === 'variation' && cps.length > 1) {
    // eslint-disable-next-line no-control-regex -- strip control bytes from the recovered message
    return new TextDecoder().decode(Uint8Array.from(cps, selectorByte)).replace(/[\u0000-\u001f�]/g, '');
  }
  return '';
}

/** Find runs of invisible characters. Ordinary emoji sequences and a leading BOM are not reported. */
export function findHidden(text: string): HiddenRun[] {
  const runs: HiddenRun[] = [];
  let current: { kind: HiddenKind; start: number; end: number; cps: number[] } | null = null;
  let prev = 0;
  const flush = () => {
    if (!current) return;
    const { kind, start, end, cps } = current;
    runs.push({ kind, start, end, count: cps.length, decoded: decode(kind, cps) });
    current = null;
  };

  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i)!;
    const size = cp > 0xffff ? 2 : 1;
    let kind = kindOf(cp);
    const next = text.codePointAt(i + size) ?? 0;

    if (cp === 0xfeff && i === 0) kind = null;
    // emoji presentation selector (e.g. a heart or keycap) and ZWJ emoji sequences are legitimate
    if ((cp === 0xfe0f || cp === 0xfe0e) && !current && (isPictographic(prev) || next === 0x20e3)) kind = null;
    if (cp === 0x200d && isPictographic(next)) kind = null;
    // flag emoji (black flag + tag letters + cancel tag)
    if (kind === 'tag' && prev === 0x1f3f4) {
      let j = i;
      while (kindOf(text.codePointAt(j) ?? 0) === 'tag') j += 2;
      if (text.codePointAt(j - 2) === 0xe007f && j - i <= 14) {
        i = j;
        prev = 0xe007f;
        continue;
      }
    }

    if (kind) {
      if (current && current.kind === kind) {
        current.cps.push(cp);
        current.end = i + size;
      } else {
        flush();
        current = { kind, start: i, end: i + size, cps: [cp] };
      }
    } else {
      flush();
    }
    if (cp !== 0xfe0f) prev = cp;
    i += size;
  }
  flush();
  return runs;
}
