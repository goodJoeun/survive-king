/**
 * 밸런스 측정 (평소 테스트에서는 건너뛴다). `npm run balance` 또는 BALANCE=1.
 * N=판 수, D=난이도, S=봇 으로 범위를 좁힐 수 있다.
 */
import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../src/content/types';
import { type Skill, measure } from './bots';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const N = Number(env.N ?? 60);

describe.skipIf(!env.BALANCE && import.meta.env.MODE !== 'balance')('밸런스', () => {
  for (const d of (env.D?.split(',') ?? ['easy', 'normal', 'hard', 'survivalist']) as Difficulty[]) {
    for (const k of (env.S?.split(',') ?? ['expert', 'normal', 'novice']) as Skill[]) {
      it(
        `${d} × ${k}`,
        () => {
          const r = measure(k, d, N, 0, env.FRESH === '1');
          console.log('[결과] ' + JSON.stringify({ difficulty: d, skill: k, ...r }));
          const pct = (x: number) => `${Math.round((x / r.n) * 100)}%`;
          const top = Object.entries(r.endings).sort((a, b) => b[1] - a[1]).map(([id, v]) => `${id} ${v}`).join(', ');
          console.log(`[밸런스] ${d} × ${k}: 생존 ${pct(r.alive)} / 성공 ${pct(r.win)} / 10일 안에 사망 ${pct(r.early)} / 평균 ${r.days.toFixed(1)}일 | ${top}`);
          expect(r.n).toBe(N);
        },
        3_600_000,
      );
    }
  }
});
