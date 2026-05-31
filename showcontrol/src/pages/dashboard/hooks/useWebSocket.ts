import { useEffect, useRef, useCallback } from 'react';
import type { ConnectionStatus, OscMessage } from '../types';

interface UseWebSocketOptions {
  onMessage: (data: OscMessage) => void;
  onConnectionChange: (connectionStatus: ConnectionStatus) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isOscMessage(value: unknown): value is OscMessage {
  if (!isRecord(value)) return false;
  return (
    typeof value.address === 'string' &&
    (typeof value.value === 'number' || typeof value.value === 'string')
  );
}

export function useWebSocket({ onMessage, onConnectionChange }: UseWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);

  const connect = useCallback(() => {
    onConnectionChange('connecting');
    // Use the same host as the page is served from
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.hostname}:3000`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      onConnectionChange('connected');
    };

    ws.onclose = () => {
      onConnectionChange('connecting');
      // Reconnect after 2 seconds
      reconnectTimeoutRef.current = window.setTimeout(connect, 2000);
    };

    ws.onerror = () => {
      onConnectionChange('connecting');
      ws.close();
    };

    ws.onmessage = (event) => {
      try {
        const parsed: unknown = JSON.parse(event.data);
        if (isOscMessage(parsed)) {
          onMessage(parsed);
        }
      } catch (e) {
        console.error('Failed to parse message:', e);
      }
    };
  }, [onMessage, onConnectionChange]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);
}
