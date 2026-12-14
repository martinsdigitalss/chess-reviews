import { useEffect, useRef, useState } from 'react';

interface BoardSize {
  width: number;
  ref: React.RefObject<HTMLDivElement>;
}

/**
 * Hook that returns the width of the container element.
 * The board will size itself to fill the available space in the center column.
 */
export function useBoardWidth(maxWidth = 520, minWidth = 280): BoardSize {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(maxWidth);

  useEffect(() => {
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const containerWidth = entry.contentRect.width;
        // Leave small gap for eval bar (28px) + gap (12px) = 40px
        const available = containerWidth - 40;
        const clamped = Math.max(minWidth, Math.min(maxWidth, available));
        setWidth(clamped);
      }
    });

    if (ref.current) {
      resizeObserver.observe(ref.current);
    }
    return () => resizeObserver.disconnect();
  }, [maxWidth, minWidth]);

  return { width, ref };
}