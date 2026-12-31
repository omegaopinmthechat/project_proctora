/* eslint-disable */
// @ts-nocheck
import { circle, neck, type Blob } from "./dots";
import { TAU, clamp, lerp, smooth } from "./math";
import type { Doing } from "./player";

export type Dough = { path: string; blobs: Blob[]; neck: number; ball: number; eyes: number; sx: number; sy: number };

const BALL = 0.5;
const OPEN = 0.78;
const TALK = 3.35;
const SHUT = 4.05;
const LOOP = 4.6;
const SIDES = [-1, 0, 1];

export const WHOLE: Dough = { path: "", blobs: [], neck: 0, ball: 1, eyes: 1, sx: 1, sy: 1 };

function splitAt(at: number) {
  if (at < OPEN) return smooth(at / OPEN);
  if (at < TALK) return 1;
  return at < SHUT ? 1 - smooth((at - TALK) / (SHUT - TALK)) : 0;
}

const talkAt = (at: number) => smooth((at - OPEN + 0.12) / 0.3) * (1 - smooth((at - TALK + 0.42) / 0.34));

function hopOf(side: number, at: number) {
  const beat = ((((at - OPEN - (side + 1) * 0.15) / 0.98) % 1) + 1) % 1;
  const up = beat < 0.5 ? beat / 0.5 : 0;
  const land = beat >= 0.5 && beat < 0.78 ? (beat - 0.5) / 0.28 : 0;
  const stretch = (up ? Math.sin(up * TAU) ** 2 * 0.13 : 0) - Math.sin(land * Math.PI) * 0.17;
  return { height: 4 * up * (1 - up), stretch };
}

export class Clay {
  private split = 0;
  private start = -1;
  private landed = -9;

  constructor(private small: boolean) {}

  step(act: Doing, t: number, dt: number): Dough {
    const isTyping = act === "dots";
    const was = this.split;
    if (!isTyping) this.start = -1;
    else if (this.start < 0) this.start = t;
    const at = isTyping ? (t - this.start) % LOOP : 0;
    this.split = isTyping ? splitAt(at) : Math.max(0, was - dt / 0.42);
    if (was > 0 && this.split === 0) this.landed = t;
    if (this.split === 0) return this.whole(t, isTyping ? at : LOOP);
    const rate = isTyping ? Math.abs(this.split - was) / Math.max(dt, 0.004) : 2;
    return this.divided(at, rate, isTyping ? talkAt(at) : 0);
  }

  private whole(t: number, at: number): Dough {
    const since = t - this.landed;
    const wobble = since < 0.6 ? Math.sin(since * TAU * 2.4) * Math.exp(-since * 7) * 0.09 : 0;
    const dip = at < 0.3 ? Math.sin((at / 0.3) * Math.PI) * 0.045 : 0;
    return { ...WHOLE, sx: 1 + wobble + dip, sy: 1 - wobble - dip };
  }

  private divided(at: number, rate: number, talk: number): Dough {
    const { split } = this;
    const dot = this.small ? 0.105 : 0.078;
    const pull = clamp(rate * 0.09) * Math.sin(clamp(split) * Math.PI);
    const blobs = SIDES.map((side) => this.blob(side, at, dot, pull, talk));
    const [left, middle, right] = blobs;
    const reach = dot * 1.25 * (1 - talk);
    const size = middle.r / BALL;
    return {
      path: blobs.map(circle).join("") + neck(middle, left, reach) + neck(middle, right, reach),
      blobs,
      neck: reach,
      ball: +(1 - smooth((split - 0.02) / 0.3)).toFixed(3),
      eyes: +(1 - smooth(split / 0.1)).toFixed(3),
      sx: size * middle.sx,
      sy: size * middle.sy,
    };
  }

  private blob(side: number, at: number, dot: number, pull: number, talk: number): Blob {
    const { split } = this;
    const gap = this.small ? 0.31 : 0.25;
    const out = smooth((split - 0.1) / 0.9);
    const r = side ? lerp(0.4, dot, smooth(split / 0.86) ** 0.72) : lerp(BALL, dot, smooth(split / 0.82) ** 0.8);
    const { height, stretch } = hopOf(side, at);
    const sy = 1 + stretch * talk;
    const wide = 1 + pull * (side ? 0.25 : 0.12);
    return { x: side * gap * out, y: -height * talk * dot * 0.95 + (1 - sy) * r * 0.8, r, sx: wide / Math.sqrt(sy), sy: sy / wide };
  }
}
