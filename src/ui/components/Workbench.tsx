import { useState } from 'react';
import ItemIcon from './ItemIcon';
import { content } from '../../content';
import type { IngredientId } from '../../content/types';
import {
  CRAFT_FAIL_MINUTES,
  CRAFT_MINUTES,
  CRAFT_SLOTS,
  INGREDIENT_IDS,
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

/**
 * 캠프 작업대. 재료를 칸에 올려 '만들어 보기'를 누른다.
 * 정답 재료는 보여 주지 않고, 실마리 문장과 재료 칸 수만 보여 준다.
 */
export default function Workbench({
  run,
  knownRecipes,
  blocked,
  onCraft,
  onClose,
}: {
  run: RunState;
  knownRecipes: readonly string[];
  /** 작업대 행동 자체가 막힌 이유 (해 짐·통금 등) */
  blocked?: string;
  onCraft: (mix: IngredientId[]) => void;
  onClose: () => void;
}) {
  const [mix, setMix] = useState<IngredientId[]>([]);
  const used = (g: IngredientId) => mix.filter((x) => x === g).length;
  const left = (g: IngredientId) => ingredientCount(run, g) - used(g);
  const why = blocked ?? craftBlock(run, mix);
  const views = recipeViews(run, knownRecipes);
  const clue = clueSource(run);
  const tries = run.craftTries ?? [];

  const add = (g: IngredientId) => {
    if (mix.length >= CRAFT_SLOTS || left(g) <= 0) return;
    setMix([...mix, g]);
  };
  const removeAt = (i: number) => setMix(mix.filter((_, j) => j !== i));

  return (
    <div className="workbench">
      <div className="wb-head">
        <b>
          <ItemIcon id="ui-tools" size={20} /> 작업대
        </b>
        <button className="btn btn-small" onClick={onClose}>
          <ItemIcon id="ui-back" size={16} /> 다른 일 고르기
        </button>
      </div>
      <p className="muted small">
        재료를 두세 개 골라 올리고 만들어 본다. 맞으면 {fmtDuration(CRAFT_MINUTES)}, 틀리면 {fmtDuration(CRAFT_FAIL_MINUTES)}이 걸리고 재료 하나를 망친다.
      </p>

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

      <div className="wb-tray">
        {INGREDIENT_IDS.map((g) => {
          const n = left(g);
          const info = g === 'wood' ? '캠프 땔감' : MAT_PLACES[g].map((z) => ZONE_NAMES[z]).join('·');
          return (
            <button key={g} className="wb-ing" disabled={n <= 0 || mix.length >= CRAFT_SLOTS} onClick={() => add(g)} title={`${ingredientName(g)} — ${info}`}>
              <Ingredient id={g} size={28} />
              <span className="wb-ing-name">{ingredientName(g)}</span>
              <span className={`wb-ing-count ${n <= 0 ? 'none' : ''}`}>{n}</span>
            </button>
          );
        })}
      </div>

      <button className="btn btn-primary wb-go" disabled={!!why} onClick={() => { onCraft(mix); setMix([]); }}>
        만들어 보기
      </button>
      {why && mix.length > 0 && <p className="small bad">{why}</p>}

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
        {clue && <p className="small hint">💡 {clue} 덕분에 재료 하나씩은 짐작이 간다.</p>}
        <ul>
          {views.map((v) => {
            const item = content.itemMap[v.recipe.item];
            return (
              <li key={v.recipe.id} className={`wb-idea ${v.known ? 'known' : ''}`}>
                <span className="item-art">
                  <ItemIcon id={v.recipe.item} size={36} />
                </span>
                <div>
                  <div>
                    <b>{item?.name}</b>
                    {v.owned && <span className="chip chip-small">이미 있음</span>}
                    {v.known && <span className="chip chip-small">만드는 법 앎</span>}
                  </div>
                  <div className="wb-idea-slots">
                    {v.slots.map((g, i) => (
                      <span key={i} className="wb-mini">
                        {g ? <Ingredient id={g} size={18} /> : '?'}
                      </span>
                    ))}
                    {v.known && (
                      <button
                        className="btn btn-small"
                        disabled={!v.ready}
                        onClick={() => setMix([...v.recipe.mix])}
                      >
                        {v.ready ? '재료 올리기' : '재료가 모자라다'}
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
