import { useEffect, useRef } from 'react';
import { connectWebSocket, disconnectWebSocket } from './wsClient';
import { useRealtimeStore } from '../stores/realtimeStore';

export function useRealtime(): void {
  useEffect(() => {
    connectWebSocket();
    return () => {
      disconnectWebSocket();
    };
  }, []);
}

export function useBeatTicker(decayMs: number = 150): void {
  const lastTime = useRef(performance.now());

  useEffect(() => {
    let animationId: number;

    const tick = () => {
      const now = performance.now();
      const dt = now - lastTime.current;
      lastTime.current = now;

      useRealtimeStore.getState().tick(dt, decayMs);

      animationId = requestAnimationFrame(tick);
    };

    animationId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animationId);
    };
  }, [decayMs]);
}
