// 빠진 선수 점검 (읽기만): 실명 시즌 데이터 (data/seasons) 에서 "실제로는 계속 뛰었을 텐데 명단에서 사라진" 선수 후보를 찾는다
//   ① 사이가 빈 선수: 어느 시즌에 있다가 다음 시즌 어느 리그에도 없고, 몇 시즌 뒤 (4시즌 안) 다시 나오는 선수
//   ② 사라진 주전: 다음 시즌부터 끝까지 없는데, 그 시즌 구단에서 주급 상위 5위 안 · 다음 시즌 나이 31세 이하
// 해외 이적 · 부상 · 하위 리그 임대 같은 진짜 사유도 섞이므로 "확인할 후보" 목록이다
//   node tools/check-missing-players.js [--league esp1] [--top 40]
const fs = require('fs');
const path = require('path');

const SEASONS = path.join(__dirname, '..', 'data', 'seasons');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const leagueFilter = opt('league');
const top = +(opt('top') ?? 40);

const seasons = fs.readdirSync(SEASONS).filter((s) => /^\d{4}-\d{2}$/.test(s)).sort();
const seen = new Map();   // 선수 ID → Map(시즌 → { club, league, wage, rank, birth, name })
for (const s of seasons) {
  for (const lg of fs.readdirSync(path.join(SEASONS, s))) {
    const dir = path.join(SEASONS, s, lg);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json') || f.startsWith('_')) continue;
      const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      const byWage = [...(d.squad || [])].sort((a, b) => (b.wage ?? 0) - (a.wage ?? 0));
      for (const p of d.squad || []) {
        const m = seen.get(p.id) || seen.set(p.id, new Map()).get(p.id);
        if (!m.has(s)) m.set(s, { club: d.club, league: lg, wage: p.wage ?? 0, rank: byWage.indexOf(p) + 1, birth: p.birth, name: p.name });
      }
    }
  }
}

const idx = new Map(seasons.map((s, i) => [s, i]));
const gaps = [];
const vanished = [];
for (const [id, m] of seen) {
  const list = [...m.keys()].sort();
  for (const s of list) {
    const i = idx.get(s);
    const next = seasons[i + 1];
    if (!next || m.has(next)) continue;
    const cur = m.get(s);
    if (leagueFilter && cur.league !== leagueFilter) continue;
    const back = list.find((t) => idx.get(t) > i + 1 && idx.get(t) <= i + 5);
    const age = +next.slice(0, 4) - +String(cur.birth).slice(0, 4);
    if (back) gaps.push({ id, name: cur.name, from: `${s} ${cur.league}/${cur.club}`, missing: seasons.slice(i + 1, idx.get(back)).join(','), back: `${back} ${m.get(back).league}/${m.get(back).club}`, wage: cur.wage });
    else if (!list.some((t) => idx.get(t) > i) && cur.rank <= 5 && age <= 31) vanished.push({ id, name: cur.name, last: `${s} ${cur.league}/${cur.club}`, rank: cur.rank, age, wage: cur.wage });
  }
}

gaps.sort((a, b) => b.wage - a.wage);
vanished.sort((a, b) => b.wage - a.wage);
console.log(`① 사이가 빈 선수 ${gaps.length}명 (주급 높은 순 ${Math.min(top, gaps.length)}명)`);
for (const g of gaps.slice(0, top)) console.log(`  ${g.id}  ${g.from} → 없음 ${g.missing} → ${g.back}`);
console.log(`\n② 사라진 주전 ${vanished.length}명 (주급 높은 순 ${Math.min(top, vanished.length)}명)`);
for (const v of vanished.slice(0, top)) console.log(`  ${v.id}  마지막 ${v.last} (구단 주급 ${v.rank}위 · 다음 시즌 ${v.age}세)`);
