import { content } from '../../content';
import { dailySeed } from '../../core/rng';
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
  const endingCount = Object.keys(meta.endings).length;
  return (
    <div className="screen title-screen">
      <div className="sunburst" aria-hidden />
      <div className="title-hero">
        <div className="title-scene-wrap" aria-hidden>
          <div className="title-scene">
            <TitleArt />
          </div>
          <span className="scene-badge">
            <b>60</b>
            <small>초</small>
          </span>
        </div>
        <h1 className="title-logo">
          <span>다섯 칸만</span>
          <span>챙겨라!</span>
        </h1>
        <p className="title-sub">
          <span className="title-genre">무인도 서바이벌</span>
          <span className="title-premise">가라앉는 배에서 <b>60초</b>.</span>{' '}<span className="title-premise">가방은 <b>다섯 칸</b>.</span>
          <br />
          너라면 뭘 챙길래?
        </p>
      </div>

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
            <ItemIcon id="ui-dawn" /> 오늘의 섬 <span className="muted small">{dailySeed()}</span>
          </button>
          <button className="btn" onClick={onCodex}>
            <ItemIcon id="ui-book" /> 도감{' '}
            <span className="muted small">
              엔딩 {endingCount}/{content.endings.length} · 숨은 용도 {meta.hiddenFound.length}
            </span>
          </button>
        </div>
      </div>

      <footer className="title-foot muted small">
        프로토타입 v0.1 · {meta.runs}판 플레이 · 최장 {meta.bestDay}일 생존
        <br />
        가제 미정 (세 가지만 챙겨라 / 다섯 개만 챙겨라 / 60초 무인도)
      </footer>
    </div>
  );
}
