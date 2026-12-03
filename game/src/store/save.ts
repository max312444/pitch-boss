// 세이브: 브라우저 IndexedDB에 월드를 통째로 저장한다.
// 슬롯: 'auto'(자동 저장) + 'slot-1' ~ 'slot-3'(직접 저장)
import { packWorld, unpackPlayer } from '../engine/archive';
import { registerMyClub } from '../data/db';
import type { MyClubState } from '../engine/myclubDesign';
import { WORLD_VERSION, type World } from '../engine/types';
import { checkSize, gunzipLimited, isObj, MB, safeJson } from '../data/safeFile';

export interface SaveMeta {
  slot: string;
  savedAt: string;      // ISO 시각
  season: string;
  date: string;
  clubId: string;
  version: number;
  /** 나의 구단 (목록에서 이름 · 엠블럼을 보이려고) */
  myClub?: MyClubState;
  /** 패러디 이름 · 실명 (목록에서 실명으로 바꾸기 버튼) */
  dataset?: 'public' | 'real';
}
/** world: 예전 형식 (객체 그대로) · gz: v2.18.2 부터 (짧은 형식 JSON 을 gzip, 압축을 못 쓰는 브라우저는 world) */
interface SaveRecord extends SaveMeta { world?: World; gz?: ArrayBuffer }

const DB = 'pitch-boss', STORE = 'saves';
export const SLOTS = ['auto', 'slot-1', 'slot-2', 'slot-3'] as const;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'slot' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { resolve(req.result); db.close(); };
    t.onerror = () => { reject(t.error); db.close(); };
  }));
}

// 저장은 차례대로 (압축이 비동기라, 먼저 부른 저장이 나중에 끝나 새 저장을 덮어쓰지 않게)
let queue: Promise<unknown> = Promise.resolve();

export async function writeSave(slot: string, world: World): Promise<SaveMeta> {
  const meta: SaveMeta = { slot, savedAt: new Date().toISOString(), season: world.season, date: world.date, clubId: world.userClubId, version: world.version, dataset: world.dataset ?? 'real', ...(world.myClub ? { myClub: world.myClub } : {}) };
  // 부른 순간의 월드를 짧은 형식으로 글자로 (이후 게임이 진행돼도 이 시점 그대로)
  const text = typeof CompressionStream === 'undefined' ? null : JSON.stringify(packWorld(world));
  const packed = text === null ? packWorld(world) : null;
  const job = queue.then(async () => {
    const rec: SaveRecord = text !== null ? { ...meta, gz: await (await gzip(text)).arrayBuffer() } : { ...meta, world: packed! };
    await tx('readwrite', (s) => s.put(rec));
  });
  queue = job.catch(() => undefined);
  await job;
  return meta;
}

export async function readSave(slot: string): Promise<World | null> {
  const rec = await tx<SaveRecord | undefined>('readonly', (s) => s.get(slot) as IDBRequest<SaveRecord | undefined>);
  if (!rec) return null;
  const world = rec.gz ? (JSON.parse(await gunzip(rec.gz)) as World) : rec.world;
  return world ? migrate(world) : null;
}

export async function listSaves(): Promise<SaveMeta[]> {
  const all = await tx<SaveRecord[]>('readonly', (s) => s.getAll() as IDBRequest<SaveRecord[]>);
  // 나의 구단 세이브: 불러오기 전에도 목록에 이름 · 엠블럼이 보이게 등록 (예전 세이브는 world 에서)
  return all.map(({ world, gz: _gz, ...meta }) => { const my = meta.myClub ?? world?.myClub; registerMyClub(my); return { ...meta, dataset: meta.dataset ?? world?.dataset ?? 'real', ...(my ? { myClub: my } : {}) }; }).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function deleteSave(slot: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(slot));
}

/** 옛 세이브 형식 변환 */
function migrate(w: World): World {
  const v = (w as { version: number }).version;
  if (v === 1) {
    for (const p of Object.values(w.players)) p.career ??= [];
    w.history ??= [];
  }
  // 보관한 은퇴 선수: 빠진 칸 채우기 · 은퇴 시즌 기록 전 세이브는 경력이 있는 은퇴 선수에 표시 (다음 저장부터 가볍게)
  for (const p of Object.values(w.players)) {
    unpackPlayer(p);
    if (p.retired && !p.retiredOn && !p.intlOnly && !p.generated && p.career.length) p.retiredOn = '0000-00';
  }
  // 충성도 도입 전 세이브
  for (const p of Object.values(w.players)) {
    p.loyalty ??= 40 + p.hidden.loyalty * 2;
    p.benchStreak ??= 0;
  }
  (w as { version: number }).version = WORLD_VERSION;
  return w;
}

// 개발 중 변경 시 페이지 전체 새로 고침 (상태 어긋남 방지)
if (import.meta.hot) import.meta.hot.accept(() => location.reload());

// ── 파일로 저장 · 불러오기 (내 PC 에 보관, gzip 압축 · .pitchboss) ──────────────
const FILE_FORMAT = 1;
async function gzip(text: string): Promise<Blob> {
  if (typeof CompressionStream === 'undefined') return new Blob([text], { type: 'application/json' });
  const s = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(s).blob();
}
async function gunzip(buf: ArrayBuffer): Promise<string> {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return new TextDecoder().decode(b);   // 압축 안 된 파일
  const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).text();
}

/** 지금 게임을 파일로 내려받기 */
export async function exportSaveFile(world: World, label: string): Promise<void> {
  const text = JSON.stringify({ app: 'pitch-boss', format: FILE_FORMAT, savedAt: new Date().toISOString(), world: packWorld(world) });
  const blob = await gzip(text);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `pitchboss-${label}-${world.season}-${world.date}.pitchboss`.replace(/[\/:*?"<>|\s]+/g, '_');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** 파일에서 게임 읽기 (형식 검사 · 옛 형식 변환) */
export async function readSaveFile(file: File): Promise<World> {
  // 남이 준 파일일 수 있다: 크기 제한 (압축 폭탄 막기) · 위험한 키 버리고 읽기 · 모양 검사
  checkSize(file, 200 * MB, '저장');
  let data: { app?: string; world?: World };
  try { data = safeJson(await gunzipLimited(file, 900 * MB, '저장')); } catch (e) { throw new Error(e instanceof Error && e.message.includes('너무 큽니다') ? e.message : 'PITCH BOSS 저장 파일이 아닙니다'); }
  const w = data?.world;
  if (!isObj(data) || data.app !== 'pitch-boss' || !isObj(w) || !isObj(w.players) || !isObj(w.clubs) || typeof w.userClubId !== 'string' || !isObj(w.clubs[w.userClubId])) throw new Error('PITCH BOSS 저장 파일이 아닙니다');
  return migrate(w);
}
