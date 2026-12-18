import { afterEach, expect, it, vi } from 'vitest';
import { attachNative, shareResult } from '../src/core/native';

const mock = vi.hoisted(() => ({
  platform: vi.fn(() => 'android'),
  listen: vi.fn(),
  back: vi.fn(),
  minimize: vi.fn(),
  write: vi.fn(),
  share: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: {
  isNativePlatform: () => mock.platform() !== 'web',
  getPlatform: mock.platform,
  isPluginAvailable: () => false,
} }));
vi.mock('@capacitor/app', () => ({ App: { addListener: mock.listen, minimizeApp: mock.minimize } }));
vi.mock('@capacitor/haptics', () => ({ Haptics: {}, ImpactStyle: {} }));
vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Filesystem: { writeFile: mock.write } }));
vi.mock('@capacitor/share', () => ({ Share: { share: mock.share } }));
vi.mock('../src/core/back', () => ({ handleBack: mock.back }));
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

it('Android 뒤로 가기는 맨 위 화면부터 닫고, 남은 화면이 없으면 최소화한다', () => {
  attachNative();
  const back = Object.fromEntries(mock.listen.mock.calls).backButton;
  mock.back.mockReturnValueOnce(true);
  back();
  expect(mock.minimize).not.toHaveBeenCalled();
  back();
  expect(mock.minimize).toHaveBeenCalledTimes(1);
});

it('iOS에서는 앱 상태 변경만 게임으로 전달한다', () => {
  const dispatchEvent = vi.fn();
  vi.stubGlobal('window', { dispatchEvent });
  mock.platform.mockReturnValue('ios');
  attachNative();
  const handlers = Object.fromEntries(mock.listen.mock.calls);
  expect(handlers.backButton).toBeUndefined();
  handlers.appStateChange({ isActive: false });
  handlers.appStateChange({ isActive: true });
  expect(dispatchEvent.mock.calls.map(([e]) => e.type)).toEqual(['island-pause', 'island-resume']);
});

it('웹에서는 네이티브 리스너를 등록하지 않는다', () => {
  mock.platform.mockReturnValue('web');
  attachNative();
  expect(mock.listen).not.toHaveBeenCalled();
});

it('결과 카드만 캐시에 쓰고 반환된 파일을 공유한다', async () => {
  await expect(shareResult('file:///private', '')).rejects.toThrow();
  expect(mock.write).not.toHaveBeenCalled();
  mock.write.mockResolvedValue({ uri: 'file:///cache/island-card/result.png' });
  await shareResult('data:image/png;base64,YQ==', '섬 번호 BAL0');
  expect(mock.write).toHaveBeenCalledWith({
    directory: 'CACHE', path: 'island-card/result.png', data: 'YQ==', recursive: true,
  });
  expect(mock.share).toHaveBeenCalledWith(expect.objectContaining({
    files: ['file:///cache/island-card/result.png'], text: '섬 번호 BAL0',
  }));
});
