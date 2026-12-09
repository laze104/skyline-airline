import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // GitHub Pages 등 하위 경로 배포를 위해 상대 경로 사용
  build: { chunkSizeWarningLimit: 2500 },
});
