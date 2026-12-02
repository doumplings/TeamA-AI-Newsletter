// written by: Derek Oum, Paulen Chhun
// tested by: Kim Seng Srun
// debugged by: Sokhom Sidhisakdeh Chhin
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

// Web client tests (Report 2, Section 11): components run in a simulated browser (jsdom).
//   npm test            run once
//   npm run test:watch  re-run on save
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      restoreMocks: true,
    },
  }),
);
