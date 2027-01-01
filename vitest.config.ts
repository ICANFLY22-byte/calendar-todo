import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify('1.8.0'),
    __APP_VERSION_CODE__: '9',
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
