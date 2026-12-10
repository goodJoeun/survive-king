/**
 * 배 화면 렌더러(2D Phaser · 3D Three.js)와 React HUD가 주고받는 통로.
 * 렌더러 파일에 두면 타입 하나 때문에 다른 렌더러 묶음까지 딸려 오므로 따로 둔다.
 */
export type MenuKey = 'up' | 'down' | 'a' | 'b';

export interface PrepUi {
  menuOpen(): boolean;
  /** 열린 메뉴를 닫는다. 일시정지·결과처럼 닫히면 안 되는 메뉴면 false */
  dismissMenu(): boolean;
  /** 화면 아래에서 대화창·메뉴가 덮고 있는 높이(px) */
  bottomInset(): number;
  /** 열린 메뉴 상자가 캔버스에서 차지하는 자리(px). 메뉴가 없으면 null */
  menuRect(): { left: number; right: number; top: number; bottom: number } | null;
  menuKey(k: MenuKey): void;
}

/** 렌더러를 내릴 때 부르는 것 하나만 같으면 된다 */
export interface PrepRenderer {
  destroy(removeCanvas: boolean): void;
}
