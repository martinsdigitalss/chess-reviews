import { useEffect, useState } from 'react';

/** Board width that fits the viewport (max 480px). */
export function useBoardWidth(maxWidth = 480, minWidth = 260, reserved = 48): number {
  const compute = () => {
    const available = typeof window === 'undefined' ? maxWidth : window.innerWidth - reserved;
    return Math.max(minWidth, Math.min(maxWidth, available));
  };

  const [width, setWidth] = useState(compute);

  useEffect(() => {
    const onResize = () => setWidth(compute());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return width;
}
