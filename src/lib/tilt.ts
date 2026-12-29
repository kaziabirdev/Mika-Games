import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

function canTilt(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return (
    window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function useTilt<T extends HTMLElement = HTMLDivElement>(maxDeg = 4) {
  const ref = useRef<T>(null);
  const rafRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const posRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
    };
  }, []);

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (e.pointerType === 'touch' || !canTilt()) return;
      const el = ref.current;
      if (!el) return;

      if (leaveTimerRef.current !== null) {
        window.clearTimeout(leaveTimerRef.current);
        leaveTimerRef.current = null;
      }

      posRef.current = { x: e.clientX, y: e.clientY };
      if (rafRef.current !== null) return;

      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const node = ref.current;
        const pos = posRef.current;
        if (!node || !pos) return;
        const rect = node.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;

        const px = Math.min(1, Math.max(0, (pos.x - rect.left) / rect.width));
        const py = Math.min(1, Math.max(0, (pos.y - rect.top) / rect.height));
        const ry = (px - 0.5) * 2 * maxDeg;
        const rx = (0.5 - py) * 2 * maxDeg;

        node.style.willChange = 'transform';
        node.style.transition = '';
        node.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
        node.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
        node.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
      });
    },
    [maxDeg],
  );

  const onPointerLeave = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    posRef.current = null;

    const el = ref.current;
    if (!el) return;
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }

    if (!canTilt()) {
      el.style.transform = '';
      el.style.transition = '';
      el.style.willChange = '';
      return;
    }

    el.style.transition = 'transform 0.25s ease-out';
    el.style.transform = '';
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null;
      if (!ref.current) return;
      ref.current.style.transition = '';
      ref.current.style.willChange = '';
    }, 260);
  }, []);

  return { ref, onPointerMove, onPointerLeave };
}
