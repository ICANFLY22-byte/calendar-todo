import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify('1.9.1'),
    __APP_VERSION_CODE__: '12',
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
