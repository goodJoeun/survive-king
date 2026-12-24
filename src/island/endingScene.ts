import { content } from '../content';
import type { PropId, SceneId, Weather } from '../content/types';
import type { BoatKind, RunState } from '../survival/state';
import { campModel, lookFor, type StageModel } from './scene';

interface EndingSceneSpec {
  scene: SceneId;
  label: string;
  prop?: PropId;
  weather?: Weather;
  evening?: boolean;
  detail?: 'helicopter' | 'raft' | 'broken-raft' | 'flag' | 'chest';
  keepsake?: string;
  /** 바다 장면에서 타고 있는 배 (안 적으면 실제로 타고 나간 배) */
  boat?: BoatKind;
}
/** 엔딩의 이야기에 맞춘 마지막 장면. 결과·인벤토리·생존 규칙은 바꾸지 않는다. */
export const ENDING_SCENES: Record<string, EndingSceneSpec> = {
  rescue_ship: { scene: 'beach', prop: 'ship', label: '해변 너머로 다가오는 구조선' },
  rescue_heli: { scene: 'beach', prop: 'sos', detail: 'helicopter', label: 'SOS 위로 다가오는 수색 헬기' },
  rescue_radio: { scene: 'beach', prop: 'ship', keepsake: 'radio', label: '무전기와 수평선의 구조선' },
  memoir: { scene: 'beach', prop: 'ship', keepsake: 'diary', label: '일기장에 남긴 섬의 기억' },
  raft_home: { scene: 'sea', prop: 'ship', label: '어선을 만난 배' },
  pirate_ship: { scene: 'sea', prop: 'lights', boat: 'pirate', evening: true, label: '해적선을 몰고 항구의 불빛으로' },
  raft_other_island: { scene: 'beach', detail: 'raft', evening: true, label: '다른 섬 앞에 닿은 뗏목' },
  raft_lost: { scene: 'beach', detail: 'broken-raft', evening: true, weather: 'storm', label: '어두운 파도 위에 흩어진 뗏목' },
  village: { scene: 'camp', keepsake: 'seeds', label: '함께 일군 섬 마을' },
  republic: { scene: 'camp', detail: 'flag', label: '새 공동체의 깃발을 세운 캠프' },
  paradise: { scene: 'camp', keepsake: 'seeds', label: '정착한 캠프와 텃밭의 씨앗' },
  pirate: { scene: 'beach', prop: 'pirate', evening: true, label: '해적선이 떠 있는 저녁 바다' },
  captain: { scene: 'sea', boat: 'pirate', label: '새 선장의 첫 항해' },
  storm_dawn: { scene: 'beach', prop: 'ship', label: '태풍이 지나간 바다의 순찰선' },
  star: { scene: 'camp', keepsake: 'smartphone', label: '섬의 하루를 담은 스마트폰' },
  monkey_king: { scene: 'palm', prop: 'monkey', label: '원숭이와 함께하는 야자숲' },
  treasure: { scene: 'beach', prop: 'ship', detail: 'chest', label: '금화 상자와 함께 기다리는 구조선' },
  rescue_fisher: { scene: 'beach', prop: 'ship', evening: false, weather: 'cloudy', label: '새벽 바다에 들어온 고깃배' },
  rescue_cargo: { scene: 'beach', prop: 'ship', label: '수평선을 가린 화물선' },
  rescue_cruise: { scene: 'beach', prop: 'lights', evening: true, label: '불 밝힌 유람선이 뜬 저녁 바다' },
  rescue_lighthouse: { scene: 'lighthouse', prop: 'ship', evening: true, label: '다시 켜진 등대의 빛기둥' },
  last_seat: { scene: 'beach', prop: 'ship', evening: true, label: '멀어지는 배에 손을 흔드는 해변' },
  volcano_dawn: { scene: 'beach', prop: 'volcano', weather: 'cloudy', label: '연기를 뿜는 섬과 잿빛 바다' },
  new_land: { scene: 'beach', prop: 'volcano', evening: true, weather: 'cloudy', label: '새로 생긴 까만 땅' },
  raft_lane: { scene: 'sea', prop: 'ship', weather: 'fog', label: '뱃길 한가운데서 만난 화물선' },
  neighbor: { scene: 'sea', prop: 'lights', evening: true, label: '이웃 섬의 저녁 불빛' },
  cave_hermit: { scene: 'cave', prop: 'pot', evening: true, label: '동굴 안의 작은 살림' },
  diner: { scene: 'camp', prop: 'pot', keepsake: 'pot', label: '바다가 보이는 무인도 식당' },
  research: { scene: 'lighthouse', prop: 'lamp', keepsake: 'diary', label: '등대 아래의 조사원 책상' },
  frozen: { scene: 'camp', weather: 'rain', evening: true, label: '비 내리는 밤, 꺼진 불' },
  poisoned: { scene: 'camp', prop: 'mushroom', evening: true, label: '차려진 채 식어 가는 저녁' },
  beast: { scene: 'camp', prop: 'boar', evening: true, label: '짐승이 서성이는 빈 캠프' },
  accident: { scene: 'falls', evening: true, weather: 'cloudy', label: '물보라만 남은 폭포 아래 바위' },
  overwork: { scene: 'camp', evening: true, keepsake: 'axe', label: '연장만 남은 저녁의 캠프' },
  ash: { scene: 'beach', prop: 'volcano', evening: true, label: '재가 내려앉은 해변' },
  starve: { scene: 'camp', evening: true, label: '사람이 떠난 조용한 캠프' },
  dehydrate: { scene: 'beach', weather: 'hot', evening: true, label: '아무도 없는 메마른 해변' },
  disease: { scene: 'camp', weather: 'cloudy', evening: true, label: '마지막 밤이 내려앉은 캠프' },
  lost: { scene: 'jungle', prop: 'footprints', evening: true, weather: 'fog', label: '정글 안쪽으로 이어진 마지막 발자국' },
  base_lost: { scene: 'camp', prop: 'pirate', evening: true, label: '주인을 잃은 캠프와 바다의 해적선' },
  betrayed: { scene: 'beach', prop: 'pirate', evening: true, weather: 'fog', label: '안개 속 해적선과 아무도 없는 해변' },
  drowned: { scene: 'beach', weather: 'rain', evening: true, prop: 'crate', label: '밀물이 차오르는 빈 해변' },
  assault: { scene: 'camp', prop: 'footprints', evening: true, label: '뒤집힌 캠프에 남은 낯선 발자국' },
  swept: { scene: 'beach', weather: 'storm', prop: 'crate', evening: true, label: '태풍이 휩쓸고 간 해변' },
  madness: { scene: 'camp', prop: 'volleyball', evening: true, label: '아무도 없는 빈 캠프' },
  still_here: { scene: 'camp', evening: true, label: '아직 끝나지 않은 섬의 저녁' },
};
export function endingStage(run: RunState): StageModel {
  const ending = run.ending && content.endingMap[run.ending.id];
  const spec = ending && ENDING_SCENES[ending.id];
  const dead = ending?.grade === 'dead';
  const fire = !dead && run.facilities.includes('campfire');
  return {
    scene: spec?.scene ?? 'camp', weather: spec?.weather ?? 'sunny',
    time: spec?.evening ? 'evening' : 'morning',
    cast: dead ? [] : run.people.map(p => ({ id: p.id, name: p.name, isPlayer: !!p.isPlayer, look: lookFor(p, run.job, run.ending?.day ?? run.day) })),
    pet: !dead && run.pet?.alive && !run.pet.missing ? run.pet.kind : null,
    camp: campModel(run, fire),
    lamp: !!run.flags.lightOn || ending?.id === 'rescue_lighthouse',
    fireside: false, reaction: ending?.grade === 'survived' ? 'crit' : null,
    prop: spec?.prop && !(spec.prop === 'volleyball' && !run.items.some((it) => it.id === 'volleyball')) ? spec.prop : null,
    boat: spec?.boat ?? run.voyage?.boat ?? 'raft',
  };
}
