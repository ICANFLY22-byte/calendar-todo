import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify('1.12.0'),
    __APP_VERSION_CODE__: '16',
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
