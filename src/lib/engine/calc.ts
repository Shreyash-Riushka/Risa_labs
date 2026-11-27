/**
 * Safe arithmetic evaluator for the copilot's `calculate` tool. No eval.
 * Supports + - * / ^ %, parentheses, numbers with commas/underscores, ₹ symbols,
 * suffixes k / L / lakh / cr, and functions sum, avg, min, max, round, abs, floor, ceil, pct.
 */
type Tok = { t: "num"; v: number } | { t: "op"; v: string } | { t: "id"; v: string } | { t: "(" } | { t: ")" } | { t: "," };

const SUFFIX: Record<string, number> = { k: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, cr: 1e7, crore: 1e7 };

/** Western (1,000,000) or Indian (10,00,000) digit grouping, optionally with decimals. */
const GROUPED = /^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?(?![\d,])/;
const PLAIN = /^(?:\d[\d_]*(?:\.\d+)?|\.\d+)/;

function tokenize(src: string): Tok[] {
  const s = src.replace(/₹|rs\.?|inr/gi, "").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-");
  const out: Tok[] = [];
  // Paren stack: inside a function's argument list a comma always separates arguments, so
  // "pct(60000, 150000)" and "sum(10,20,30)" are lists. Elsewhere commas may group digits.
  const parens: ("fn" | "group")[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const rest = s.slice(i);
      const inArgs = parens[parens.length - 1] === "fn";
      const m = (!inArgs && rest.match(GROUPED)) || rest.match(PLAIN);
      if (!m) throw new Error(`Bad number near "${rest.slice(0, 12)}"`);
      let v = Number(m[0].replace(/[,_]/g, ""));
      if (Number.isNaN(v)) throw new Error(`Bad number "${m[0]}"`);
      let j = i + m[0].length;
      let k = j;
      while (k < s.length && /[a-zA-Z]/.test(s[k])) k++;
      const suf = s.slice(j, k).toLowerCase();
      if (suf && SUFFIX[suf] !== undefined) { v *= SUFFIX[suf]; j = k; }
      out.push({ t: "num", v });
      i = j;
      continue;
    }
    if (/[a-zA-Z]/.test(c)) {
      let j = i;
      while (j < s.length && /[a-zA-Z_]/.test(s[j])) j++;
      out.push({ t: "id", v: s.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    if ("+-*/^%".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    if (c === "(") {
      parens.push(out[out.length - 1]?.t === "id" ? "fn" : "group");
      out.push({ t: "(" });
      i++;
      continue;
    }
    if (c === ")") { parens.pop(); out.push({ t: ")" }); i++; continue; }
    if (c === ",") { out.push({ t: "," }); i++; continue; }
    throw new Error(`Unexpected character "${c}"`);
  }
  return out;
}

const FUNCS: Record<string, (xs: number[]) => number> = {
  sum: (xs) => xs.reduce((a, b) => a + b, 0),
  avg: (xs) => xs.reduce((a, b) => a + b, 0) / xs.length,
  mean: (xs) => xs.reduce((a, b) => a + b, 0) / xs.length,
  min: (xs) => Math.min(...xs),
  max: (xs) => Math.max(...xs),
  abs: (xs) => Math.abs(xs[0]),
  floor: (xs) => Math.floor(xs[0]),
  ceil: (xs) => Math.ceil(xs[0]),
  round: (xs) => {
    const f = 10 ** (xs[1] ?? 0);
    return Math.round(xs[0] * f) / f;
  },
  pct: (xs) => (xs[0] / xs[1]) * 100,
};

export function evaluate(expression: string): number {
  if (expression.length > 500) throw new Error("Expression too long");
  const toks = tokenize(expression);
  let p = 0;
  const peek = () => toks[p];
  const eat = () => toks[p++];

  function primary(): number {
    const tk = eat();
    if (!tk) throw new Error("Unexpected end of expression");
    if (tk.t === "num") return tk.v;
    if (tk.t === "op" && tk.v === "-") return -factor();
    if (tk.t === "op" && tk.v === "+") return factor();
    if (tk.t === "(") {
      const v = expr();
      if (eat()?.t !== ")") throw new Error("Missing )");
      return v;
    }
    if (tk.t === "id") {
      const fn = FUNCS[tk.v];
      if (!fn) throw new Error(`Unknown function "${tk.v}"`);
      if (eat()?.t !== "(") throw new Error(`Expected ( after ${tk.v}`);
      const args: number[] = [];
      if (peek()?.t !== ")") {
        args.push(expr());
        while (peek()?.t === ",") { eat(); args.push(expr()); }
      }
      if (eat()?.t !== ")") throw new Error("Missing )");
      if (!args.length) throw new Error(`${tk.v}() needs arguments`);
      return fn(args);
    }
    throw new Error("Unexpected token");
  }
  function factor(): number {
    let v = primary();
    while (peek()?.t === "op" && (peek() as { v: string }).v === "%") { eat(); v = v / 100; }
    if (peek()?.t === "op" && (peek() as { v: string }).v === "^") { eat(); v = v ** factor(); }
    return v;
  }
  function term(): number {
    let v = factor();
    while (peek()?.t === "op" && "*/".includes((peek() as { v: string }).v)) {
      const op = (eat() as { v: string }).v;
      const r = factor();
      if (op === "/" && r === 0) throw new Error("Division by zero");
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }
  function expr(): number {
    let v = term();
    while (peek()?.t === "op" && "+-".includes((peek() as { v: string }).v)) {
      const op = (eat() as { v: string }).v;
      const r = term();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  const v = expr();
  if (p < toks.length) throw new Error("Unexpected trailing input");
  if (!Number.isFinite(v)) throw new Error("Result is not finite");
  return v;
}
