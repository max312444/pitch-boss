// 선수 사진 전체 시즌 수집 — Claude 없이 혼자 계속 (토큰 안 씀)
//   node tools/data_pipeline/photos-runner.js          (창 없이 띄우기: tools/data_pipeline/photos-runner.cmd)
//  - 2025-26 → 2024-25 → … → 2000-01 차례로. 시즌마다 그 시즌 선수의 대표 사진 · 그 시즌 사진 (새 기준: 정면 · 또렷)
//  - 진행도는 data/_pipeline/photos-progress.json (시즌별 몇 명까지). 멈추거나 컴퓨터를 껐다 켜도 다시 띄우면 이어서
//  - 위키미디어 제한을 지키려고 한 번에 하나만 (이미 돌고 있으면 새로 띄운 것은 바로 끝남)
//  - 도는 동안 절전 막기 (keepawake.ps1, 끝나면 저절로 꺼짐) · 기록은 data/_pipeline/photos-runner.log
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const PIPE = path.join(ROOT, 'data', '_pipeline');
const PROG = path.join(PIPE, 'photos-progress.json');
const LOG = path.join(PIPE, 'photos-runner.log');
const LOCK = path.join(PIPE, 'photos-runner.lock');
const LEAGUES = 'eng1,esp1,ita1,ger1,fra1,eng2,esp2,ita2,ger2,fra2';
const ALL = Array.from({ length: 26 }, (_, i) => 2025 - i).map((y) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`);
/** 시험용: PHOTO_RUNNER_SEASONS=2000-01 처럼 일부 시즌만 */
const SEASONS = process.env.PHOTO_RUNNER_SEASONS ? process.env.PHOTO_RUNNER_SEASONS.split(',') : ALL;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toLocaleString('ko-KR', { hour12: false });
const say = (t) => fs.appendFileSync(LOG, `[${now()}] ${t}\n`);
const prog = () => (fs.existsSync(PROG) ? JSON.parse(fs.readFileSync(PROG, 'utf8')) : {});
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function lockOrExit() {
  fs.mkdirSync(PIPE, { recursive: true });
  if (fs.existsSync(LOCK)) {
    const pid = +fs.readFileSync(LOCK, 'utf8');
    if (pid && pid !== process.pid && alive(pid)) { console.log(`이미 돌고 있습니다 (pid ${pid})`); process.exit(0); }
  }
  fs.writeFileSync(LOCK, String(process.pid));
  const free = () => { try { if (+fs.readFileSync(LOCK, 'utf8') === process.pid) fs.unlinkSync(LOCK); } catch { /* 없음 */ } };
  process.on('exit', free);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { free(); process.exit(0); });
}

function keepAwake() {
  if (process.platform !== 'win32') return;
  const ps1 = path.join(__dirname, 'keepawake.ps1');
  // detached 로 띄우면 창(콘솔) 없는 PowerShell 이 바로 끝나 버림 → 보통으로 (수집이 끝나면 스스로 끝남)
  spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1], { stdio: 'ignore', windowsHide: true }).unref();
}

function runSeason(season, from) {
  return new Promise((resolve) => {
    const out = fs.openSync(LOG, 'a');
    const child = spawn(process.execPath, [path.join(__dirname), 'photos', '--season', season, '--league', LEAGUES], {
      cwd: ROOT, env: { ...process.env, PHOTO_REDO: '1', PHOTO_FROM: String(from) }, stdio: ['ignore', out, out], windowsHide: true,
    });
    child.on('exit', (code) => { fs.closeSync(out); resolve(code); });
  });
}

(async () => {
  lockOrExit();
  keepAwake();
  say('■ 사진 전체 시즌 수집 시작 (2025-26 → 2000-01)');
  let fails = 0;
  for (let i = 0; i < SEASONS.length;) {
    const s = SEASONS[i];
    const p = prog()[s];
    if (p?.finished) { i++; continue; }
    const from = p?.done ?? 0;
    say(`▶ ${s} ${from ? `${from}명 다음부터` : '처음부터'}`);
    const code = await runSeason(s, from);
    if (prog()[s]?.finished) { say(`✔ ${s} 끝`); i++; fails = 0; continue; }
    fails++;
    say(`! ${s} 중간에 멈춤 (종료 코드 ${code}) — ${fails >= 5 ? '10분' : '1분'} 뒤 이어서`);
    await sleep(fails >= 5 ? 600_000 : 60_000);
  }
  say('■ 모든 시즌 끝');
  // 바탕화면 사본 갱신 (있으면): PITCH_BOSS\05_선수사진\photos
  const desk = path.join(process.env.USERPROFILE ?? '', 'Desktop', 'PITCH_BOSS', '05_선수사진', 'photos');
  if (SEASONS === ALL && process.platform === 'win32' && fs.existsSync(path.dirname(desk))) {   // 전체 시즌을 돌았을 때만
    spawnSync('robocopy', [path.join(ROOT, 'data', 'photos'), desk, '/E', '/NFL', '/NDL', '/NP', '/R:1', '/W:1'], { windowsHide: true });
    say(`바탕화면 사본 갱신: ${desk}`);
  }
})();
