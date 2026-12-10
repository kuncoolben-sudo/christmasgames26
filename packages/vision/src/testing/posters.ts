import QRCode from 'qrcode';
import { buildMipRaster, type MipRaster } from './raster';

/**
 * A flat picture of an unrelated QR code on white paper — the poster, menu or screen in the background that the
 * scanner must ignore. `moduleMm` sets its physical size.
 */
export function posterRaster(text: string, moduleMm = 6, pxPerMm = 3): MipRaster {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const quiet = 4;
  const sizeMm = (n + quiet * 2) * moduleMm;
  const width = Math.ceil(sizeMm * pxPerMm);
  const data = new Uint8Array(width * width).fill(255);
  for (let y = 0; y < width; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const mx = Math.floor(x / pxPerMm / moduleMm) - quiet;
      const my = Math.floor(y / pxPerMm / moduleMm) - quiet;
      if (mx >= 0 && my >= 0 && mx < n && my < n && qr.modules.data[my * n + mx])
        data[y * width + x] = 0;
    }
  }
  return buildMipRaster({ width, height: width, pxPerMm, data });
}
