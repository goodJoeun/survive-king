import { load } from 'js-yaml';
import itemsRaw from './items.yaml?raw';
import facilitiesRaw from './facilities.yaml?raw';
import endingsRaw from './endings.yaml?raw';
import setupRaw from './setup.yaml?raw';
import linesRaw from './lines.yaml?raw';
import craftingRaw from './crafting.yaml?raw';
import arcsRaw from './arcs.yaml?raw';
import cookingRaw from './cooking.yaml?raw';
import type {
  ArcDef,
  Cond,
  DishDef,
  Effect,
  EndingDef,
  EventDef,
  FacilityDef,
  ItemDef,
  JobDef,
  MatDef,
  RecipeDef,
  Outcome,
  RuleDef,
  StoryDef,
} from './types';
import { ARC_IDS, HURT_KINDS, MAT_IDS, PROP_IDS, RES_IDS, SCENE_IDS, SEASONS, SPY_STATES, STATUS_IDS, TRAITS, WEATHERS, ZONE_IDS } from './types';

const eventFiles = import.meta.glob('./events/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export type Lines = Record<string, unknown>;

export interface Content {
  items: ItemDef[];
  itemMap: Record<string, ItemDef>;
  facilities: FacilityDef[];
  facilityMap: Record<string, FacilityDef>;
  endings: EndingDef[];
  endingMap: Record<string, EndingDef>;
  events: EventDef[];
  eventMap: Record<string, EventDef>;
  jobs: JobDef[];
  story: StoryDef;
  rules: RuleDef[];
  ruleMap: Record<string, RuleDef>;
  lines: Lines;
  mats: MatDef[];
  matMap: Record<string, MatDef>;
  recipes: RecipeDef[];
  recipeMap: Record<string, RecipeDef>;
  arcs: ArcDef[];
  arcMap: Record<string, ArcDef>;
  dishes: DishDef[];
  dishMap: Record<string, DishDef>;
}

function byId<T extends { id: string }>(list: T[]): Record<string, T> {
  const map: Record<string, T> = {};
  for (const x of list) map[x.id] = x;
  return map;
}

function parseYaml<T>(raw: string, file: string): T {
  try {
    return load(raw) as T;
  } catch (e) {
    throw new Error(`[content] ${file} YAML 파싱 실패: ${(e as Error).message}`);
  }
}

function buildContent(): Content {
  const items = parseYaml<ItemDef[]>(itemsRaw, 'items.yaml');
  const facilities = parseYaml<FacilityDef[]>(facilitiesRaw, 'facilities.yaml');
  const endings = parseYaml<EndingDef[]>(endingsRaw, 'endings.yaml');
  const setup = parseYaml<{ story: StoryDef; jobs: JobDef[]; rules: RuleDef[] }>(
    setupRaw,
    'setup.yaml',
  );
  const lines = parseYaml<Lines>(linesRaw, 'lines.yaml');
  const crafting = parseYaml<{ mats: MatDef[]; recipes: RecipeDef[] }>(craftingRaw, 'crafting.yaml');
  const arcs = parseYaml<ArcDef[]>(arcsRaw, 'arcs.yaml');
  const dishes = parseYaml<DishDef[]>(cookingRaw, 'cooking.yaml');
  const events: EventDef[] = [];
  for (const [file, raw] of Object.entries(eventFiles).sort(([a], [b]) => a.localeCompare(b))) {
    const list = parseYaml<EventDef[]>(raw, file);
    if (Array.isArray(list)) events.push(...list);
  }
  return {
    items,
    itemMap: byId(items),
    facilities,
    facilityMap: byId(facilities),
    endings,
    endingMap: byId(endings),
    events,
    eventMap: byId(events),
    jobs: setup.jobs,
    story: setup.story,
    rules: setup.rules,
    ruleMap: byId(setup.rules),
    lines,
    mats: crafting.mats,
    matMap: byId(crafting.mats),
    recipes: crafting.recipes,
    recipeMap: byId(crafting.recipes),
    arcs,
    arcMap: byId(arcs),
    dishes,
    dishMap: byId(dishes),
  };
}

export const content: Content = buildContent();

// ─────────────────────────────────────────────────────────────
// 검증: 사건이 참조하는 물건·사건·엔딩·시설 id가 실제로 있는지 확인한다.
// 테스트(tests/content.test.ts)와 개발 서버 시작 시 실행된다.
// ─────────────────────────────────────────────────────────────

const EFFECT_KEYS = new Set([
  'res', 'hp', 'mental', 'hunger', 'thirst', 'allHp', 'allMental', 'compMental', 'trust',
  'status', 'cure', 'gain', 'lose', 'use', 'chain', 'delay', 'flag', 'value', 'inc', 'by',
  'unflag', 'timer', 'days', 'join', 'count', 'leave', 'reveal', 'rule', 'discoverZone',
  'facility', 'breakFacility', 'pet', 'curse', 'blessing', 'skipActions', 'actions',
  'weatherNext', 'ending', 'found', 'moment', 'if', 'fx', 'else', 'spring', 'exile', 'steal', 'recover', 'mat',
  'leadership', 'actorTrust', 'leader', 'arc', 'arcDelay', 'endArc', 'prepare', 'sabotage', 'suspect', 'spy',
  'expel', 'flee', 'rescueLeft', 'loseLeft', 'voyage', 'hull', 'dist', 'revive', 'die', 'how',
  'warm', 'allWarm', 'wet', 'bedAt', 'path', 'undo', 'seaReturn', 'beacon', 'shipKind', 'bite',
]);
const PRIMARY_EFFECT_KEYS = [...EFFECT_KEYS].filter(
  (k) => !['delay', 'value', 'by', 'days', 'count', 'fx', 'else', 'how'].includes(k),
);
const COND_KEYS = new Set([
  'dayMin', 'dayMax', 'weather', 'has', 'hasAny', 'lacks', 'facility', 'facilityAny', 'noFacility',
  'zone', 'noZone', 'today', 'people', 'peopleMax', 'pet', 'noPet', 'status', 'noStatus',
  'mentalMax', 'mentalMin', 'hpMax', 'hpMin', 'res', 'resMax', 'flag', 'noFlag', 'flagMin',
  'timer', 'noTimer', 'rule', 'noRule', 'rulesMin', 'rulesMax', 'trait', 'actorTrait', 'drifted',
  'stage', 'path', 'job', 'chance', 'any', 'not', 'add',
  'arc', 'noArc', 'arcLeft', 'prep', 'prepMin', 'leadershipMin', 'leadershipMax', 'trustMin', 'actorTrustMin',
  'leader', 'spy', 'actorSpy', 'voyage', 'hullMax',
  'warmMax', 'warmMin', 'wetMin', 'bed', 'nightMax', 'fire', 'season', 'dish', 'dishesMin', 'mat',
  'night', 'lowTide',
]);
const SPECIAL_GAIN = new Set(['random', 'lost', 'wreck']);
const SPECIAL_ENDINGS = new Set(['rescue']);
const JOIN_TEMPLATES = new Set(['generic', 'crew', 'cook', 'expert', 'hermit']);
const PET_FX = new Set(['lose', 'return', 'hurt', 'heal', 'die']);

export function validateContent(c: Content = content): string[] {
  const errors: string[] = [];
  const err = (where: string, msg: string) => errors.push(`${where}: ${msg}`);
  const itemOk = (id: unknown) => typeof id === 'string' && !!c.itemMap[id];
  const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined ? [] : [v]);

  const seen = new Set<string>();
  for (const it of c.items) {
    if (seen.has(it.id)) err(`item ${it.id}`, '중복 id');
    seen.add(it.id);
    for (const k of ['name', 'emoji', 'tag', 'use', 'hidden', 'luck'] as const) {
      if (!it[k]) err(`item ${it.id}`, `${k} 누락`);
    }
  }

  const prepOk = (key: unknown) => {
    const [a, b] = String(key).split('.');
    return !!c.arcMap[a]?.prep.some((x) => x.id === b);
  };

  const checkCond = (where: string, cond: Cond | undefined) => {
    if (!cond) return;
    for (const key of Object.keys(cond)) {
      if (!COND_KEYS.has(key)) err(where, `알 수 없는 조건 키 '${key}'`);
    }
    for (const id of [...arr(cond.has), ...arr(cond.hasAny), ...arr(cond.lacks)]) {
      if (!itemOk(id)) err(where, `없는 물건 '${String(id)}'`);
    }
    for (const f of [...arr(cond.facility), ...arr(cond.facilityAny), ...arr(cond.noFacility)]) {
      if (!c.facilityMap[f as string]) err(where, `없는 시설 '${String(f)}'`);
    }
    for (const z of [...arr(cond.zone), ...arr(cond.noZone)]) {
      if (!ZONE_IDS.includes(z as never)) err(where, `없는 구역 '${String(z)}'`);
    }
    for (const w of arr(cond.weather)) {
      if (!WEATHERS.includes(w as never)) err(where, `없는 날씨 '${String(w)}'`);
    }
    for (const s of [...arr(cond.status), ...arr(cond.noStatus)]) {
      if (!STATUS_IDS.includes(s as never)) err(where, `없는 상태 '${String(s)}'`);
    }
    for (const t of [...arr(cond.trait), ...arr(cond.actorTrait)]) {
      if (!TRAITS.includes(t as never)) err(where, `없는 성향 '${String(t)}'`);
    }
    for (const r of [...arr(cond.rule), ...arr(cond.noRule)]) {
      if (!c.ruleMap[r as string]) err(where, `없는 규칙 '${String(r)}'`);
    }
    for (const rk of [...Object.keys(cond.res ?? {}), ...Object.keys(cond.resMax ?? {})]) {
      if (!RES_IDS.includes(rk as never)) err(where, `없는 자원 '${rk}'`);
    }
    for (const a of [...arr(cond.arc), ...arr(cond.noArc), ...Object.keys(cond.arcLeft ?? {}), ...Object.keys(cond.prepMin ?? {})]) {
      if (!c.arcMap[a as string]) err(where, `없는 국면 '${String(a)}'`);
    }
    for (const k of arr(cond.prep)) if (!prepOk(k)) err(where, `없는 준비 '${String(k)}'`);
    for (const st of arr(cond.spy)) if (st !== 'none' && !SPY_STATES.includes(st as never)) err(where, `없는 끄나풀 상태 '${String(st)}'`);
    for (const sn of arr(cond.season)) if (!SEASONS.includes(sn as never)) err(where, `없는 계절 '${String(sn)}'`);
    for (const b of arr(cond.bed)) if (b !== 'camp' && !ZONE_IDS.includes(b as never)) err(where, `없는 잠자리 '${String(b)}'`);
    for (const d of arr(cond.dish)) if (!c.dishMap[d as string]) err(where, `없는 요리 '${String(d)}'`);
    for (const m of Object.keys(cond.mat ?? {})) if (!c.matMap[m]) err(where, `없는 재료 '${m}'`);
    for (const sub of cond.any ?? []) checkCond(where, sub);
    if (cond.not) checkCond(where, cond.not);
  };

  const checkEffects = (where: string, fx: Effect[] | undefined) => {
    for (const e of fx ?? []) {
      if (!e || typeof e !== 'object') {
        err(where, `효과 형식 오류 ${JSON.stringify(e)}`);
        continue;
      }
      for (const key of Object.keys(e)) {
        if (!EFFECT_KEYS.has(key)) err(where, `알 수 없는 효과 키 '${key}'`);
      }
      const primary = PRIMARY_EFFECT_KEYS.filter((k) => k in e);
      if (primary.length !== 1) err(where, `효과 하나에 주 키가 하나여야 함: ${JSON.stringify(e)}`);
      if ('res' in e) {
        for (const rk of Object.keys(e.res as object)) {
          if (!RES_IDS.includes(rk as never)) err(where, `없는 자원 '${rk}'`);
        }
      }
      if ('gain' in e && !SPECIAL_GAIN.has(e.gain as string) && !itemOk(e.gain)) err(where, `gain: 없는 물건 '${String(e.gain)}'`);
      if ('lose' in e && e.lose !== 'random' && e.lose !== 'stolen' && !itemOk(e.lose)) err(where, `lose: 없는 물건 '${String(e.lose)}'`);
      if ('mat' in e && !c.matMap[e.mat as string]) err(where, `mat: 없는 재료 '${String(e.mat)}'`);
      if ('bite' in e && e.bite !== 'snake') err(where, `bite: 'snake'만 쓸 수 있다 (${String(e.bite)})`);
      if ('use' in e && !itemOk(e.use)) err(where, `use: 없는 물건 '${String(e.use)}'`);
      if ('found' in e && !itemOk(e.found)) err(where, `found: 없는 물건 '${String(e.found)}'`);
      if ('chain' in e && !c.eventMap[e.chain as string]) err(where, `chain: 없는 사건 '${String(e.chain)}'`);
      if ('ending' in e && !SPECIAL_ENDINGS.has(e.ending as string) && !c.endingMap[e.ending as string]) {
        err(where, `ending: 없는 엔딩 '${String(e.ending)}'`);
      }
      if ('facility' in e && !c.facilityMap[e.facility as string]) err(where, `facility: 없는 시설 '${String(e.facility)}'`);
      if ('breakFacility' in e && e.breakFacility !== 'random' && !c.facilityMap[e.breakFacility as string]) {
        err(where, `breakFacility: 없는 시설 '${String(e.breakFacility)}'`);
      }
      if ('rule' in e && !c.ruleMap[e.rule as string]) err(where, `rule: 없는 규칙 '${String(e.rule)}'`);
      if ('status' in e && !STATUS_IDS.includes(e.status as never)) err(where, `status: 없는 상태 '${String(e.status)}'`);
      if ('cure' in e && !STATUS_IDS.includes(e.cure as never)) err(where, `cure: 없는 상태 '${String(e.cure)}'`);
      if ('join' in e && !JOIN_TEMPLATES.has(e.join as string)) err(where, `join: 없는 템플릿 '${String(e.join)}'`);
      if ('pet' in e && !PET_FX.has(e.pet as string)) err(where, `pet: 알 수 없는 값 '${String(e.pet)}'`);
      if ('weatherNext' in e && !WEATHERS.includes(e.weatherNext as never)) err(where, `weatherNext: 없는 날씨`);
      if ('discoverZone' in e && e.discoverZone !== 'all' && !ZONE_IDS.includes(e.discoverZone as never)) {
        err(where, `discoverZone: 없는 구역 '${String(e.discoverZone)}'`);
      }
      for (const k of ['arc', 'arcDelay', 'endArc'] as const) if (k in e && !c.arcMap[e[k] as string]) err(where, `${k}: 없는 국면 '${String(e[k])}'`);
      if ('undo' in e && !prepOk(e.undo)) err(where, `undo: 없는 준비 '${String(e.undo)}'`);
      if ('path' in e && !['escape', 'settle', 'none'].includes(e.path as string)) err(where, `path: 알 수 없는 값 '${String(e.path)}'`);
      if ('prepare' in e && !prepOk(e.prepare)) err(where, `prepare: 없는 준비 '${String(e.prepare)}'`);
      if ('spy' in e && e.spy !== 'flee' && !SPY_STATES.includes(e.spy as never)) err(where, `spy: 알 수 없는 값 '${String(e.spy)}'`);
      if ('flee' in e && !['alone', 'trusted', 'all'].includes(e.flee as string)) err(where, `flee: 알 수 없는 값 '${String(e.flee)}'`);
      if ('leader' in e && !['me', 'other', 'vote', 'lottery'].includes(e.leader as string)) err(where, `leader: 알 수 없는 값 '${String(e.leader)}'`);
      if ('if' in e) {
        checkCond(where, e.if as Cond);
        checkEffects(where, e.fx as Effect[]);
        checkEffects(where, e.else as Effect[]);
      }
    }
  };

  const checkOutcome = (where: string, o: Outcome | undefined) => {
    if (!o) return;
    checkEffects(where, o.fx);
    for (const p of o.pick ?? []) checkOutcome(`${where}.pick`, p);
    for (const cs of o.cases ?? []) {
      checkCond(`${where}.cases`, cs.when);
      checkOutcome(`${where}.cases`, cs);
    }
    if (!o.text && !o.pick && !o.cases && !(o.fx && o.fx.length)) err(where, '결과에 text/fx가 없음');
  };

  const ids = new Set<string>();
  for (const ev of c.events) {
    const w = `event ${ev.id}`;
    if (ids.has(ev.id)) err(w, '중복 id');
    ids.add(ev.id);
    if (!ev.title || !ev.text || !ev.cat) err(w, 'title/text/cat 누락');
    if (!ev.choices || ev.choices.length === 0) err(w, '선택지 없음');
    checkCond(`${w}.when`, ev.when);
    checkEffects(`${w}.fx`, ev.fx);
    if (ev.actor && !/^(any|spy|innocent|prefer:(diligent|lazy|thief|liar)|diligent|lazy|thief|liar)$/.test(ev.actor)) {
      err(w, `actor 형식 오류 '${ev.actor}'`);
    }
    if (ev.scene && !SCENE_IDS.includes(ev.scene)) err(w, `scene: 없는 무대 '${String(ev.scene)}'`);
    if (ev.prop && !PROP_IDS.includes(ev.prop)) err(w, `prop: 없는 소품 '${String(ev.prop)}'`);
    if (ev.harm && !HURT_KINDS.includes(ev.harm)) err(w, `harm: 없는 원인 '${String(ev.harm)}'`);
    if ((ev.cat === 'U') !== !!ev.omen) err(w, ev.omen ? 'omen(조짐)은 위기(U) 사건에만 쓴다' : '위기(U) 사건에는 omen(조짐)이 필요');
    ev.choices?.forEach((ch, i) => {
      const cw = `${w}.choice[${i}] '${ch.label}'`;
      if (!ch.label) err(cw, 'label 누락');
      checkCond(`${cw}.need`, ch.need);
      if (ch.use && !itemOk(ch.use)) err(cw, `use: 없는 물건 '${ch.use}'`);
      for (const rk of Object.keys(ch.cost ?? {})) {
        if (!RES_IDS.includes(rk as never)) err(cw, `cost: 없는 자원 '${rk}'`);
      }
      if (ch.check) {
        if (typeof ch.check.base !== 'number') err(cw, 'check.base 누락');
        for (const m of ch.check.mods ?? []) {
          checkCond(`${cw}.mod`, m);
          if (typeof m.add !== 'number') err(cw, 'mod.add 누락');
        }
        if (!ch.ok || !ch.fail) err(cw, 'check가 있으면 ok/fail 필요');
        checkOutcome(`${cw}.ok`, ch.ok);
        checkOutcome(`${cw}.fail`, ch.fail);
        checkOutcome(`${cw}.crit`, ch.crit);
        checkOutcome(`${cw}.fumble`, ch.fumble);
      } else {
        if (!ch.out) err(cw, 'check가 없으면 out 필요');
        checkOutcome(`${cw}.out`, ch.out);
      }
    });
  }

  for (const f of c.facilities) {
    checkCond(`facility ${f.id}`, f.requires);
    for (const m of Object.keys(f.mats ?? {})) if (!c.matMap[m]) err(`facility ${f.id}`, `없는 재료 '${m}'`);
  }

  // 요리
  const dishIds = new Set<string>();
  for (const d of c.dishes) {
    const w = `dish ${d.id}`;
    if (dishIds.has(d.id)) err(w, '중복 id');
    dishIds.add(d.id);
    for (const k of ['name', 'emoji', 'desc'] as const) if (!d[k]) err(w, `${k} 누락`);
    if (!(d.minutes > 0)) err(w, 'minutes 누락');
    if (!d.text?.length) err(w, 'text 누락');
    for (const rk of Object.keys(d.cost ?? {})) if (!RES_IDS.includes(rk as never)) err(w, `cost: 없는 자원 '${rk}'`);
    for (const m of Object.keys(d.mats ?? {})) if (!c.matMap[m]) err(w, `없는 재료 '${m}'`);
    if (d.use && !itemOk(d.use)) err(w, `use: 없는 물건 '${d.use}'`);
    checkCond(w, d.need);
  }

  // 국면: 결말 사건이 있고, 준비마다 문장·장소·시간이 있다
  for (const a of c.arcs) {
    const w = `arc ${a.id}`;
    if (!ARC_IDS.includes(a.id)) err(w, '타입에 없는 국면 id');
    for (const k of ['name', 'emoji', 'desc', 'epilogue', 'tone'] as const) if (!a[k]) err(w, `${k} 누락`);
    if (a.final && !c.eventMap[a.final]) err(w, `final: 없는 사건 '${a.final}'`);
    const ids = new Set<string>();
    for (const pr of a.prep ?? []) {
      const pw = `${w}.prep ${pr.id}`;
      if (ids.has(pr.id)) err(pw, '중복 id');
      ids.add(pr.id);
      for (const k of ['label', 'emoji', 'place', 'desc', 'text'] as const) if (!pr[k]) err(pw, `${k} 누락`);
      if (!(pr.minutes > 0)) err(pw, 'minutes 누락');
      if (pr.place !== 'camp' && !ZONE_IDS.includes(pr.place)) err(pw, `없는 장소 '${pr.place}'`);
      for (const rk of Object.keys(pr.cost ?? {})) if (!RES_IDS.includes(rk as never)) err(pw, `cost: 없는 자원 '${rk}'`);
      for (const m of Object.keys(pr.mats ?? {})) if (!c.matMap[m]) err(pw, `없는 재료 '${m}'`);
      checkCond(pw, pr.need);
      checkEffects(pw, pr.fx);
    }
  }
  for (const id of ARC_IDS) if (!c.arcMap[id]) err(`arc ${id}`, 'arcs.yaml 에 정의 없음');

  // 손수 만들기: 재료·결과 물건이 있고, 두 레시피가 같은 재료 묶음을 쓰지 않는다
  for (const m of c.mats) {
    if (!MAT_IDS.includes(m.id)) err(`mat ${m.id}`, '타입에 없는 재료 id');
    for (const k of ['name', 'emoji', 'desc'] as const) if (!m[k]) err(`mat ${m.id}`, `${k} 누락`);
  }
  for (const id of MAT_IDS) if (!c.matMap[id]) err(`mat ${id}`, 'crafting.yaml 에 정의 없음');
  const mixes = new Map<string, string>();
  for (const r of c.recipes) {
    const w = `recipe ${r.id}`;
    if (!itemOk(r.item)) err(w, `없는 물건 '${r.item}'`);
    if (!r.hint) err(w, 'hint 누락');
    if (!Array.isArray(r.mix) || r.mix.length < 2 || r.mix.length > 3) err(w, 'mix 는 재료 2~3개');
    for (const g of r.mix ?? []) if (g !== 'wood' && !c.matMap[g]) err(w, `없는 재료 '${g}'`);
    const key = [...(r.mix ?? [])].sort().join('+');
    if (mixes.has(key)) err(w, `${mixes.get(key)} 와 재료 묶음이 같음`);
    mixes.set(key, r.id);
    if (r.charges !== undefined && !c.itemMap[r.item]?.charges) err(w, 'charges 는 사용 횟수가 있는 물건에만');
    if (r.wear !== undefined && !(r.wear > 0 && r.wear < 1)) err(w, 'wear 는 0~1 사이 확률');
  }
  return errors;
}

/** 기획안 기준 분류별 장수 (A 날씨 10, B 탐험 14, …) */
export const MVP_EVENT_COUNTS: Record<string, number> = {
  A: 10, B: 14, C: 8, D: 8, E: 8, F: 10, G: 6, H: 8, I: 8,
};

export function lines(key: string): string[] {
  const parts = key.split('.');
  let node: unknown = content.lines;
  for (const p of parts) {
    if (node && typeof node === 'object') node = (node as Record<string, unknown>)[p];
    else return [];
  }
  if (Array.isArray(node)) return node as string[];
  if (typeof node === 'string') return [node];
  return [];
}
