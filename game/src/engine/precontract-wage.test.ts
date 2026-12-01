// 보스만 사전 계약: 합류 · 이탈 예정 주급 계산
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createWorld } from './world';
import { precontractWages } from './bosman';
import type { ClubSeasonFile, LeagueSeasonFile } from '../data/types';

const DATA = path.resolve(__dirname, '../../../data-public');
const dir = path.join(DATA, 'seasons', '2015-16', 'eng1');
const meta: LeagueSeasonFile = JSON.parse(fs.readFileSync(path.join(dir, '_league.json'), 'utf8'));
const clubs = meta.clubs.map((c) => JSON.parse(fs.readFileSync(path.join(dir, `${c}.json`), 'utf8')) as ClubSeasonFile);

describe('사전 계약 주급', () => {
  it('들어올 선수 주급은 더하고, 나갈 내 선수 주급은 뺀다', () => {
    const w = createWorld({ season: '2015-16', leagues: [{ id: 'eng1', clubs }] }, meta.clubs[0], 3);
    const me = w.userClubId;
    expect(precontractWages(w, me)).toEqual({ inWage: 0, inN: 0, outWage: 0, outN: 0 });
    const other = Object.values(w.players).find((p) => p.clubId && p.clubId !== me)!;
    other.precontract = { club: me, wage: 50000, years: 3, date: w.date };
    const mine = w.players[w.clubs[me].squad[0]];
    mine.precontract = { club: other.clubId!, wage: 1, years: 2, date: w.date };
    expect(precontractWages(w, me)).toEqual({ inWage: 50000, inN: 1, outWage: mine.wage, outN: 1 });
  });
});
