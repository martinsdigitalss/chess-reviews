import { useCallback, useRef, useState } from 'react';
import { BOARD_COORDINATE_GUTTER } from '../constants/board';

export interface BoardSize {
  width: number;
  /** Callback ref: attach to the `.board-row` element that wraps the eval bar + board. */
  ref: (node: HTMLDivElement | null) => void;
}

/**
 * Sizes the chess board so it always fits inside `.board-row` next to the eval bar.
 *
 * Uses a callback ref + ResizeObserver so it works even when the board mounts
 * later (e.g. after a game is selected) or when the user switches modes.
 * The available width is measured from the real rendered eval bar and gap,
 * so the board can never overflow its column and collide with the move list.
 *
 * The observer lifecycle lives entirely in the callback ref (React calls it
 * with `null` when the row unmounts), so it also survives StrictMode's
 * mount -> cleanup -> mount cycle and keeps tracking viewport resizes.
 */
export function useBoardWidth(maxWidth = 600, minWidth = 220): BoardSize {
  const [width, setWidth] = useState(maxWidth);
  const observerRef = useRef<ResizeObserver | null>(null);
  const frameRef = useRef<number | null>(null);

  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      if (!node) return;

      const measure = () => {
        const style = window.getComputedStyle(node);
        const gap = parseFloat(style.columnGap || style.gap || '0') || 0;
        const evalEl = node.querySelector<HTMLElement>('.eval-bar-wrap');
        const evalWidth = evalEl ? evalEl.getBoundingClientRect().width : 0;
        // clientWidth = content box width (excludes padding/border). Reserve
        // the external coordinate gutter as well as the eval bar and gap.
        const containerWidth = node.clientWidth;
        const available = Math.floor(containerWidth - evalWidth - gap - BOARD_COORDINATE_GUTTER);
        if (available <= 0) return;

        // Never exceed what the container can hold, even on very small screens.
        const upper = Math.min(maxWidth, available);
        const lower = Math.min(minWidth, upper);
        const next = Math.max(lower, upper);
        setWidth((prev) => (prev === next ? prev : next));
      };

      measure();

      const observer = new ResizeObserver(() => {
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        frameRef.current = requestAnimationFrame(measure);
      });
      observer.observe(node);
      if (node.parentElement) observer.observe(node.parentElement);
      observerRef.current = observer;
    },
    [maxWidth, minWidth],
  );

  return { width, ref };
}
