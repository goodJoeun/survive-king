import { describe, expect, it } from 'vitest';
import { content, MVP_EVENT_COUNTS, validateContent } from '../src/content';

describe('콘텐츠 데이터', () => {
  it('YAML 참조 오류가 없다 (물건·사건·엔딩·시설 id)', () => {
    const errors = validateContent();
    expect(errors, errors.join('\n')).toEqual([]);
  });

  it('물건은 기획안 40종 + 추가 19종 + 섬에서만 만드는 12종 + 반려동물 2종', () => {
    const pets = content.items.filter((i) => i.tag === 'pet');
    const handmade = content.items.filter((i) => i.craftOnly);
    expect(content.items.length - pets.length - handmade.length).toBe(59);
    expect(handmade.length).toBe(12);
    // 섬에서만 만드는 물건에는 만드는 법이 있다
    for (const i of handmade) expect(content.recipes.some((r) => r.item === i.id), i.id).toBe(true);
    expect(pets.map((p) => p.id).sort()).toEqual(['cat', 'dog']);
    const byTag: Record<string, number> = {};
    for (const it of content.items) byTag[it.tag] = (byTag[it.tag] ?? 0) + 1;
    for (const [tag, n] of Object.entries({ food: 6, water: 3, fire: 3, tool: 8, shelter: 3, signal: 4, medical: 3, mental: 5, knowledge: 2, misc: 3 })) {
      expect(byTag[tag], tag).toBeGreaterThanOrEqual(n);
    }
  });

  it('기획안 9개 분류 80장과 물건 전용 4장, 동료 이야기 8장을 포함한다', () => {
    expect(content.events.filter(e => e.id.startsWith('BOND_'))).toHaveLength(8);
    const counts: Record<string, number> = {};
    for (const ev of content.events) counts[ev.cat] = (counts[ev.cat] ?? 0) + 1;
    for (const [cat, n] of Object.entries(MVP_EVENT_COUNTS)) {
      expect(counts[cat], `분류 ${cat}`).toBe(n + (cat === 'I' ? 4 : cat === 'G' ? 8 : cat === 'D' ? 1 : 0));
    }
    const mvp = Object.values(MVP_EVENT_COUNTS).reduce((a, b) => a + b, 0);
    expect(mvp).toBe(80);
  });

  it('사건마다 선택지가 1~6개 (숨은 선택지 포함)', () => {
    for (const ev of content.events) {
      expect(ev.choices.length, ev.id).toBeGreaterThanOrEqual(1);
      expect(ev.choices.length, ev.id).toBeLessThanOrEqual(6);
    }
  });

  it('엔딩은 10개 이상, 다섯 갈래를 모두 포함', () => {
    expect(content.endings.length).toBeGreaterThanOrEqual(10);
    const branches = new Set(content.endings.map((e) => e.branch));
    for (const b of ['rescue', 'escape', 'settle', 'special', 'fail']) expect(branches.has(b as never)).toBe(true);
  });

  it('직업 3명, 사연은 크루즈 침몰 하나', () => {
    expect(content.jobs.map((j) => j.id)).toEqual(['office', 'chef', 'reservist']);
    expect(content.story).toMatchObject({ name: '크루즈 침몰' });
  });
});
