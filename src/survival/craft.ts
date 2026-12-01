/**
 * 손수 만들기. 섬에서 주운 재료를 캠프 작업대에서 이리저리 맞춰 본다.
 * - 레시피는 정답을 알려 주지 않는다. 실마리(hint)와 재료 칸 수만 보이고, 플레이어가 조합을 짐작한다.
 * - 틀리면 시간이 흐르고 재료 하나를 망친다. 대신 "무엇이 될 뻔했는지"와 "모자란지/남는지"를 느낌으로 알려 준다.
 *   그리고 맞게 넣은 재료는 설계도에서 물음표가 풀린다(RunState.recipeParts). 도감(meta.recipeParts)에도 남는다.
 * - 한 번 성공한 레시피는 도감(meta.recipesFound)에 남아 다음 판부터 정확한 재료가 보인다.
 */
import { content } from '../content';
import type { IngredientId, MatId, RecipeDef, ZoneId } from '../content/types';
import { fixJosa } from './journal';
import { type Ctx, addDelta, changeRes, eul, itemName } from './rules';
import { type CraftTry, type RunState, companions, hasItem } from './state';

/** 작업대에 올릴 수 있는 재료 칸 수 */
export const CRAFT_SLOTS = 3;
/** 맞는 조합일 때 / 틀렸을 때 걸리는 시간(분) */
export const CRAFT_MINUTES = 60;
export const CRAFT_FAIL_MINUTES = 40;
/** 이미 가진 물건이 될 조합이라 손을 멈췄을 때 */
export const CRAFT_SKIP_MINUTES = 20;

export const INGREDIENT_IDS: IngredientId[] = ['wood', 'fiber', 'vine', 'stone', 'shell', 'scrap', 'herb', 'bamboo', 'clay', 'resin', 'hide'];

export function ingredientName(id: IngredientId): string {
  return id === 'wood' ? '땔감' : content.matMap[id]?.name ?? id;
}

export function ingredientEmoji(id: IngredientId): string {
  return id === 'wood' ? '🪵' : content.matMap[id]?.emoji ?? '❔';
}

/** 그림 id (공용 도트) */
export function ingredientArt(id: IngredientId): string {
  return id === 'wood' ? 'resource_wood' : `mat_${id}`;
}

export function ingredientCount(s: RunState, id: IngredientId): number {
  return id === 'wood' ? s.res.wood : s.mats?.[id] ?? 0;
}

export function gainMat(ctx: Ctx, id: MatId, n: number): void {
  if (n <= 0) return;
  const mats = (ctx.s.mats ??= {});
  mats[id] = (mats[id] ?? 0) + n;
  addDelta(ctx, `mat_${id}`, n);
}

function spend(ctx: Ctx, id: IngredientId, n = 1): void {
  if (id === 'wood') changeRes(ctx, 'wood', -n);
  else {
    const mats = (ctx.s.mats ??= {});
    const before = mats[id] ?? 0;
    mats[id] = Math.max(0, before - n);
    addDelta(ctx, `mat_${id}`, mats[id]! - before);
  }
}

// ─────────────── 줍기: 장소의 일거리를 하면 덤으로 챙긴다 ───────────────

/**
 * 일거리 id → [재료, 확률, 최대 개수].
 * 재료를 노리고 하는 일(잎 모으기·덩굴 걷기·동굴 뒤지기·잔해 뜯기)에서는 넉넉히,
 * 다른 일을 하다 덤으로 줍는 건 가끔만. 그래야 "무엇을 만들지"가 "어디로 갈지"를 정한다.
 */
const GATHER: Record<string, [MatId, number, number][]> = {
  shellfish: [['shell', 0.35, 1]],
  driftwood: [['scrap', 0.25, 1], ['shell', 0.2, 1]],
  coconut: [['fiber', 0.35, 1]],
  fronds: [['fiber', 0.75, 2], ['herb', 0.4, 1]],
  chop: [['vine', 0.3, 1], ['resin', 0.25, 1]],
  vines: [['vine', 0.9, 2]],
  fruit: [['herb', 0.5, 1]],
  spring: [['herb', 0.25, 1]],
  delve: [['stone', 0.75, 2]],
  drip: [['stone', 0.3, 1]],
  deadwood: [['stone', 0.5, 1]],
  salvage: [['scrap', 0.75, 2]],
  hold: [['scrap', 0.4, 1]],
  dive: [['shell', 0.6, 2]],
  spearfish: [['shell', 0.3, 1]],
  mudcrab: [['shell', 0.3, 1], ['clay', 0.3, 1]],
  claydig: [['shell', 0.25, 1]],
  fallwater: [['herb', 0.25, 1]],
  streamfish: [['stone', 0.4, 1]],
  culm: [['fiber', 0.2, 1]],
  shoots: [['bamboo', 0.5, 1]],
  tap: [['herb', 0.3, 1]],
  rockpool: [['scrap', 0.2, 1]],
};

/** 그 일로 잘 챙기는 재료 (선택지 설명에 붙인다) */
export function taskMatHint(taskId: string): string | undefined {
  const main = (GATHER[taskId] ?? []).filter(([, chance]) => chance >= 0.5).map(([m]) => content.matMap[m]?.name);
  return main.length ? main.join('·') : undefined;
}

/** 둘러보기 때 눈에 띄는 재료 */
const SURVEY: Partial<Record<ZoneId, MatId[]>> = {
  beach: ['shell'],
  palm: ['fiber', 'herb'],
  jungle: ['vine', 'herb'],
  cave: ['stone'],
  peak: ['stone'],
  wreck: ['scrap'],
  mangrove: ['clay', 'shell'],
  falls: ['stone', 'herb'],
  bamboo: ['bamboo', 'resin'],
  lighthouse: ['scrap', 'shell'],
};

/** 어떤 장소에서 어떤 재료가 나는지 (가방 화면·작업대 설명용) */
export const MAT_PLACES: Record<MatId, ZoneId[]> = {
  fiber: ['palm'],
  vine: ['jungle'],
  stone: ['cave', 'peak'],
  shell: ['beach'],
  scrap: ['wreck', 'beach'],
  herb: ['palm', 'jungle', 'falls'],
  bamboo: ['bamboo'],
  clay: ['mangrove'],
  resin: ['bamboo', 'jungle'],
  hide: ['jungle'],
};

export function gatherFromTask(ctx: Ctx, taskId: string): void {
  for (const [mat, chance, max] of GATHER[taskId] ?? []) {
    if (ctx.rng.chance(chance)) gainMat(ctx, mat, ctx.rng.int(1, max));
  }
}

export function gatherFromSurvey(ctx: Ctx, zone: ZoneId): void {
  const list = SURVEY[zone];
  if (list?.length && ctx.rng.chance(0.3)) gainMat(ctx, ctx.rng.pick(list), 1);
}

export function gatherFromDig(ctx: Ctx): void {
  if (ctx.rng.chance(0.4)) gainMat(ctx, ctx.rng.pick<MatId>(['shell', 'stone']), 1);
}

// ─────────────── 레시피와 실마리 ───────────────

const sortMix = (mix: readonly string[]) => [...mix].sort();
const mixKey = (mix: readonly string[]) => sortMix(mix).join('+');

/** 이번 판에 알아낸 것 + 지난 판까지 도감에 남은 것 */
export function knownRecipes(s: RunState, metaFound: readonly string[] = []): Set<string> {
  return new Set([...metaFound, ...(s.recipes ?? [])]);
}

/** 재료 하나를 귀띔해 주는 존재: 생존 백과사전, 전문가·은둔자 동료 */
export function clueSource(s: RunState): string | undefined {
  if (hasItem(s, 'encyclopedia')) return '생존 백과사전';
  const m = companions(s).find((x) => x.template === 'expert' || x.template === 'hermit');
  return m?.name;
}

export interface RecipeView {
  recipe: RecipeDef;
  known: boolean;
  /** 재료 칸. 알아낸 재료만 채워지고 나머지는 null */
  slots: (IngredientId | null)[];
  /** 바로 앞 시도에서 새로 밝혀진 재료가 있다 */
  fresh: boolean;
  /** 지금 가진 재료로 바로 만들 수 있는지 (알아낸 레시피만) */
  ready: boolean;
  owned: boolean;
}

export function recipeViews(s: RunState, metaFound: readonly string[] = []): RecipeView[] {
  const known = knownRecipes(s, metaFound);
  const clue = !!clueSource(s);
  const last = s.craftTries?.[0];
  return content.recipes.map((r) => {
    // 실마리 하나: 가장 드문 재료 대신 맨 앞 재료를 알려 준다 (늘 같은 것이라 헷갈리지 않는다)
    const left = known.has(r.id) ? [...r.mix] : mergeParts(r, s.recipeParts?.[r.id] ?? [], clue ? [r.mix[0]] : []);
    const slots = r.mix.map((g) => {
      const i = left.indexOf(g);
      if (i < 0) return null;
      left.splice(i, 1);
      return g;
    });
    // 물음표가 다 풀렸으면 만들어 본 적이 없어도 아는 것이다
    const isKnown = slots.every((g) => g !== null);
    return { recipe: r, known: isKnown, slots, fresh: !!last?.found?.[r.id]?.length, ready: isKnown && canAfford(s, r.mix), owned: ownsForGood(s, r) };
  });
}

/** 두 묶음에서 알아낸 재료를 합친다. 같은 재료가 여럿이면 더 많이 알아낸 쪽을 따른다 (mix 순서) */
export function mergeParts(r: RecipeDef, a: readonly string[], b: readonly string[]): IngredientId[] {
  const seen: Record<string, number> = {};
  const n = (list: readonly string[], g: string) => list.filter((x) => x === g).length;
  return r.mix.filter((g) => {
    seen[g] = (seen[g] ?? 0) + 1;
    return seen[g] <= Math.max(n(a, g), n(b, g));
  });
}

/** 새 판을 시작할 때 들고 가는 지식: 도감에 남은 레시피와, 틀리면서 하나씩 알아낸 재료 */
export function startParts(found: readonly string[], parts: Record<string, IngredientId[]> = {}): Record<string, IngredientId[]> {
  const out: Record<string, IngredientId[]> = {};
  for (const r of content.recipes) {
    const got = found.includes(r.id) ? [...r.mix] : mergeParts(r, parts[r.id] ?? [], []);
    if (got.length) out[r.id] = got;
  }
  return out;
}

/**
 * 틀렸지만 맞게 넣은 재료를 설계도에 적는다. 새로 알아낸 것만 돌려준다.
 * 두 개 이상 맞은 설계도는 언제나, 만들려던 것(goal. 안 골랐으면 가장 닮은 것)은 하나만 맞아도 밝혀진다.
 */
function learnParts(s: RunState, mix: readonly string[], aim?: string): Record<string, IngredientId[]> {
  const found: Record<string, IngredientId[]> = {};
  for (const r of content.recipes) {
    if (s.recipes?.includes(r.id)) continue;
    const hit = overlap(mix, r.mix);
    if (hit < 2 && !(hit === 1 && r.id === aim)) continue;
    const before = s.recipeParts?.[r.id] ?? [];
    const after = mergeParts(r, before, mix);
    if (after.length <= before.length) continue;
    const old = [...before];
    found[r.id] = after.filter((g) => {
      const i = old.indexOf(g);
      if (i >= 0) old.splice(i, 1);
      return i < 0;
    });
    (s.recipeParts ??= {})[r.id] = after;
  }
  return found;
}

/** "약초 2개, 야자 섬유" */
function listParts(parts: readonly IngredientId[]): string {
  return [...new Set(parts)]
    .map((g) => {
      const n = parts.filter((x) => x === g).length;
      return ingredientName(g) + (n > 1 ? ` ${n}개` : '');
    })
    .join(', ');
}

/** 사용 횟수가 없는 물건을 이미 가졌으면 또 만들 필요가 없다 */
function ownsForGood(s: RunState, r: RecipeDef): boolean {
  return !content.itemMap[r.item]?.charges && s.items.some((it) => it.id === r.item);
}

export function canAfford(s: RunState, mix: readonly string[]): boolean {
  const need: Record<string, number> = {};
  for (const g of mix) need[g] = (need[g] ?? 0) + 1;
  return Object.entries(need).every(([g, n]) => ingredientCount(s, g as IngredientId) >= n);
}

export function craftBlock(s: RunState, mix: readonly string[]): string | undefined {
  if (mix.length < 2) return '재료를 두 개 이상 올려야 한다';
  if (mix.length > CRAFT_SLOTS) return `재료는 ${CRAFT_SLOTS}개까지`;
  if (mix.some((g) => !INGREDIENT_IDS.includes(g as IngredientId))) return '모르는 재료다';
  if (!canAfford(s, mix)) return '재료가 모자라다';
  return undefined;
}

function overlap(a: readonly string[], b: readonly string[]): number {
  const left = [...b];
  let n = 0;
  for (const g of a) {
    const i = left.indexOf(g);
    if (i >= 0) {
      n++;
      left.splice(i, 1);
    }
  }
  return n;
}

/** 틀린 조합을 만들려던 것(안 골랐으면 가장 닮은 레시피)과 비교해 느낌을 말해 준다 */
export function craftFeeling(mix: readonly string[], goal?: string): { result: 'near' | 'far'; note: string; recipe?: RecipeDef } {
  const aim = goal ? content.recipeMap[goal] : undefined;
  let best: { r: RecipeDef; hit: number; miss: number; extra: number } | undefined;
  for (const r of aim ? [aim] : content.recipes) {
    const hit = overlap(mix, r.mix);
    const miss = r.mix.length - hit;
    const extra = mix.length - hit;
    if (!best || hit > best.hit || (hit === best.hit && miss + extra < best.miss + best.extra)) best = { r, hit, miss, extra };
  }
  if (aim && best?.hit === 0) return { result: 'far', note: `${content.itemMap[aim.item]?.name ?? aim.item}에 들어갈 재료는 하나도 없는 것 같다.` };
  if (!best || best.hit === 0) return { result: 'far', note: '아무 모양도 나오지 않았다. 전혀 엉뚱한 조합인 것 같다.' };
  const name = content.itemMap[best.r.item]?.name ?? best.r.item;
  const { miss, extra, r } = best;
  if (miss === 0 && extra > 0) return { result: 'near', recipe: r, note: `${name} 비슷한 게 나오다가, 쓸데없는 게 섞여 망가졌다. 뭔가 하나를 빼야 한다.` };
  if (miss === 1 && extra === 0) return { result: 'near', recipe: r, note: `${eul(name)} 만들 수 있을 것 같은데, 뭔가 하나가 모자라다.` };
  if (miss === 1 && extra === 1) return { result: 'near', recipe: r, note: `${name}에 거의 다 왔다. 하나만 다른 걸로 바꾸면 될 것 같다.` };
  return { result: 'far', recipe: r, note: fixJosa(`어딘가 ${name}${best.hit >= 2 ? '에 가까워졌지만' : '을(를) 닮은 구석이 있지만'} 아직 멀었다.`) };
}

export function findRecipe(mix: readonly string[]): RecipeDef | undefined {
  const key = mixKey(mix);
  return content.recipes.find((r) => mixKey(r.mix) === key);
}

function giveCrafted(ctx: Ctx, r: RecipeDef): void {
  const s = ctx.s;
  const def = content.itemMap[r.item];
  const charges = def.charges ? r.charges ?? def.charges[0] : undefined;
  const existing = s.items.find((it) => it.id === r.item);
  if (existing && charges !== undefined) {
    existing.charges = (existing.charges ?? 0) + charges;
    return;
  }
  s.items.push({ uid: s.nextUid++, id: r.item, fromBag: false, crafted: true, charges });
}

function remember(s: RunState, t: CraftTry): void {
  s.craftTries = [t, ...(s.craftTries ?? [])].slice(0, 6);
}

/** 작업대에서 한 번 만들어 본다. 걸린 시간(분)을 돌려준다 */
export function doCraft(ctx: Ctx, mix: string[], report: { title: string; text: string }, goalId?: string): number {
  const goal = goalId && Object.hasOwn(content.recipeMap, goalId) ? goalId : undefined;
  const s = ctx.s;
  const day = s.day;
  report.title = '손수 만들기';
  const r = findRecipe(mix);
  if (r) {
    const name = itemName(r.item);
    const learned = !(s.recipes ?? []).includes(r.id);
    if (learned) (s.recipes ??= []).push(r.id);
    if (ownsForGood(s, r)) {
      report.text = `재료를 맞춰 보니 ${eul(name)} 또 만들 수 있겠다. 이미 하나 있으니 재료는 아껴 두자.`;
      if (learned) ctx.notes.push('📒 만드는 법을 알아냈다.');
      remember(s, { day, mix: sortMix(mix), result: 'made', note: `${name} (이미 있음)` });
      return CRAFT_SKIP_MINUTES;
    }
    for (const g of mix) spend(ctx, g as IngredientId);
    giveCrafted(ctx, r);
    report.text = learned ? `됐다! 손으로 ${eul(name)} 만들어 냈다. 섬이 조금 덜 무섭다.` : `익숙한 손놀림으로 ${eul(name)} 하나 더 만들었다.`;
    if (learned) ctx.notes.push('📒 만드는 법을 알아냈다. 다음부터는 재료가 보인다.');
    if (r.quality) ctx.notes.push(r.quality);
    if (learned) s.moments.push({ day, text: `처음으로 ${eul(name)} 손수 만들었다`, good: true });
    remember(s, { day, mix: sortMix(mix), result: 'made', note: name });
    s.today.push('craft');
    return CRAFT_MINUTES;
  }
  const feel = craftFeeling(mix, goal);
  const ruined = ctx.rng.pick(mix) as IngredientId;
  spend(ctx, ruined);
  report.text = feel.note;
  ctx.notes.push(`이것저것 맞춰 보다 ${eul(ingredientName(ruined))} 하나 망쳤다.`);
  const found = learnParts(s, mix, goal ?? feel.recipe?.id);
  for (const r of content.recipes) {
    if (!found[r.id]) continue;
    const name = content.itemMap[r.item]?.name ?? r.item;
    const all = s.recipeParts![r.id].length === r.mix.length;
    ctx.notes.push(`💡 ${name}의 재료를 알아냈다: ${listParts(found[r.id])}.${all ? ' 이제 만드는 법을 다 알 것 같다.' : ''}`);
  }
  remember(s, { day, mix: sortMix(mix), result: feel.result, note: feel.note, goal, found });
  s.today.push('craft');
  return CRAFT_FAIL_MINUTES;
}

/** 밤사이 손수 만든 도구가 닳아 망가진다. 망가진 물건 id 목록을 돌려준다 */
export function wearCraftedTools(ctx: Ctx): string[] {
  const s = ctx.s;
  const broken: string[] = [];
  for (const it of [...s.items]) {
    if (!it.crafted || it.charges !== undefined) continue;
    const r = content.recipes.find((x) => x.item === it.id);
    if (!r?.wear || !ctx.rng.chance(r.wear)) continue;
    s.items = s.items.filter((x) => x.uid !== it.uid);
    broken.push(it.id);
  }
  return broken;
}
