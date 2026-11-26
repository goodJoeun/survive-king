import { lines } from '../content';
import type { Ctx } from './rules';
import type { JournalLine, RunState } from './state';

/** '야자숲을(를)' → '야자숲을', '바다(이)가' 같은 병기 조사를 앞 글자 받침에 맞춰 고친다 */
export function fixJosa(text: string): string {
  const pairs: Record<string, [string, string]> = {
    '을(를)': ['을', '를'],
    '이(가)': ['이', '가'],
    '은(는)': ['은', '는'],
    '와(과)': ['과', '와'],
    '과(와)': ['과', '와'],
  };
  return text.replace(/([가-힣A-Za-z0-9)\]」』])(을\(를\)|이\(가\)|은\(는\)|와\(과\)|과\(와\))/g, (_m, ch: string, j: string) => {
    const code = ch.charCodeAt(0);
    let batchim = false;
    if (code >= 0xac00 && code <= 0xd7a3) batchim = (code - 0xac00) % 28 !== 0;
    else if (/[0-9]/.test(ch)) batchim = '013678'.includes(ch);
    const [withB, without] = pairs[j];
    return ch + (batchim ? withB : without);
  });
}

export function addLine(s: RunState, text: string, kind?: JournalLine['kind']): void {
  if (!text) return;
  s.page.lines.push({ text: fixJosa(text), kind });
}

/** lines.yaml 의 문장 하나를 무작위로 골라 자리표시자를 채운다 */
export function pickLine(ctx: Ctx, key: string, vars: Record<string, string | number> = {}): string {
  const pool = lines(key);
  if (pool.length === 0) return '';
  let t = ctx.rng.pick(pool);
  const all: Record<string, string | number> = { pet: ctx.s.pet?.name ?? '녀석', ...vars };
  for (const [k, v] of Object.entries(all)) t = t.split(`{${k}}`).join(String(v));
  return fixJosa(t);
}
