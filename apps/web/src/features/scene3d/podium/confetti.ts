import { seeded } from '../scenery/random';

/**
 * Confetti as plain maths: every piece's place is a pure function of time, so it is tested without a GPU and a paused or
 * reduced-motion scene can show any moment of it.
 */
export interface ConfettiArea {
  /** Box the pieces fall in: width (x), depth (z) around `centerZ`, and the heights where they appear and land. */
  width: number;
  depth: number;
  centerZ: number;
  top: number;
  bottom: number;
}

export const CONFETTI_COLORS = [
  '#ffd23f',
  '#ff4d6d',
  '#4cc9f0',
  '#7bd957',
  '#ffffff',
  '#ff9f1c',
  '#b388ff',
] as const;

export interface ConfettiPiece {
  x: number;
  z: number;
  /** Where in its fall it starts (0 … 1). */
  offset: number;
  /** Fall speed in world units per second. */
  speed: number;
  sway: number;
  swayPhase: number;
  spin: number;
  spinPhase: number;
  color: number;
  scale: number;
}

export interface ConfettiPose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

export function confettiPieces(count: number, area: ConfettiArea, seed = 2612): ConfettiPiece[] {
  const random = seeded(seed);
  return Array.from({ length: count }, () => ({
    x: (random() - 0.5) * area.width,
    z: area.centerZ + (random() - 0.5) * area.depth,
    offset: random(),
    speed: 0.9 + random() * 0.9,
    sway: 0.2 + random() * 0.5,
    swayPhase: random() * Math.PI * 2,
    spin: 2 + random() * 4,
    spinPhase: random() * Math.PI * 2,
    color: Math.floor(random() * CONFETTI_COLORS.length),
    scale: 0.7 + random() * 0.6,
  }));
}

/** Where a piece is `time` seconds in: falling, swaying, tumbling, and back at the top once it has landed. */
export function confettiAt(piece: ConfettiPiece, area: ConfettiArea, time: number): ConfettiPose {
  const range = area.top - area.bottom;
  const fallen = (piece.offset * range + time * piece.speed) % range;
  const tumble = time * piece.spin + piece.spinPhase;
  return {
    x: piece.x + Math.sin(time * 0.9 + piece.swayPhase) * piece.sway,
    y: area.top - fallen,
    z: piece.z,
    rx: tumble,
    ry: tumble * 0.7,
    rz: piece.swayPhase,
  };
}
