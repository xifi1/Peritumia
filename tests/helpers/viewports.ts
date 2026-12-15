// Dimensions du comparatif des interfaces, en pixels CSS.
export const reviewViewports = [
  { width: 1440, height: 900, hasTouch: false },
  { width: 1024, height: 768, hasTouch: true },
  { width: 768, height: 1024, hasTouch: true },
  { width: 390, height: 844, hasTouch: true },
  { width: 320, height: 568, hasTouch: true },
  { width: 844, height: 390, hasTouch: true },
] as const;
