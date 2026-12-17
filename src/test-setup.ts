import '@testing-library/jest-dom/vitest';

if (typeof HTMLCanvasElement !== 'undefined') {
  // JSDOM prints "Not implemented: HTMLCanvasElement's getContext() method" to stderr and returns null.
  // Returning null directly preserves identical runtime fallback behavior without polluting test output.
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}
