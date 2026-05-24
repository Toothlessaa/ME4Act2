import { useEffect, useRef } from 'react';

export const useGameLoop = (isRunning: boolean, onTick: (deltaMs: number) => void) => {
  const frameRef = useRef<number | null>(null);
  const previousTimeRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isRunning) {
      if (frameRef.current) {
        cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = null;
      previousTimeRef.current = null;
      return;
    }

    const loop = (timestamp: number) => {
      if (previousTimeRef.current !== null) {
        onTick(timestamp - previousTimeRef.current);
      }
      previousTimeRef.current = timestamp;
      frameRef.current = requestAnimationFrame(loop);
    };

    frameRef.current = requestAnimationFrame(loop);

    return () => {
      if (frameRef.current) {
        cancelAnimationFrame(frameRef.current);
      }
      frameRef.current = null;
      previousTimeRef.current = null;
    };
  }, [isRunning, onTick]);
};
