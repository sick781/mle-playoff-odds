// "What has to happen" for one team once its own results are fixed. Needs engine.js.
// Checks every combination of the other open matches: 1 = the team is in, 0 = out, 2 = comes down to a Best of Five.
function outcomes(P, t) {
  const { cross, dv, n, tab, lists, mul, coins, mi, nc, NC, NM } = P, beat = P.beat.slice(), add = [0, 1, 2, 5, 6, 7], v = new Uint8Array(6 ** NM), pw = i => 6 ** mi.get(i);
  const off = [0, 1].map(d => Array.from({ length: n[d] }, (_, x) => { let p = 0; for (const o of dv[d]) { p += x % 6 * pw(o.i); x = Math.floor(x / 6); } return p; })), cp = cross.map(o => pw(o.i));
  const mine = t >> 2, me = t & 3, rows = (d, c) => Array.from({ length: n[d] }, (_, x) => { const p = tab[d][c * n[d] + x], L = lists[d]; return p >= 0 ? [p] : Array.from(L.subarray(-p, -p + L[-p - 1])); });
  const inn = (p, q) => {
    const o = mine ? q : p; if ((o & 3) === me) return 1; const second = (o >> 2 & 3) === me; if (!second && (o >> 4 & 3) !== me) return 0;
    const k1 = p >> 6 & 2047, r1 = q >> 6 & 2047, a1 = p >> 2 & 3, b1 = q >> 2 & 3; let ty;
    if (k1 > r1 || (k1 === r1 && beat[a1 * 4 + b1])) { const k2 = p >> 17; ty = k2 > r1 || (k2 === r1 && beat[(p >> 4 & 3) * 4 + b1]) ? 0 : 1; }
    else { const r2 = q >> 17; ty = k1 > r2 || (k1 === r2 && beat[a1 * 4 + (q >> 4 & 3)]) ? 1 : 2; }
    const both = mine ? 2 : 0; return second ? +(ty === 1 || ty === both) : +(ty === both);
  };
  for (let s = 0; s < NC; s++) {
    let c = s, ca = 0, cb = 0, base = 0;
    for (let i = 0; i < nc; i++) { const k = c % 6; c = (c - k) / 6; base += k * cp[i]; const { h, a } = cross[i]; if (h < 4) { ca += add[k] * mul[h]; cb += add[5 - k] * mul[a]; beat[h * 4 + a - 4] = k > 2 ? 1 : 0; } else { cb += add[k] * mul[h]; ca += add[5 - k] * mul[a]; beat[a * 4 + h - 4] = k > 2 ? 0 : 1; } }
    const A = rows(0, ca), B = rows(1, cb);
    for (let x = 0; x < A.length; x++) for (let y = 0; y < B.length; y++) {
      let r = -1; const pa = A[x], pb = B[y];
      for (let f = 0; f < 1 << coins.length; f++) { for (let i = 0; i < coins.length; i++) beat[coins[i]] = f >> i & 1; for (let i = 0; i < pa.length; i++) for (let j = 0; j < pb.length; j++) { const z = inn(pa[i], pb[j]); r = r < 0 || r === z ? z : 2; } }
      v[base + off[0][x] + off[1][y]] = r;
    }
  }
  return v;
}
// Finds groups of results that always give `want`. A route is [[position in the open list, fewest home wins, most home wins], ...].
function routes(v, NM, want) {
  const N = v.length, st = Array.from({ length: NM }, (_, j) => 6 ** j), sum = new Int32Array(N); let total = 0;
  for (let i = 0; i < N; i++) if (v[i] === want) { sum[i] = 1; total++; }
  if (!total || total === N) return { total, N, list: [], covered: total, needs: [] };
  for (const s of st) for (let b = 0; b < N; b += s * 6) for (let i = b + s; i < b + s * 6; i++) sum[i] += sum[i - s];
  const count = (lo, hi) => { let ix = [0], sg = [1]; for (let j = 0; j < NM; j++) { const m = ix.length; for (let i = 0; i < m; i++) { if (lo[j]) { ix.push(ix[i] + (lo[j] - 1) * st[j]); sg.push(-sg[i]); } ix[i] += hi[j] * st[j]; } } let r = 0; for (let i = 0; i < ix.length; i++) r += sg[i] * sum[ix[i]]; return r; };
  const vol = (lo, hi) => lo.reduce((a, l, j) => a * (hi[j] - l + 1), 1), full = (lo, hi) => count(lo, hi) === vol(lo, hi), digs = c => st.map(s => Math.floor(c / s) % 6);
  let seed = 12345; const rnd = m => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 4294967296 * m); };
  // grow one combination into the loosest set of results that still always works
  const grow = c => {
    const lo = digs(c), hi = lo.slice(), or = lo.map((_, j) => j); for (let i = NM - 1; i > 0; i--) { const j = rnd(i + 1);[or[i], or[j]] = [or[j], or[i]]; }
    for (const j of or) { const a = lo[j], b = hi[j]; lo[j] = 0; hi[j] = 5; if (!full(lo, hi)) { lo[j] = a; hi[j] = b; } }
    for (const j of or) { while (hi[j] < 5) { hi[j]++; if (!full(lo, hi)) { hi[j]--; break; } } while (lo[j] > 0) { lo[j]--; if (!full(lo, hi)) { lo[j]++; break; } } }
    return { lo, hi, vol: vol(lo, hi) };
  };
  const pick = () => { for (let k = 0; k < 4000; k++) { const c = rnd(N); if (v[c] === want) return c; } let c = rnd(N); while (v[c] !== want) c = (c + 1) % N; return c; };
  const pool = new Map(), put = b => pool.set(b.lo.join('') + b.hi.join(''), b), S = Array.from({ length: 4000 }, pick), sd = S.map(digs);
  for (let i = 0; i < 450; i++) for (let k = 0; k < 6; k++) put(grow(S[i]));
  const P = [...pool.values()].sort((a, b) => b.vol - a.vol).slice(0, 1200), has = (b, d) => { for (let j = 0; j < NM; j++) if (d[j] < b.lo[j] || d[j] > b.hi[j]) return false; return true; };
  for (const b of P) b.in = sd.reduce((a, d, i) => (has(b, d) && a.push(i), a), []);
  const seen = new Uint8Array(S.length), list = [], done = new Uint8Array(N); let covered = 0;
  const mark = b => { let ix = [0]; for (let j = 0; j < NM; j++) { const nx = []; for (const i of ix) for (let k = b.lo[j]; k <= b.hi[j]; k++) nx.push(i + k * st[j]); ix = nx; } let g = 0; for (const i of ix) if (!done[i]) { done[i] = 1; g++; } covered += g; b.gain = g; list.push(b); };
  while (list.length < 60) { let m = null, mg = 0; for (const b of P) { let g = 0; for (const i of b.in) if (!seen[i]) g++; if (g > mg || (g === mg && g && b.vol > m.vol)) { m = b; mg = g; } } if (!m) break; for (const i of m.in) seen[i] = 1; mark(m); }
  // pick up rarer combinations the sample missed
  for (let c = 0, tries = 0; c < N && covered < total && list.length < 60 && tries < 60; c++) if (v[c] === want && !done[c]) { tries++; let b = grow(c); for (let k = 0; k < 8; k++) { const d = grow(c); if (d.vol > b.vol) b = d; } mark(b); }
  // results that show up in every winning combination
  const needs = []; for (let j = 0; j < NM; j++) { const lo = Array(NM).fill(0), hi = Array(NM).fill(5), ok = [0, 1, 2, 3, 4, 5].filter(k => { lo[j] = hi[j] = k; return count(lo, hi) > 0; }); if (ok.length < 6 && ok.length === ok.at(-1) - ok[0] + 1) needs.push([j, ok[0], ok.at(-1)]); }
  return { total, N, covered, needs, list: list.map(b => ({ share: b.vol / N, c: b.lo.flatMap((l, j) => l || b.hi[j] < 5 ? [[j, l, b.hi[j]]] : []) })) };
}
function explain(matches, open, t) { const P = prepare(matches, open, false), v = outcomes(P, t); return { in: routes(v, P.NM, 1), out: routes(v, P.NM, 0) }; }
if (typeof module !== 'undefined') module.exports = { outcomes, routes, explain };
