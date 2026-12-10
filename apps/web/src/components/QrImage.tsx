import { useEffect, useState } from 'react';
import { toDataURL } from 'qrcode';
import { cx } from '../lib/cx';
import { Spinner } from './Spinner';

export interface QrImageProps {
  value: string;
  alt: string;
  /** Rendered size in CSS pixels (the PNG is generated at 2×). */
  size?: number;
  className?: string;
}

interface Rendered {
  value: string;
  url: string | null;
}

/** Renders a QR code as an `<img>` (works in any browser, no canvas needed, scales crisply). */
export function QrImage({ value, alt, size = 176, className }: QrImageProps) {
  const [rendered, setRendered] = useState<Rendered | null>(null);

  useEffect(() => {
    let cancelled = false;
    toDataURL(value, {
      width: size * 2,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#14213d', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setRendered({ value, url });
      })
      .catch(() => {
        if (!cancelled) setRendered({ value, url: null });
      });
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  const current = rendered?.value === value ? rendered : null;
  const frame = cx('rounded-clay-sm border-3 border-ink bg-white', className);

  if (current?.url) {
    return <img src={current.url} alt={alt} width={size} height={size} className={frame} />;
  }
  return (
    <div className={cx(frame, 'grid place-items-center')} style={{ width: size, height: size }}>
      {current === null ? <Spinner label="" /> : null}
    </div>
  );
}
