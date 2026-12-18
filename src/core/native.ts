import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { handleBack } from './back';
import { setNativePulse } from './mobile';

export function attachNative() {
  if (!Capacitor.isNativePlatform()) return;
  if (Capacitor.isPluginAvailable('Haptics')) {
    setNativePulse((ms) => {
      const style = ms < 20 ? ImpactStyle.Light : ms < 36 ? ImpactStyle.Medium : ImpactStyle.Heavy;
      void Haptics.impact({ style }).catch(() => {});
    });
  }
  void App.addListener('appStateChange', ({ isActive }) => {
    window.dispatchEvent(new Event(isActive ? 'island-resume' : 'island-pause'));
  });
  if (Capacitor.getPlatform() === 'android') {
    void App.addListener('backButton', () => {
      if (!handleBack()) void App.minimizeApp();
    });
  }
}

// 시스템 공유창이 읽을 캐시 한 장만 유지한다. 사진첩과 외부 저장소는 읽지 않는다.
export async function shareResult(image: string, text: string) {
  const data = image.split(',')[1];
  if (!data || !image.startsWith('data:image/png;base64,')) throw new Error('카드 준비 중');
  const { uri } = await Filesystem.writeFile({
    directory: Directory.Cache, path: 'island-card/result.png', data, recursive: true,
  });
  await Share.share({ title: '무인도에 가져갈 5가지', text, files: [uri], dialogTitle: '결과 카드 공유' });
}
