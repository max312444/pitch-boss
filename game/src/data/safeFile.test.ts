import { describe, expect, it } from 'vitest';
import { checkSize, gunzipLimited, MB, safeJson, safeName, safeRel } from './safeFile';

const gz = async (text: string) => new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob();

describe('밖에서 들어온 파일 안전하게 읽기', () => {
  it('__proto__ · constructor 키는 버린다 (객체 기본 동작이 바뀌지 않음)', () => {
    const o = safeJson<Record<string, unknown>>('{"a":1,"__proto__":{"hacked":true},"b":{"constructor":{"prototype":{"x":1}},"c":2}}');
    expect(o.a).toBe(1);
    expect(({} as Record<string, unknown>).hacked).toBeUndefined();
    expect((o as { hacked?: boolean }).hacked).toBeUndefined();
    expect(o.b).toEqual({ c: 2 });
  });
  it('압축 폭탄: 풀린 크기가 한도를 넘으면 중단', async () => {
    const big = await gz('0'.repeat(3 * MB));
    expect(big.size).toBeLessThan(100_000);
    await expect(gunzipLimited(big, 1 * MB, '저장')).rejects.toThrow('너무 큽니다');
    expect(await gunzipLimited(await gz('{"ok":1}'), MB, '저장')).toBe('{"ok":1}');
    expect(await gunzipLimited(new Blob(['plain']), MB, '저장')).toBe('plain');
  });
  it('파일 크기 · 경로 · 이름 검사', () => {
    expect(() => checkSize(new Blob([new Uint8Array(2 * MB)]), MB, '이름')).toThrow('너무 큽니다');
    expect(safeRel('seasons/2025-26/eng1/liverpool.json')).toBe(true);
    expect(safeRel('../../etc/passwd')).toBe(false);
    expect(safeRel('a/<script>.json')).toBe(false);
    expect(safeName('  모하메드 살라 ')).toBe('모하메드 살라');
    expect(safeName('x'.repeat(200))).toBeNull();
    expect(safeName({ toString: () => 'x' })).toBeNull();
  });
});
