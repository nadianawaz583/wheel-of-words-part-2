import { Router } from 'express';
import { db } from '../db.ts';
import { AuthRequest, generateId, hashPassword, mapUserRow, requireAdmin, requireAuth, verifyPassword } from '../auth.ts';
import { broadcastConversation, broadcastLiveRoom, emitToUser } from '../realtime.ts';

export const chatAndLiveRoutes = Router();

// --- INSTANT MESSAGING ---

chatAndLiveRoutes.get('/conversations', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const rows = db.prepare(`
    SELECT c.*, cm.is_pinned, cm.is_archived, cm.is_muted, cm.is_request
    FROM conversations c
    JOIN conversation_members cm ON cm.conversation_id = c.id
    WHERE cm.user_id = ?
    ORDER BY cm.is_pinned DESC, c.created_at DESC
  `).all(me.id) as any[];

  const now = new Date().toISOString();
  const conversations = rows.map(c => {
    const members = db.prepare(`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified, u.online_status, u.show_online_status, u.show_last_seen, u.last_seen_at, cm.role
      FROM conversation_members cm JOIN users u ON u.id = cm.user_id
      WHERE cm.conversation_id = ?
    `).all(c.id) as any[];

    const lastMsg = db.prepare(`
      SELECT * FROM messages WHERE conversation_id = ? AND is_deleted = 0 AND (expires_at IS NULL OR expires_at > ?)
      ORDER BY created_at DESC LIMIT 1
    `).get(c.id, now) as any;

    const unreadCount = (db.prepare(`
      SELECT COUNT(*) as c FROM messages
      WHERE conversation_id = ? AND sender_id != ? AND status != 'read' AND is_deleted = 0
    `).get(c.id, me.id) as any).c;

    const peer = !c.is_group ? members.find(m => m.id !== me.id) : null;

    return {
      id: c.id,
      isGroup: Boolean(c.is_group),
      title: c.is_group ? c.title : (peer?.display_name || 'Direct Chat'),
      avatarUrl: c.is_group ? c.avatar_url : (peer?.avatar_url || ''),
      disappearingSeconds: c.disappearing_seconds,
      isPinned: Boolean(c.is_pinned),
      isArchived: Boolean(c.is_archived),
      isMuted: Boolean(c.is_muted),
      isRequest: Boolean(c.is_request),
      unreadCount,
      peerOnline: peer ? (peer.show_online_status ? Boolean(peer.online_status) : false) : false,
      peerLastSeen: peer ? (peer.show_last_seen ? peer.last_seen_at : '') : '',
      members: members.map(m => ({
        id: m.id,
        username: m.username,
        displayName: m.display_name,
        avatarUrl: m.avatar_url,
        isVerified: Boolean(m.is_verified),
        onlineStatus: m.show_online_status ? Boolean(m.online_status) : false,
        role: m.role,
      })),
      lastMessage: lastMsg ? {
        id: lastMsg.id,
        content: lastMsg.content,
        msgType: lastMsg.msg_type,
        senderId: lastMsg.sender_id,
        status: lastMsg.status,
        createdAt: lastMsg.created_at,
      } : null,
    };
  });

  // Sort by latest message timestamp while keeping pinned chats first
  conversations.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    const ta = a.lastMessage?.createdAt || '';
    const tb = b.lastMessage?.createdAt || '';
    return tb.localeCompare(ta);
  });

  return res.json({ conversations });
});

// Create or get 1:1 or Group conversation
chatAndLiveRoutes.post('/conversations', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const { memberIds, isGroup, title } = req.body || {};
  const ids: string[] = Array.from(new Set([me.id, ...(Array.isArray(memberIds) ? memberIds : [])]));
  if (ids.length < 2) return res.status(400).json({ error: 'Select at least one participant' });

  if (!isGroup && ids.length === 2) {
    const peerId = ids.find(i => i !== me.id)!;
    const peer = db.prepare(`SELECT id, message_privacy FROM users WHERE id = ?`).get(peerId) as any;
    if (!peer) return res.status(404).json({ error: 'Recipient not found' });

    const blocked = db.prepare(`SELECT 1 FROM user_safety WHERE ((user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)) AND relation_type = 'block'`)
      .get(me.id, peerId, peerId, me.id);
    if (blocked) return res.status(403).json({ error: 'Messaging unavailable due to block settings' });

    // Check existing 1:1 conversation
    const existing = db.prepare(`
      SELECT c.id FROM conversations c
      JOIN conversation_members m1 ON m1.conversation_id = c.id AND m1.user_id = ?
      JOIN conversation_members m2 ON m2.conversation_id = c.id AND m2.user_id = ?
      WHERE c.is_group = 0 LIMIT 1
    `).get(me.id, peerId) as any;

    if (existing) {
      return res.json({ conversationId: existing.id });
    }

    if (peer.message_privacy === 'nobody') {
      return res.status(403).json({ error: 'This user has disabled incoming direct messages' });
    }
  }

  const convId = generateId('cnv');
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO conversations (id, is_group, title, created_by, created_at) VALUES (?, ?, ?, ?, ?)`)
    .run(convId, isGroup ? 1 : 0, String(title || '').slice(0, 60), me.id, now);

  const insertMem = db.prepare(`INSERT INTO conversation_members (conversation_id, user_id, role, is_request, joined_at) VALUES (?, ?, ?, ?, ?)`);
  for (const uid of ids) {
    let isReq = 0;
    if (uid !== me.id && !isGroup) {
      const follows = db.prepare(`SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? AND status = 'accepted'`).get(uid, me.id);
      if (!follows) isReq = 1;
    }
    insertMem.run(convId, uid, uid === me.id ? 'admin' : 'member', isReq, now);
  }

  return res.status(201).json({ conversationId: convId });
});

chatAndLiveRoutes.patch('/conversations/:id', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const convId = req.params.id;
  const { isPinned, isArchived, isMuted, acceptRequest, disappearingSeconds } = req.body || {};

  if (disappearingSeconds !== undefined) {
    db.prepare(`UPDATE conversations SET disappearing_seconds = ? WHERE id = ?`).run(Math.max(0, Number(disappearingSeconds)), convId);
  }

  db.prepare(`
    UPDATE conversation_members SET
      is_pinned = COALESCE(?, is_pinned),
      is_archived = COALESCE(?, is_archived),
      is_muted = COALESCE(?, is_muted),
      is_request = CASE WHEN ? = 1 THEN 0 ELSE is_request END
    WHERE conversation_id = ? AND user_id = ?
  `).run(
    isPinned !== undefined ? (isPinned ? 1 : 0) : null,
    isArchived !== undefined ? (isArchived ? 1 : 0) : null,
    isMuted !== undefined ? (isMuted ? 1 : 0) : null,
    acceptRequest ? 1 : 0,
    convId,
    me.id
  );
  return res.json({ ok: true });
});

chatAndLiveRoutes.get('/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const convId = req.params.id;
  const member = db.prepare(`SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?`).get(convId, me.id);
  if (!member) return res.status(403).json({ error: 'Not a member of this conversation' });

  const q = String(req.query.q || '').trim();
  const now = new Date().toISOString();

  // Mark incoming messages as read
  const updated = db.prepare(`UPDATE messages SET status = 'read' WHERE conversation_id = ? AND sender_id != ? AND status != 'read'`).run(convId, me.id);
  if (updated.changes > 0) {
    broadcastConversation(convId, { type: 'chat:read', conversationId: convId, readerId: me.id });
  }

  const rows = q
    ? (db.prepare(`
        SELECT m.*, u.username, u.display_name, u.avatar_url
        FROM messages m JOIN users u ON u.id = m.sender_id
        WHERE m.conversation_id = ? AND (m.expires_at IS NULL OR m.expires_at > ?) AND LOWER(m.content) LIKE ?
        ORDER BY m.created_at ASC
      `).all(convId, now, `%${q.toLowerCase()}%`) as any[])
    : (db.prepare(`
        SELECT m.*, u.username, u.display_name, u.avatar_url
        FROM messages m JOIN users u ON u.id = m.sender_id
        WHERE m.conversation_id = ? AND (m.expires_at IS NULL OR m.expires_at > ?)
        ORDER BY m.created_at ASC
      `).all(convId, now) as any[]);

  const messages = rows.map(m => ({
    id: m.id,
    conversationId: m.conversation_id,
    senderId: m.sender_id,
    sender: { id: m.sender_id, username: m.username, displayName: m.display_name, avatarUrl: m.avatar_url },
    content: m.is_deleted ? 'Message deleted' : m.content,
    msgType: m.msg_type,
    mediaUrl: m.is_deleted ? '' : m.media_url,
    fileName: m.file_name,
    replyToId: m.reply_to_id,
    forwardedFromId: m.forwarded_from_id,
    reactions: JSON.parse(m.reactions_json || '{}'),
    status: m.status,
    isEdited: Boolean(m.is_edited),
    isDeleted: Boolean(m.is_deleted),
    expiresAt: m.expires_at,
    createdAt: m.created_at,
  }));

  return res.json({ messages });
});

chatAndLiveRoutes.post('/conversations/:id/messages', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const convId = req.params.id;
  const member = db.prepare(`SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?`).get(convId, me.id);
  if (!member) return res.status(403).json({ error: 'Not authorized' });

  const conv = db.prepare(`SELECT disappearing_seconds FROM conversations WHERE id = ?`).get(convId) as any;
  const { content, msgType, mediaUrl, fileName, replyToId, forwardedFromId } = req.body || {};
  if (!content && !mediaUrl) return res.status(400).json({ error: 'Message content required' });

  const id = generateId('msg');
  const now = new Date();
  const expiresAt = conv?.disappearing_seconds > 0
    ? new Date(now.getTime() + conv.disappearing_seconds * 1000).toISOString()
    : null;

  db.prepare(`
    INSERT INTO messages (
      id, conversation_id, sender_id, content, msg_type, media_url, file_name,
      reply_to_id, forwarded_from_id, status, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'delivered', ?, ?)
  `).run(
    id, convId, me.id, String(content || '').slice(0, 4000),
    msgType || 'text', String(mediaUrl || ''), String(fileName || '').slice(0, 120),
    replyToId || null, forwardedFromId || null, expiresAt, now.toISOString()
  );

  const payload = {
    id,
    conversationId: convId,
    senderId: me.id,
    sender: { id: me.id, username: me.username, displayName: me.displayName, avatarUrl: me.avatarUrl },
    content: String(content || ''),
    msgType: msgType || 'text',
    mediaUrl: String(mediaUrl || ''),
    fileName: String(fileName || ''),
    replyToId: replyToId || null,
    forwardedFromId: forwardedFromId || null,
    reactions: {},
    status: 'delivered',
    isEdited: false,
    isDeleted: false,
    expiresAt,
    createdAt: now.toISOString(),
  };

  broadcastConversation(convId, { type: 'chat:message', message: payload });

  // Notify other non-muted members
  const others = db.prepare(`SELECT user_id, is_muted FROM conversation_members WHERE conversation_id = ? AND user_id != ?`).all(convId, me.id) as any[];
  for (const o of others) {
    if (!o.is_muted) {
      emitToUser(o.user_id, {
        type: 'notification:new',
        notification: {
          id: generateId('ntf'),
          type: 'message',
          entityId: convId,
          title: `Message from @${me.username}`,
          body: String(content || `Sent a ${msgType || 'media'}`).slice(0, 80),
          isRead: false,
          createdAt: now.toISOString(),
          actor: { id: me.id, username: me.username, displayName: me.displayName, avatarUrl: me.avatarUrl, isVerified: me.isVerified },
        },
      });
    }
  }

  return res.status(201).json({ message: payload });
});

chatAndLiveRoutes.patch('/messages/:messageId', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(req.params.messageId) as any;
  if (!msg) return res.status(404).json({ error: 'Message not found' });

  const { content, reaction, deleteForAll } = req.body || {};

  if (reaction) {
    const reactions = JSON.parse(msg.reactions_json || '{}');
    reactions[reaction] = reactions[reaction] || [];
    if (reactions[reaction].includes(me.id)) {
      reactions[reaction] = reactions[reaction].filter((u: string) => u !== me.id);
      if (reactions[reaction].length === 0) delete reactions[reaction];
    } else {
      reactions[reaction].push(me.id);
    }
    db.prepare(`UPDATE messages SET reactions_json = ? WHERE id = ?`).run(JSON.stringify(reactions), msg.id);
    broadcastConversation(msg.conversation_id, { type: 'chat:reaction', conversationId: msg.conversation_id, messageId: msg.id, reactions });
    return res.json({ reactions });
  }

  if (msg.sender_id !== me.id) return res.status(403).json({ error: 'Only sender can edit or delete' });

  if (deleteForAll) {
    db.prepare(`UPDATE messages SET is_deleted = 1, content = '', media_url = '' WHERE id = ?`).run(msg.id);
    broadcastConversation(msg.conversation_id, { type: 'chat:delete', conversationId: msg.conversation_id, messageId: msg.id });
    return res.json({ ok: true });
  }

  if (content !== undefined) {
    const clean = String(content).trim().slice(0, 4000);
    db.prepare(`UPDATE messages SET content = ?, is_edited = 1 WHERE id = ?`).run(clean, msg.id);
    broadcastConversation(msg.conversation_id, { type: 'chat:edit', conversationId: msg.conversation_id, messageId: msg.id, content: clean });
    return res.json({ content: clean });
  }

  return res.json({ ok: true });
});

// --- VOICE & VIDEO CALLS ---

chatAndLiveRoutes.get('/calls', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const rows = db.prepare(`
    SELECT c.*,
      u1.username as caller_username, u1.display_name as caller_name, u1.avatar_url as caller_avatar,
      u2.username as callee_username, u2.display_name as callee_name, u2.avatar_url as callee_avatar
    FROM calls c
    JOIN users u1 ON u1.id = c.caller_id
    JOIN users u2 ON u2.id = c.callee_id
    WHERE c.caller_id = ? OR c.callee_id = ?
    ORDER BY c.created_at DESC LIMIT 40
  `).all(me.id, me.id) as any[];

  return res.json({
    calls: rows.map(r => ({
      id: r.id,
      callType: r.call_type,
      status: r.status,
      durationSeconds: r.duration_seconds,
      createdAt: r.created_at,
      isOutgoing: r.caller_id === me.id,
      peer: r.caller_id === me.id
        ? { id: r.callee_id, username: r.callee_username, displayName: r.callee_name, avatarUrl: r.callee_avatar }
        : { id: r.caller_id, username: r.caller_username, displayName: r.caller_name, avatarUrl: r.caller_avatar },
    })),
  });
});

chatAndLiveRoutes.post('/calls', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const { calleeId, callType, conversationId } = req.body || {};
  if (!calleeId) return res.status(400).json({ error: 'Recipient required' });

  const id = generateId('cal');
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO calls (id, caller_id, callee_id, conversation_id, call_type, status, duration_seconds, created_at) VALUES (?, ?, ?, ?, ?, 'ringing', 0, ?)`)
    .run(id, me.id, calleeId, conversationId || null, callType || 'video', now);

  emitToUser(calleeId, {
    type: 'call:incoming',
    call: {
      id,
      callType: callType || 'video',
      caller: { id: me.id, username: me.username, displayName: me.displayName, avatarUrl: me.avatarUrl },
    },
  });

  return res.status(201).json({ callId: id });
});

chatAndLiveRoutes.patch('/calls/:id', requireAuth, (req: AuthRequest, res) => {
  const { status, durationSeconds } = req.body || {};
  db.prepare(`UPDATE calls SET status = COALESCE(?, status), duration_seconds = COALESCE(?, duration_seconds) WHERE id = ?`)
    .run(status || null, durationSeconds !== undefined ? Number(durationSeconds) : null, req.params.id);
  return res.json({ ok: true });
});

// --- LIVE STREAMING ---

chatAndLiveRoutes.get('/live', (_req, res) => {
  const rows = db.prepare(`
    SELECT l.*, u.username, u.display_name, u.avatar_url, u.is_verified
    FROM live_streams l JOIN users u ON u.id = l.host_id
    WHERE l.status = 'live'
    ORDER BY l.started_at DESC
  `).all() as any[];

  return res.json({
    streams: rows.map(r => ({
      id: r.id,
      title: r.title,
      category: r.category,
      viewerCount: r.viewer_count,
      guestIds: JSON.parse(r.guest_ids_json || '[]'),
      startedAt: r.started_at,
      host: {
        id: r.host_id,
        username: r.username,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        isVerified: Boolean(r.is_verified),
      },
    })),
  });
});

chatAndLiveRoutes.post('/live', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const { title, category } = req.body || {};
  const id = generateId('liv');
  const now = new Date().toISOString();

  db.prepare(`INSERT INTO live_streams (id, host_id, title, category, status, viewer_count, started_at) VALUES (?, ?, ?, ?, 'live', 1, ?)`)
    .run(id, me.id, String(title || `${me.displayName}'s Live Session`).slice(0, 100), String(category || 'Creative'), now);

  // Notify followers
  const followers = db.prepare(`SELECT follower_id FROM follows WHERE following_id = ? AND status = 'accepted'`).all(me.id) as any[];
  for (const f of followers) {
    const ntfId = generateId('ntf');
    db.prepare(`INSERT INTO notifications (id, user_id, actor_id, type, entity_id, title, body, is_read, created_at) VALUES (?, ?, ?, 'live', ?, ?, ?, 0, ?)`)
      .run(ntfId, f.follower_id, me.id, id, 'Live Now', `@${me.username} started a live broadcast`, now);
    emitToUser(f.follower_id, {
      type: 'notification:new',
      notification: {
        id: ntfId,
        type: 'live',
        entityId: id,
        title: 'Live Now',
        body: `@${me.username} started a live broadcast`,
        isRead: false,
        createdAt: now,
        actor: { id: me.id, username: me.username, displayName: me.displayName, avatarUrl: me.avatarUrl, isVerified: me.isVerified },
      },
    });
  }

  return res.status(201).json({ id, title: title || `${me.displayName}'s Live Session` });
});

chatAndLiveRoutes.get('/live/:id/comments', (req, res) => {
  const rows = db.prepare(`
    SELECT c.*, u.username, u.display_name, u.avatar_url
    FROM live_comments c JOIN users u ON u.id = c.user_id
    WHERE c.stream_id = ? ORDER BY c.created_at ASC LIMIT 80
  `).all(req.params.id) as any[];
  return res.json({
    comments: rows.map(r => ({
      id: r.id,
      content: r.content,
      reaction: r.reaction,
      createdAt: r.created_at,
      user: { id: r.user_id, username: r.username, displayName: r.display_name, avatarUrl: r.avatar_url },
    })),
  });
});

chatAndLiveRoutes.post('/live/:id/comments', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const { content, reaction } = req.body || {};
  const id = generateId('lcm');
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO live_comments (id, stream_id, user_id, content, reaction, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(id, req.params.id, me.id, String(content || '').slice(0, 300), String(reaction || ''), now);

  const comment = {
    id,
    streamId: req.params.id,
    content: String(content || ''),
    reaction: String(reaction || ''),
    createdAt: now,
    user: { id: me.id, username: me.username, displayName: me.displayName, avatarUrl: me.avatarUrl },
  };
  broadcastLiveRoom(req.params.id, { type: 'live:comment', comment });
  return res.status(201).json({ comment });
});

chatAndLiveRoutes.post('/live/:id/invite', requireAuth, (req: AuthRequest, res) => {
  const { guestUsername } = req.body || {};
  const stream = db.prepare(`SELECT * FROM live_streams WHERE id = ? AND host_id = ?`).get(req.params.id, req.user!.id) as any;
  if (!stream) return res.status(403).json({ error: 'Only host can invite guests' });
  const guest = db.prepare(`SELECT id, username FROM users WHERE LOWER(username) = ?`).get(String(guestUsername || '').toLowerCase()) as any;
  if (!guest) return res.status(404).json({ error: 'User not found' });

  const guests: string[] = JSON.parse(stream.guest_ids_json || '[]');
  if (!guests.includes(guest.username)) guests.push(guest.username);
  db.prepare(`UPDATE live_streams SET guest_ids_json = ? WHERE id = ?`).run(JSON.stringify(guests), stream.id);
  broadcastLiveRoom(stream.id, { type: 'live:guest_joined', streamId: stream.id, guestUsername: guest.username });
  return res.json({ guestIds: guests });
});

chatAndLiveRoutes.post('/live/:id/end', requireAuth, (req: AuthRequest, res) => {
  const stream = db.prepare(`SELECT * FROM live_streams WHERE id = ? AND host_id = ?`).get(req.params.id, req.user!.id) as any;
  if (!stream) return res.status(403).json({ error: 'Only host can end stream' });
  const { saveReplay } = req.body || {};
  const now = new Date().toISOString();

  let savedPostId = null;
  if (saveReplay) {
    savedPostId = generateId('pst');
    db.prepare(`
      INSERT INTO posts (id, author_id, caption, media_json, hashtags_json, mentions_json, location, views_count, created_at)
      VALUES (?, ?, ?, ?, ?, '[]', 'Live Replay', ?, ?)
    `).run(
      savedPostId,
      req.user!.id,
      `Live Session Replay: ${stream.title} #live #wheelofwords`,
      JSON.stringify([{ url: req.user!.coverUrl || '/src/assets/images/story_alpine_sunrise_1796381434780.jpg', type: 'image', filter: 'cinematic' }]),
      JSON.stringify(['live', 'replay']),
      stream.viewer_count,
      now
    );
  }

  db.prepare(`UPDATE live_streams SET status = 'ended', ended_at = ?, saved_post_id = ? WHERE id = ?`)
    .run(now, savedPostId, stream.id);
  broadcastLiveRoom(stream.id, { type: 'live:ended', streamId: stream.id });
  return res.json({ ok: true, savedPostId });
});

// --- NOTIFICATIONS ---

chatAndLiveRoutes.get('/notifications', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const rows = db.prepare(`
    SELECT n.*, u.username, u.display_name, u.avatar_url, u.is_verified
    FROM notifications n LEFT JOIN users u ON u.id = n.actor_id
    WHERE n.user_id = ? ORDER BY n.created_at DESC LIMIT 50
  `).all(me.id) as any[];

  const prefs = db.prepare(`SELECT * FROM notification_prefs WHERE user_id = ?`).get(me.id) as any;
  const unreadCount = rows.filter(r => !r.is_read).length;

  // Check if any followed creators have a birthday matching today's MM-DD
  const todayMmDd = new Date().toISOString().slice(5, 10);
  const birthdays = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.avatar_url
    FROM follows f JOIN users u ON u.id = f.following_id
    WHERE f.follower_id = ? AND f.status = 'accepted' AND substr(u.birthday, 6, 5) = ?
  `).all(me.id, todayMmDd) as any[];

  return res.json({
    unreadCount,
    notifications: rows.map(r => ({
      id: r.id,
      type: r.type,
      entityId: r.entity_id,
      title: r.title,
      body: r.body,
      isRead: Boolean(r.is_read),
      createdAt: r.created_at,
      actor: r.actor_id ? {
        id: r.actor_id,
        username: r.username,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        isVerified: Boolean(r.is_verified),
      } : null,
    })),
    birthdays: birthdays.map(b => ({ id: b.id, username: b.username, displayName: b.display_name, avatarUrl: b.avatar_url })),
    preferences: prefs || { likes: 1, comments: 1, follows: 1, mentions: 1, messages: 1, calls: 1, live: 1 },
  });
});

chatAndLiveRoutes.post('/notifications/read', requireAuth, (req: AuthRequest, res) => {
  const { id } = req.body || {};
  if (id) {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(id, req.user!.id);
  } else {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.id);
  }
  return res.json({ ok: true });
});

chatAndLiveRoutes.patch('/notifications/preferences', requireAuth, (req: AuthRequest, res) => {
  const p = req.body || {};
  db.prepare(`
    UPDATE notification_prefs SET
      likes = COALESCE(?, likes),
      comments = COALESCE(?, comments),
      follows = COALESCE(?, follows),
      mentions = COALESCE(?, mentions),
      messages = COALESCE(?, messages),
      calls = COALESCE(?, calls),
      live = COALESCE(?, live)
    WHERE user_id = ?
  `).run(
    p.likes !== undefined ? (p.likes ? 1 : 0) : null,
    p.comments !== undefined ? (p.comments ? 1 : 0) : null,
    p.follows !== undefined ? (p.follows ? 1 : 0) : null,
    p.mentions !== undefined ? (p.mentions ? 1 : 0) : null,
    p.messages !== undefined ? (p.messages ? 1 : 0) : null,
    p.calls !== undefined ? (p.calls ? 1 : 0) : null,
    p.live !== undefined ? (p.live ? 1 : 0) : null,
    req.user!.id
  );
  return res.json({ ok: true });
});

// --- REPORTS ---

chatAndLiveRoutes.post('/reports', requireAuth, (req: AuthRequest, res) => {
  const { targetType, targetId, reason, details } = req.body || {};
  if (!['post', 'user', 'comment', 'message'].includes(targetType) || !targetId || !reason) {
    return res.status(400).json({ error: 'Invalid report details' });
  }
  const id = generateId('rpt');
  db.prepare(`INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`)
    .run(id, req.user!.id, targetType, targetId, String(reason).slice(0, 120), String(details || '').slice(0, 400), new Date().toISOString());
  return res.status(201).json({ id });
});

// --- ADMIN DASHBOARD & BOOTSTRAP CLAIM ---

chatAndLiveRoutes.get('/admin/status', requireAuth, (req: AuthRequest, res) => {
  const claimedHash = db.prepare(`SELECT value FROM platform_settings WHERE key = 'admin_passcode_hash'`).get() as { value: string } | undefined;
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  return res.json({
    isAdmin: req.user!.role === 'admin',
    hasConfiguredPasscode: envConfigured || Boolean(claimedHash),
    needsFirstRunSetup: !envConfigured && !claimedHash,
  });
});

chatAndLiveRoutes.post('/admin/claim', requireAuth, (req: AuthRequest, res) => {
  const { passcode } = req.body || {};
  if (!passcode || String(passcode).trim().length < 4) {
    return res.status(400).json({ error: 'Passcode must be at least 4 characters' });
  }
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const claimedHash = db.prepare(`SELECT value FROM platform_settings WHERE key = 'admin_passcode_hash'`).get() as { value: string } | undefined;

  if (envPass) {
    if (String(passcode) !== envPass) {
      return res.status(403).json({ error: 'Invalid administrator passcode' });
    }
  } else if (claimedHash) {
    if (!verifyPassword(String(passcode), claimedHash.value)) {
      return res.status(403).json({ error: 'Invalid administrator passcode' });
    }
  } else {
    // First-run atomic bootstrap
    db.prepare(`INSERT OR REPLACE INTO platform_settings (key, value) VALUES ('admin_passcode_hash', ?)`)
      .run(hashPassword(String(passcode)));
  }

  db.prepare(`UPDATE users SET role = 'admin', is_verified = 1 WHERE id = ?`).run(req.user!.id);
  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user!.id);
  return res.json({ user: mapUserRow(updated, true) });
});

chatAndLiveRoutes.get('/admin/overview', requireAuth, requireAdmin, (_req, res) => {
  const totalUsers = (db.prepare(`SELECT COUNT(*) as c FROM users`).get() as any).c;
  const activeUsers = (db.prepare(`SELECT COUNT(*) as c FROM users WHERE online_status = 1 OR status = 'active'`).get() as any).c;
  const totalPosts = (db.prepare(`SELECT COUNT(*) as c FROM posts WHERE is_short = 0`).get() as any).c;
  const totalShorts = (db.prepare(`SELECT COUNT(*) as c FROM posts WHERE is_short = 1`).get() as any).c;
  const totalStories = (db.prepare(`SELECT COUNT(*) as c FROM stories`).get() as any).c;
  const totalMessages = (db.prepare(`SELECT COUNT(*) as c FROM messages`).get() as any).c;

  const users = (db.prepare(`SELECT * FROM users ORDER BY created_at DESC`).all() as any[]).map(u => mapUserRow(u, true));
  const reports = db.prepare(`
    SELECT r.*, u.username as reporter_username
    FROM reports r JOIN users u ON u.id = r.reporter_id
    ORDER BY r.created_at DESC
  `).all() as any[];

  const posts = db.prepare(`
    SELECT p.id, p.caption, p.is_short, p.views_count, p.hashtags_json, p.created_at, u.username
    FROM posts p JOIN users u ON u.id = p.author_id
    ORDER BY p.created_at DESC LIMIT 50
  `).all() as any[];

  const settingsRows = db.prepare(`SELECT key, value FROM platform_settings WHERE key != 'admin_passcode_hash'`).all() as any[];
  const settings: Record<string, string> = {};
  for (const s of settingsRows) settings[s.key] = s.value;

  const hashtagStats = new Map<string, number>();
  for (const p of posts) {
    for (const h of JSON.parse(p.hashtags_json || '[]')) {
      hashtagStats.set(h, (hashtagStats.get(h) || 0) + 1);
    }
  }

  return res.json({
    metrics: { totalUsers, activeUsers, totalPosts, totalShorts, totalStories, totalMessages },
    users,
    reports,
    posts: posts.map(p => ({
      id: p.id,
      caption: p.caption,
      isShort: Boolean(p.is_short),
      viewsCount: p.views_count,
      hashtags: JSON.parse(p.hashtags_json || '[]'),
      username: p.username,
      createdAt: p.created_at,
    })),
    hashtags: Array.from(hashtagStats.entries()).map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count),
    settings,
  });
});

chatAndLiveRoutes.patch('/admin/users/:userId', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const { isVerified, status, role } = req.body || {};
  db.prepare(`
    UPDATE users SET
      is_verified = COALESCE(?, is_verified),
      status = COALESCE(?, status),
      role = COALESCE(?, role)
    WHERE id = ?
  `).run(
    isVerified !== undefined ? (isVerified ? 1 : 0) : null,
    status && ['active', 'suspended'].includes(status) ? status : null,
    role && ['user', 'admin'].includes(role) ? role : null,
    req.params.userId
  );
  return res.json({ ok: true });
});

chatAndLiveRoutes.patch('/admin/reports/:reportId', requireAuth, requireAdmin, (req, res) => {
  const { status } = req.body || {};
  if (!['pending', 'resolved', 'dismissed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }
  db.prepare(`UPDATE reports SET status = ? WHERE id = ?`).run(status, req.params.reportId);
  return res.json({ ok: true });
});

chatAndLiveRoutes.patch('/admin/settings', requireAuth, requireAdmin, (req, res) => {
  const updates = req.body || {};
  const stmt = db.prepare(`INSERT OR REPLACE INTO platform_settings (key, value) VALUES (?, ?)`);
  for (const [k, v] of Object.entries(updates)) {
    if (k !== 'admin_passcode_hash') {
      stmt.run(String(k), String(v));
    }
  }
  return res.json({ ok: true });
});
