import { secureSessionStorage } from '@/auth/secureStorage';
import type { NotificationApiResponse } from '@/services/api/api.types';
import { NOTIFICATIONS_SOCKET_URL, toNotification } from '@/services/api/notifications.api';
import type { AppNotification } from '@/types/notification';

/**
 * React Native's WebSocket also takes handshake headers (a third argument), which the
 * DOM typings don't know about.
 */
const NativeWebSocket = WebSocket as unknown as new (
  url: string,
  protocols: string | string[] | undefined,
  options: { headers: Record<string, string> },
) => WebSocket;

/** The server closes with this when the access token is missing, invalid or expired. */
const CLOSE_UNAUTHORIZED = 4401;
/** Waits 1 s, 2 s, 4 s… up to this between reconnects. */
const MAX_RECONNECT_DELAY = 30_000;
/** A socket that stayed open this long was healthy: start the waits over. */
const HEALTHY_AFTER = 10_000;

interface SocketHandlers {
  /** A notification just arrived. */
  onNotification: (notification: AppNotification) => void;
  /** Connected (or reconnected): catch up on anything missed while offline. */
  onOpen: () => void;
  /** The token was refused: refresh it, so the next attempt uses a new one. */
  onUnauthorized: () => Promise<void>;
}

/**
 * Opens the live notifications socket (`ws/notifications/`) and keeps it open,
 * reconnecting with growing waits. Returns a function that closes it for good.
 *
 * The access token goes in the handshake's `Authorization` header, never in the URL,
 * so it doesn't end up in logs. The server closes the socket when the token expires;
 * it's then refreshed and the socket reopened.
 */
export function openNotificationSocket(handlers: SocketHandlers): () => void {
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let isStopped = false;
  let attempt = 0;

  const reconnectLater = () => {
    if (isStopped) return;
    const delay = Math.min(MAX_RECONNECT_DELAY, 1_000 * 2 ** attempt);
    attempt += 1;
    timer = setTimeout(() => void connect(), delay);
  };

  const connect = async () => {
    const token = await secureSessionStorage.getAccessToken();
    if (isStopped) return;
    if (!token) {
      reconnectLater();
      return;
    }

    const opened = Date.now();
    const ws = new NativeWebSocket(NOTIFICATIONS_SOCKET_URL, undefined, {
      headers: { Authorization: `Bearer ${token}` },
    });
    socket = ws;

    ws.onopen = () => handlers.onOpen();
    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as {
          type?: string;
          notification?: NotificationApiResponse;
        };
        if (message.type === 'notification' && message.notification) {
          handlers.onNotification(toNotification(message.notification));
        }
      } catch {
        // Not ours; ignore it.
      }
    };
    ws.onclose = (event) => {
      socket = null;
      if (isStopped) return;
      if (Date.now() - opened > HEALTHY_AFTER) attempt = 0;
      if (event.code === CLOSE_UNAUTHORIZED) {
        handlers.onUnauthorized().catch(() => undefined).finally(reconnectLater);
      } else {
        reconnectLater();
      }
    };
    // `onclose` always follows an error, and reconnects.
    ws.onerror = () => undefined;
  };

  void connect();

  return () => {
    isStopped = true;
    if (timer) clearTimeout(timer);
    socket?.close();
  };
}
