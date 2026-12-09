import { useRef, useState } from 'react';
import ItemIcon from './ItemIcon';
import { content } from '../../content';
import type { IngredientId } from '../../content/types';
import {
  CRAFT_FAIL_MINUTES,
  CRAFT_MINUTES,
  CRAFT_SLOTS,
  INGREDIENT_IDS,
  type RecipeView,
  MAT_PLACES,
  clueSource,
  craftBlock,
  ingredientArt,
  ingredientCount,
  ingredientName,
  recipeViews,
} from '../../survival/craft';
import type { RunState } from '../../survival/state';
import { ZONE_NAMES } from '../../survival/state';
import { fmtDuration } from '../../survival/world';

function Ingredient({ id, size = 22 }: { id: IngredientId; size?: number }) {
  return <ItemIcon id={ingredientArt(id)} size={size} label={ingredientName(id)} />;
}

/** 설계도의 재료 칸. 아직 모르는 재료는 물음표 */
function Slots({ view }: { view: RecipeView }) {
  return (
    <>
      {view.slots.map((g, i) => (
        <span key={i} className={`wb-mini ${g ? 'open' : ''}`}>
          {g ? <Ingredient id={g} size={18} /> : '?'}
        </span>
      ))}
    </>
  );
}

/**
 * 캠프 작업대. 재료를 칸에 올려 '만들어 보기'를 누른다.
 * 정답 재료는 보여 주지 않고, 실마리 문장과 재료 칸 수만 보여 준다. 틀려도 맞게 넣은 재료는 칸에 드러난다.
 */
export default function Workbench({
  run,
  knownRecipes,
  blocked,
  onCraft,
}: {
  run: RunState;
  knownRecipes: readonly string[];
  /** 작업대 행동 자체가 막힌 이유 (해 짐·통금 등) */
  blocked?: string;
  /** goal: 만들려고 고른 레시피 */
  onCraft: (mix: IngredientId[], goal?: string) => void;
}) {
  const [mix, setMix] = useState<IngredientId[]>([]);
  const used = (g: IngredientId) => mix.filter((x) => x === g).length;
  const left = (g: IngredientId) => ingredientCount(run, g) - used(g);
  const why = blocked ?? craftBlock(run, mix);
  const views = recipeViews(run, knownRecipes);
  const clue = clueSource(run);
  const tries = run.craftTries ?? [];
  // 만들려는 것. 만드는 법을 다 알게 되면 저절로 내려놓는다
  const [goalId, setGoal] = useState<string | undefined>(tries[0]?.goal);
  const goal = views.find((v) => v.recipe.id === goalId && !v.known);
  const top = useRef<HTMLDivElement>(null);
  const have = INGREDIENT_IDS.filter((g) => ingredientCount(run, g) > 0);
  const lack = INGREDIENT_IDS.filter((g) => ingredientCount(run, g) <= 0);
  const placeOf = (g: IngredientId) => (g === 'wood' ? '캠프 땔감 (나무 하기)' : MAT_PLACES[g].map((z) => ZONE_NAMES[z]).join('·'));

  /** 설계도에서 고른 것의 아는 재료를 (있는 만큼) 올리고 작업대로 돌아간다 */
  const pick = (v: RecipeView) => {
    setGoal(v.recipe.id);
    const next: IngredientId[] = [];
    for (const g of v.slots) if (g && ingredientCount(run, g) > next.filter((x) => x === g).length) next.push(g);
    setMix(next);
    top.current?.scrollIntoView({ block: 'start' });
  };

  const add = (g: IngredientId) => {
    if (mix.length >= CRAFT_SLOTS || left(g) <= 0) return;
    setMix([...mix, g]);
  };
  const removeAt = (i: number) => setMix(mix.filter((_, j) => j !== i));

  return (
    <div className="workbench" ref={top}>
      <p className="muted small">
        재료를 두세 개 골라 올리고 만들어 본다. 맞으면 {fmtDuration(CRAFT_MINUTES)}, 틀리면 {fmtDuration(CRAFT_FAIL_MINUTES)}이 걸리고 재료 하나를 망친다.
        틀려도 맞게 넣은 재료는 설계도에서 물음표가 풀린다.
      </p>

      {goal && (
        <div className="wb-goal">
          <span className="item-art">
            <ItemIcon id={goal.recipe.item} size={36} />
          </span>
          <div className="wb-goal-body">
            <div className="wb-goal-head">
              <b>{content.itemMap[goal.recipe.item]?.name}</b>
              <span className="wb-idea-slots">
                <Slots view={goal} />
              </span>
            </div>
            <p className="small muted wb-hint">{goal.recipe.hint}</p>
          </div>
          <button className="btn btn-small wb-goal-off" onClick={() => setGoal(undefined)} aria-label={`${content.itemMap[goal.recipe.item]?.name} 만들기 그만두기`}>
            <ItemIcon id="ui-close" size={16} />
          </button>
        </div>
      )}

      <div className="wb-slots" aria-label="작업대 위 재료">
        {Array.from({ length: CRAFT_SLOTS }, (_, i) => {
          const g = mix[i];
          return (
            <button key={i} className={`wb-slot ${g ? 'filled' : ''}`} disabled={!g} onClick={() => removeAt(i)} aria-label={g ? `${ingredientName(g)} 내려놓기` : '빈 칸'}>
              {g ? <Ingredient id={g} size={36} /> : <span className="wb-empty">＋</span>}
              {g && <span className="wb-slot-name">{ingredientName(g)}</span>}
            </button>
          );
        })}
      </div>

      {/* 가진 재료만 앞에. 없는 재료는 접어 두고, 펼치면 어디서 나는지 보인다 */}
      <div className="wb-tray" aria-label="가진 재료">
        {have.map((g) => {
          const n = left(g);
          return (
            <button key={g} className="wb-ing" disabled={n <= 0 || mix.length >= CRAFT_SLOTS} onClick={() => add(g)} title={`${ingredientName(g)} — ${placeOf(g)}`}>
              <Ingredient id={g} size={28} />
              <span className="wb-ing-name">{ingredientName(g)}</span>
              <span className={`wb-ing-count ${n <= 0 ? 'none' : ''}`}>{n}</span>
            </button>
          );
        })}
        {have.length === 0 && <p className="small muted wb-none">아직 가진 재료가 없다. 섬을 다니며 일하면 재료가 따라 모인다.</p>}
      </div>
      {lack.length > 0 && (
        <details className="wb-lack">
          <summary>
            없는 재료 {lack.length}가지 <span className="muted">· 어디서 나나</span>
          </summary>
          <ul>
            {lack.map((g) => (
              <li key={g}>
                <Ingredient id={g} size={20} /> <b>{ingredientName(g)}</b> <span className="muted">{placeOf(g)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <button className="btn btn-primary wb-go" disabled={!!why} onClick={() => { onCraft(mix, goal?.recipe.id); setMix([]); }}>
        작업대 재료로 만들어 보기
        {!why && <small className="btn-sub">재료 {mix.length}개 · 맞으면 {fmtDuration(CRAFT_MINUTES)}, 틀리면 {fmtDuration(CRAFT_FAIL_MINUTES)}</small>}
      </button>
      {why && mix.length > 0 && why !== blocked && <p className="small bad">{why}</p>}

      {tries.length > 0 && (
        <div className="wb-tries">
          <b className="small">최근에 해 본 것</b>
          <ul>
            {tries.map((t, i) => (
              <li key={i} className={`wb-try ${t.result}`}>
                <span className="wb-try-mix">
                  {t.mix.map((g, j) => (
                    <Ingredient key={j} id={g as IngredientId} size={18} />
                  ))}
                </span>
                <span className="small">{t.result === 'made' ? `✔ ${t.note}` : t.note}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="wb-ideas">
        <b className="small">머릿속 설계도</b>
        <p className="small muted wb-ideas-how">만들 것을 고르면 재료가 하나만 맞아도 드러난다. 고르지 않아도 두 개 이상 맞은 설계도는 드러난다.</p>
        {clue && <p className="small hint">💡 {clue} 덕분에 재료 하나씩은 짐작이 간다.</p>}
        <ul>
          {views.map((v) => {
            const item = content.itemMap[v.recipe.item];
            return (
              <li key={v.recipe.id} className={`wb-idea ${v.known ? 'known' : ''} ${v === goal ? 'goal' : ''} ${v.fresh ? 'fresh' : ''}`}>
                <span className="item-art">
                  <ItemIcon id={v.recipe.item} size={36} />
                </span>
                <div>
                  <div>
                    <b>{item?.name}</b>
                    {v.owned && <span className="chip chip-small">이미 있음</span>}
                    {v.known && <span className="chip chip-small">만드는 법 앎</span>}
                    {v.fresh && <span className="chip chip-small chip-good">새로 알아냄</span>}
                  </div>
                  <div className="wb-idea-slots">
                    <Slots view={v} />
                    {v.known ? (
                      <button className="btn btn-small" disabled={!v.ready} onClick={() => pick(v)}>
                        {v.ready ? '재료 올리기' : '재료가 모자라다'}
                      </button>
                    ) : (
                      // 고르기만 한다: 실제로 만드는 건 위의 '작업대 재료로 만들어 보기'
                      <button className="btn btn-small" disabled={v === goal} onClick={() => pick(v)}>
                        {v === goal ? '✔ 목표로 정함' : '목표로 정하기'}
                      </button>
                    )}
                  </div>
                  {!v.known && <p className="small muted wb-hint">{v.recipe.hint}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
