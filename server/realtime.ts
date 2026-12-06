import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { getUserByToken } from './auth.ts';
import { db } from './db.ts';

interface AuthedSocket extends WebSocket {
  userId?: string;
  username?: string;
  liveStreamId?: string;
}

const userSockets = new Map<string, Set<AuthedSocket>>();

export function initRealtime(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: AuthedSocket, req) => {
    // Support token via query param or cookie on upgrade
    const url = new URL(req.url || '/', 'http://localhost');
    let token = url.searchParams.get('token') || '';
    if (!token && req.headers.cookie) {
      const parts = req.headers.cookie.split(';').map(c => c.trim());
      for (const p of parts) {
        if (p.startsWith('wow_session=')) {
          token = decodeURIComponent(p.slice('wow_session='.length));
        }
      }
    }

    const user = getUserByToken(token);
    if (!user) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    ws.userId = user.id;
    ws.username = user.username;

    if (!userSockets.has(user.id)) {
      userSockets.set(user.id, new Set());
    }
    userSockets.get(user.id)!.add(ws);

    // Mark user online
    db.prepare(`UPDATE users SET online_status = 1, last_seen_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), user.id);

    if (user.showOnlineStatus) {
      broadcastAll({ type: 'presence:update', userId: user.id, online: true });
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        handleSocketEvent(ws, msg);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      const set = userSockets.get(user.id);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(user.id);
          db.prepare(`UPDATE users SET online_status = 0, last_seen_at = ? WHERE id = ?`)
            .run(new Date().toISOString(), user.id);
          if (user.showOnlineStatus) {
            broadcastAll({ type: 'presence:update', userId: user.id, online: false, lastSeenAt: new Date().toISOString() });
          }
        }
      }
      if (ws.liveStreamId) {
        leaveLiveRoom(ws, ws.liveStreamId);
      }
    });
  });

  return wss;
}

function handleSocketEvent(ws: AuthedSocket, msg: any) {
  if (!ws.userId) return;

  switch (msg.type) {
    case 'chat:typing': {
      const { conversationId, isTyping } = msg;
      if (!conversationId) return;
      const members = db.prepare(`SELECT user_id FROM conversation_members WHERE conversation_id = ?`).all(conversationId) as { user_id: string }[];
      for (const m of members) {
        if (m.user_id !== ws.userId) {
          emitToUser(m.user_id, {
            type: 'chat:typing',
            conversationId,
            userId: ws.userId,
            username: ws.username,
            isTyping: Boolean(isTyping),
          });
        }
      }
      break;
    }
    case 'call:signal': {
      // Forward WebRTC signaling (offer / answer / ice / hangup / reject / toggle)
      const { targetUserId, callId, signalType, payload } = msg;
      if (!targetUserId) return;
      emitToUser(targetUserId, {
        type: 'call:signal',
        fromUserId: ws.userId,
        callId,
        signalType,
        payload,
      });
      break;
    }
    case 'live:join': {
      const { streamId } = msg;
      if (!streamId) return;
      ws.liveStreamId = streamId;
      const count = countLiveViewers(streamId);
      db.prepare(`UPDATE live_streams SET viewer_count = ? WHERE id = ?`).run(count, streamId);
      broadcastLiveRoom(streamId, { type: 'live:viewer_count', streamId, viewerCount: count });
      break;
    }
    case 'live:leave': {
      const { streamId } = msg;
      if (streamId) {
        leaveLiveRoom(ws, streamId);
      }
      break;
    }
  }
}

function countLiveViewers(streamId: string): number {
  let count = 0;
  for (const sockets of userSockets.values()) {
    for (const s of sockets) {
      if (s.liveStreamId === streamId && s.readyState === WebSocket.OPEN) {
        count += 1;
        break;
      }
    }
  }
  return Math.max(1, count);
}

function leaveLiveRoom(ws: AuthedSocket, streamId: string) {
  ws.liveStreamId = undefined;
  const count = countLiveViewers(streamId);
  db.prepare(`UPDATE live_streams SET viewer_count = ? WHERE id = ? AND status = 'live'`).run(count, streamId);
  broadcastLiveRoom(streamId, { type: 'live:viewer_count', streamId, viewerCount: count });
}

export function emitToUser(userId: string, payload: unknown) {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const data = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  }
}

export function broadcastConversation(conversationId: string, payload: unknown) {
  const members = db.prepare(`SELECT user_id FROM conversation_members WHERE conversation_id = ?`).all(conversationId) as { user_id: string }[];
  for (const m of members) {
    emitToUser(m.user_id, payload);
  }
}

export function broadcastLiveRoom(streamId: string, payload: unknown) {
  const data = JSON.stringify(payload);
  for (const sockets of userSockets.values()) {
    for (const ws of sockets) {
      if (ws.liveStreamId === streamId && ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    }
  }
}

export function broadcastAll(payload: unknown) {
  const data = JSON.stringify(payload);
  for (const sockets of userSockets.values()) {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    }
  }
}
