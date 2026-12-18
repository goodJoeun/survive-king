import { describe, expect, it } from 'vitest';
import { playBot } from './bots';

// npm run test -- tests/ending-diversity.test.ts --mode diversity --silent=false
describe.skipIf(import.meta.env.MODE !== 'diversity')('같은 섬 재도전', () => {
  it('첫날부터 스마트폰과 충전기로 영상 세 편을 올리고 방송 출연을 선택한다', () => {
    const run = playBot('VIDEO1', 'normal', 'easy',
      ['smartphone', 'solar_charger', 'lighter', 'knife', 'pot'], undefined, undefined, { I1: 0, I1S: 0 });
    expect(run.flags.uploads).toBe(3);
    expect(run.ending?.id).toBe('star');
  }, 60_000);

  it('출발 조건 고정, 일반 봇의 선택만 바꾼 쌍별 엔딩을 기록한다', () => {
    const pairs = Array.from({ length: 30 }, (_, i) => {
      const seed = 'BAL' + i;
      const play = (decisionSeed?: string) => playBot(seed, 'normal', 'normal', undefined, decisionSeed).ending!;
      const first = play();
      if (i === 0) expect(play()).toEqual(first);
      const retry = play(seed + ':retry');
      return [seed, first.id, retry.id];
    });
    console.log('[재도전] ' + JSON.stringify(pairs));
  }, 600_000);
});
