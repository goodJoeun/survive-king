/**
 * 칭호: 엔딩 화면과 공유 카드에 붙는 한 줄. 판의 기록에서 계산한다.
 * 앞에 있을수록 우선순위가 높다 (공유 카드에는 첫 번째 칭호가 들어간다).
 */
import { content } from '../content';
import type { RunState } from './state';
import { companions, hasItem } from './state';

export interface TitleDef {
  id: string;
  name: string;
  desc: string;
  test: (s: RunState, endingId: string) => boolean;
}

const grade = (id: string) => content.endingMap[id]?.grade;
const branch = (id: string) => content.endingMap[id]?.branch;

export const TITLES: TitleDef[] = [
  {
    id: 'monday',
    name: '월요일의 기적',
    desc: '회사원으로 구조되기 (개인 목표)',
    test: (s, e) => s.job === 'office' && (branch(e) === 'rescue' || e === 'memoir'),
  },
  {
    id: 'chef_goal',
    name: '모두의 셰프',
    desc: '요리사로 동료와 함께 30일 생존, 아무도 잃지 않기 (개인 목표)',
    test: (s) => s.job === 'chef' && s.day >= 30 && companions(s).length > 0 && s.stats.companionsLost === 0,
  },
  {
    id: 'discharged',
    name: '전역은 했지만',
    desc: '예비역으로 섬 벗어나기 (개인 목표)',
    test: (s, e) => s.job === 'reservist' && grade(e) !== 'dead' && (branch(e) === 'rescue' || branch(e) === 'escape' || e === 'memoir'),
  },
  { id: 'one_day', name: '1일 천하', desc: '사흘 안에 죽기', test: (s, e) => grade(e) === 'dead' && s.day <= 3 },
  { id: 'speedrun', name: '스피드런', desc: '열흘 안에 구조·탈출', test: (s, e) => grade(e) !== 'dead' && s.day <= 10 && ['rescue', 'escape'].includes(branch(e) ?? '') },
  { id: 'ramen', name: '컵라면으로 버틴 자', desc: '컵라면을 5개 이상 먹기', test: (s) => s.stats.ramenEaten >= 5 },
  { id: 'ball', name: '배구공의 절친', desc: '배구공과 대화하기', test: (s) => !!s.flags.talkedBall },
  { id: 'empty', name: '빈손의 생존자', desc: '가방에 1개 이하만 챙기고 10일 이상 버티기', test: (s) => s.bagItems.length <= 1 && s.day >= 10 },
  { id: 'hoarder', name: '다섯 칸의 장인', desc: '가방 다섯 칸을 채우고 10초 이상 남기고 탑승', test: (s) => s.bagItems.length >= 5 && !s.drifted && s.prepTimeLeft >= 10 },
  { id: 'drifter', name: '표류의 달인', desc: '구명보트를 놓치고도 15일 이상 버티기', test: (s) => s.drifted && s.day >= 15 },
  { id: 'cat', name: '고양이의 집사', desc: '고양이와 끝까지 함께하기', test: (s) => !!s.pet && s.pet.kind === 'cat' && s.pet.alive },
  { id: 'dog', name: '개와 함께라면', desc: '강아지와 끝까지 함께하기', test: (s) => !!s.pet && s.pet.kind === 'dog' && s.pet.alive && !s.pet.missing },
  { id: 'builder', name: '섬 건축가', desc: '시설 6개 이상 짓기', test: (s) => s.facilities.length >= 6 },
  { id: 'unlucky', name: '불운의 아이콘', desc: '대실패 3번 이상', test: (s) => s.stats.fumbles >= 3 },
  { id: 'lucky', name: '럭키 서바이버', desc: '대성공 3번 이상', test: (s) => s.stats.crits >= 3 },
  { id: 'leader', name: '섬의 리더', desc: "'리더가 정한다' 규칙", test: (s) => s.rules.includes('leader') },
  { id: 'monkey', name: '원숭이 외교관', desc: '원숭이와 협상하기', test: (s) => (s.flags.monkeyDeal ?? 0) >= 1 },
  { id: 'angler', name: '강태공', desc: '물고기 15마리 이상', test: (s) => s.stats.fish >= 15 },
  { id: 'luxury', name: '명품은 배신하지 않는다', desc: '진품 핸드백으로 거래하기', test: (s) => s.moments.some((m) => m.text.includes('핸드백이 진품')) },
  { id: 'charm', name: '믿거나 말거나', desc: '행운의 부적을 끝까지 지니기', test: (s) => hasItem(s, 'charm') },
  { id: 'survivor', name: '그래도 살아 있다', desc: '20일 이상 생존', test: (s, e) => s.day >= 20 && grade(e) !== 'dead' },
  { id: 'castaway', name: '초보 조난자', desc: '첫 판의 기념', test: () => true },
];

export function computeTitles(s: RunState, endingId: string): string[] {
  const got = TITLES.filter((t) => t.test(s, endingId)).map((t) => t.id);
  // '초보 조난자'는 다른 칭호가 없을 때만
  return got.length > 1 ? got.filter((id) => id !== 'castaway') : got;
}

export function titleName(id: string): string {
  return TITLES.find((t) => t.id === id)?.name ?? id;
}
