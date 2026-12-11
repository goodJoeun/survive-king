/**
 * 에필로그: 결말이 정해진 뒤, 이번 판에서 실제로 겪은 일로 쓰는 마지막 몇 장.
 * 마지막 장면 → 엔딩 → 사람들 → 섬에 남은 것 → 그리고 나.
 */
import { content } from '../content';
import { arcDone } from './arcs';
import { fixJosa } from './journal';
import { leadershipOf } from './party';
import { petPresent } from './rules';
import type { Departed, Person, RunState } from './state';
import { companions } from './state';

export interface EpiloguePage {
  title: string;
  lines: string[];
  /** 엔딩 그림을 함께 보여 줄 장 */
  art?: boolean;
}

/** 결말이 어디로 이어졌는가 */
type Where = 'home' | 'island' | 'sea' | 'other' | 'dead';

function whereTo(endingId: string): Where {
  const e = content.endingMap[endingId];
  if (!e || e.grade === 'dead') return 'dead';
  if (endingId === 'raft_other_island') return 'other';
  if (endingId === 'last_seat') return 'island';
  if (endingId === 'pirate' || endingId === 'captain') return 'sea';
  if (['village', 'republic', 'paradise', 'still_here', 'monkey_king', 'cave_hermit', 'diner', 'research', 'new_land'].includes(endingId)) return 'island';
  return 'home';
}

const HOME_BY_TEMPLATE: Record<string, string> = {
  cook: '{n}은(는) 작은 식당을 열었다. 메뉴판 맨 아래에 컵라면이 있다. 값은 받지 않는다.',
  crew: '{n}은(는) 다시 배를 탄다. 출항 첫날이면 구명조끼 입는 법을 꼭 두 번 설명한다.',
  expert: '{n}은(는) 채널을 열고 이번에는 진짜 전문가라고 소개한다. 절반은 맞는 말이다.',
  hermit: '노인은 구 년 만에 바다를 건넜다. 사흘 만에 전화가 왔다. "섬이 조용하고 좋았는데."',
};
const HOME_BY_TRAIT: Record<string, string> = {
  diligent: '{n}은(는) 해마다 구조된 날 아침에 문자를 보낸다. "오늘도 무사히." 한 번도 잊은 적이 없다.',
  lazy: '{n}은(는) 침대 광고에 나왔다. 연기가 자연스럽다는 평이다.',
  thief: '{n}에게서 소포가 왔다. 섬에서 없어졌던 물건들이 전부 들어 있었다. 쪽지에는 "이자는 나중에"라고 적혀 있었다.',
  liar: '{n}은(는) 섬 이야기를 책으로 냈다. 거기서는 본인이 상어를 맨손으로 잡는다.',
};
const ISLAND_BY_TEMPLATE: Record<string, string> = {
  cook: '{n}은(는) 저녁마다 섬의 저녁을 짓는다. 컵라면은 끝내 인정하지 않는다.',
  crew: '{n}은(는) 매일 아침 수평선을 한 번 보고, 고개를 끄덕이고, 하루를 시작한다.',
  expert: '{n}은(는) 오늘도 조언을 한다. 다들 반대로 한다. 덕분에 잘 산다.',
  hermit: '노인은 여전히 생선을 굽는다. 손님이 아니라 이웃이 생겼다고 한다.',
};
const ISLAND_BY_TRAIT: Record<string, string> = {
  diligent: '{n}은(는) 가장 먼저 일어나 불을 피운다. 섬의 아침은 {n}의 발소리로 시작된다.',
  lazy: '{n}은(는) 해먹을 하나 더 걸었다. 하나는 낮잠용, 하나는 밤잠용이다.',
  thief: '{n}은(는) 창고지기가 됐다. 이상하게 그 뒤로 없어지는 게 없다.',
  liar: '{n}은(는) 모닥불 앞에서 이야기를 지어낸다. 이제는 다들 거짓말인 줄 알면서 기다린다.',
};

function fateOf(p: Person, where: Where): string {
  if (p.spy === 'turned') {
    return where === 'home'
      ? '{n}은(는) 법정에서 해적의 모든 것을 말했다. 방청석 맨 앞줄에 우리가 앉아 있었다.'
      : '{n}은(는) 이제 밤에 등불을 켜지 않는다. 켜야 할 때는 우리에게 먼저 묻는다.';
  }
  if (p.spy === 'hidden') {
    return where === 'home'
      ? '{n}은(는) 항구의 인파 속으로 사라졌다. 남겨 둔 가방에서 해골이 새겨진 등불이 나왔다. 끝까지 아무도 몰랐다.'
      : '{n}은(는) 요즘도 가끔 밤에 해변에 나간다. 산책이라고 한다. 다들 그렇게 믿는다.';
  }
  if (p.spy) {
    return where === 'home'
      ? '{n}은(는) 부두에서 스스로 손을 내밀었다. 수갑이 채워지는 동안 우리를 한 번 돌아봤다.'
      : '{n}은(는) 무리의 끝자리에 앉는다. 자리는 조금씩 안쪽으로 옮겨 오고 있다.';
  }
  if (where === 'sea') return '{n}은(는) 해변에 서서 멀어지는 돛을 오래 봤다고 한다.';
  if (where === 'other') return '{n}은(는) 새 섬의 첫 모닥불을 피웠다. 손놀림이 제법 빨랐다.';
  const byT = where === 'home' ? HOME_BY_TEMPLATE : ISLAND_BY_TEMPLATE;
  const byTrait = where === 'home' ? HOME_BY_TRAIT : ISLAND_BY_TRAIT;
  return byT[p.template ?? ''] ?? byTrait[p.trait ?? 'diligent'];
}

function departedLine(d: Departed, where: Where): string {
  switch (d.how) {
    case 'dead':
      return where === 'home'
        ? '{n}의 가족을 찾아갔다. 마지막까지 어떤 사람이었는지, 하나도 빼지 않고 말했다.'
        : '{n}의 이름은 해변에서 가장 큰 바위에 새겨져 있다.';
    case 'expelled':
      return d.spy
        ? '쫓겨난 {n}은(는) 얼마 뒤 해적들과 함께 붙잡혔다. 기사 속 얼굴은 웃고 있지 않았다.'
        : '추방한 {n}을(를) 가끔 생각한다. 그날 손을 든 사람들은 아무도 그 이야기를 꺼내지 않는다.';
    case 'abandoned':
      return '두고 온 {n}이(가) 그 뒤 어떻게 됐는지 아는 사람은 없다. 모르는 채로 사는 것도 벌이라면 벌이다.';
    case 'taken':
      return '{n}은(는) 해적선에 끌려갔다. 몇 년 뒤 어느 항구에서 닮은 사람을 봤다는 이야기를 들었다.';
    case 'stayed':
      return where === 'home'
        ? '섬에 남은 {n}에게서 편지가 왔다. "여긴 여전해요. 요즘은 조개가 제철이에요."'
        : '{n}은(는) 남기로 한 자리에 그대로 있다.';
    case 'fled':
      return d.spy ? '{n}의 등불은 그 뒤로도 몇 번 먼바다에서 깜빡였다. 대답하는 사람은 없었다.' : '{n}은(는) 어둠 속으로 사라진 뒤 돌아오지 않았다.';
    case 'held':
      return '묶여 있던 {n}은(는) 마지막 날 줄이 풀렸다. 달아나지 않고 한참을 그 자리에 서 있었다.';
    default:
      return `{n}은(는) ${d.day}일째에 떠났다. 그 뒤의 소식은 없다.`;
  }
}

const ISLAND_NAMES = ['', '컵라면 공화국', '희망섬', '여기가어디섬'];

function islandLines(s: RunState, where: Where): string[] {
  const has = (f: string) => s.facilities.includes(f as never);
  const out: string[] = [];
  const leaving = where === 'home' || where === 'sea' || where === 'other';
  if (s.flags.islandNamed) {
    const name = ISLAND_NAMES[s.flags.islandNamed] ?? '이름 있는 섬';
    out.push(
      where === 'home'
        ? `지도에는 아직 이름이 없지만, 우리끼리는 그 섬을 '${name}'이라고 부른다.`
        : `섬의 이름은 '${name}'. 해변 들머리에 그렇게 적혀 있다.`,
    );
  }
  if (has('garden')) out.push(leaving || where === 'dead' ? '텃밭에서는 지금도 채소가 난다. 원숭이들이 나눠 먹는다. 공평하게는 아니다.' : '텃밭은 해마다 조금씩 넓어진다.');
  if (has('hut')) out.push(leaving || where === 'dead' ? '오두막은 다음 조난자가 썼다. 벽에 새겨 둔 글을 읽고 이틀을 더 버텼다고 한다.' : '오두막 지붕은 태풍이 올 때마다 조금씩 튼튼해진다.');
  if (has('town_hall') && out.length < 4) out.push('회관 벽에는 규칙이 그대로 적혀 있다. 제7조의 오타도 그대로다.');
  if (has('well') && out.length < 4) out.push('우물은 마르지 않았다.');
  if (s.flags.lightOn && out.length < 4) out.push('등대는 지금도 켜져 있다. 밤바다를 지나는 배들이 길게 한 번씩 기적을 울린다.');
  if (has('stove') && out.length < 4) out.push('돌화덕에는 아직 그을음 냄새가 배어 있다.');
  if ((s.flags.slept_cave ?? 0) >= 3 && out.length < 4) out.push('동굴 벽에는 빗금과 물고기 세 마리가 남았다. 학자들이 연대를 두고 다투는 중이다.');
  if (s.flags.ringBird && out.length < 4) out.push('다리에 고리를 찬 새가 해마다 그 곶에 들른다.');
  if (has('signal_tower') && out.length < 4) out.push('신호탑은 새들의 집이 됐다. 이번에는 새들이 신호를 보낸다.');
  if (s.flags.treasureLeft) out.push('금화 상자는 어딘가에 있다. 위치를 아는 사람은 많지만, 찾으러 가는 사람은 없다.');
  if (s.moments.some((m) => m.text.includes('해적의 상륙을 막아') || m.text.includes('해적선을 손에'))) out.push('해적들은 그 섬 근처를 지날 때면 깃발을 내린다고 한다.');
  if (s.flags.monkeyKing) out.push('코코넛 껍질 왕관은 야자나무 꼭대기에 걸려 있다. 후계자는 아직 정해지지 않았다.');
  if (!out.length) out.push(where === 'island' ? '섬은 조용하다. 조용한 것에 이름을 붙이는 중이다.' : '섬에는 발자국만 남았다. 이틀 만에 지워졌다.');
  return out.slice(0, 5);
}

const WISH_HOME = [
  '',
  '돌아온 첫날, 짜장면 곱빼기를 시켰다. 단무지를 세 번 더 받았다. 다 먹고 나서야 울었다.',
  '외우고 있던 번호를 눌렀다. 신호음이 두 번 울리고, 상대가 받았다. 둘 다 한참 말이 없었다. 그걸로 충분했다.',
  '침대에 누웠다. 푹신했다. 한숨도 못 자고 바닥에 내려와서야 잠들었다. 사흘을 잤다.',
  '적어 둔 저녁의 바람을 가끔 꺼내 읽는다. 읽으면 정말로 바람이 분다.',
];
const JOB_HOME: Record<string, string> = {
  office: '월요일에 출근했다. 아무도 내 자리를 치우지 않았다. 메일이 4,812통 와 있었다. 전부 삭제했다. 속이 시원했다.',
  chef: '주방에 다시 섰다. 불을 켜는 데 일 초밖에 걸리지 않아서, 한참을 켰다 껐다 했다.',
  reservist: '예비군 통지서가 와 있었다. 생존 훈련 면제를 문의했더니 담당자가 오래 웃었다.',
};

function meLines(s: RunState, where: Where, endingId: string): string[] {
  const out: string[] = [];
  const pet = s.pet;
  if (pet?.alive && petPresent(s)) {
    if (where === 'home') out.push(pet.kind === 'dog' ? `${pet.name}은(는) 이제 파도 대신 세탁기를 보고 짖는다. 세탁기도 겁먹지 않는다.` : `${pet.name}은(는) 집 안을 한 바퀴 돌더니 가장 높은 자리를 차지했다. 섬에서처럼.`);
    else if (where === 'dead') out.push(`${pet.name}은(는) 사흘을 그 자리에서 기다렸다.`);
    else out.push(`${pet.name}은(는) 오늘도 내 발치에서 잔다.`);
  } else if (pet && !pet.alive && where !== 'dead') out.push(`${pet.name}의 목줄은 지금도 문고리에 걸려 있다.`);

  if (where === 'home') {
    out.push(WISH_HOME[s.flags.wish ?? 0] || JOB_HOME[s.job]);
    if (s.flags.keeperLetter) out.push('등대지기의 편지를 부쳤다. 받는 사람은 없었지만, 우체부가 손녀를 찾아 전해 주었다. 답장이 왔다. 한 줄이었다. "할머니도 기다리셨대요."');
    if ((s.dishes?.length ?? 0) >= 6) out.push(`섬에서 익힌 요리가 ${s.dishes!.length}가지. 가끔 냄비 앞에서 파도 소리를 튼다. 그래야 간이 맞는다.`);
    if (s.flags.returned) out.push('그 바다를 두 번 떠났다고 말하면 다들 농담인 줄 안다.');
    if (s.flags.lastOne) out.push('마지막으로 섬을 떠난 사람이 누구였는지, 함께 있던 사람들은 전부 기억하고 있다.');
    if (s.flags.soldOut) out.push('손가락으로 가리킨 그 자리를, 나는 아직도 꿈에서 가리킨다.');
    out.push(`${s.ending?.day ?? s.day}일. 챙겨 간 것은 ${Math.max(1, s.bagItems.length)}가지였고, 가지고 나온 것은 그보다 많았다.`);
  } else if (where === 'island') {
    out.push(
      s.flags.wish === 1
        ? '짜장면은 포기했다. 대신 해초를 볶아 비슷한 색을 냈다. 색만 비슷했다.'
        : s.flags.declinedRescue
          ? '배를 보낸 날을 후회한 적이 한 번도 없다면 거짓말이다. 두 번 있다. 두 번 다 이가 아플 때였다.'
          : '가끔 수평선에 배가 지나간다. 이제는 손을 흔드는 이유가 조금 다르다.',
    );
    if (endingId === 'last_seat') out.push('다음 배는 열하루 뒤에 왔다. 그들이 전부 타고 있었다. 자리를 하나 비운 채로.');
    if (endingId === 'diner') out.push('오늘의 메뉴는 아직 정하지 않았다. 바다가 아직 정하지 않았기 때문이다.');
    if (endingId === 'still_here') out.push('일지는 아직 끝나지 않았다. 다음 장에는 날짜만 적혀 있다.');
  } else if (where === 'sea') {
    out.push(endingId === 'captain' ? '선원들은 내 명령에 이유를 묻는다. 대답하면 따른다. 섬에서 배운 방식 그대로다.' : '밤에 갑판을 닦다 보면 섬이 있던 방향을 보게 된다. 걸레는 거기서 꼭 한 번 멈춘다.');
  } else if (where === 'other') {
    out.push('새 일지의 첫 줄을 적었다. "1일째." 이번에는 조금 덜 떨렸다.');
  } else {
    const bag = s.bagItems[0] && content.itemMap[s.bagItems[0]]?.name;
    out.push(bag ? `가방 속의 ${bag}은(는) 다음 조난자가 주웠다. 요긴하게 썼다고, 나무에 적어 두었다.` : '빈 가방은 다음 조난자가 주웠다. 베개로 썼다고 한다.');
    out.push('일지는 여기서 끝난다. 누군가 이 뒤를 이어 적을 것이다.');
  }
  return out;
}

function peopleLines(s: RunState, where: Where): string[] {
  const out: string[] = [];
  const say = (t: string, n: string) => out.push(fixJosa(t.split('{n}').join(n)));
  const mates = companions(s);
  if (where === 'dead') {
    if (s.voyage && mates.length) say('{n}의 이름도 같은 바다에 있다.', mates.map((m) => m.name).join(', '));
    else if (mates.length) {
      say('{n}은(는) 모래에 내 이름을 새겼다. 글씨는 삐뚤었지만 깊었다.', mates.map((m) => m.name).join(', '));
      out.push(leadershipOf(s) >= 60 ? '남은 사람들은 내가 정한 규칙을 그대로 지켰다. 규칙이 사람들을 살렸다.' : '남은 사람들은 각자의 방식으로 버텼다.');
    }
  } else for (const m of mates.slice(0, 4)) say(s.ending?.id === 'last_seat' ? fateOf(m, 'home') : fateOf(m, where), m.name);
  for (const d of (s.departed ?? []).slice(0, Math.max(1, 5 - out.length))) say(departedLine(d, where), d.name);
  return out;
}

/** 결말 직전, 마지막으로 겪은 일 */
function lastScene(s: RunState): string[] {
  const out: string[] = [];
  const log = [...(s.arcLog ?? [])];
  for (const [id, run] of Object.entries(s.arcs ?? {})) log.push({ id: id as never, done: run!.done.length, total: content.arcMap[id]?.prep.length ?? 0, day: s.day });
  const relevant = log.filter((a) => a.day >= (s.ending?.day ?? s.day) - 8);
  const best = relevant.sort((a, b) => b.done - a.done)[0];
  const def = best && content.arcMap[best.id];
  if (def) {
    // 등대를 찾기만 했는데 '고치던 날들'이라고 쓰지 않는다: 손수 하는 국면은 한 일이 있어야 그 문장을 쓴다
    const worked = best.done > 0 || (best.id === 'beacon' && (s.flags.beaconNights ?? 0) > 0);
    if (!worked && def.epilogueIdle) out.push(def.epilogueIdle);
    else {
      out.push(def.epilogue);
      if (best.total && best.done >= best.total) out.push('준비할 수 있는 것은 하나도 빠짐없이 준비했다.');
      else if (best.done === 0) out.push('준비한 것은 거의 없었다. 남은 것은 운뿐이었다.');
    }
  }
  const last = [...s.page.lines].reverse().find((l) => l.scene);
  if (last) out.push(last.scene!);
  if (!out.length) {
    const any = [...s.page.lines].reverse().find((l) => l.kind === 'event' || l.kind === 'alert');
    if (any) out.push(any.text);
  }
  return out;
}

export function epilogue(s: RunState): EpiloguePage[] {
  const id = s.ending?.id ?? '';
  const def = content.endingMap[id];
  if (!def) return [];
  const where = whereTo(id);
  const pages: EpiloguePage[] = [];
  const scene = lastScene(s);
  if (scene.length) pages.push({ title: '마지막 장면', lines: scene });
  pages.push({ title: def.name, lines: [def.text], art: true });
  const people = peopleLines(s, where);
  if (people.length) pages.push({ title: '사람들', lines: people });
  pages.push({ title: '섬에 남은 것', lines: islandLines(s, where) });
  pages.push({ title: where === 'dead' ? '마지막 장' : '그리고 나', lines: meLines(s, where, id) });
  return pages.map((p) => ({ ...p, lines: p.lines.map(fixJosa) }));
}

/** 준비를 모두 마친 국면이 있는가 (칭호) */
export function fullyPrepared(s: RunState): boolean {
  if ((s.arcLog ?? []).some((a) => a.total > 0 && a.done >= a.total)) return true;
  return Object.keys(s.arcs ?? {}).some((id) => content.arcMap[id]?.prep.every((p) => arcDone(s, id as never, p.id)));
}
