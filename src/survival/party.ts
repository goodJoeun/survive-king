/**
 * 무리를 이끄는 일: 리더십, 신뢰, 해적의 끄나풀, 추방 회의의 셈.
 * 상태를 읽고 계산만 한다. 실제로 사람을 내보내는 일은 rules.ts(효과)와 actions.ts(행동)가 맡는다.
 *
 * - 리더십은 '나'의 값이다. 공평하게 나누고, 앞장서고, 사람을 지키면 오른다.
 * - 신뢰는 동료마다 나를 얼마나 믿는가. 투표에서는 둘 다 따진다.
 */
import type { SpyState, Trait } from '../content/types';
import { BALANCE, type Departed, type Person, type RunState, clamp, companions } from './state';

// ─────────────── 리더십 ───────────────

export function leadershipOf(s: RunState): number {
  return s.leadership ?? BALANCE.leadershipStart;
}

const LEADERSHIP_WORDS: [number, string][] = [
  [80, '섬의 구심점'],
  [60, '따르고 싶은 사람'],
  [45, '믿을 만한 사람'],
  [25, '조용한 일원'],
  [0, '겉도는 사람'],
];

export function leadershipWord(v: number): string {
  return LEADERSHIP_WORDS.find(([min]) => v >= min)![1];
}

export function leaderOf(s: RunState): Person {
  return s.people.find((p) => p.id === s.leader) ?? s.people[0];
}

export function leaderIsMe(s: RunState): boolean {
  return !!leaderOf(s).isPlayer;
}

export function avgTrust(s: RunState): number {
  const c = companions(s);
  return c.length ? c.reduce((n, m) => n + m.trust, 0) / c.length : 0;
}

/** 나 말고 무리를 이끌 사람: 성실한 사람이 먼저, 같으면 나를 덜 믿는 사람 (끄나풀은 나서기 좋아한다) */
export function rivalLeader(s: RunState): Person | undefined {
  const score = (m: Person) => (m.trait === 'diligent' ? 20 : m.trait === 'lazy' ? -20 : 0) + (100 - m.trust) * 0.2 + (m.spy ? 8 : 0);
  return [...companions(s)].sort((a, b) => score(b) - score(a))[0];
}

// ─────────────── 끄나풀 ───────────────

export function spyOf(s: RunState, states?: SpyState[]): Person | undefined {
  return companions(s).find((m) => m.spy && (!states || states.includes(m.spy)));
}

/** 새로 합류한 사람이 끄나풀일 확률. 한 판에 한 명뿐이고 노인은 아니다 */
export function spyChanceFor(s: RunState, trait: Trait, template: string): number {
  if (s.flags.spyIn || template === 'hermit') return 0;
  // 사람이 늘수록 하나쯤 섞여 있기 쉽다
  return BALANCE.spyChance[trait] * (companions(s).length ? 1.3 : 1);
}

// ─────────────── 떠난 사람 ───────────────

export function depart(s: RunState, who: Person, how: Departed['how']): void {
  (s.departed ??= []).push({
    name: who.name,
    day: s.day,
    how,
    trait: who.trait,
    spy: !!who.spy && who.spy !== 'turned',
    person: how === 'abandoned' ? structuredClone(who) : undefined,
  });
  if (s.leader === who.id) s.leader = undefined;
}

// ─────────────── 추방 회의 ───────────────

export type Evidence = keyof typeof BALANCE.expelNeed;

/** 이 사람을 내보낼 명분: 정체가 드러난 끄나풀 > 나만 아는 끄나풀 > 드러난 나쁜 성향 > 없음 */
export function evidenceOf(m: Person): Evidence {
  if (m.spy === 'exposed') return 'exposed';
  if (m.spy === 'known') return 'known';
  if (m.traitRevealed && (m.trait === 'thief' || m.trait === 'liar' || m.trait === 'lazy')) return m.trait;
  return 'none';
}

export const EVIDENCE_NAME: Record<Evidence, string> = {
  exposed: '모두가 아는 해적의 끄나풀',
  known: '내가 본 해적의 끄나풀',
  thief: '드러난 도둑질',
  liar: '드러난 거짓말',
  lazy: '드러난 게으름',
  none: '뚜렷한 명분 없음',
};

const EVIDENCE_VOTE: Record<Evidence, number> = { exposed: 34, known: 16, thief: 14, liar: 6, lazy: 0, none: -18 };

export interface ExpelInfo {
  target: Person;
  evidence: Evidence;
  /** 회의를 여는 데 필요한 리더십 */
  need: number;
  /** 열 수 없는 이유 */
  block?: string;
  /** 투표할 사람들 (나와 대상은 뺀다) */
  voters: { person: Person; chance: number; mood: string }[];
  /** 가결 확률 % */
  chance: number;
}

function voteMood(p: number): string {
  return p >= 72 ? '고개를 끄덕인다' : p >= 45 ? '망설인다' : '고개를 젓는다';
}

export function expelInfo(s: RunState, target: Person): ExpelInfo {
  const evidence = evidenceOf(target);
  const lead = leadershipOf(s);
  const lots = s.rules.includes('lottery');
  let need: number = BALANCE.expelNeed[evidence];
  if (s.rules.includes('exile') && evidence !== 'none') need -= BALANCE.expelRuleBonus;
  const voters = companions(s)
    .filter((m) => m.id !== target.id)
    .map((m) => {
      const kin = m.trait === 'lazy' && evidence === 'lazy' ? -25 : 0;
      const p = clamp(Math.round(46 + (lead - need) * 0.7 + (m.trust - 50) * 0.7 + EVIDENCE_VOTE[evidence] + kin), 5, 95);
      return { person: m, chance: lots ? 50 : p, mood: lots ? '제비를 만지작거린다' : voteMood(p) };
    });
  let block: string | undefined;
  if (s.people.length < 3) block = '회의를 열려면 셋 이상이어야 한다';
  else if (!leaderIsMe(s)) block = `지금 무리의 리더는 ${leaderOf(s).name}. 리더만 추방을 부칠 수 있다`;
  else if (target.spy === 'turned') block = '이쪽으로 돌아선 사람이다';
  else if (lead < need) block = `리더십이 모자란다 (지금 ${Math.round(lead)})`;
  return { target, evidence, need, block, voters, chance: passChance(s, voters.map((v) => v.chance)) };
}

/** 나는 찬성, 대상은 반대. 찬성이 더 많으면 가결. 동수면 리더십이 가른다 */
export function votePasses(s: RunState, yes: number, voters: number): boolean {
  const y = yes + 1;
  const n = voters - yes + 1;
  if (y !== n) return y > n;
  return s.rules.includes('leader') || leadershipOf(s) >= 60;
}

function passChance(s: RunState, chances: number[]): number {
  let dist = [1];
  for (const c of chances) {
    const next = new Array<number>(dist.length + 1).fill(0);
    dist.forEach((p, k) => {
      next[k] += p * (1 - c / 100);
      next[k + 1] += (p * c) / 100;
    });
    dist = next;
  }
  return Math.round(dist.reduce((sum, p, k) => sum + (votePasses(s, k, chances.length) ? p : 0), 0) * 100);
}
