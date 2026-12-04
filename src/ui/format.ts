import { content } from '../content';

export const DELTA_LABEL: Record<string, string> = {
  hunger: '🍖배부름',
  thirst: '💧수분',
  health: '❤️체력',
  mental: '🧠멘탈',
  warmth: '🌡️체온',
  water: '💧물',
  food: '🍖식량',
  ramen: '🍜컵라면',
  rice: '🍚쌀',
  wood: '🪵땔감',
  materials: '🧱자재',
  gold: '🪙금화',
  trust: '🤝신뢰',
  leadership: '🚩리더십',
  hull: '🔨선체',
  dist: '🧭나아간 거리',
  ...Object.fromEntries(content.mats.map((m) => [`mat_${m.id}`, `${m.emoji}${m.name}`])),
};

export function deltaList(d: Record<string, number> | undefined): { key: string; label: string; value: number }[] {
  if (!d) return [];
  return Object.entries(d)
    .filter(([, v]) => v !== 0)
    .map(([key, value]) => ({ key, label: DELTA_LABEL[key] ?? key, value }));
}

export const CAT_NAME: Record<string, string> = {
  A: '날씨·자연',
  B: '탐험·발견',
  C: '바다·표류물',
  D: '구조·신호',
  E: '동물·반려동물',
  F: '다른 생존자',
  G: '공동체·규칙',
  H: '몸과 마음',
  I: '물건 전용',
  L: '상륙',
  X: '연쇄',
  R: '대단원',
  S: '끄나풀·해적',
  V: '항해',
  N: '밤과 추위',
  M: '먹고 사는 일',
  Z: '새로운 장소',
  W: '봉화와 등대',
  K: '화산',
  U: '위기',
};

export const GRADE_NAME: Record<string, string> = {
  survived: '살아남았다',
  maybe: '살아남았다… 아마도',
  dead: '죽었다',
};

export const BRANCH_NAME: Record<string, string> = {
  rescue: '구조',
  escape: '자력 탈출',
  settle: '정착·새 사회',
  special: '특수',
  fail: '실패',
};

export function itemLabel(id: string): string {
  const d = content.itemMap[id];
  return d ? d.name : id;
}
