/**
 * 칭호: 엔딩 화면과 공유 카드에 붙는 한 줄. 판의 기록에서 계산한다.
 * 앞에 있을수록 우선순위가 높다 (공유 카드에는 첫 번째 칭호가 들어간다).
 */
import { content } from '../content';
import type { RunState } from './state';
import { companions, hasItem } from './state';
import { fullyPrepared } from './epilogue';
import { leadershipOf } from './party';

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
  { id: 'prepared', name: '준비된 결말', desc: '국면의 준비를 하나도 빠짐없이 마치고 살아남기', test: (s, e) => grade(e) !== 'dead' && fullyPrepared(s) },
  { id: 'lantern', name: '등불을 끈 사람', desc: '일행 속 해적의 끄나풀을 알아채기', test: (s) => s.seen.S5 !== undefined || s.seen.S7 !== undefined },
  { id: 'repelled', name: '해적도 돌아간 섬', desc: '해적의 상륙을 막아 내기', test: (s) => s.moments.some((m) => m.text.includes('해적의 상륙을 막아') || m.text.includes('해적선을 손에')) },
  { id: 'center', name: '섬의 구심점', desc: '동료와 함께, 리더십 75 이상으로 결말을 맞기', test: (s) => companions(s).length > 0 && leadershipOf(s) >= 75 },
  { id: 'moonlight', name: '달밤의 도망자', desc: '캠프를 버리고 몰래 떠나기', test: (s) => !!s.flags.hideout },
  { id: 'twice', name: '두 번 사는 사람', desc: '고비를 넘기고 살아서 결말을 맞기', test: (s, e) => !!s.flags.lastStand && grade(e) !== 'dead' },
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
  { id: 'cook_book', name: '섬의 요리책', desc: '여섯 가지 이상 요리해 보기', test: (s) => (s.dishes?.length ?? 0) >= 6 },
  { id: 'keeper', name: '등대지기', desc: '꺼진 등대를 다시 켜기', test: (s) => !!s.flags.lightOn },
  { id: 'caveman', name: '동굴인', desc: '동굴에서 다섯 밤 이상 보내기', test: (s) => (s.flags.slept_cave ?? 0) >= 5 },
  { id: 'roundtrip', name: '왕복표', desc: '배를 타고 떠났다가 같은 섬으로 되돌아오기', test: (s) => (s.flags.returned ?? 0) > 0 },
  { id: 'watchman', name: '불침번', desc: '봉화를 다섯 밤 이상 지키기', test: (s) => (s.flags.beaconNights ?? 0) >= 5 },
  { id: 'explorer', name: '섬의 지도', desc: '열 곳을 모두 발견하기', test: (s) => Object.values(s.zones).every((z) => z.found) },
  { id: 'secret_eater', name: '야식의 죄', desc: '동료 몰래 혼자 끓여 먹기', test: (s) => (s.flags.soloMeal ?? 0) > 0 },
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
