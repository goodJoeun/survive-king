import { content } from '../../content';
import { DailyGoal, useToday } from '../components/Collection';
import type { Meta } from '../../core/save';
import { TitleArt } from '../components/GameArt';
import ItemIcon from '../components/ItemIcon';

interface Props {
  meta: Meta;
  hasRun: boolean;
  challengeSeed: string | null;
  onNew: () => void;
  onDaily: () => void;
  onContinue: () => void;
  onCodex: () => void;
}

export default function Title({ meta, hasRun, challengeSeed, onNew, onDaily, onContinue, onCodex }: Props) {
  const date = useToday();
  const endingCount = Object.keys(meta.endings).length;
  return (
    <div className="screen title-screen">
      <div className="title-hero">
        <h1 className="title-logo" aria-label="무인도에 가져갈 5가지">
          <span>무인도에</span>
          <span>가져갈 <strong>5가지</strong></span>
        </h1>
        <p className="title-sub">
          가방은 다섯 칸. 선택은 너의 몫.<br />
          무엇을 챙겨, 어떤 하루를 살아갈까?
        </p>
      </div>

      <figure className="title-cover">
        <div className="title-scene" role="img" aria-label="무인도 해변에서 가방 곁에 모인 회사원, 요리사, 예비역"><TitleArt /></div>
        <figcaption>
          <span>물 한 병, 라디오, 아니면 강아지?</span>
          <b>너의 다섯 가지가 이야기를 만든다.</b>
        </figcaption>
      </figure>

      <div className="title-side">
        {challengeSeed && (
          <div className="challenge-banner">
            <ItemIcon id="ui-challenge" size={20} /> 도전장이 도착했다 — <b>섬 {challengeSeed}</b>
            <br />
            <span className="muted">친구와 같은 배, 같은 섬, 같은 운으로 겨룬다.</span>
          </div>
        )}

        <div className="title-buttons">
          {hasRun && (
            <button className="btn btn-primary btn-big" onClick={onContinue}>
              이어하기
            </button>
          )}
          <button className={`btn btn-big ${hasRun ? '' : 'btn-primary'}`} onClick={onNew}>
            {challengeSeed ? '도전장 받기' : '새 게임'}
          </button>
          <button className="btn btn-big" onClick={onDaily}>
            <ItemIcon id="ui-dawn" /> 오늘의 섬 <span className="title-daily-date muted small">{date.replace(/^DAY-(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3')}</span>
          </button>
          <DailyGoal meta={meta} compact />
          <button className="btn" onClick={onCodex}>
            <ItemIcon id="ui-book" /> 도감{' '}
            <span className="muted small">
              엔딩 {endingCount}/{content.endings.length} · 숨은 용도 {meta.hiddenFound.length}
            </span>
          </button>
        </div>
      </div>

      <footer className="title-foot muted small">
        {meta.runs}판의 모험 · 최장 {meta.bestDay}일 생존
      </footer>
    </div>
  );
}
