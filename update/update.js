// Downloads the latest MLE Season 20 results and recounts the odds for every bracket that changed.
//   node update/update.js          recount only what changed
//   node update/update.js --all    recount every bracket (slow: use after editing engine.js)
//   node update/update.js --force  accept the download even if many results disappeared
const fs = require('fs'), path = require('path'), os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { countAll } = require('../site/engine.js');

const SEASON = 'Season 20', SOURCE = 'https://sprocket-public-datasets.nyc3.cdn.digitaloceanspaces.com/datasets/', ROUNDS = 'rounds_s20';
const DATA = path.join(__dirname, '..', 'site', 'data');
const LEAGUES = ['Foundation League', 'Academy League', 'Champion League', 'Master League', 'Premier League'];
const TEAMS = {
  North: { Arctic: ['Foxes', 'Puffins', 'Sabres', 'Tyrants'], Mystic: ['Comets', 'Eclipse', 'Spectre', 'Wizards'] },
  South: { Sky: ['Aviators', 'Hive', 'Hurricanes', 'Jets'], Storm: ['Blizzard', 'Lightning', 'Shadow', 'Wolves'] },
  West: { Tropic: ['Ducks', 'Hawks', 'Pirates', 'Sharks'], Volcanic: ['Demolition', 'Dodgers', 'Elite', 'Flames'] },
  East: { Forge: ['Express', 'Knights', 'Outlaws', 'Spartans'], Sun: ['Bears', 'Bulls', 'Pandas', 'Rhinos'] }
};

if (!isMainThread) parentPort.on('message', g => parentPort.postMessage({ name: g.name, odds: odds(g.m) }));
else main().catch(e => { console.error('Update stopped, the site was left as it was.\n' + (e.stack || e)); process.exit(1); });

// Exact odds for one bracket under both weightings.
function odds(m) {
  const open = m.map((_, i) => i).filter(i => m[i][0] >= 8 && m[i][3] == null), out = {};
  const u = countAll(m, open, false), c = countAll(m, open, true);
  for (const [r, W] of [[u, [1, 1, 1, 1, 1, 1]], [c, [1, 5, 10, 10, 5, 1]]]) for (const [k, want] of [['q', 4], ['d', 2]]) {
    let sum = 0;
    for (const row of r[k]) { let a = 0, b = 0; row.forEach((v, p) => { if (v == null) return; const w = W[Math.floor(p / 36)] * W[Math.floor(p / 6) % 6] * W[p % 6]; a += v * w; b += w; }); sum += a / b; }
    if (Math.abs(sum - want) > 1e-6) throw Error(`Count check failed: ${sum} teams instead of ${want}`);
  }
  // both weightings must agree on what is certain
  for (const k of ['q', 'd']) u[k].forEach((row, t) => row.forEach((v, p) => { if (v === 0 || v === 1) c[k][t][p] = v; else if (c[k][t][p] === 1) c[k][t][p] = .9999999; }));
  const r = p => p == null || p === 0 || p === 1 ? p : Math.min(+p.toPrecision(7), .9999999), f = x => x.map(a => a.map(v => Array.isArray(v) ? v.map(r) : r(v)));
  for (const [n, x] of [['u', u], ['c', c]]) out[n] = { q: f(x.q), d: f(x.d), m: f(x.m) };
  // Results that are missing or don't add up to five games: how far could each team's odds move once the real score is known?
  const avg = row => { const v = row.filter(x => x != null); return +(v.reduce((a, b) => a + b) / v.length).toFixed(5); }, gaps = [];
  m.forEach((x, i) => {
    if (x[3] == null ? x[0] >= 8 : x[3] + x[4] === 5) return;
    const all = [0, 1, 2, 3, 4, 5].map(k => { const q = countAll(m.map((y, j) => j === i ? [x[0], x[1], x[2], k, 5 - k, x[5], x[6]] : y), open, false).q; return [avg(q[x[1]]), avg(q[x[2]])]; });
    gaps.push({ i, now: [avg(u.q[x[1]]), avg(u.q[x[2]])], lo: [0, 1].map(t => Math.min(...all.map(a => a[t]))), hi: [0, 1].map(t => Math.max(...all.map(a => a[t]))) });
  });
  if (gaps.length) out.gaps = gaps;
  return out;
}

// Remembers each team's odds at the end of the previous match, so the site can show how they moved.
function trackChange(groups, list) {
  const file = path.join(DATA, 'change.json'), H = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { week: 0, b: {} }, before = JSON.stringify(H);
  const done = Math.max(0, ...groups.filter(g => g.parent_group_title === SEASON && +g.end < Date.now()).map(g => +g.match_group_title.slice(6)));
  const week = Math.max(H.week, list.some(b => b.head.m.some(m => m[0] === done + 1 && m[3] != null)) ? done + 1 : done), next = week > H.week; H.week = week;
  for (const b of list) { const d = JSON.parse(fs.readFileSync(b.file, 'utf8')), h = H.b[b.name] ||= {}; for (const [k, W] of [['u', [1, 1, 1, 1, 1, 1]], ['c', [1, 5, 10, 10, 5, 1]]]) {
    const cur = d[k].q.map(row => { let a = 0, n = 0; row.forEach((v, p) => { if (v == null) return; const w = W[Math.floor(p / 36)] * W[Math.floor(p / 6) % 6] * W[p % 6]; a += v * w; n += w; }); return +(a / n).toFixed(4); });
    h[k] = { prev: !h[k] ? cur : next ? h[k].cur : h[k].prev, cur }; } }
  const text = JSON.stringify(H); if (text !== before) fs.writeFileSync(file, text);
}

// The note under the site's title: every questionable result, with each team's odds now and the range they could fall in.
function gapList(list) {
  return list.flatMap(b => (JSON.parse(fs.readFileSync(b.file, 'utf8')).gaps || []).map(g => { const m = b.head.m[g.i], [l, mode] = b.name.split('-'), T = b.head.teams;
    return { bracket: `${l[0].toUpperCase() + l.slice(1)} ${mode[0].toUpperCase() + mode.slice(1)}`, match: m[0], listed: m[3] == null ? null : `${m[3]}-${m[4]}`, teams: [0, 1].map(t => [T[m[1 + t]], g.now[t], g.lo[t], g.hi[t]]) }; }));
}

async function download(name) {
  if (process.env.MLE_LOCAL) return JSON.parse(fs.readFileSync(path.join(process.env.MLE_LOCAL, name + '.json'))); // for testing
  for (let i = 0; ; i++) try {
    const r = await fetch(`${SOURCE}${name}.json?t=${Date.now()}`, { signal: AbortSignal.timeout(60000) }); // ?t= skips stale cached copies
    if (!r.ok) throw Error(`${name}: HTTP ${r.status}`);
    const d = await r.json(); if (!Array.isArray(d) || !d.length) throw Error(`${name}: empty file`); return d;
  } catch (e) { if (i === 3) throw e; await new Promise(f => setTimeout(f, 5000 * (i + 1))); }
}

function brackets(matches, groups, rounds, fixes) {
  const week = new Map(groups.filter(g => g.parent_group_title === SEASON && /^Match \d+$/.test(g.match_group_title)).map(g => [g.match_group_id, +g.match_group_title.slice(6)]));
  const goals = new Map(); for (const r of rounds) { const g = goals.get(r.match_id) || [0, 0]; g[0] += r['Home Goals'] || 0; g[1] += r['Away Goals'] || 0; goals.set(r.match_id, g); }
  const mine = matches.filter(m => week.has(m.match_group_id)).sort((a, b) => week.get(a.match_group_id) - week.get(b.match_group_id) || a.match_id - b.match_id);
  const out = [], used = new Set();
  for (const lg of LEAGUES) for (const mode of ['Doubles', 'Standard']) for (const sd in TEAMS) {
    const div = Object.keys(TEAMS[sd]), teams = div.flatMap(d => TEAMS[sd][d]), ms = mine.filter(m => m.league === lg && m.game_mode === mode && teams.includes(m.home));
    if (!ms.length) continue;
    const name = `${lg.split(' ')[0]}-${mode}-${sd}`.toLowerCase(), fixed = [];
    if (ms.length !== 40 || ms.some(m => !teams.includes(m.away))) throw Error(`${name}: expected 40 matches inside the bracket, found ${ms.length}`);
    const m = ms.map(x => {
      const wk = week.get(x.match_group_id), none = !x.winning_team || x.winning_team.startsWith('Not Played'), site = none ? null : [x.home_wins, x.away_wins]; let s = site;
      fixes.forEach((c, i) => {
        if (c.league !== lg || c.mode !== mode || c.match !== wk || !c.teams.includes(x.home) || !c.teams.includes(x.away)) return;
        used.add(i); const f = c.teams[0] === x.home ? c.score : [c.score[1], c.score[0]]; if (site && site[0] === f[0] && site[1] === f[1]) return;
        s = f; fixed.push(`Match ${wk} ${x.home} vs. ${x.away} is set to ${f[0]}-${f[1]} (the MLE stats site ${site ? `lists ${site[0]}-${site[1]}` : 'has no result'})`);
      });
      if (wk >= 8 && s && s[0] + s[1] !== 5) console.warn(`Note: ${name} Match ${wk} ${x.home} vs. ${x.away} is listed as ${s.join('-')}`);
      return [wk, teams.indexOf(x.home), teams.indexOf(x.away), s ? s[0] : null, s ? s[1] : null, ...(goals.get(x.match_id) || [0, 0])];
    });
    out.push({ name, head: { fixed: fixed.length ? fixed : undefined, sd, div, teams, m } });
  }
  if (out.length !== 32) throw Error(`Expected 32 brackets, found ${out.length}`);
  fixes.forEach((c, i) => { if (!used.has(i)) throw Error(`corrections.json entry ${i + 1} matches no game: ${JSON.stringify(c)}`); });
  return out;
}

function status(groups, list) {
  const now = Date.now(), wk = groups.filter(g => g.parent_group_title === SEASON).map(g => ({ n: +g.match_group_title.slice(6), end: +g.end })).sort((a, b) => a.n - b.n);
  const all = list.flatMap(b => b.head.m), done = Math.max(0, ...wk.filter(w => w.end < now).map(w => w.n)), next = all.filter(m => m[0] === done + 1), got = next.filter(m => m[3] != null).length;
  return got ? `Match ${done + 1} in progress, ${got} of ${next.length} results in` : `Results through Match ${done}`;
}

async function main() {
  const [matches, groups, rounds] = [await download('matches'), await download('match_groups'), await download(ROUNDS)];
  const fixes = JSON.parse(fs.readFileSync(path.join(__dirname, 'corrections.json'), 'utf8')), list = brackets(matches, groups, rounds, fixes);
  const played = m => m.filter(x => x[3] != null).length, all = process.argv.includes('--all'); let before = 0, after = 0;
  const todo = list.filter(b => {
    b.file = path.join(DATA, b.name + '.json'); after += played(b.head.m); if (!fs.existsSync(b.file)) return true;
    const { u, c, gaps, ...old } = JSON.parse(fs.readFileSync(b.file, 'utf8')); before += played(old.m); return all || JSON.stringify(old) !== JSON.stringify(b.head);
  });
  if (after < before - 8 && !process.argv.includes('--force')) throw Error(`The download has ${after} results but the site already has ${before}. Something looks wrong with the data.`);
  console.log(`${after} results. ${todo.length} of ${list.length} brackets changed.`);
  const queue = todo.slice(), byName = new Map(todo.map(b => [b.name, b]));
  await Promise.all(Array.from({ length: Math.min(queue.length, os.cpus().length) }, () => new Promise((ok, bad) => {
    const w = new Worker(__filename), next = () => { const b = queue.shift(); if (b) w.postMessage({ name: b.name, m: b.head.m }); else { w.terminate(); ok(); } };
    w.on('error', bad); w.on('message', r => { const b = byName.get(r.name); b.text = JSON.stringify({ ...b.head, ...r.odds }); console.log('counted', r.name); next(); }); next();
  })));
  for (const b of todo) fs.writeFileSync(b.file, b.text); // written only once every bracket has passed
  trackChange(groups, list);
  const mf = path.join(DATA, 'meta.json'), old = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : {}, text = status(groups, list), gaps = gapList(list);
  if (todo.length || old.status !== text || JSON.stringify(old.gaps) !== JSON.stringify(gaps)) fs.writeFileSync(mf, JSON.stringify({ status: text, updated: todo.length || !old.updated ? new Date().toISOString() : old.updated, gaps }));
  fs.writeFileSync(path.join(DATA, 'checked.json'), JSON.stringify({ at: new Date().toISOString() })); // time of this check, not saved to the repository
}
