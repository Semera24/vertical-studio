// Easing functions: progress 0..1 in, eased progress out. Inputs outside 0..1
// are clamped, so every function returns exactly 0 at 0 and exactly 1 at 1.

export type Easing = (x: number) => number;

const clamp01 = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x);

/** Wraps a raw curve so it is clamped and hits 0 and 1 exactly. */
function make(curve: Easing): Easing {
  return (x) => {
    const p = clamp01(x);
    if (p === 0) return 0;
    if (p === 1) return 1;
    return curve(p);
  };
}

const BACK_C1 = 1.70158;
const BACK_C3 = BACK_C1 + 1;

export const linear = make((x) => x);
export const easeInQuad = make((x) => x * x);
export const easeOutQuad = make((x) => 1 - (1 - x) * (1 - x));
export const easeInOutQuad = make((x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2));
export const easeInCubic = make((x) => x * x * x);
export const easeOutCubic = make((x) => 1 - Math.pow(1 - x, 3));
export const easeInOutCubic = make((x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2));
export const easeInQuart = make((x) => x * x * x * x);
export const easeOutQuart = make((x) => 1 - Math.pow(1 - x, 4));
export const easeInOutQuart = make((x) => (x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2));
export const easeInSine = make((x) => 1 - Math.cos((x * Math.PI) / 2));
export const easeOutSine = make((x) => Math.sin((x * Math.PI) / 2));
export const easeInOutSine = make((x) => -(Math.cos(Math.PI * x) - 1) / 2);
export const easeInExpo = make((x) => Math.pow(2, 10 * x - 10));
export const easeOutExpo = make((x) => 1 - Math.pow(2, -10 * x));
export const easeInOutExpo = make((x) =>
  x < 0.5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2,
);
/** Overshoots past 1 before settling. Not monotonic, by design. */
export const easeOutBack = make((x) => 1 + BACK_C3 * Math.pow(x - 1, 3) + BACK_C1 * Math.pow(x - 1, 2));

export const EASINGS = {
  linear,
  easeInQuad,
  easeOutQuad,
  easeInOutQuad,
  easeInCubic,
  easeOutCubic,
  easeInOutCubic,
  easeInQuart,
  easeOutQuart,
  easeInOutQuart,
  easeInSine,
  easeOutSine,
  easeInOutSine,
  easeInExpo,
  easeOutExpo,
  easeInOutExpo,
  easeOutBack,
} as const satisfies Record<string, Easing>;

export type EasingName = keyof typeof EASINGS;

/** Easings that overshoot and so are not monotonic. */
export const OVERSHOOTING_EASINGS: readonly EasingName[] = ['easeOutBack'];

export function isEasingName(name: string): name is EasingName {
  return Object.hasOwn(EASINGS, name);
}
