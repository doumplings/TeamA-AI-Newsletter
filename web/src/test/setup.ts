// written by: Derek Oum, Paulen Chhun
// tested by: Kim Seng Srun
// debugged by: Likheng Yeo
// Adds DOM matchers such as toHaveValue and toHaveFocus, and starts each test from a clean page.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Node 25+ has its own localStorage, which is unusable without a --localstorage-file flag
// and hides the simulated browser's. Put the simulated browser's back.
const browser = (globalThis as { jsdom?: { window: Window } }).jsdom?.window;
if (browser && !globalThis.localStorage) {
  Object.defineProperty(globalThis, 'localStorage', { value: browser.localStorage, configurable: true });
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});
