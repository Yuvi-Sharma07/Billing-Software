// Stand-in for src/demo/browser-api.js in normal builds, so the live demo's
// code and SQLite-in-the-browser are left out of the real app. vite.config.js
// picks one of the two as "#demo".
export function demoAdapter() {
  throw new Error('The demo API is only in the demo build.');
}

export function resetDemo() {}
