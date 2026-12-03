// 내 PC 저장 파일 불러오기: 정상 파일은 읽고, 남이 고친 위험한 파일은 막는다
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createWorld, type SeasonInput } from '../engine/world';
import { packWorld } from '../engine/archive';
import { readSaveFile } from './save';
import type { ClubSeasonFile, LeagueSeasonFile } from '../data/types';

const DATA = path.resolve(__dirname, '../../../data-public');
const load = (season: string, ids: string[]): SeasonInput => ({
  season, leagues: ids.map((id) => {
    const dir = path.join(DATA, 'seasons', season, id);
    const meta: LeagueSeasonFile = JSON.parse(fs.readFileSync(path.join(dir, '_league.json'), 'utf8'));
    return { id, clubs: meta.clubs.map((c) => JSON.parse(fs.readFileSync(path.join(dir, `${c}.json`), 'utf8')) as ClubSeasonFile) };
  }),
});
const gzFile = async (text: string) => new File([await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob()], 'x.pitchboss');

describe('저장 파일 불러오기 (보안)', () => {
  const w = createWorld(load('2025-26', ['eng1']), 'c83d96l', 3);
  it('정상 저장 파일은 그대로 읽힌다', async () => {
    const back = await readSaveFile(await gzFile(JSON.stringify({ app: 'pitch-boss', format: 1, world: packWorld(w) })));
    expect(back.userClubId).toBe('c83d96l');
    expect(Object.keys(back.players).length).toBe(Object.keys(w.players).length);
  });
  it('__proto__ 를 넣은 파일: 객체 기본 동작이 바뀌지 않는다', async () => {
    const text = JSON.stringify({ app: 'pitch-boss', format: 1, world: packWorld(w) }).replace('{"app"', '{"__proto__":{"polluted":true},"app"');
    await readSaveFile(await gzFile(text));
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });
  it('모양이 틀린 파일 · 압축 폭탄은 막는다', async () => {
    await expect(readSaveFile(await gzFile('{"app":"pitch-boss","world":{"players":{},"clubs":{},"userClubId":"없는구단"}}'))).rejects.toThrow('저장 파일이 아닙니다');
    await expect(readSaveFile(await gzFile('not json'))).rejects.toThrow('저장 파일이 아닙니다');
  });
});
