/**
 * 다음 판을 위한 한마디: 결말과 이번 판의 기록을 보고, 무엇을 바꾸면 좋을지 한두 줄로 말한다.
 * 분위기 글(엔딩 본문)과 달리, 바로 해 볼 수 있는 일을 적는다.
 */
import { content } from '../content';
import type { ZoneId } from '../content/types';
import type { RunState } from './state';

/** 직업마다 개인 목표를 이루면 받는 칭호 */
const GOAL_TITLE: Record<string, string> = { office: 'monday', chef: 'chef_goal', reservist: 'discharged' };

const WATER_ZONES: ZoneId[] = ['palm', 'cave', 'falls'];

function bagHasTag(s: RunState, tag: string): boolean {
  return s.bagItems.some((id) => content.itemMap[id]?.tag === tag);
}

function tagNames(tag: string, n = 3): string {
  return content.items
    .filter((i) => i.tag === tag && !i.craftOnly)
    .slice(0, n)
    .map((i) => i.name)
    .join('·');
}

export function nextRunTips(s: RunState): string[] {
  const id = s.ending?.id ?? '';
  const e = content.endingMap[id];
  if (!e) return [];
  const out: string[] = [];
  const day = s.ending?.day ?? s.day;
  const built = (f: string) => s.facilities.includes(f as never);
  switch (id) {
    case 'dehydrate':
      out.push(
        WATER_ZONES.some((z) => s.zones[z]?.found)
          ? '물 나는 곳은 찾았다. 수분이 30 아래로 내려가면 다른 일보다 물 긷기를 먼저 하자.'
          : '물 나는 곳을 하루라도 빨리 찾자. ‘이동’ 탭의 길 내기로 야자숲·동굴·폭포를 찾으면 매일 물을 긷는다.',
      );
      if (!bagHasTag(s, 'water')) out.push(`배에서 물 쪽 물건(${tagNames('water')}) 하나만 챙겨도 첫 사흘이 달라진다.`);
      break;
    case 'starve':
      out.push('물만큼 먹을 것도 매일 구하자. 해변의 조개·낚시, 야자숲의 코코넛이 꾸준하다.');
      if (!built('campfire')) out.push('모닥불이 있으면 라면·쌀·생선을 요리해 배부름이 크게 오른다.');
      else if (!bagHasTag(s, 'food')) out.push(`배에서 먹을 것(${tagNames('food')}) 하나를 챙기면 초반이 버티기 쉽다.`);
      break;
    case 'frozen':
      out.push('젖은 옷으로 불 없이 자는 밤이 가장 위험하다. 비 오는 날엔 땔감을 남겨 두고, 불 곁이나 지붕 밑에서 자자.');
      if (!built('shelter') && !built('hut')) out.push('쉼터(지붕)를 일찍 지으면 비 오는 밤에도 모닥불이 꺼지지 않는다.');
      break;
    case 'disease':
      out.push('상처는 작아도 덧난다. 캠프에서 ‘상처 씻고 동여매기’(물 1)를 매일 하자.');
      if (!s.bagItems.some((x) => x === 'first_aid' || x === 'antibiotics')) out.push('구급상자나 항생제 하나가 있으면 감염을 끊을 수 있다.');
      break;
    case 'poisoned':
      out.push('익히지 않은 것, 끓이지 않은 물, 이름 모를 것을 조심하자. 불이 있으면 익혀 먹고, 물은 끓이거나 걸러 마시자.');
      break;
    case 'beast':
      out.push('밤 짐승은 불을 꺼린다. 아침에 발자국 같은 조짐이 보이면 그날 저녁 장작을 넉넉히 넣고, 울타리를 세우자.');
      break;
    case 'accident':
      out.push('지치고 어두울 때의 험한 길과 일이 사고가 된다. 체력이 낮은 날은 아는 길로, 해가 있을 때 다니자.');
      break;
    case 'drowned':
      out.push('물에 휩쓸려 잃는 체력이 쌓인다. 썰물 길은 물때 안에 돌아오고, 체력이 낮은 날은 파도 속의 짐이나 불어난 물을 포기하자. 구명조끼·밧줄이 있으면 훨씬 안전하다.');
      break;
    case 'assault':
      out.push('사람과의 싸움은 준비가 가른다. 해적이 온다는 걸 알면 목책·함정을 먼저 세우고 물자를 묻어 두자. 준비가 없으면 맞서기보다 숨거나 내주는 쪽이 산다.');
      break;
    case 'overwork':
      out.push('‘과로: 체력 -N’이 붙은 일은 몸을 갉아먹는다. 낮잠·푹 쉬기로 피로를 풀고, 힘든 일은 하루에 몰지 말자.');
      break;
    case 'lost':
      out.push('험한 곳에서 다친 몸으로 더 깊이 들어가면 돌아오지 못한다. 체력이 낮은 날은 캠프로 돌아가 쉬고, 길 내기와 위험한 선택은 체력이 넉넉하고 해가 높을 때 하자.');
      break;
    case 'madness':
      out.push('멘탈이 바닥인 날이 길어지면 무너진다. 저녁 이야기·별 보기·낮잠, 배구공 같은 물건이 마음을 붙잡아 준다.');
      break;
    case 'ash':
    case 'swept':
    case 'base_lost':
      out.push('국면이 열리면 ‘목표’에 무엇을 준비할지 나온다. 기한 안에 하나라도 더 준비하자.');
      break;
    case 'betrayed':
      out.push('밤마다 몰래 나가는 동료가 있다면 한 번 따라가 보자. 끄나풀을 알아채면 해적의 길이 막힌다.');
      break;
  }
  if (e.grade === 'dead' && day <= 5 && out.length < 2) out.push('첫 닷새가 고비다. 첫날은 물, 둘째 날은 불과 지붕부터.');
  const job = content.jobs.find((j) => j.id === s.job);
  const goal = GOAL_TITLE[s.job];
  if (job && goal && !s.ending?.titles.includes(goal) && out.length < 2) out.push(`개인 목표 ‘${job.goalTitle}’: ${job.goal}. 다음 판에 노려 보자.`);
  return out.slice(0, 2);
}
