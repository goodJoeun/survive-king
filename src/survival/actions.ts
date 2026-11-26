/**
 * 하루 행동 2회: 탐험·채집·건설·신호·휴식 (+ 낚시·증류·땅 파기·규칙·출항)
 */
import { content } from '../content';
import type { CheckDef, FacilityDef, FacilityId, Mod, RuleId, ZoneId } from '../content/types';
import { ZONE_IDS } from '../content/types';
import { addLine, pickLine } from './journal';
import {
  addStatus,
  changeGauge,
  changeRes,
  commit,
  computeChance,
  type Ctx,
  cureStatus,
  evalCond,
  gainItem,
  makeCtx,
  markFound,
  rollCheck,
  useItemCharge,
  verbalChance,
} from './rules';
import {
  BALANCE,
  type RunState,
  ZONE_EMOJI,
  ZONE_LINKS,
  ZONE_NAMES,
  companions,
  hasItem,
  player,
} from './state';

export type ActionKind =
  | 'explore'
  | 'gather'
  | 'fish'
  | 'build'
  | 'signal'
  | 'rest'
  | 'rule'
  | 'distill'
  | 'dig'
  | 'voyage';

export interface ActionOption {
  kind: ActionKind;
  arg?: string;
  label: string;
  emoji: string;
  desc?: string;
  disabled?: string;
  odds?: { chance: number; verbal: string };
  confirm?: string;
}

export interface ActionGroup {
  kind: ActionKind | 'etc';
  label: string;
  emoji: string;
  options: ActionOption[];
}

export interface ActionReport {
  title: string;
  text: string;
  notes: string[];
  deltas: Record<string, number>;
}

const LABOR: ActionKind[] = ['explore', 'gather', 'build', 'dig', 'fish'];

function clone(s: RunState): RunState {
  return structuredClone(s);
}

// ─────────────── 탐험 ───────────────

function adjacentToFound(s: RunState, z: ZoneId): boolean {
  return ZONE_LINKS.some(([a, b]) => (a === z && s.zones[b].found) || (b === z && s.zones[a].found));
}

export function exploreCheck(zone: ZoneId): CheckDef {
  const mods: Mod[] = [
    { has: 'sea_map', add: 10 },
    { weather: ['fog'], add: -20 },
  ];
  if (zone === 'cave') {
    mods.push({ hasAny: ['flashlight', 'lighter', 'matches'], add: 10 });
    mods.push({ not: { hasAny: ['flashlight', 'lighter', 'matches'] }, add: -15 });
    mods.push({ flag: 'shortcut', add: 10 });
  }
  if (zone === 'peak') mods.push({ has: 'rope', add: 12 });
  if (zone === 'wreck') mods.push({ weather: ['storm', 'rain'], add: -15 });
  return { base: 75, kind: 'physical', mods };
}

// ─────────────── 건설 ───────────────

function stageOpen(s: RunState, f: FacilityDef): string | undefined {
  const stage1Count = s.facilities.filter((x) => content.facilityMap[x]?.stage === 1).length;
  if (f.stage === 2 && s.day < BALANCE.stage2Day && stage1Count < 2) {
    return `${BALANCE.stage2Day}일째부터 (또는 1단계 시설 2개)`;
  }
  if (f.stage === 3) {
    if (s.day < BALANCE.stage3Day) return `${BALANCE.stage3Day}일째부터 (갈림길)`;
    if (!s.facilities.includes('hut')) return '오두막 필요';
  }
  if (f.path && s.path !== 'none' && s.path !== f.path) {
    return s.path === 'escape' ? '이미 떠나기로 했다' : '이미 남기로 했다';
  }
  return undefined;
}

function hasFireSource(s: RunState): boolean {
  return (
    hasItem(s, 'lighter') ||
    hasItem(s, 'matches') ||
    (hasItem(s, 'magnifier') && s.weather === 'sunny') ||
    (s.flags.fireByHand ?? 0) > 0
  );
}

function workBonus(s: RunState, f: FacilityId): number {
  let bonus = 0;
  if (hasItem(s, 'axe') && ['hut', 'raft', 'signal_tower', 'storehouse', 'town_hall', 'smoker'].includes(f)) bonus++;
  const helpers = companions(s).filter((m) => m.trait !== 'lazy' || s.rules.includes('work'));
  if (helpers.some((m) => m.trait === 'diligent')) bonus++;
  else if (helpers.length >= 2) bonus++;
  return Math.min(2, bonus);
}

// ─────────────── 목록 ───────────────

export function listActions(s: RunState): ActionGroup[] {
  const ctx = makeCtx(clone(s));
  const groups: ActionGroup[] = [];
  const sprained = (s.flags.sprain ?? -1) >= s.day;

  // 탐험
  const explore: ActionOption[] = [];
  for (const z of ZONE_IDS) {
    const zs = s.zones[z];
    if (!zs.found && !adjacentToFound(s, z)) continue;
    const opt: ActionOption = {
      kind: 'explore',
      arg: z,
      emoji: ZONE_EMOJI[z],
      label: zs.found ? `${ZONE_NAMES[z]} 둘러보기` : `${ZONE_NAMES[z]} (미발견)`,
      desc: zs.found ? '구역 사건이 잘 일어난다' : '새 구역을 연다. 실패하면 체력 감소',
    };
    if (!zs.found) {
      const { chance } = computeChance(ctx, exploreCheck(z));
      opt.odds = { chance, verbal: verbalChance(chance) };
    }
    if (sprained) opt.disabled = '발목 염좌로 탐험 불가';
    explore.push(opt);
  }
  groups.push({ kind: 'explore', label: '탐험', emoji: '🧭', options: explore });

  // 채집
  const gather: ActionOption[] = [];
  for (const z of ZONE_IDS) {
    if (!s.zones[z].found) continue;
    gather.push({ kind: 'gather', arg: z, emoji: ZONE_EMOJI[z], label: ZONE_NAMES[z], desc: gatherDesc(s, z) });
  }
  groups.push({ kind: 'gather', label: '채집', emoji: '🧺', options: gather });

  // 건설
  const build: ActionOption[] = [];
  for (const f of content.facilities) {
    if (s.facilities.includes(f.id)) continue;
    const progress = s.buildProgress[f.id] ?? 0;
    const costText = Object.entries(f.cost).map(([k, v]) => `${k === 'wood' ? '땔감' : k === 'materials' ? '자재' : k} ${v}`).join(', ');
    const opt: ActionOption = {
      kind: 'build',
      arg: f.id,
      emoji: f.emoji,
      label: progress > 0 ? `${f.name} (${progress}/${f.work})` : f.name,
      desc: `${f.desc}${progress > 0 ? '' : ` · 비용: ${costText}`} · 작업 ${f.work}회`,
    };
    const gate = stageOpen(s, f);
    if (gate) opt.disabled = gate;
    else if (f.requires && !evalCond(ctx, f.requires)) opt.disabled = f.reqText ?? '조건 부족';
    else if (progress === 0) {
      for (const [k, v] of Object.entries(f.cost)) {
        if ((s.res as Record<string, number>)[k] < (v ?? 0)) opt.disabled = `비용 부족 (${costText})`;
      }
    }
    if (!opt.disabled && f.id === 'campfire' && !hasFireSource(s)) opt.desc += ' · 불씨 없음: 나무를 비벼야 한다 (낮은 확률)';
    if (f.path && s.path === 'none' && !opt.disabled) {
      opt.confirm = f.path === 'escape'
        ? `${f.name} 완성 시 '떠나는 길'로 정해진다. 공동 창고·마을 회의는 지을 수 없게 된다.`
        : `${f.name} 완성 시 '남는 길'로 정해진다. 신호탑·뗏목은 지을 수 없게 된다.`;
    }
    build.push(opt);
  }
  build.sort((a, b) => Number(!!a.disabled) - Number(!!b.disabled));
  groups.push({ kind: 'build', label: '건설', emoji: '🔨', options: build });

  // 신호
  const signal: ActionOption[] = [];
  const fog = s.weather === 'fog';
  if (s.facilities.includes('campfire')) {
    signal.push({ kind: 'signal', arg: 'smoke', emoji: '💨', label: '연기 신호', desc: '땔감 2', disabled: s.res.wood < 2 ? '땔감 부족' : undefined });
  }
  if (hasItem(s, 'mirror')) {
    signal.push({ kind: 'signal', arg: 'mirror', emoji: '🪞', label: '손거울 반사', disabled: s.weather !== 'sunny' ? '맑은 날에만' : undefined });
  }
  if ((s.flags.bottles ?? 0) > 0) signal.push({ kind: 'signal', arg: 'bottle', emoji: '🍾', label: `편지병 띄우기 (빈 병 ${s.flags.bottles})` });
  if (hasItem(s, 'flashlight')) signal.push({ kind: 'signal', arg: 'flashlight', emoji: '🔦', label: '손전등 모스 부호', desc: '배터리 1' });
  if (hasItem(s, 'radio')) signal.push({ kind: 'signal', arg: 'radio', emoji: '📻', label: '무전 시도', desc: '오늘 무전 사건이 열린다' });
  if (hasItem(s, 'smartphone') && hasItem(s, 'solar_charger')) {
    signal.push({ kind: 'signal', arg: 'phone', emoji: '📱', label: '신호 잡히는 곳 찾기', desc: '무인도 방송' });
  }
  if (hasItem(s, 'pot')) signal.push({ kind: 'signal', arg: 'pot', emoji: '🍲', label: '냄비 두드리기' });
  signal.push({ kind: 'signal', arg: 'shout', emoji: '📢', label: '바다에 소리치기' });
  if (fog) for (const o of signal) o.disabled ??= '안개 때문에 소용없다';
  groups.push({ kind: 'signal', label: '신호', emoji: '📡', options: signal });

  // 휴식
  groups.push({
    kind: 'rest',
    label: '휴식',
    emoji: '😴',
    options: [{ kind: 'rest', emoji: '😴', label: '쉰다', desc: `체력 +${BALANCE.restHeal}, 멘탈 +${BALANCE.restMental}` }],
  });

  // 기타
  const etc: ActionOption[] = [];
  if (hasItem(s, 'fishing_rod') && s.zones.beach.found) {
    let disabled: string | undefined;
    if ((s.flags.oil ?? -1) >= s.day) disabled = '기름띠 때문에 물고기가 없다';
    etc.push({ kind: 'fish', emoji: '🎣', label: '낚시', desc: '물고기 0~5마리', disabled });
  }
  if (hasItem(s, 'pot') && (hasItem(s, 'lighter') || hasItem(s, 'matches') || s.facilities.includes('campfire'))) {
    etc.push({ kind: 'distill', emoji: '⚗️', label: '바닷물 증류', desc: '땔감 1 → 물 2', disabled: s.res.wood < 1 ? '땔감 부족' : undefined });
  }
  if (hasItem(s, 'shovel')) etc.push({ kind: 'dig', emoji: '⛏️', label: '땅 파기', desc: '무작위 발견물' });
  if (s.people.length >= 3) {
    for (const r of content.rules) {
      if (s.rules.includes(r.id)) continue;
      etc.push({ kind: 'rule', arg: r.id, emoji: '📜', label: `규칙: ${r.name}`, desc: r.desc });
    }
  }
  if (s.facilities.includes('raft') || (s.flags.boat ?? 0) > 0) {
    const need = s.people.length * 3;
    const supplied = s.res.water >= need && s.res.food + s.res.ramen >= need;
    etc.push({
      kind: 'voyage',
      emoji: '⛵',
      label: s.facilities.includes('raft') ? '뗏목 출항' : '보트 출항',
      desc: `물·식량 각 ${need} 이상 권장${supplied ? ' (충분)' : ' (부족!)'}`,
      odds: (() => {
        const { chance } = computeChance(ctx, voyageCheck(s));
        return { chance, verbal: verbalChance(chance) };
      })(),
      confirm: '출항하면 돌아올 수 없다. 이 판의 결말이 정해진다.',
    });
  }
  if (etc.length) groups.push({ kind: 'etc', label: '그 밖에', emoji: '✨', options: etc });

  return groups;
}

function gatherDesc(s: RunState, z: ZoneId): string {
  const base: Record<ZoneId, string> = {
    beach: '식량·자재',
    palm: '식량·물·땔감',
    jungle: '땔감·자재',
    cave: '자재, 가끔 물건',
    peak: '땔감 조금',
    wreck: '자재, 가끔 물건',
  };
  let d = base[z];
  if (z === 'jungle' && (s.flags.spring ?? 0) > 0) d += ' + 샘물';
  return d;
}

export function voyageCheck(s: RunState): CheckDef {
  const boat = s.facilities.includes('raft') ? 0 : s.flags.boat ?? 0;
  const base = boat === 2 ? 50 : boat === 1 ? 30 : 38;
  const need = s.people.length * 3;
  return {
    base,
    kind: 'luck',
    mods: [
      { has: 'sea_map', add: 20 },
      { has: 'water_jug', add: 10 },
      { has: 'tarp', add: 10 },
      { has: 'rope', add: 5 },
      { has: 'volleyball', add: 5 },
      { has: 'solar_charger', add: 5 },
      { weather: ['storm'], add: -30 },
      { weather: ['rain', 'fog'], add: -10 },
      { weather: ['sunny'], add: 5 },
      { not: { res: { water: need } }, add: -25 },
      { not: { any: [{ res: { food: need } }, { res: { ramen: need } }] }, add: -15 },
    ],
  };
}

// ─────────────── 수행 ───────────────

export function performAction(state: RunState, kind: ActionKind, arg?: string): { state: RunState; report: ActionReport } {
  const s = clone(state);
  const ctx = makeCtx(s);
  const report: ActionReport = { title: '', text: '', notes: [], deltas: {} };
  if (s.actionsLeft <= 0 || s.phase !== 'actions') {
    return { state, report: { ...report, title: '행동 불가', text: '오늘은 더 할 수 있는 일이 없다.' } };
  }
  s.actionsLeft--;
  s.actionsUsed++;
  if (LABOR.includes(kind)) s.flags.labor = (s.flags.labor ?? 0) + 1;

  switch (kind) {
    case 'explore':
      doExplore(ctx, arg as ZoneId, report);
      break;
    case 'gather':
      doGather(ctx, arg as ZoneId, report);
      break;
    case 'fish':
      doFish(ctx, report);
      break;
    case 'build':
      doBuild(ctx, arg as FacilityId, report);
      break;
    case 'signal':
      doSignal(ctx, arg ?? 'shout', report);
      break;
    case 'rest':
      doRest(ctx, report);
      break;
    case 'rule': {
      const r = arg as RuleId;
      if (!s.rules.includes(r)) s.rules.push(r);
      report.title = '규칙 회의';
      report.text = pickLine(ctx, 'rule', { name: content.ruleMap[r].name });
      if (s.rules.includes('vote') || s.facilities.includes('town_hall')) {
        for (const m of companions(s)) m.trust = Math.min(100, m.trust + 3);
      }
      break;
    }
    case 'distill':
      report.title = '바닷물 증류';
      changeRes(ctx, 'wood', -1);
      changeRes(ctx, 'water', 2);
      report.text = pickLine(ctx, 'distill');
      if (hasItem(s, 'lighter')) markFound(ctx, 'lighter');
      break;
    case 'dig':
      doDig(ctx, report);
      break;
    case 'voyage':
      doVoyage(ctx, report);
      break;
  }

  report.notes = ctx.notes;
  report.deltas = ctx.deltas;
  addLine(s, [report.text, ...ctx.notes].filter(Boolean).join(' '), 'action');
  commit(ctx);
  return { state: s, report };
}

function doExplore(ctx: Ctx, z: ZoneId, report: ActionReport): void {
  const s = ctx.s;
  const zs = s.zones[z];
  report.title = `탐험: ${ZONE_NAMES[z]}`;
  changeGauge(ctx, player(s), 'hunger', -4);
  if (zs.found) {
    zs.visits++;
    s.today.push(`explore:${z}`, `at:${z}`);
    report.text = pickLine(ctx, 'explore.revisit', { zone: ZONE_NAMES[z] });
    if (ctx.rng.chance(0.5)) changeRes(ctx, z === 'jungle' || z === 'palm' ? 'wood' : 'materials', 1);
    return;
  }
  const { chance } = computeChance(ctx, exploreCheck(z));
  const r = rollCheck(ctx, chance, `${ZONE_NAMES[z]} 탐험`);
  if (r.result === 'ok' || r.result === 'crit') {
    zs.found = true;
    zs.visits++;
    s.stats.explored++;
    s.today.push(`explore:${z}`, `at:${z}`);
    report.text = pickLine(ctx, 'explore.found', { zone: ZONE_NAMES[z] });
    if (r.result === 'crit') {
      gainItem(ctx, 'random');
      report.text += ' 게다가 길에서 뭔가를 주웠다!';
    }
  } else {
    report.text = pickLine(ctx, 'explore.lost');
    const dmg = s.job === 'reservist' ? -5 : -8;
    changeGauge(ctx, player(s), 'health', dmg);
    if (r.result === 'fumble') {
      addStatus(ctx, player(s), 'injury');
      if (player(s).health <= 20 && s.day > 3) {
        s.pendingEnding = { id: 'lost' };
        report.text += ' 그리고 돌아오는 길을 끝내 찾지 못했다.';
      }
    }
  }
}

function doGather(ctx: Ctx, z: ZoneId, report: ActionReport): void {
  const s = ctx.s;
  const rng = ctx.rng;
  const rich = s.zones[z].rich;
  report.title = `채집: ${ZONE_NAMES[z]}`;
  s.today.push(`gather:${z}`, `at:${z}`);
  report.text = pickLine(ctx, `gather.${z}`);

  const comps = companions(s);
  let labor = 0;
  for (const m of comps) {
    if (m.trait === 'lazy' && !s.rules.includes('work')) continue;
    labor += m.trait === 'diligent' ? 2 : 1;
    if (m.template === 'hermit') labor += 1;
  }
  const storm = s.weather === 'storm';
  const amt = (min: number, max: number) => {
    let v = Math.round(rng.int(min, max) * rich);
    if (storm) v = Math.floor(v / 2);
    return Math.max(0, v);
  };
  const add: Record<string, number> = {};
  const put = (k: string, v: number) => {
    add[k] = (add[k] ?? 0) + v;
  };
  switch (z) {
    case 'beach':
      put('food', amt(1, 2));
      put('materials', amt(1, 2));
      break;
    case 'palm':
      put('food', amt(1, 2));
      put('water', amt(1, 2));
      put('wood', amt(1, 1));
      if (hasItem(s, 'knife')) {
        put('food', 1);
        put('water', 1);
      }
      break;
    case 'jungle':
      put('wood', amt(2, 3));
      put('materials', amt(1, 2));
      put('food', amt(0, 1));
      if (hasItem(s, 'axe')) put('wood', 2);
      break;
    case 'cave':
      put('materials', amt(1, 3));
      if (!hasItem(s, 'flashlight') && !hasItem(s, 'lighter') && !hasItem(s, 'matches') && rng.chance(0.2)) {
        changeGauge(ctx, player(s), 'health', -5);
        ctx.notes.push('어둠 속에서 머리를 부딪혔다.');
      }
      if (rng.chance(0.15)) gainItem(ctx, 'random');
      break;
    case 'peak':
      put('wood', amt(1, 2));
      break;
    case 'wreck':
      put('materials', amt(2, 4));
      if (rng.chance(0.2)) gainItem(ctx, 'wreck');
      if ((s.flags.shark ?? -1) >= s.day && rng.chance(0.25)) {
        changeGauge(ctx, player(s), 'health', -10);
        ctx.notes.push('상어 지느러미에 쫓겨 허겁지겁 돌아왔다.');
      }
      break;
  }
  // 동료 일손: 주 자원에 보탠다
  const primary = z === 'jungle' || z === 'peak' ? 'wood' : z === 'cave' || z === 'wreck' ? 'materials' : 'food';
  if (labor > 0) {
    // 야자숲에서는 일손이 물(코코넛 즙)도 보탠다
    if (z === 'palm') {
      put('food', Math.ceil(Math.min(labor, 4) / 2));
      put('water', Math.floor(Math.min(labor, 4) / 2));
    } else put(primary, Math.min(labor, 4));
  }
  if (s.job === 'chef' && add.food !== undefined) put('food', 1);
  if (s.weather === 'rain' && add.wood) put('wood', -1);

  // 샘물
  if (z === 'jungle' && (s.flags.spring ?? 0) > 0) {
    if (s.flags.spring === 1) {
      put('water', 3);
      ctx.notes.push(pickLine(ctx, 'gather.spring'));
    } else if (hasItem(s, 'purifier')) {
      useItemCharge(ctx, 'purifier');
      put('water', 3);
      ctx.notes.push(pickLine(ctx, 'gather.spring_dirty'));
    } else {
      put('water', 3);
      if (rng.chance(0.3)) {
        addStatus(ctx, player(s), 'poisoning');
        ctx.notes.push(pickLine(ctx, 'gather.spring_sick'));
      }
    }
  }
  for (const [k, v] of Object.entries(add)) changeRes(ctx, k as never, v);
}

function doFish(ctx: Ctx, report: ActionReport): void {
  const s = ctx.s;
  const rng = ctx.rng;
  report.title = '낚시';
  s.today.push('fish', 'at:beach');
  s.seen.I6 = s.day;
  if ((s.flags.jelly ?? -1) >= s.day && rng.chance(0.3)) {
    changeGauge(ctx, player(s), 'health', -8);
    ctx.notes.push('해파리에 쏘였다.');
  }
  if ((s.flags.shark ?? -1) >= s.day) {
    report.text = pickLine(ctx, 'fish.blocked');
    if (rng.chance(0.2)) {
      changeGauge(ctx, player(s), 'health', -10);
      ctx.notes.push('물가에서 상어와 눈이 마주쳤다. 넘어지며 다쳤다.');
    }
    return;
  }
  const roll = rng.int(0, 99);
  if (roll < 5) {
    report.text = pickLine(ctx, 'fish.big');
    changeRes(ctx, 'food', 5);
    s.stats.fish += 1;
    s.stats.crits++;
    s.moments.push({ day: s.day, text: '낚시 대박 — 사흘 치 큰 물고기', good: true });
    return;
  }
  if (roll >= 95) {
    report.text = pickLine(ctx, 'fish.boot');
    changeGauge(ctx, player(s), 'mental', -3);
    s.stats.fumbles++;
    s.moments.push({ day: s.day, text: '낚시로 장화 한 짝을 건졌다', good: false });
    return;
  }
  const n = rng.weighted([0, 1, 2, 3, 4, 5], (x) => [14, 24, 26, 18, 11, 7][x])!;
  if (n === 0) report.text = pickLine(ctx, 'fish.zero');
  else {
    report.text = pickLine(ctx, 'fish.some', { n });
    changeRes(ctx, 'food', n);
    s.stats.fish += n;
  }
}

function doBuild(ctx: Ctx, id: FacilityId, report: ActionReport): void {
  const s = ctx.s;
  const f = content.facilityMap[id];
  report.title = `건설: ${f.name}`;
  let progress = s.buildProgress[id] ?? 0;
  if (progress === 0) {
    for (const [k, v] of Object.entries(f.cost)) changeRes(ctx, k as never, -(v ?? 0));
  }
  if (id === 'campfire') {
    // 불씨
    let lit = false;
    if (hasItem(s, 'lighter')) {
      useItemCharge(ctx, 'lighter');
      lit = true;
    } else if (hasItem(s, 'matches')) {
      useItemCharge(ctx, 'matches');
      lit = !(s.weather === 'rain' || s.weather === 'storm') || ctx.rng.chance(0.6);
    } else if (hasItem(s, 'magnifier') && s.weather === 'sunny') lit = true;
    else if ((s.flags.fireByHand ?? 0) > 0) lit = ctx.rng.chance(0.7);
    else {
      const r = rollCheck(ctx, s.job === 'reservist' ? 35 : 25, '나무 비비기');
      lit = r.result === 'ok' || r.result === 'crit';
      if (lit) s.flags.fireByHand = 1;
      changeGauge(ctx, player(s), 'health', -3);
    }
    if (!lit) {
      // 비용(땔감 2) 중 1은 돌려받는다. 다음 시도 때 비용을 다시 낸다
      s.buildProgress[id] = 0;
      changeRes(ctx, 'wood', 1);
      report.text = pickLine(ctx, 'build.fire_fail');
      return;
    }
  }
  const started = progress === 0;
  progress += 1 + workBonus(s, id);
  s.buildProgress[id] = progress;
  if (progress >= f.work) {
    s.facilities.push(id);
    delete s.buildProgress[id];
    s.stats.built++;
    report.text = pickLine(ctx, 'build.done', { name: f.name });
    if (id === 'garden') {
      s.gardenDay = s.day;
      s.items = s.items.filter((it) => it.id !== 'seeds');
      markFound(ctx, 'seeds');
    }
    if (id === 'well') markFound(ctx, 'shovel');
    if (f.path) s.path = f.path;
    if (!s.flags.firstBuild) {
      s.flags.firstBuild = 1;
      s.chains.push({ id: 'H8', day: s.day });
    }
  } else {
    report.text = started
      ? `${pickLine(ctx, 'build.start', { name: f.name })} (${progress}/${f.work})`
      : pickLine(ctx, 'build.progress', { name: f.name, left: f.work - progress });
  }
}

function doSignal(ctx: Ctx, method: string, report: ActionReport): void {
  const s = ctx.s;
  report.title = '신호 보내기';
  s.today.push('signal');
  const power = (n: number) => {
    s.flags.signal = (s.flags.signal ?? 0) + n;
  };
  switch (method) {
    case 'smoke':
      changeRes(ctx, 'wood', -2);
      power(2);
      report.text = pickLine(ctx, 'signal.smoke');
      break;
    case 'mirror':
      power(1);
      report.text = pickLine(ctx, 'signal.mirror');
      if (ctx.rng.chance(0.05)) s.eveningQueue.unshift('I2');
      break;
    case 'bottle':
      s.flags.bottles = Math.max(0, (s.flags.bottles ?? 0) - 1);
      report.text = pickLine(ctx, 'signal.bottle');
      markFound(ctx, 'bottled_water');
      if (ctx.rng.chance(0.04)) {
        s.chains.push({ id: 'D8', day: s.day + ctx.rng.int(4, 7) });
        s.moments.push({ day: s.day, text: '띄워 보낸 편지병이 누군가에게 닿았다', good: true });
      }
      break;
    case 'flashlight':
      useItemCharge(ctx, 'flashlight');
      power(1);
      report.text = pickLine(ctx, 'signal.flashlight');
      markFound(ctx, 'flashlight');
      break;
    case 'radio':
      report.text = '무전기를 켜고 주파수를 돌렸다.';
      s.eveningQueue.unshift('D5');
      break;
    case 'phone':
      report.text = '스마트폰을 높이 들고 섬을 돌아다녔다.';
      if (ctx.rng.chance(0.35)) {
        s.eveningQueue.unshift('I1');
        report.text += ' 산등성이에서 신호가 한 칸 떴다!';
      } else report.text += ' 신호는 끝내 잡히지 않았다.';
      break;
    case 'pot':
      power(1);
      report.text = pickLine(ctx, 'signal.pot');
      markFound(ctx, 'pot');
      break;
    default:
      report.text = pickLine(ctx, 'signal.shout');
      changeGauge(ctx, player(s), 'mental', 2);
  }
}

function doRest(ctx: Ctx, report: ActionReport): void {
  const s = ctx.s;
  const p = player(s);
  report.title = '휴식';
  s.today.push('rest');
  let heal: number = BALANCE.restHeal;
  if (s.flags.hotspring) heal += 5;
  if (hasItem(s, 'sleeping_bag')) heal += 3;
  changeGauge(ctx, p, 'health', heal);
  changeGauge(ctx, p, 'mental', BALANCE.restMental);
  cureStatus(ctx, p, 'heatstroke');
  const pois = p.statuses.find((st) => st.id === 'poisoning');
  if (pois) pois.days++;
  if (hasItem(s, 'magnifier')) {
    report.text = pickLine(ctx, 'rest_magnifier');
    changeGauge(ctx, p, 'mental', 5);
    markFound(ctx, 'magnifier');
  } else report.text = pickLine(ctx, 'rest');
}

function doDig(ctx: Ctx, report: ActionReport): void {
  const s = ctx.s;
  report.title = '땅 파기';
  s.today.push('dig', 'at:beach');
  if (s.flags.oldMap && !s.chains.some((c) => c.id === 'X2') && !s.eveningQueue.includes('X2')) {
    s.eveningQueue.unshift('X2');
    report.text = '옛 지도의 X 표시를 찾아 해변을 팠다.';
    return;
  }
  const r = ctx.rng.weighted(['nothing', 'materials', 'item', 'gold'] as const, (x) => ({ nothing: 40, materials: 35, item: 20, gold: 5 })[x])!;
  if (r === 'nothing') report.text = pickLine(ctx, 'dig.nothing');
  else if (r === 'materials') {
    report.text = pickLine(ctx, 'dig.materials');
    changeRes(ctx, 'materials', 2);
  } else if (r === 'item') {
    report.text = pickLine(ctx, 'dig.item');
    gainItem(ctx, 'random');
  } else {
    report.text = '삽 끝에 동전 몇 닢이 걸렸다. 금화다!';
    changeRes(ctx, 'gold', 3);
    markFound(ctx, 'shovel');
  }
}

function doVoyage(ctx: Ctx, report: ActionReport): void {
  const s = ctx.s;
  report.title = '출항';
  const { chance } = computeChance(ctx, voyageCheck(s));
  const r = rollCheck(ctx, chance, '출항');
  for (const id of ['water_jug', 'tarp', 'volleyball', 'solar_charger', 'rope', 'sea_map']) {
    if (hasItem(s, id)) markFound(ctx, id);
  }
  s.actionsLeft = 0;
  if (r.result === 'crit' || r.result === 'ok') {
    s.pendingEnding = { id: 'raft_home' };
    report.text = '돛을 올렸다. 섬이 등 뒤로 작아진다. 바람이 우리 편이다.';
  } else if (r.result === 'fumble' || ctx.rng.chance(0.5)) {
    s.pendingEnding = { id: 'raft_lost' };
    report.text = '돛을 올렸다. 섬이 등 뒤로 작아진다. 바다는 생각보다 넓었다.';
  } else {
    s.pendingEnding = { id: 'raft_other_island' };
    report.text = '돛을 올렸다. 며칠 뒤, 수평선에 육지가 보였다.';
  }
}
