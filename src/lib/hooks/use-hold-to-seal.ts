"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { triggerHaptic } from "@/lib/sfx";

interface UseHoldToSealOptions {
  onSeal: () => void;
  onQuickTap?: () => void;
  disabled?: boolean;
  durationMs?: number;
}

export function useHoldToSeal({
  onSeal,
  onQuickTap,
  disabled = false,
  durationMs = 320,
}: UseHoldToSealOptions) {
  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [justSealed, setJustSealed] = useState(false);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const holdingRef = useRef(false);
  const sealedDuringGestureRef = useRef(false);
  const cancelledByMoveRef = useRef(false);

  const stopAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    holdingRef.current = false;
    setIsHolding(false);
    setProgress(0);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const tick = useCallback(() => {
    if (!holdingRef.current) return;
    const elapsed = performance.now() - startTimeRef.current;
    const next = Math.min(1, elapsed / durationMs);
    setProgress(next);

    if (next >= 1) {
      holdingRef.current = false;
      sealedDuringGestureRef.current = true;
      setIsHolding(false);
      setProgress(0);
      setJustSealed(true);
      triggerHaptic("seal");
      onSeal();
      window.setTimeout(() => setJustSealed(false), 260);
      return;
    }

    rafRef.current = requestAnimationFrame(tick);
  }, [durationMs, onSeal]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (disabled) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("button, a, input, select, textarea")) {
        return;
      }

      sealedDuringGestureRef.current = false;
      cancelledByMoveRef.current = false;
      startPointRef.current = { x: e.clientX, y: e.clientY };
      startTimeRef.current = performance.now();
      holdingRef.current = true;
      setIsHolding(true);
      setProgress(0.02);
      rafRef.current = requestAnimationFrame(tick);
    },
    [disabled, tick]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!holdingRef.current || !startPointRef.current) return;
      const dx = Math.abs(e.clientX - startPointRef.current.x);
      const dy = Math.abs(e.clientY - startPointRef.current.y);
      if (dx > 10 || dy > 10) {
        cancelledByMoveRef.current = true;
        stopAnimation();
      }
    },
    [stopAnimation]
  );

  const onPointerUp = useCallback(() => {
    if (sealedDuringGestureRef.current) {
      sealedDuringGestureRef.current = false;
      startPointRef.current = null;
      return;
    }
    const wasHolding = holdingRef.current;
    const moved = cancelledByMoveRef.current;
    stopAnimation();
    startPointRef.current = null;
    if (wasHolding && !moved) {
      onQuickTap?.();
    }
  }, [onQuickTap, stopAnimation]);

  const onPointerCancel = useCallback(() => {
    cancelledByMoveRef.current = true;
    startPointRef.current = null;
    stopAnimation();
  }, [stopAnimation]);

  const onPointerLeave = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === "mouse" && holdingRef.current) {
        cancelledByMoveRef.current = true;
        startPointRef.current = null;
        stopAnimation();
      }
    },
    [stopAnimation]
  );

  return {
    progress,
    isHolding,
    justSealed,
    bind: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onPointerLeave,
    },
  };
}
