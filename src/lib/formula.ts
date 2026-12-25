/**
 * Safe, sandboxed spreadsheet formula evaluator (zero eval / new Function).
 * Supports cell references (A1, B2:B10), arithmetic (+ - * / ^), comparisons
 * (= <> < > <= >=), parentheses, string literals, and functions:
 * SUM, AVERAGE, AVG, MIN, MAX, COUNT, ROUND, IF, ABS.
 */

export type CellValue = string | number | boolean;

function colLettersToIndex(col: string): number {
  let idx = 0;
  const upper = col.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function indexToColLetters(index: number): string {
  let result = '';
  let n = index;
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(ref.trim());
  if (!m) return null;
  const col = colLettersToIndex(m[1]);
  const row = parseInt(m[2], 10) - 1;
  if (row < 0 || col < 0 || row > 1000 || col > 200) return null;
  return { row, col };
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'ref'; value: string }
  | { type: 'range'; start: string; end: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let str = '';
      while (j < expr.length && expr[j] !== '"') {
        str += expr[j];
        j++;
      }
      tokens.push({ type: 'string', value: str });
      i = j + 1;
      continue;
    }
    const two = expr.slice(i, i + 2);
    if (['>=', '<=', '<>', '!='].includes(two)) {
      tokens.push({ type: 'op', value: two === '!=' ? '<>' : two });
      i += 2;
      continue;
    }
    if (['+', '-', '*', '/', '^', '=', '<', '>'].includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(expr[i + 1] || ''))) {
      let j = i;
      while (j < expr.length && /[\d.]/.test(expr[j])) j++;
      const num = parseFloat(expr.slice(i, j));
      tokens.push({ type: 'number', value: Number.isFinite(num) ? num : 0 });
      i = j;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[A-Za-z0-9_$:]/.test(expr[j])) j++;
      const word = expr.slice(i, j);
      if (word.includes(':')) {
        const [start, end] = word.split(':');
        if (parseCellRef(start) && parseCellRef(end)) {
          tokens.push({ type: 'range', start, end });
          i = j;
          continue;
        }
      }
      if (parseCellRef(word)) {
        tokens.push({ type: 'ref', value: word });
      } else {
        tokens.push({ type: 'ident', value: word.toUpperCase() });
      }
      i = j;
      continue;
    }
    i++;
  }
  return tokens;
}

function toNumber(v: CellValue): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const cleaned = String(v).replace(/[,$\s]/g, '');
  if (cleaned === '') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function evaluateSheet(rows: string[][]): CellValue[][] {
  const rowCount = rows.length;
  const colCount = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const cache = new Map<string, CellValue>();
  const visiting = new Set<string>();

  function getCell(r: number, c: number): CellValue {
    if (r < 0 || c < 0 || r >= rowCount || c >= colCount) return '';
    const key = `${r}:${c}`;
    if (cache.has(key)) return cache.get(key)!;
    if (visiting.has(key)) return '#CYCLE!';

    const raw = (rows[r]?.[c] ?? '').trim();
    if (!raw.startsWith('=')) {
      const cleaned = raw.replace(/,/g, '');
      const asNum = cleaned !== '' && /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
      const val: CellValue = asNum !== null ? asNum : raw;
      cache.set(key, val);
      return val;
    }

    visiting.add(key);
    let result: CellValue = '#ERR';
    try {
      const tokens = tokenize(raw.slice(1));
      let pos = 0;

      const peek = () => tokens[pos];
      const consume = () => tokens[pos++];

      const getRangeValues = (startRef: string, endRef: string): CellValue[] => {
        const s = parseCellRef(startRef);
        const e = parseCellRef(endRef);
        if (!s || !e) return [];
        const vals: CellValue[] = [];
        const rMin = Math.min(s.row, e.row);
        const rMax = Math.max(s.row, e.row);
        const cMin = Math.min(s.col, e.col);
        const cMax = Math.max(s.col, e.col);
        for (let rr = rMin; rr <= rMax; rr++) {
          for (let cc = cMin; cc <= cMax; cc++) {
            vals.push(getCell(rr, cc));
          }
        }
        return vals;
      };

      const parseComparison = (): CellValue => {
        let left = parseAddSub();
        while (peek()?.type === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes((peek() as { value: string }).value)) {
          const op = (consume() as { value: string }).value;
          const right = parseAddSub();
          if (op === '=') left = typeof left === 'string' && typeof right === 'string' ? left === right : toNumber(left) === toNumber(right);
          else if (op === '<>') left = typeof left === 'string' && typeof right === 'string' ? left !== right : toNumber(left) !== toNumber(right);
          else if (op === '<') left = toNumber(left) < toNumber(right);
          else if (op === '>') left = toNumber(left) > toNumber(right);
          else if (op === '<=') left = toNumber(left) <= toNumber(right);
          else if (op === '>=') left = toNumber(left) >= toNumber(right);
        }
        return left;
      };

      const parseAddSub = (): CellValue => {
        let left = parseMulDiv();
        while (peek()?.type === 'op' && ['+', '-'].includes((peek() as { value: string }).value)) {
          const op = (consume() as { value: string }).value;
          const right = parseMulDiv();
          left = op === '+' ? toNumber(left) + toNumber(right) : toNumber(left) - toNumber(right);
        }
        return left;
      };

      const parseMulDiv = (): CellValue => {
        let left = parsePower();
        while (peek()?.type === 'op' && ['*', '/'].includes((peek() as { value: string }).value)) {
          const op = (consume() as { value: string }).value;
          const right = parsePower();
          if (op === '*') left = toNumber(left) * toNumber(right);
          else {
            const denom = toNumber(right);
            left = denom === 0 ? '#DIV/0!' : toNumber(left) / denom;
          }
        }
        return left;
      };

      const parsePower = (): CellValue => {
        let left = parseUnary();
        if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
          consume();
          const right = parsePower();
          left = Math.pow(toNumber(left), toNumber(right));
        }
        return left;
      };

      const parseUnary = (): CellValue => {
        if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
          consume();
          return -toNumber(parseUnary());
        }
        if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
          consume();
          return toNumber(parseUnary());
        }
        return parsePrimary();
      };

      const parseArgList = (): CellValue[] => {
        const vals: CellValue[] = [];
        if (peek()?.type === 'paren' && (peek() as { value: string }).value === ')') {
          consume();
          return vals;
        }
        while (pos < tokens.length) {
          const tk = peek();
          if (tk?.type === 'range') {
            consume();
            vals.push(...getRangeValues(tk.start, tk.end));
          } else {
            vals.push(parseComparison());
          }
          if (peek()?.type === 'comma') {
            consume();
          } else {
            break;
          }
        }
        if (peek()?.type === 'paren' && (peek() as { value: string }).value === ')') {
          consume();
        }
        return vals;
      };

      const parsePrimary = (): CellValue => {
        const tk = peek();
        if (!tk) return 0;
        if (tk.type === 'number') {
          consume();
          return tk.value;
        }
        if (tk.type === 'string') {
          consume();
          return tk.value;
        }
        if (tk.type === 'ref') {
          consume();
          const ref = parseCellRef(tk.value);
          return ref ? getCell(ref.row, ref.col) : '#REF!';
        }
        if (tk.type === 'paren' && tk.value === '(') {
          consume();
          const v = parseComparison();
          if (peek()?.type === 'paren' && (peek() as { value: string }).value === ')') consume();
          return v;
        }
        if (tk.type === 'ident') {
          consume();
          const name = tk.value;
          if (name === 'TRUE') return true;
          if (name === 'FALSE') return false;
          if (peek()?.type === 'paren' && (peek() as { value: string }).value === '(') {
            consume();
            const args = parseArgList();
            const nums = args
              .map((a) => (typeof a === 'number' ? a : typeof a === 'string' && a.trim() !== '' && Number.isFinite(Number(a.replace(/,/g, ''))) ? Number(a.replace(/,/g, '')) : null))
              .filter((x): x is number => x !== null);
            switch (name) {
              case 'SUM':
                return nums.reduce((acc, n) => acc + n, 0);
              case 'AVERAGE':
              case 'AVG':
                return nums.length === 0 ? 0 : nums.reduce((acc, n) => acc + n, 0) / nums.length;
              case 'MIN':
                return nums.length === 0 ? 0 : Math.min(...nums);
              case 'MAX':
                return nums.length === 0 ? 0 : Math.max(...nums);
              case 'COUNT':
                return nums.length;
              case 'ABS':
                return Math.abs(toNumber(args[0] ?? 0));
              case 'ROUND': {
                const n = toNumber(args[0] ?? 0);
                const d = Math.max(0, Math.min(8, Math.floor(toNumber(args[1] ?? 0))));
                const f = Math.pow(10, d);
                return Math.round(n * f) / f;
              }
              case 'IF': {
                const cond = args[0];
                const truthy = typeof cond === 'boolean' ? cond : typeof cond === 'number' ? cond !== 0 : String(cond).trim() !== '' && String(cond).toUpperCase() !== 'FALSE';
                return truthy ? (args[1] ?? '') : (args[2] ?? '');
              }
              default:
                return '#NAME?';
            }
          }
          return name;
        }
        consume();
        return 0;
      };

      const rawVal = parseComparison();
      result = typeof rawVal === 'number' && !Number.isFinite(rawVal) ? '#NUM!' : rawVal;
      if (typeof result === 'number') {
        result = Math.round(result * 10000) / 10000;
      }
    } catch {
      result = '#ERR';
    } finally {
      visiting.delete(key);
    }

    cache.set(key, result);
    return result;
  }

  return Array.from({ length: rowCount }, (_, r) =>
    Array.from({ length: colCount }, (_, c) => getCell(r, c))
  );
}
