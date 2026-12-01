import { useCallback, useEffect, useState } from 'react';
import type { IncomingHookPayload, OfficeSnapshot } from '../../shared/types.ts';

export function useOfficeSocket() {
  const [snapshot, setSnapshot] = useState<OfficeSnapshot | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        if (!unmounted) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'snapshot') {
            setSnapshot(msg.data as OfficeSnapshot);
          }
        } catch {
          // ignore malformed payload
        }
      };
    };

    // Fallback initial fetch in case WS takes a moment
    fetch('/api/snapshot')
      .then((r) => r.json())
      .then((data: OfficeSnapshot) => setSnapshot(data))
      .catch(() => {});

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const answerQuestion = useCallback(async (questionId: string, answer: string) => {
    await fetch(`/api/questions/${questionId}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer }),
    });
  }, []);

  const toggleSimulator = useCallback(async () => {
    await fetch('/api/simulator/toggle', { method: 'POST' });
  }, []);

  const sendHookEvent = useCallback(async (payload: IncomingHookPayload) => {
    await fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }, []);

  return {
    snapshot,
    connected,
    answerQuestion,
    toggleSimulator,
    sendHookEvent,
  };
}
