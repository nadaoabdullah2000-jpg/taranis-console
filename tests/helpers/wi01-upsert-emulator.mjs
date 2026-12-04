/* A small, strict evaluator for the INSERT ... ON CONFLICT (record_key) DO UPDATE SET ... that WI 01 "Build Mandate SQL"
   generates, so a test can say what an existing row looks like AFTER a re-run, without a database.
   It understands only the forms the node writes today: EXCLUDED.col, wi_mandates.col, NOW(), literals,
   COALESCE(a,b) and CASE WHEN <cond> THEN a ELSE b END, where <cond> is col = literal, col IS NULL or a boolean column.
   Anything else throws, so a new kind of expression in the upsert cannot slip past the tests unread.
   SQL three-valued logic: a comparison with NULL is not true, so CASE falls to ELSE. */

// Split on top-level commas (outside quotes and parentheses).
export function splitTop(s) {
  const out = []; let depth = 0, cur = '', inQ = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) { cur += c; if (c === "'") { if (s[i + 1] === "'") { cur += "'"; i++; } else inQ = false; } continue; }
    if (c === "'") { inQ = true; cur += c; continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

// Read a SQL literal as the node writes it.
function literal(t) {
  t = t.trim();
  if (t === 'NULL') return null;
  if (t === 'NOW()') return '<now>';
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  let m = /^'((?:[^']|'')*)'::jsonb$/.exec(t); if (m) return { json: m[1].replace(/''/g, "'") };
  m = /^'((?:[^']|'')*)'$/.exec(t); if (m) return m[1].replace(/''/g, "'");
  throw new Error('literal not understood: ' + t);
}

// The INSERT part: column -> incoming (EXCLUDED) value.
export function incomingOf(sql) {
  const a = sql.indexOf('INSERT INTO wi_mandates (');
  if (a < 0) throw new Error('no INSERT INTO wi_mandates');
  const cols0 = a + 'INSERT INTO wi_mandates ('.length;
  const cols1 = sql.indexOf(') VALUES (', cols0);
  const vals0 = cols1 + ') VALUES ('.length;
  const vals1 = sql.indexOf(') ON CONFLICT (record_key) DO UPDATE SET ', vals0);
  if (cols1 < 0 || vals1 < 0) throw new Error('INSERT shape not understood');
  const cols = sql.slice(cols0, cols1).split(',').map(x => x.trim());
  const vals = splitTop(sql.slice(vals0, vals1));
  if (cols.length !== vals.length) throw new Error('columns ' + cols.length + ' vs values ' + vals.length);
  const row = {}; cols.forEach((c, i) => { row[c] = literal(vals[i]); });
  return row;
}

// The SET part: column -> expression text (in the order written).
export function assignmentsOf(sql) {
  const a = sql.indexOf(') ON CONFLICT (record_key) DO UPDATE SET ') + ') ON CONFLICT (record_key) DO UPDATE SET '.length;
  const b = sql.indexOf(' RETURNING ', a);
  const out = {};
  for (const part of splitTop(sql.slice(a, b))) {
    const k = part.indexOf('=');
    out[part.slice(0, k).trim()] = part.slice(k + 1).trim();
  }
  return out;
}

const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

function evalExpr(t, ctx) {
  t = t.trim();
  let m;
  if ((m = /^COALESCE\(([\s\S]*)\)$/.exec(t))) {
    const [x, y] = splitTop(m[1]);
    const v = evalExpr(x, ctx);
    return v !== null && v !== undefined ? v : evalExpr(y, ctx);
  }
  if (/^CASE WHEN /.test(t)) {
    const i = t.indexOf(' THEN '), j = t.lastIndexOf(' ELSE '), k = t.lastIndexOf(' END');
    if (i < 0 || j < 0 || k !== t.length - 4) throw new Error('CASE shape not understood: ' + t);
    return evalCond(t.slice('CASE WHEN '.length, i), ctx) === true
      ? evalExpr(t.slice(i + 6, j), ctx) : evalExpr(t.slice(j + 6, k), ctx);
  }
  return evalAtom(t, ctx);
}
function evalAtom(t, ctx) {
  t = t.trim();
  let m;
  if ((m = /^EXCLUDED\.(\w+)$/.exec(t))) return ctx.excluded[m[1]] === undefined ? null : ctx.excluded[m[1]];
  if ((m = /^wi_mandates\.(\w+)$/.exec(t))) return ctx.existing[m[1]] === undefined ? null : ctx.existing[m[1]];
  return literal(t);
}
function evalCond(t, ctx) {
  t = t.trim();
  let m;
  if ((m = /^(\S+) IS NULL$/.exec(t))) return evalAtom(m[1], ctx) === null;
  if ((m = /^(\S+) = ([\s\S]+)$/.exec(t))) {
    const l = evalAtom(m[1], ctx), r = evalAtom(m[2], ctx);
    if (l === null || r === null) return null;      // unknown: not true
    return same(l, r);
  }
  if (/^(EXCLUDED|wi_mandates)\.\w+$/.test(t)) { const v = evalAtom(t, ctx); return v === null ? null : v === true; }
  throw new Error('condition not understood: ' + t);
}

/* What the existing row looks like after the statement: every column the DO UPDATE SET does not name is left as it was;
   updated_at becomes <now>. existing = the stored row (column -> value, same shapes as incomingOf gives). */
export function applyUpsert(sql, existing) {
  const excluded = incomingOf(sql);
  const set = assignmentsOf(sql);
  const after = { ...existing };
  const ctx = { excluded, existing };
  for (const [col, expr] of Object.entries(set)) after[col] = evalExpr(expr, ctx);
  return { after, excluded, set };
}
