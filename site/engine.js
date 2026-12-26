// Standings, tiebreakers and exact counting for one super division (8 teams: 0-3 are the first division, 4-7 the second).
// A match is [week, home, away, homeWins|null, awayWins|null, homeGoals, awayGoals].
// Ranking follows MLE rulebook 1.7 to 1.9: games won, then series won %, head-to-head, games won %, division games won %.
// Anything still tied after that is a Best of Five (rule 1.9.5.1) and is counted as an even chance.
const sameDiv = (a, b) => (a >> 2) === (b >> 2);

function makeEngine(matches, open) {
  const isOpen = new Set(open), z = () => Array(8).fill(0), W = z(), G = z(), SW = z(), SP = z(), GD = z(), DW = z(), DG = z(), H = Array.from({ length: 8 }, z);
  // records a division or cross-division result for everything except total games won and series won
  const add = (h, a, x, y) => { H[h][a] += x; H[a][h] += y; if (sameDiv(h, a)) { DW[h] += x; DW[a] += y; DG[h] += x + y; DG[a] += x + y; } };
  matches.forEach(([, h, a, x, y, p, q], i) => {
    if (isOpen.has(i)) { G[h] += 5; G[a] += 5; SP[h]++; SP[a]++; return; }
    if (x == null) return;
    W[h] += x; W[a] += y; G[h] += x + y; G[a] += x + y; SP[h]++; SP[a]++; if (x > y) SW[h]++; if (y > x) SW[a]++;
    GD[h] += p - q; GD[a] += q - p; add(h, a, x, y);
  });
  const top = (S, f) => { const v = S.map(f), m = Math.max(...v); return S.filter((_, i) => v[i] > m - 1e-9); }, rate = (a, b) => b ? a / b : 0;
  // Teams level on games won and series won %: who is first? Returns one team, or several if only a Best of Five can split them.
  function first(S) {
    for (;;) {
      if (S.length === 1) return S;
      if (S.length === 2) { const [a, b] = S; if (H[a][b] !== H[b][a]) return [H[a][b] > H[b][a] ? a : b]; }
      else {
        const sweep = S.find(t => S.every(u => u === t || H[t][u] > H[u][t])); if (sweep !== undefined) return [sweep];
        const left = S.filter(t => !S.every(u => u === t || H[t][u] < H[u][t])); if (left.length < S.length) { S = left; continue; }
      }
      let C = top(S, t => 1 / (G[t] || 1)); if (C.length < S.length) { S = C; continue; } // same wins, so fewer games is a better %
      C = top(S, t => rate(DW[t], DG[t])); if (C.length < S.length) { S = C; continue; }
      return S;
    }
  }
  // every possible order of a tied group, as [order, chance]
  function orders(S) {
    if (S.length < 2) return [[S, 1]];
    const F = first(S), out = []; for (const t of F) for (const [o, c] of orders(S.filter(u => u !== t))) out.push([[t, ...o], c / F.length]); return out;
  }
  const cmp = (a, b) => W[b] - W[a] || rate(SW[b], SP[b]) - rate(SW[a], SP[a]);
  // current standings order of a division (goal difference splits anything the rules leave tied)
  function order(d) {
    const S = [0, 1, 2, 3].map(i => i + 4 * d).sort(cmp), out = [];
    while (S.length) { const g = S.filter(t => Math.abs(cmp(S[0], t)) < 1e-9), F = first(g).slice().sort((a, b) => GD[b] - GD[a]); out.push(F[0]); S.splice(S.indexOf(F[0]), 1); }
    return out;
  }
  const ops = open.map(i => ({ i, h: matches[i][1], a: matches[i][2], div: sameDiv(matches[i][1], matches[i][2]) }));
  return { W, G, SW, SP, GD, H, DW, DG, add, orders, order, ops };
}

// Everything the count needs. fair=false: every scoreline equally likely. fair=true: every game a coin flip.
function prepare(matches, open, fair, light) {
  const e = makeEngine(matches, open), BIN = fair ? [1, 5, 10, 10, 5, 1] : [1, 1, 1, 1, 1, 1], ALL = fair ? 32 : 6;
  const cross = e.ops.filter(o => !o.div).sort((a, b) => a.i - b.i), dv = [0, 1].map(d => e.ops.filter(o => o.div && (o.h >> 2) === d));
  const n = dv.map(l => 6 ** l.length), wt = n.map((N, d) => Array.from({ length: N }, (_, x) => { let w = 1; for (const _m of dv[d]) { w *= BIN[x % 6]; x = Math.floor(x / 6); } return w; }));
  // (games won, series won %) as one small integer
  const val = (t, w, s) => (e.W[t] + w) * 1000 + Math.round(999 * (e.SP[t] ? (e.SW[t] + s) / e.SP[t] : 0)), all = new Set();
  for (let t = 0; t < 8; t++) for (let w = 0; w <= 15; w++) for (let s = 0; s <= 3; s++) all.add(val(t, w, s));
  const rk = new Map([...all].sort((a, b) => a - b).map((v, i) => [v, i])), key = Array.from({ length: 8 }, (_, t) => Array.from({ length: 64 }, (_, j) => rk.get(val(t, j >> 2, j & 3))));
  // A team's cross-division results as one additive number: wins + 2 per series won, which is unique for up to two matches.
  const rad = Array(8).fill(1), mul = Array(8).fill(0); for (const o of cross) { rad[o.h] += 7; rad[o.a] += 7; }
  // Division order for every combination of results. A negative entry points into `lists`: [how many, order, order, ...], all equally likely.
  const tab = [], lists = [];
  for (const d of [0, 1]) {
    const b = 4 * d; let size = 1; for (let i = 3; i >= 0; i--) { mul[b + i] = size; size *= rad[b + i]; }
    const T = new Int32Array(light ? 0 : size * n[d]), L = [];
    for (let x = 0; x < n[d] && !light; x++) {
      const save = [e.H.map(r => r.slice()), e.DW.slice(), e.DG.slice()], ew = [0, 0, 0, 0], es = [0, 0, 0, 0]; let y = x;
      for (const o of dv[d]) { const k = y % 6; y = (y - k) / 6; e.add(o.h, o.a, k, 5 - k); ew[o.h - b] += k; ew[o.a - b] += 5 - k; es[(k > 2 ? o.h : o.a) - b]++; }
      const memo = {}, tied = S => memo[S] ||= e.orders(S.map(i => i + b)).map(([o, c]) => [o.map(t => t - b), c]), K = [0, 1, 2, 3].map(i => Int32Array.from({ length: rad[b + i] }, (_, c) => { const s = Math.floor(c / 5); return key[b + i][Math.min(15, c - 2 * s + ew[i]) << 2 | Math.min(3, s + es[i])]; }));
      for (let c = 0; c < size; c++) {
        const S = [0, 1, 2, 3], v = S.map(i => K[i][Math.floor(c / mul[b + i]) % rad[b + i]]); S.sort((p, q) => v[q] - v[p]);
        const tail = v[S[1]] << 6 | v[S[2]] << 17, pack = o => o[0] | o[1] << 2 | o[2] << 4 | tail, ix = c * n[d] + x;
        if (v[S[0]] !== v[S[1]] && v[S[1]] !== v[S[2]] && v[S[2]] !== v[S[3]]) { T[ix] = pack(S); continue; }
        let A = [[[], 1]]; for (let i = 0; i < 4;) { let j = i + 1; while (j < 4 && v[S[j]] === v[S[i]]) j++; const g = tied(S.slice(i, j).sort()); A = A.flatMap(([o, p]) => g.map(([q, r]) => [[...o, ...q], p * r])); i = j; }
        if (A.length === 1) { T[ix] = pack(A[0][0]); continue; }
        const N = [2, 3, 4, 6, 8, 12, 24].find(N => A.every(([, p]) => Math.abs(p * N - Math.round(p * N)) < 1e-9)), l = A.flatMap(([o, p]) => Array(Math.round(p * N)).fill(pack(o)));
        T[ix] = -L.length - 1; L.push(l.length, ...l);
      }
      save[0].forEach((r, i) => r.forEach((w, j) => e.H[i][j] = w)); save[1].forEach((w, i) => e.DW[i] = w); save[2].forEach((w, i) => e.DG[i] = w);
    }
    tab.push(T); lists.push(Int32Array.from(L));
  }
  // cross-division ties: 1 if the first division's team wins it. `coins` are pairs that never met and need a Best of Five.
  const beat = new Uint8Array(16), coins = [];
  for (let a = 0; a < 4; a++) for (let b = 4; b < 8; b++) { const i = a * 4 + b - 4; if (e.H[a][b] !== e.H[b][a]) beat[i] = +(e.H[a][b] > e.H[b][a]); else if (e.G[a] !== e.G[b]) beat[i] = +(e.G[a] < e.G[b]); else if (!cross.some(o => o.h === a && o.a === b || o.h === b && o.a === a)) coins.push(i); }
  // each team's path digits: wins in weeks 8, 9, 10 (fixed when that match already has a result)
  const place = { 8: 36, 9: 6, 10: 1 }, fix = Array(8).fill(0), openSet = new Set(open);
  matches.forEach((m, i) => { if (m[0] >= 8 && !openSet.has(i)) { fix[m[1]] += (m[3] || 0) * place[m[0]]; fix[m[2]] += (m[4] || 0) * place[m[0]]; } });
  const NM = open.length, mi = new Map(open.map((v, i) => [v, i])), nc = cross.length, NC = 6 ** nc, own = Array(8).fill(0); for (const o of e.ops) { own[o.h]++; own[o.a]++; }
  return { e, matches, open, BIN, ALL, cross, dv, n, wt, tab, lists, mul, beat, coins, place, fix, NM, mi, nc, NC, own };
}

// Adds up the outcomes numbered s0 to s1 (so the work can be split between workers).
function tally(P, s0, s1, progress) {
  const { matches, BIN, cross, dv, n, wt, tab, lists, mul, beat, coins, place, fix, NM, mi, nc } = P;
  const Q = new Float64Array(8 * 216), D = new Float64Array(8 * 216), M = new Float64Array(8 * NM * 6), dig = new Int32Array(nc), tot = new Float64Array(8), path = new Int32Array(8);
  const off = [0, 1].map(d => Array.from({ length: 4 }, (_, i) => Int32Array.from({ length: n[d] }, (_, x) => { let p = 0; for (const o of dv[d]) { const k = x % 6; x = Math.floor(x / 6); if (o.h === i + 4 * d) p += k * place[matches[o.i][0]]; if (o.a === i + 4 * d) p += (5 - k) * place[matches[o.i][0]]; } return p; })));
  // rows for one division: result number, packed order, weight (ties needing a Best of Five take several rows)
  const big = [0, 1].map(d => n[d] * 24), X = big.map(b => new Int32Array(b)), O = big.map(b => new Int32Array(b)), V = big.map(b => new Float64Array(b)), cnt = [0, 0];
  const t3 = big.map(b => new Float64Array(b * 3)), t36 = big.map(b => new Float64Array(b * 36)), cp = cross.map(o => place[matches[o.i][0]]), add = [0, 1, 2, 5, 6, 7];
  const fill = (d, c) => { const T = tab[d], L = lists[d], w = wt[d], x = X[d], o = O[d], v = V[d]; let r = 0; for (let i = 0; i < n[d]; i++) { const p = T[c + i]; if (p >= 0) { x[r] = i; o[r] = p; v[r++] = w[i]; } else { const l = L[-p - 1]; for (let j = 0; j < l; j++) { x[r] = i; o[r] = L[j - p]; v[r++] = w[i] / l; } } } cnt[d] = r; };
  for (let s = s0; s < s1; s++) {
    let v = s, ca = 0, cb = 0, cw = 1; for (let t = 0; t < 8; t++) path[t] = fix[t];
    for (let i = 0; i < nc; i++) {
      const k = v % 6; v = (v - k) / 6; dig[i] = k; cw *= BIN[k]; const { h, a } = cross[i];
      if (h < 4) { ca += add[k] * mul[h]; cb += add[5 - k] * mul[a]; beat[h * 4 + a - 4] = k > 2 ? 1 : 0; } else { cb += add[k] * mul[h]; ca += add[5 - k] * mul[a]; beat[a * 4 + h - 4] = k > 2 ? 0 : 1; }
      path[h] += k * cp[i]; path[a] += (5 - k) * cp[i];
    }
    fill(0, ca * n[0]); fill(1, cb * n[1]); const NA = cnt[0], NB = cnt[1], [xA, xB] = X, [oA, oB] = O, [vA, vB] = V, [ta, tb] = t3, [xa, xb] = t36; tot.fill(0);
    for (let flip = 0; flip < 1 << coins.length; flip++) {
      for (let i = 0; i < coins.length; i++) beat[coins[i]] = flip >> i & 1;
      ta.fill(0, 0, NA * 3); tb.fill(0, 0, NB * 3); xa.fill(0, 0, NA * 36); xb.fill(0, 0, NB * 36);
      for (let i = 0; i < NA; i++) {
        const p = oA[i], x = xA[i], a1 = p >> 2 & 3, a2 = p >> 4 & 3, k1 = p >> 6 & 2047, k2 = p >> 17, wx = vA[i], i3 = i * 3, i36 = i * 36, xg = x % 6 * 3, xh = 18 + (x / 6 | 0) * 3;
        for (let j = 0; j < NB; j++) {
          const q = oB[j], y = xB[j], b1 = q >> 2 & 3, r1 = q >> 6 & 2047; let ty; // 0: both spots to the first division, 1: one each, 2: both to the second
          if (k1 > r1 || (k1 === r1 && beat[a1 * 4 + b1])) ty = k2 > r1 || (k2 === r1 && beat[a2 * 4 + b1]) ? 0 : 1;
          else { const r2 = q >> 17; ty = k1 > r2 || (k1 === r2 && beat[a1 * 4 + (q >> 4 & 3)]) ? 1 : 2; }
          const wy = vB[j], j36 = j * 36; ta[i3 + ty] += wy; tb[j * 3 + ty] += wx;
          xa[i36 + y % 6 * 3 + ty] += wy; xa[i36 + 18 + (y / 6 | 0) * 3 + ty] += wy; xb[j36 + xg + ty] += wx; xb[j36 + xh + ty] += wx;
        }
      }
      const W0 = cw / (1 << coins.length);
      for (let d = 0; d < 2; d++) {
        const T = t3[d], xx = t36[d], b = 4 * d, far = d ? 0 : 2, near = 2 - far, L = dv[d], F = dv[1 - d], ol = F.length;
        for (let i = 0; i < cnt[d]; i++) {
          const p = O[d][i], x = X[d][i], z = i * 3, un = T[z] + T[z + 1] + T[z + 2], W = W0 * V[d][i];
          for (let r = 0; r < 3; r++) {
            const u = p >> (2 * r) & 3, t = b + u, uq = (r === 0 ? un : r === 1 ? T[z + near] + T[z + 1] : T[z + near]) * W, ix = t * 216 + path[t] + off[d][u][x];
            Q[ix] += uq; if (r === 0) D[ix] += uq; tot[t] += uq; let y = x;
            for (let l = 0; l < L.length; l++) { M[(t * NM + mi.get(L[l].i)) * 6 + y % 6] += uq; y = (y - y % 6) / 6; }
            for (let l = 0; l < ol; l++) for (let k = 0; k < 6; k++) { const g = i * 36 + l * 18 + k * 3; M[(t * NM + mi.get(F[l].i)) * 6 + k] += (r === 0 ? xx[g] + xx[g + 1] + xx[g + 2] : r === 1 ? xx[g + 1] + xx[g + near] : xx[g + near]) * W; }
          }
        }
      }
    }
    for (let i = 0; i < nc; i++) for (let t = 0; t < 8; t++) M[(t * NM + mi.get(cross[i].i)) * 6 + dig[i]] += tot[t];
    if (progress && (s & 4095) === 4095) progress(4096);
  }
  return { Q, D, M };
}

// Turns tallies into odds given each path (null = path no longer possible). q: qualify, d: win division, m: qualify given each result of each open match.
function finish(P, { Q, D, M }) {
  const { e, matches, open, BIN, ALL, place, fix, NM, own } = P, sure = v => v > 1 - 1e-11 ? 1 : v;
  const out = { total: 6 ** NM, q: [], d: [], m: [] };
  for (let t = 0; t < 8; t++) {
    const mine = e.ops.filter(o => o.h === t || o.a === t).map(o => place[matches[o.i][0]]), den = ALL ** (NM - own[t]), q = [], dd = [];
    for (let p = 0; p < 216; p++) {
      let w = 1, r = p; for (const pl of [36, 6, 1]) { const k = Math.floor(r / pl); r %= pl; if (mine.includes(pl)) w *= BIN[k]; else if (k !== Math.floor(fix[t] / pl) % 6) w = 0; }
      q.push(w ? sure(Q[t * 216 + p] / w / den) : null); dd.push(w ? sure(D[t * 216 + p] / w / den) : null);
    }
    out.q.push(q); out.d.push(dd);
    out.m.push(open.map((_, m) => [0, 1, 2, 3, 4, 5].map(k => sure(M[(t * NM + m) * 6 + k] / BIN[k] / ALL ** (NM - 1)))));
  }
  return out;
}
function countAll(matches, open, fair) { const P = prepare(matches, open, fair); return finish(P, tally(P, 0, P.NC)); }
if (typeof module !== 'undefined') module.exports = { makeEngine, countAll, prepare, tally, finish };
