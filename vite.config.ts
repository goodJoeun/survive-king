import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { galmuriSubset } from './vite-plugins/fontSubset.ts';
import { readFileSync } from 'node:fs';
import { loadEnv } from 'vite';

export default defineConfig(({ mode }) => ({
  // galmuriSubset: 배포 빌드에서만 픽셀 글꼴을 게임에 쓰이는 글자로 줄인다 (dev 서버는 원본)
  plugins: [react(), galmuriSubset(), {
    name: 'offline-native',
    apply: 'build',
    config() {
      if (mode !== 'native') return;
      const link = loadEnv(mode, process.cwd(), 'VITE_').VITE_CHALLENGE_URL;
      if (!link) return;
      const url = new URL(link);
      if (url.protocol !== 'https:' || url.username || url.password || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
        throw new Error('VITE_CHALLENGE_URL에는 공개 HTTPS 게임 주소를 지정하세요.');
      }
    },
    generateBundle() {
      if (mode !== 'native') return;
      for (const [name, file] of Object.entries({
        galmuri: 'galmuri/ofl.md',
        gaegu: '@fontsource/gaegu/LICENSE',
        'black-han-sans': '@fontsource/black-han-sans/LICENSE',
      })) {
        this.emitFile({ type: 'asset', fileName: 'licenses/' + name + '.txt', source: readFileSync('node_modules/' + file) });
      }
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (mode !== 'native') return html;
        return html.replace(/<link [^>]*href="https:\/\/fonts\.[^"]+"[^>]*>/g, '');
      },
    },
  }],
  // 정적 호스팅(GitHub Pages 등) 하위 경로에서도 동작하도록 상대 경로로 빌드
  base: './',
  server: { port: 5173, host: true },
  build: {
    ...(mode === 'native' ? { target: ['safari15.4', 'chrome108'] } : {}),
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        // Phaser(2D)·Three.js(3D)는 준비 단계에서 고른 쪽만 쓰므로 각각 별도 청크로 분리
        manualChunks: (id) => (id.includes('node_modules/phaser') ? 'phaser' : id.includes('node_modules/three') ? 'three' : undefined),
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
}));
