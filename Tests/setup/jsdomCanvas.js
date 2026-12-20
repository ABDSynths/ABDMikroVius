/**
 * @file Tests/setup/jsdomCanvas.js
 * jsdom has no canvas backend. Its `getContext('2d')` prints
 * "Not implemented: HTMLCanvasElement.prototype.getContext" and returns null,
 * which shows up as an error in the test log for every panel that draws a
 * Mod Matrix graph. This stub answers with a no-op 2D context, so the drawing
 * code runs its normal path and no canvas dependency is needed.
 */

const noop = () => {};

class NoopGradient {
  addColorStop() {}
}

const base = {
  canvas: null,
  measureText: () => ({ width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 }),
  getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
  createImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
  createLinearGradient: () => new NoopGradient(),
  createRadialGradient: () => new NoopGradient(),
  createPattern: () => null,
  isPointInPath: () => false,
  getLineDash: () => [],
};

// Any other 2D method the components call is a no-op.
const context2d = new Proxy(base, {
  get: (target, key) => (key in target ? target[key] : noop),
  set: (target, key, value) => { target[key] = value; return true; },
});

if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = function getContext(type) {
    if (type !== '2d') return null;
    context2d.canvas = this;
    return context2d;
  };
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
}
