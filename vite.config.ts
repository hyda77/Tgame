import { defineConfig } from 'vitest/config';

// base './' : GitHub Pages처럼 저장소 이름 아래 주소(/Tgame/)에서도 동작하게 한다.
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 2000, // Phaser 자체가 커서 경고 기준을 올린다.
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
