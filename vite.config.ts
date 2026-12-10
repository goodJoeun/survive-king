import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { galmuriSubset } from './vite-plugins/fontSubset.ts';

export default defineConfig({
  // galmuriSubset: 배포 빌드에서만 픽셀 글꼴을 게임에 쓰이는 글자로 줄인다 (dev 서버는 원본)
  plugins: [react(), galmuriSubset()],
  // 정적 호스팅(GitHub Pages 등) 하위 경로에서도 동작하도록 상대 경로로 빌드
  base: './',
  server: { port: 5173, host: true },
  build: {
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
});
