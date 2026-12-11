import { CanvasTexture, SRGBColorSpace } from 'three';

const SIZE = 192;
const EMOJI_FONT =
  '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", "Twemoji Mozilla", sans-serif';

/**
 * The little round sign that floats above a reindeer: the team's emoji on white, ringed in the team's colour — the
 * same badge as on the team's chip, so a team finds its reindeer by the picture and not by the colour alone.
 * Drawn with the browser's own 2D canvas (emoji need the system's emoji font), never as 3D geometry.
 */
export function createBadgeTexture(emoji: string, color: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  if (context) {
    const centre = SIZE / 2;
    context.beginPath();
    context.arc(centre, centre, centre - 6, 0, Math.PI * 2);
    context.fillStyle = '#ffffff';
    context.fill();
    context.lineWidth = 16;
    context.strokeStyle = color;
    context.stroke();
    context.lineWidth = 4;
    context.strokeStyle = '#0d1530';
    context.beginPath();
    context.arc(centre, centre, centre - 6 + 10, 0, Math.PI * 2);
    context.stroke();
    context.font = `${SIZE * 0.5}px ${EMOJI_FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#0d1530';
    context.fillText(emoji, centre, centre + SIZE * 0.04);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
