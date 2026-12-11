/**
 * 요리. 불이 있으면 챙겨 온 라면·쌀과 섬에서 얻은 것으로 따뜻한 끼니를 만든다.
 * 메뉴는 src/content/cooking.yaml. 일행이 있으면 다 같이 먹고(사람 수만큼 든다), 어떤 것은 혼자 몰래 먹을 수도 있다.
 */
import { content } from '../content';
import type { DishDef } from '../content/types';
import { canFire, fireBlock, isWetWeather } from './climate';
import { fixJosa } from './journal';
import { type Ctx, changeGauge, changeLeadership, changeRes, changeTrust, creditItem, cureStatus, evalCond, markFound, useItemCharge } from './rules';
import { type Person, type RunState, RES_INFO, companions, hasItem, player, warmthOf, wetOf } from './state';

/** 어디서든 켤 수 있는 휴대용 버너 */
const hasBurner = (s: RunState) => hasItem(s, 'burner');

/** 요리에 쓸 수 있는 냄비: 가져온 냄비, 구운 질그릇 */
export function potId(s: RunState): string | undefined {
  return hasItem(s, 'pot') ? 'pot' : hasItem(s, 'clay_pot') ? 'clay_pot' : undefined;
}

/** 지금 이 자리에서 요리할 불 */
export function cookFire(s: RunState): { kind: 'fire' | 'stove' | 'burner' } | { block: string } {
  if (s.loc === 'camp' && s.facilities.includes('stove')) return { kind: 'stove' };
  if (canFire(s)) return { kind: 'fire' };
  if (hasBurner(s) && !(s.weather === 'storm' && !['cave', 'wreck', 'lighthouse'].includes(s.loc))) return { kind: 'burner' };
  return { block: fireBlock(s) ?? '불이 없다' };
}

/** 화덕과 버너는 땔감을 먹지 않는다 */
export function cookWood(s: RunState): number {
  const f = cookFire(s);
  return 'kind' in f && f.kind === 'fire' ? 1 : 0;
}

export function dishCost(d: DishDef, heads: number): [keyof typeof RES_INFO, number][] {
  return Object.entries(d.cost).map(([k, v]) => [k as keyof typeof RES_INFO, (v ?? 0) * heads]);
}

/** 이 메뉴가 지금 막힌 까닭 */
export function dishBlock(s: RunState, d: DishDef, heads: number): string | undefined {
  const fire = cookFire(s);
  if ('block' in fire) return fire.block;
  if (d.pot && !potId(s)) return '냄비가 있어야 한다';
  if (cookWood(s) > s.res.wood) return '땔감이 없다';
  const lack = dishCost(d, heads).find(([k, n]) => s.res[k] < n);
  if (lack) return `${RES_INFO[lack[0]].name} ${lack[1]} 필요`;
  const mat = Object.entries(d.mats ?? {}).find(([k, n]) => (s.mats?.[k as never] ?? 0) < (n ?? 0));
  if (mat) return `${content.matMap[mat[0]]?.name ?? mat[0]} ${mat[1]} 필요`;
  return undefined;
}

/** 메뉴판에 올릴 요리 (재료를 하나도 안 가진 것은 빼서 짧게) */
export function menu(ctx: Ctx): DishDef[] {
  const s = ctx.s;
  return content.dishes.filter((d) => {
    if (d.use && !hasItem(s, d.use)) return false;
    if (d.need && !evalCond(ctx, d.need)) return false;
    // 주재료가 하나도 없으면 보이지 않는다 (물만 모자라면 보인다)
    const main = Object.keys(d.cost).filter((k) => k !== 'water');
    return main.every((k) => s.res[k as never] > 0) && Object.keys(d.mats ?? {}).every((k) => (s.mats?.[k as never] ?? 0) > 0 || main.length > 0);
  });
}

/** 'add'만큼 오르는 수치가 100을 넘치면 실제로 오르는 만큼과 넘치는 양을 함께 적는다 */
export function gainText(name: string, cur: number, add: number): string {
  const got = Math.max(0, Math.min(add, 100 - Math.round(cur)));
  return got < add ? `${name} +${got} (${add - got} 넘침)` : `${name} +${add}`;
}

export function dishDesc(s: RunState, d: DishDef, heads: number): string {
  const cost = [
    ...dishCost(d, heads).map(([k, n]) => `${RES_INFO[k].name} ${n}`),
    ...Object.entries(d.mats ?? {}).map(([k, n]) => `${content.matMap[k]?.name ?? k} ${n}`),
    ...(cookWood(s) ? ['땔감 1'] : []),
    ...(d.use ? [`${content.itemMap[d.use]?.name} 1`] : []),
  ].join(', ');
  // 내 몸 기준으로, 요리사 덤까지 넣어 실제로 오르는 만큼 (이미 배부르면 넘치는 양이 보인다)
  const me = player(s);
  const chef = s.job === 'chef' || companions(s).some((c) => c.template === 'cook');
  const gains = [
    d.hunger ? gainText('배부름', me.hunger, d.hunger + (chef ? 8 : 0)) : '',
    d.thirst ? gainText('수분', me.thirst, d.thirst) : '',
    d.mental ? gainText('멘탈', me.mental, d.mental + (chef ? 2 : 0)) : '',
    d.warmth ? gainText('체온', warmthOf(me), d.warmth) : '',
    d.hp ? gainText('체력', me.health, d.hp) : '',
    d.cureCold ? '감기에 좋다' : '',
    d.ease ? '피로가 풀린다' : '',
  ].filter(Boolean);
  return `${d.desc} · ${cost} → ${gains.join(', ')}`;
}

function feed(ctx: Ctx, m: Person, d: DishDef): void {
  const chef = ctx.s.job === 'chef' || companions(ctx.s).some((c) => c.template === 'cook');
  if (d.hunger) changeGauge(ctx, m, 'hunger', d.hunger + (chef ? 8 : 0));
  if (d.thirst) changeGauge(ctx, m, 'thirst', d.thirst);
  if (d.mental) changeGauge(ctx, m, 'mental', d.mental + (chef ? 2 : 0));
  if (d.hp) changeGauge(ctx, m, 'health', d.hp);
  if (d.warmth) changeGauge(ctx, m, 'warmth', d.warmth);
  if (d.cureCold && m.statuses.some((x) => x.id === 'cold') && ctx.rng.chance(d.cureCold)) cureStatus(ctx, m, 'cold');
  if (d.soothe) for (const st of m.statuses) if (st.id === 'poisoning') st.days++;
  if (m.statuses.some((x) => x.id === 'hypothermia') && warmthOf(m) >= 45) cureStatus(ctx, m, 'hypothermia');
}

/** 요리해서 먹는다. arg: 'ramen' 다 같이 / 'ramen:solo' 혼자 몰래 */
export function doCook(ctx: Ctx, arg: string, report: { title: string; text: string }): void {
  const s = ctx.s;
  const [id, how] = arg.split(':');
  const d = content.dishMap[id];
  const solo = how === 'solo';
  const eaters = solo ? [player(s)] : s.people;
  report.title = d.name;
  for (const [k, n] of dishCost(d, eaters.length)) changeRes(ctx, k, -n);
  for (const [k, n] of Object.entries(d.mats ?? {})) (s.mats ??= {})[k as never] = Math.max(0, (s.mats?.[k as never] ?? 0) - (n ?? 0)) as never;
  if (d.use) useItemCharge(ctx, d.use);
  const fire = cookFire(s);
  if ('kind' in fire) {
    if (fire.kind === 'fire') changeRes(ctx, 'wood', -1);
    else if (fire.kind === 'burner') useItemCharge(ctx, 'burner');
  }
  const pot = potId(s);
  if (d.pot && pot) {
    creditItem(ctx, pot);
    if (pot === 'clay_pot') markFound(ctx, pot);
  }
  if (d.cost.ramen) {
    s.stats.ramenEaten += 1;
    creditItem(ctx, 'ramen');
  }
  if (d.cost.rice) creditItem(ctx, 'rice');
  for (const m of eaters) feed(ctx, m, d);
  if (d.ease) s.flags.workMin = Math.max(0, (s.flags.workMin ?? 0) - d.ease);
  // 저녁에 먹은 뜨거운 음식은 밤까지 간다
  if ((d.warmth ?? 0) >= 15 && s.clock >= 16 * 60 + 30) s.flags.hotMeal = s.day;
  if (wetOf(s) > 0 && (d.warmth ?? 0) >= 15) s.flags.wet = Math.max(0, wetOf(s) - 12);
  const dishes = (s.dishes ??= []);
  const first = !dishes.includes(d.id);
  if (first) dishes.push(d.id);
  s.today.push('cook', `cook:${d.id}`);
  report.text = fixJosa(d.text[(s.flags[`ate_${d.id}`] ?? 0) % d.text.length]);
  s.flags[`ate_${d.id}`] = (s.flags[`ate_${d.id}`] ?? 0) + 1;
  if (solo) {
    report.title = `몰래 ${d.name}`;
    const caught = ctx.rng.chance(0.55);
    if (caught) {
      for (const m of companions(s)) changeTrust(m, -7);
      changeLeadership(ctx, -5);
      ctx.notes.push('냄새는 숨길 수 없었다. 돌아보니 다들 보고 있었다.');
    } else ctx.notes.push('아무도 모른다. 아마도. 국물까지 비우고 냄비를 세 번 씻었다.');
    s.flags.secretMeal = (s.flags.secretMeal ?? 0) + 1;
    s.flags.soloMeal = (s.flags.soloMeal ?? 0) + 1;
  } else if (s.people.length > 1) {
    if (d.trust) for (const m of companions(s)) changeTrust(m, d.trust);
    changeLeadership(ctx, 0.8);
  }
  if (first) {
    ctx.notes.push(`🍳 섬에서 처음 해 먹은 ${d.name.replace(/ (끓여 먹기|말기|짓기|쑤기)$/, '')} (지금까지 ${dishes.length}가지).`);
    if (dishes.length === 1) s.moments.push({ day: s.day, text: `섬에서의 첫 요리: ${d.name}`, good: true });
  }
  if (isWetWeather(s.weather) && !solo && d.warmth && d.warmth >= 25) changeGauge(ctx, player(s), 'mental', 2);
}
