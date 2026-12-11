import { CanvasTexture, SRGBColorSpace } from 'three';

const SIZE = 128;

/**
 * The place number on the front of a step: a bold digit with a pale rim, drawn with the browser's 2D canvas. Digits are
 * the same in every language, so the podium needs no translated text in 3D.
 */
export function createNumeralTexture(place: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  if (context) {
    context.font = `700 ${SIZE * 0.82}px "Fredoka Variable", "Fredoka", "Mali", ui-rounded, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    context.lineWidth = 14;
    context.strokeStyle = '#fffbf5';
    context.strokeText(String(place), SIZE / 2, SIZE / 2 + SIZE * 0.05);
    context.fillStyle = '#14213d';
    context.fillText(String(place), SIZE / 2, SIZE / 2 + SIZE * 0.05);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
