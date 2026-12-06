import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { db, UPLOADS_DIR } from '../db.ts';
import { AuthRequest, generateId, mapUserRow, optionalAuth, requireAuth } from '../auth.ts';
import { emitToUser } from '../realtime.ts';

export const socialRoutes = Router();

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/webm': '.webm',
  'video/mp4': '.mp4',
  'audio/webm': '.webm',
  'audio/mp4': '.m4a',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
};

function createNotification(userId: string, actorId: string, type: string, entityId: string, title: string, body: string) {
  if (userId === actorId) return;
  const prefs = db.prepare(`SELECT * FROM notification_prefs WHERE user_id = ?`).get(userId) as any;
  const prefMap: Record<string, string> = {
    like: 'likes',
    comment: 'comments',
    follow: 'follows',
    mention: 'mentions',
    story_reply: 'messages',
    message: 'messages',
    call: 'calls',
    live: 'live',
  };
  const key = prefMap[type];
  if (prefs && key && prefs[key] === 0) return;

  const id = generateId('ntf');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO notifications (id, user_id, actor_id, type, entity_id, title, body, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(id, userId, actorId, type, entityId, title, body, now);

  const actor = db.prepare(`SELECT id, username, display_name, avatar_url, is_verified FROM users WHERE id = ?`).get(actorId) as any;
  emitToUser(userId, {
    type: 'notification:new',
    notification: {
      id,
      type,
      entityId,
      title,
      body,
      isRead: false,
      createdAt: now,
      actor: actor ? {
        id: actor.id,
        username: actor.username,
        displayName: actor.display_name,
        avatarUrl: actor.avatar_url,
        isVerified: Boolean(actor.is_verified),
      } : null,
    },
  });
}

function hydratePost(row: any, viewerId?: string) {
  const authorRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(row.author_id) as any;
  const likesCount = (db.prepare(`SELECT COUNT(*) as c FROM post_likes WHERE post_id = ?`).get(row.id) as any).c;
  const commentsCount = (db.prepare(`SELECT COUNT(*) as c FROM post_comments WHERE post_id = ?`).get(row.id) as any).c;
  const repostsCount = (db.prepare(`SELECT COUNT(*) as c FROM posts WHERE repost_of_id = ?`).get(row.id) as any).c;

  let isLiked = false;
  let isBookmarked = false;
  let isFollowingAuthor = false;
  if (viewerId) {
    isLiked = Boolean(db.prepare(`SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?`).get(row.id, viewerId));
    isBookmarked = Boolean(db.prepare(`SELECT 1 FROM post_bookmarks WHERE post_id = ? AND user_id = ?`).get(row.id, viewerId));
    if (authorRow && authorRow.id !== viewerId) {
      isFollowingAuthor = Boolean(db.prepare(`SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? AND status = 'accepted'`).get(viewerId, authorRow.id));
    }
  }

  let repostOf = null;
  if (row.repost_of_id) {
    const orig = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(row.repost_of_id) as any;
    if (orig) {
      const origAuthor = db.prepare(`SELECT * FROM users WHERE id = ?`).get(orig.author_id) as any;
      repostOf = {
        id: orig.id,
        caption: orig.caption,
        media: JSON.parse(orig.media_json || '[]'),
        createdAt: orig.created_at,
        author: origAuthor ? {
          id: origAuthor.id,
          username: origAuthor.username,
          displayName: origAuthor.display_name,
          avatarUrl: origAuthor.avatar_url,
          isVerified: Boolean(origAuthor.is_verified),
        } : null,
      };
    }
  }

  return {
    id: row.id,
    authorId: row.author_id,
    author: authorRow ? {
      id: authorRow.id,
      username: authorRow.username,
      displayName: authorRow.display_name,
      avatarUrl: authorRow.avatar_url,
      isVerified: Boolean(authorRow.is_verified),
      onlineStatus: authorRow.show_online_status ? Boolean(authorRow.online_status) : false,
    } : null,
    caption: row.caption,
    media: JSON.parse(row.media_json || '[]'),
    hashtags: JSON.parse(row.hashtags_json || '[]'),
    mentions: JSON.parse(row.mentions_json || '[]'),
    location: row.location || '',
    isShort: Boolean(row.is_short),
    soundName: row.sound_name || '',
    soundArtist: row.sound_artist || '',
    playbackSpeed: row.playback_speed || 1.0,
    viewsCount: row.views_count || 0,
    likesCount,
    commentsCount,
    repostsCount,
    isLiked,
    isBookmarked,
    isFollowingAuthor,
    repostOf,
    createdAt: row.created_at,
  };
}

async function tryCloudinaryUpload(dataUrl: string, folder = 'wheel-of-words'): Promise<string | null> {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();

  if (!cloudName || !apiKey || !apiSecret || !/^[a-zA-Z0-9_-]+$/.test(cloudName)) {
    return null;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const signatureBase = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signatureBase).digest('hex');

  const form = new URLSearchParams();
  form.set('file', dataUrl);
  form.set('api_key', apiKey);
  form.set('timestamp', String(timestamp));
  form.set('folder', folder);
  form.set('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/auto/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });

  if (!response.ok) {
    return null;
  }
  const result = (await response.json()) as { secure_url?: string };
  return result.secure_url || null;
}

// Secure media upload endpoint (supports Cloudinary when configured, with local /uploads fallback)
socialRoutes.post('/upload', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string') {
      return res.status(400).json({ error: 'Missing media payload' });
    }
    const match = /^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ error: 'Invalid file format' });
    }
    const mime = match[1].toLowerCase().split(';')[0];
    const ext = ALLOWED_MIME_EXT[mime];
    if (!ext) {
      return res.status(415).json({ error: `Unsupported file type: ${mime}` });
    }

    const buffer = Buffer.from(match[2], 'base64');
    const maxMbSetting = db.prepare(`SELECT value FROM platform_settings WHERE key = 'max_upload_mb'`).get() as { value: string } | undefined;
    const maxBytes = (Number(maxMbSetting?.value || 50)) * 1024 * 1024;
    if (buffer.length > maxBytes) {
      return res.status(413).json({ error: 'File exceeds maximum upload limit' });
    }

    const cleanOriginal = fileName ? String(fileName).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) : undefined;

    // Upload to Cloudinary if credentials are configured, otherwise store safely on local disk
    const cloudUrl = await tryCloudinaryUpload(dataUrl).catch(() => null);
    if (cloudUrl) {
      return res.status(201).json({
        url: cloudUrl,
        mime,
        originalName: cleanOriginal || `cloud_media${ext}`,
        size: buffer.length,
        storage: 'cloudinary',
      });
    }

    const safeName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, safeName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(400).json({ error: 'Invalid upload path' });
    }

    fs.writeFileSync(targetPath, buffer);
    return res.status(201).json({
      url: `/uploads/${safeName}`,
      mime,
      originalName: cleanOriginal || safeName,
      size: buffer.length,
      storage: 'local',
    });
  } catch (err) {
    console.error('Upload failed:', err);
    return res.status(500).json({ error: 'Failed to store uploaded media' });
  }
});

// Update current user profile & privacy
socialRoutes.patch('/profile', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const {
    displayName, bio, location, website, avatarUrl, coverUrl,
    isPrivate, showLastSeen, showOnlineStatus, messagePrivacy, safetyMode, birthday,
  } = req.body || {};

  db.prepare(`
    UPDATE users SET
      display_name = COALESCE(?, display_name),
      bio = COALESCE(?, bio),
      location = COALESCE(?, location),
      website = COALESCE(?, website),
      avatar_url = COALESCE(?, avatar_url),
      cover_url = COALESCE(?, cover_url),
      is_private = COALESCE(?, is_private),
      show_last_seen = COALESCE(?, show_last_seen),
      show_online_status = COALESCE(?, show_online_status),
      message_privacy = COALESCE(?, message_privacy),
      safety_mode = COALESCE(?, safety_mode),
      birthday = COALESCE(?, birthday)
    WHERE id = ?
  `).run(
    displayName !== undefined ? String(displayName).trim().slice(0, 50) : null,
    bio !== undefined ? String(bio).slice(0, 300) : null,
    location !== undefined ? String(location).slice(0, 80) : null,
    website !== undefined ? String(website).slice(0, 120) : null,
    avatarUrl !== undefined ? String(avatarUrl).slice(0, 300) : null,
    coverUrl !== undefined ? String(coverUrl).slice(0, 300) : null,
    isPrivate !== undefined ? (isPrivate ? 1 : 0) : null,
    showLastSeen !== undefined ? (showLastSeen ? 1 : 0) : null,
    showOnlineStatus !== undefined ? (showOnlineStatus ? 1 : 0) : null,
    messagePrivacy !== undefined && ['everyone', 'followers', 'nobody'].includes(messagePrivacy) ? messagePrivacy : null,
    safetyMode !== undefined ? (safetyMode ? 1 : 0) : null,
    birthday !== undefined ? String(birthday).slice(0, 16) : null,
    u.id
  );

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(u.id);
  return res.json({ user: mapUserRow(updated, true) });
});

// View user profile by username
socialRoutes.get('/users/:username', optionalAuth, (req: AuthRequest, res) => {
  const clean = String(req.params.username).toLowerCase();
  const row = db.prepare(`SELECT * FROM users WHERE LOWER(username) = ?`).get(clean) as any;
  if (!row) return res.status(404).json({ error: 'Profile not found' });

  const viewerId = req.user?.id;
  if (viewerId) {
    const blocked = db.prepare(`SELECT 1 FROM user_safety WHERE user_id = ? AND target_id = ? AND relation_type = 'block'`).get(row.id, viewerId);
    if (blocked) return res.status(403).json({ error: 'Profile unavailable' });
  }

  const followersCount = (db.prepare(`SELECT COUNT(*) as c FROM follows WHERE following_id = ? AND status = 'accepted'`).get(row.id) as any).c;
  const followingCount = (db.prepare(`SELECT COUNT(*) as c FROM follows WHERE follower_id = ? AND status = 'accepted'`).get(row.id) as any).c;
  const postsCount = (db.prepare(`SELECT COUNT(*) as c FROM posts WHERE author_id = ?`).get(row.id) as any).c;

  let followStatus: 'none' | 'accepted' | 'pending' = 'none';
  let safetyFlags = { blocked: false, muted: false, restricted: false, closeFriend: false };

  if (viewerId) {
    const f = db.prepare(`SELECT status FROM follows WHERE follower_id = ? AND following_id = ?`).get(viewerId, row.id) as any;
    if (f) followStatus = f.status;
    const rels = db.prepare(`SELECT relation_type FROM user_safety WHERE user_id = ? AND target_id = ?`).all(viewerId, row.id) as any[];
    for (const r of rels) {
      if (r.relation_type === 'block') safetyFlags.blocked = true;
      if (r.relation_type === 'mute') safetyFlags.muted = true;
      if (r.relation_type === 'restrict') safetyFlags.restricted = true;
      if (r.relation_type === 'close_friend') safetyFlags.closeFriend = true;
    }
  }

  const canViewContent = !row.is_private || viewerId === row.id || followStatus === 'accepted';
  const posts = canViewContent
    ? (db.prepare(`SELECT * FROM posts WHERE author_id = ? ORDER BY created_at DESC`).all(row.id) as any[]).map(p => hydratePost(p, viewerId))
    : [];

  const highlights = canViewContent
    ? (db.prepare(`SELECT * FROM stories WHERE author_id = ? AND is_highlight = 1 ORDER BY created_at DESC`).all(row.id) as any[]).map(s => ({
        id: s.id,
        mediaUrl: s.media_url,
        mediaType: s.media_type,
        highlightTitle: s.highlight_title || 'Highlight',
        caption: s.caption,
        overlays: JSON.parse(s.overlays_json || '{}'),
        createdAt: s.created_at,
      }))
    : [];

  let savedPosts: any[] = [];
  if (viewerId === row.id) {
    const savedRows = db.prepare(`
      SELECT p.* FROM post_bookmarks b JOIN posts p ON p.id = b.post_id
      WHERE b.user_id = ? ORDER BY b.created_at DESC
    `).all(row.id) as any[];
    savedPosts = savedRows.map(p => hydratePost(p, viewerId));
  }

  const taggedPosts = canViewContent
    ? (db.prepare(`SELECT * FROM posts WHERE mentions_json LIKE ? ORDER BY created_at DESC LIMIT 30`).all(`%"${row.username}"%`) as any[])
        .map(p => hydratePost(p, viewerId))
    : [];

  const publicUser = mapUserRow(row, viewerId === row.id);
  if (!row.show_online_status && viewerId !== row.id) publicUser.onlineStatus = false;
  if (!row.show_last_seen && viewerId !== row.id) publicUser.lastSeenAt = '';

  return res.json({
    profile: {
      ...publicUser,
      followersCount,
      followingCount,
      postsCount,
      followStatus,
      safetyFlags,
      canViewContent,
    },
    posts,
    highlights,
    savedPosts,
    taggedPosts,
  });
});

// Followers & following lists
socialRoutes.get('/users/:username/connections', optionalAuth, (req: AuthRequest, res) => {
  const clean = String(req.params.username).toLowerCase();
  const target = db.prepare(`SELECT id FROM users WHERE LOWER(username) = ?`).get(clean) as any;
  if (!target) return res.status(404).json({ error: 'User not found' });

  const followers = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified, u.bio
    FROM follows f JOIN users u ON u.id = f.follower_id
    WHERE f.following_id = ? AND f.status = 'accepted'
  `).all(target.id) as any[];

  const following = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified, u.bio
    FROM follows f JOIN users u ON u.id = f.following_id
    WHERE f.follower_id = ? AND f.status = 'accepted'
  `).all(target.id) as any[];

  return res.json({
    followers: followers.map(u => ({ id: u.id, username: u.username, displayName: u.display_name, avatarUrl: u.avatar_url, isVerified: Boolean(u.is_verified), bio: u.bio })),
    following: following.map(u => ({ id: u.id, username: u.username, displayName: u.display_name, avatarUrl: u.avatar_url, isVerified: Boolean(u.is_verified), bio: u.bio })),
  });
});

// Follow / Unfollow
socialRoutes.post('/users/:targetId/follow', requireAuth, (req: AuthRequest, res) => {
  const targetId = req.params.targetId;
  const me = req.user!;
  if (targetId === me.id) return res.status(400).json({ error: 'Cannot follow yourself' });

  const target = db.prepare(`SELECT id, is_private, username FROM users WHERE id = ?`).get(targetId) as any;
  if (!target) return res.status(404).json({ error: 'User not found' });

  const existing = db.prepare(`SELECT status FROM follows WHERE follower_id = ? AND following_id = ?`).get(me.id, targetId) as any;
  if (existing) {
    db.prepare(`DELETE FROM follows WHERE follower_id = ? AND following_id = ?`).run(me.id, targetId);
    return res.json({ status: 'none' });
  }

  const status = target.is_private ? 'pending' : 'accepted';
  db.prepare(`INSERT INTO follows (follower_id, following_id, status, created_at) VALUES (?, ?, ?, ?)`)
    .run(me.id, targetId, status, new Date().toISOString());

  createNotification(
    targetId,
    me.id,
    'follow',
    me.username,
    status === 'pending' ? 'New Follow Request' : 'New Follower',
    status === 'pending' ? `@${me.username} requested to follow you` : `@${me.username} started following you`
  );
  return res.json({ status });
});

// Pending follow requests for current user
socialRoutes.get('/follow-requests', requireAuth, (req: AuthRequest, res) => {
  const rows = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_verified, f.created_at
    FROM follows f JOIN users u ON u.id = f.follower_id
    WHERE f.following_id = ? AND f.status = 'pending'
    ORDER BY f.created_at DESC
  `).all(req.user!.id) as any[];
  return res.json({
    requests: rows.map(r => ({
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      isVerified: Boolean(r.is_verified),
      createdAt: r.created_at,
    })),
  });
});

socialRoutes.post('/follow-requests/:followerId', requireAuth, (req: AuthRequest, res) => {
  const { accept } = req.body || {};
  if (accept) {
    db.prepare(`UPDATE follows SET status = 'accepted' WHERE follower_id = ? AND following_id = ?`)
      .run(req.params.followerId, req.user!.id);
  } else {
    db.prepare(`DELETE FROM follows WHERE follower_id = ? AND following_id = ?`)
      .run(req.params.followerId, req.user!.id);
  }
  return res.json({ ok: true });
});

// Safety toggles (block, mute, restrict, close_friend)
socialRoutes.post('/users/:targetId/safety', requireAuth, (req: AuthRequest, res) => {
  const { relationType } = req.body || {};
  if (!['block', 'mute', 'restrict', 'close_friend'].includes(relationType)) {
    return res.status(400).json({ error: 'Invalid relation type' });
  }
  const me = req.user!;
  const targetId = req.params.targetId;
  const existing = db.prepare(`SELECT 1 FROM user_safety WHERE user_id = ? AND target_id = ? AND relation_type = ?`).get(me.id, targetId, relationType);
  if (existing) {
    db.prepare(`DELETE FROM user_safety WHERE user_id = ? AND target_id = ? AND relation_type = ?`).run(me.id, targetId, relationType);
    return res.json({ active: false });
  }
  db.prepare(`INSERT INTO user_safety (user_id, target_id, relation_type, created_at) VALUES (?, ?, ?, ?)`)
    .run(me.id, targetId, relationType, new Date().toISOString());
  if (relationType === 'block') {
    db.prepare(`DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)`)
      .run(me.id, targetId, targetId, me.id);
  }
  return res.json({ active: true });
});

// Home Feed & Shorts Feed (with pagination + personalized recommendations)
socialRoutes.get('/posts', optionalAuth, (req: AuthRequest, res) => {
  const viewerId = req.user?.id;
  const mode = String(req.query.mode || 'feed'); // 'feed' | 'shorts' | 'following'
  const limit = Math.min(30, Math.max(1, Number(req.query.limit || 10)));
  const offset = Math.max(0, Number(req.query.offset || 0));

  let rows: any[] = [];
  if (mode === 'shorts') {
    rows = db.prepare(`SELECT * FROM posts WHERE is_short = 1 ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(limit, offset) as any[];
  } else if (mode === 'following' && viewerId) {
    rows = db.prepare(`
      SELECT p.* FROM posts p
      WHERE p.is_short = 0 AND (
        p.author_id = ?
        OR p.author_id IN (SELECT following_id FROM follows WHERE follower_id = ? AND status = 'accepted')
      )
      ORDER BY p.created_at DESC LIMIT ? OFFSET ?
    `).all(viewerId, viewerId, limit, offset) as any[];
  } else {
    rows = db.prepare(`SELECT * FROM posts WHERE is_short = 0 ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(limit, offset) as any[];
  }

  // Filter out blocked/muted authors
  let blockedOrMuted = new Set<string>();
  if (viewerId) {
    const safety = db.prepare(`SELECT target_id FROM user_safety WHERE user_id = ? AND relation_type IN ('block', 'mute')`).all(viewerId) as any[];
    blockedOrMuted = new Set(safety.map(s => s.target_id));
  }

  const hydrated = rows
    .filter(r => !blockedOrMuted.has(r.author_id))
    .map(r => hydratePost(r, viewerId));

  return res.json({ posts: hydrated, hasMore: rows.length === limit });
});

// Create post or short
socialRoutes.post('/posts', requireAuth, (req: AuthRequest, res) => {
  const me = req.user!;
  const { caption, media, location, isShort, soundName, soundArtist, playbackSpeed } = req.body || {};
  if (!caption && (!Array.isArray(media) || media.length === 0)) {
    return res.status(400).json({ error: 'Post requires a caption or at least one media item' });
  }

  const cleanCaption = String(caption || '').slice(0, 2200);
  // Spam check when strict mode enabled
  const strictSpam = db.prepare(`SELECT value FROM platform_settings WHERE key = 'spam_filter_strict'`).get() as any;
  if (strictSpam?.value === 'true' && /(buy followers|free crypto giveaway|click here to win)/i.test(cleanCaption)) {
    return res.status(400).json({ error: 'Caption flagged by automated spam protection' });
  }

  const hashtags = Array.from(new Set((cleanCaption.match(/#([a-zA-Z0-9_]+)/g) || []).map(h => h.slice(1).toLowerCase())));
  const mentions = Array.from(new Set((cleanCaption.match(/@([a-zA-Z0-9_.]+)/g) || []).map(m => m.slice(1).toLowerCase())));

  const id = generateId(isShort ? 'sht' : 'pst');
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO posts (
      id, author_id, caption, media_json, hashtags_json, mentions_json,
      location, is_short, sound_name, sound_artist, playback_speed, views_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    id,
    me.id,
    cleanCaption,
    JSON.stringify(Array.isArray(media) ? media.slice(0, 10) : []),
    JSON.stringify(hashtags),
    JSON.stringify(mentions),
    String(location || '').slice(0, 80),
    isShort ? 1 : 0,
    String(soundName || '').slice(0, 80),
    String(soundArtist || '').slice(0, 80),
    Number(playbackSpeed || 1.0),
    now
  );

  // Notify mentioned users
  for (const uname of mentions) {
    const target = db.prepare(`SELECT id FROM users WHERE LOWER(username) = ?`).get(uname) as any;
    if (target) {
      createNotification(target.id, me.id, 'mention', id, 'New Mention', `@${me.username} mentioned you in a ${isShort ? 'short' : 'post'}`);
    }
  }

  const row = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(id);
  return res.status(201).json({ post: hydratePost(row, me.id) });
});

socialRoutes.delete('/posts/:postId', requireAuth, (req: AuthRequest, res) => {
  const post = db.prepare(`SELECT author_id FROM posts WHERE id = ?`).get(req.params.postId) as any;
  if (!post) return res.status(404).json({ error: 'Post not found' });
  if (post.author_id !== req.user!.id && req.user!.role !== 'admin') {
    return res.status(403).json({ error: 'Not authorized to delete this post' });
  }
  db.prepare(`DELETE FROM posts WHERE id = ?`).run(req.params.postId);
  return res.json({ ok: true });
});

socialRoutes.post('/posts/:postId/like', requireAuth, (req: AuthRequest, res) => {
  const postId = req.params.postId;
  const me = req.user!;
  const post = db.prepare(`SELECT author_id, is_short FROM posts WHERE id = ?`).get(postId) as any;
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const existing = db.prepare(`SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?`).get(postId, me.id);
  if (existing) {
    db.prepare(`DELETE FROM post_likes WHERE post_id = ? AND user_id = ?`).run(postId, me.id);
  } else {
    db.prepare(`INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)`).run(postId, me.id, new Date().toISOString());
    createNotification(post.author_id, me.id, 'like', postId, 'Post Liked', `@${me.username} liked your ${post.is_short ? 'short' : 'post'}`);
  }
  const likesCount = (db.prepare(`SELECT COUNT(*) as c FROM post_likes WHERE post_id = ?`).get(postId) as any).c;
  return res.json({ isLiked: !existing, likesCount });
});

socialRoutes.post('/posts/:postId/bookmark', requireAuth, (req: AuthRequest, res) => {
  const postId = req.params.postId;
  const me = req.user!;
  const existing = db.prepare(`SELECT 1 FROM post_bookmarks WHERE post_id = ? AND user_id = ?`).get(postId, me.id);
  if (existing) {
    db.prepare(`DELETE FROM post_bookmarks WHERE post_id = ? AND user_id = ?`).run(postId, me.id);
  } else {
    db.prepare(`INSERT INTO post_bookmarks (post_id, user_id, created_at) VALUES (?, ?, ?)`).run(postId, me.id, new Date().toISOString());
  }
  return res.json({ isBookmarked: !existing });
});

socialRoutes.post('/posts/:postId/repost', requireAuth, (req: AuthRequest, res) => {
  const orig = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(req.params.postId) as any;
  if (!orig) return res.status(404).json({ error: 'Post not found' });
  const me = req.user!;
  const id = generateId('pst');
  const now = new Date().toISOString();
  const note = String(req.body?.note || '').slice(0, 400);

  db.prepare(`
    INSERT INTO posts (id, author_id, caption, media_json, hashtags_json, mentions_json, repost_of_id, created_at)
    VALUES (?, ?, ?, '[]', '[]', '[]', ?, ?)
  `).run(id, me.id, note, orig.id, now);

  createNotification(orig.author_id, me.id, 'like', id, 'Post Reposted', `@${me.username} reposted your creation`);
  const created = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(id);
  return res.status(201).json({ post: hydratePost(created, me.id) });
});

socialRoutes.post('/posts/:postId/view', (_req, res) => {
  db.prepare(`UPDATE posts SET views_count = views_count + 1 WHERE id = ?`).run(_req.params.postId);
  return res.json({ ok: true });
});

socialRoutes.get('/posts/:postId/comments', (req, res) => {
  const rows = db.prepare(`
    SELECT c.*, u.username, u.display_name, u.avatar_url, u.is_verified
    FROM post_comments c JOIN users u ON u.id = c.user_id
    WHERE c.post_id = ?
    ORDER BY c.created_at ASC
  `).all(req.params.postId) as any[];

  return res.json({
    comments: rows.map(r => ({
      id: r.id,
      postId: r.post_id,
      parentId: r.parent_id,
      content: r.content,
      createdAt: r.created_at,
      author: {
        id: r.user_id,
        username: r.username,
        displayName: r.display_name,
        avatarUrl: r.avatar_url,
        isVerified: Boolean(r.is_verified),
      },
    })),
  });
});

socialRoutes.post('/posts/:postId/comments', requireAuth, (req: AuthRequest, res) => {
  const { content, parentId } = req.body || {};
  if (!content || !String(content).trim()) return res.status(400).json({ error: 'Comment cannot be empty' });
  const post = db.prepare(`SELECT author_id FROM posts WHERE id = ?`).get(req.params.postId) as any;
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const me = req.user!;
  const id = generateId('cmt');
  const now = new Date().toISOString();
  const clean = String(content).trim().slice(0, 600);

  db.prepare(`INSERT INTO post_comments (id, post_id, user_id, parent_id, content, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(id, req.params.postId, me.id, parentId || null, clean, now);

  createNotification(post.author_id, me.id, 'comment', req.params.postId, 'New Comment', `@${me.username}: "${clean.slice(0, 60)}"`);

  return res.status(201).json({
    comment: {
      id,
      postId: req.params.postId,
      parentId: parentId || null,
      content: clean,
      createdAt: now,
      author: {
        id: me.id,
        username: me.username,
        displayName: me.displayName,
        avatarUrl: me.avatarUrl,
        isVerified: me.isVerified,
      },
    },
  });
});

// Stories (24h active, audience filtering, polls, question stickers, views, highlights)
socialRoutes.get('/stories', optionalAuth, (req: AuthRequest, res) => {
  const now = new Date().toISOString();
  const viewerId = req.user?.id;
  const rows = db.prepare(`
    SELECT s.*, u.username, u.display_name, u.avatar_url, u.is_verified
    FROM stories s JOIN users u ON u.id = s.author_id
    WHERE s.expires_at > ?
    ORDER BY s.created_at DESC
  `).all(now) as any[];

  const visible = rows.filter(s => {
    if (s.author_id === viewerId) return true;
    if (s.audience === 'public') return true;
    if (!viewerId) return false;
    if (s.audience === 'close_friends') {
      return Boolean(db.prepare(`SELECT 1 FROM user_safety WHERE user_id = ? AND target_id = ? AND relation_type = 'close_friend'`).get(s.author_id, viewerId));
    }
    if (s.audience === 'selected') {
      const selected: string[] = JSON.parse(s.selected_ids_json || '[]');
      return selected.includes(viewerId);
    }
    return false;
  });

  const stories = visible.map(s => {
    const viewers = db.prepare(`
      SELECT v.viewer_id, v.reaction, v.viewed_at, u.username, u.display_name, u.avatar_url
      FROM story_views v JOIN users u ON u.id = v.viewer_id
      WHERE v.story_id = ? ORDER BY v.viewed_at DESC
    `).all(s.id) as any[];

    const viewedByMe = viewerId ? viewers.some(v => v.viewer_id === viewerId) : false;
    return {
      id: s.id,
      authorId: s.author_id,
      author: {
        id: s.author_id,
        username: s.username,
        displayName: s.display_name,
        avatarUrl: s.avatar_url,
        isVerified: Boolean(s.is_verified),
      },
      mediaUrl: s.media_url,
      mediaType: s.media_type,
      caption: s.caption,
      overlays: JSON.parse(s.overlays_json || '{}'),
      audience: s.audience,
      isHighlight: Boolean(s.is_highlight),
      highlightTitle: s.highlight_title,
      expiresAt: s.expires_at,
      createdAt: s.created_at,
      viewedByMe,
      viewersCount: viewers.length,
      viewers: viewerId === s.author_id ? viewers.map(v => ({
        userId: v.viewer_id,
        username: v.username,
        displayName: v.display_name,
        avatarUrl: v.avatar_url,
        reaction: v.reaction,
        viewedAt: v.viewed_at,
      })) : [],
    };
  });

  return res.json({ stories });
});

socialRoutes.post('/stories', requireAuth, (req: AuthRequest, res) => {
  const { mediaUrl, mediaType, caption, overlays, audience, selectedIds, highlightTitle } = req.body || {};
  if (!mediaUrl) return res.status(400).json({ error: 'Story requires media' });

  const id = generateId('str');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO stories (
      id, author_id, media_url, media_type, caption, overlays_json,
      audience, selected_ids_json, is_highlight, highlight_title, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    req.user!.id,
    String(mediaUrl),
    mediaType === 'video' ? 'video' : 'image',
    String(caption || '').slice(0, 300),
    JSON.stringify(overlays || {}),
    ['public', 'close_friends', 'selected'].includes(audience) ? audience : 'public',
    JSON.stringify(Array.isArray(selectedIds) ? selectedIds : []),
    highlightTitle ? 1 : 0,
    String(highlightTitle || '').slice(0, 40),
    expiresAt,
    now.toISOString()
  );

  return res.status(201).json({ id, expiresAt });
});

socialRoutes.post('/stories/:storyId/interact', requireAuth, (req: AuthRequest, res) => {
  const storyId = req.params.storyId;
  const me = req.user!;
  const story = db.prepare(`SELECT * FROM stories WHERE id = ?`).get(storyId) as any;
  if (!story) return res.status(404).json({ error: 'Story expired or not found' });

  const { reaction, pollChoiceId, questionAnswer, toggleHighlight, highlightTitle } = req.body || {};

  if (toggleHighlight && story.author_id === me.id) {
    const nextVal = story.is_highlight ? 0 : 1;
    db.prepare(`UPDATE stories SET is_highlight = ?, highlight_title = ? WHERE id = ?`)
      .run(nextVal, String(highlightTitle || story.highlight_title || 'Highlight').slice(0, 40), storyId);
    return res.json({ isHighlight: Boolean(nextVal) });
  }

  db.prepare(`
    INSERT INTO story_views (story_id, viewer_id, reaction, poll_choice, question_answer, viewed_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(story_id, viewer_id) DO UPDATE SET
      reaction = CASE WHEN excluded.reaction != '' THEN excluded.reaction ELSE story_views.reaction END,
      poll_choice = CASE WHEN excluded.poll_choice != '' THEN excluded.poll_choice ELSE story_views.poll_choice END,
      question_answer = CASE WHEN excluded.question_answer != '' THEN excluded.question_answer ELSE story_views.question_answer END
  `).run(storyId, me.id, String(reaction || ''), String(pollChoiceId || ''), String(questionAnswer || ''), new Date().toISOString());

  const overlays = JSON.parse(story.overlays_json || '{}');
  let changedOverlays = false;

  if (pollChoiceId && overlays.poll?.options) {
    for (const opt of overlays.poll.options) {
      opt.votes = (opt.votes || []).filter((uid: string) => uid !== me.id);
      if (opt.id === pollChoiceId) opt.votes.push(me.id);
    }
    changedOverlays = true;
  }

  if (questionAnswer && overlays.questionBox) {
    overlays.questionBox.answers = overlays.questionBox.answers || [];
    overlays.questionBox.answers.push({ username: me.username, text: String(questionAnswer).slice(0, 200) });
    changedOverlays = true;
  }

  if (changedOverlays) {
    db.prepare(`UPDATE stories SET overlays_json = ? WHERE id = ?`).run(JSON.stringify(overlays), storyId);
  }

  if (reaction) {
    createNotification(story.author_id, me.id, 'story_reply', storyId, 'Story Reaction', `@${me.username} reacted ${reaction} to your story`);
  }

  return res.json({ ok: true, overlays });
});

// Explore & Smart Search
socialRoutes.get('/explore', optionalAuth, (req: AuthRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const category = String(req.query.category || 'all').toLowerCase();
  const viewerId = req.user?.id;

  const allPosts = (db.prepare(`SELECT * FROM posts ORDER BY views_count DESC, created_at DESC LIMIT 60`).all() as any[])
    .map(p => hydratePost(p, viewerId));

  const hashtagCounts = new Map<string, number>();
  const soundCounts = new Map<string, { name: string; artist: string; count: number }>();

  for (const p of allPosts) {
    for (const tag of p.hashtags) {
      hashtagCounts.set(tag, (hashtagCounts.get(tag) || 0) + 1);
    }
    if (p.soundName) {
      const key = `${p.soundName}|${p.soundArtist}`;
      const cur = soundCounts.get(key) || { name: p.soundName, artist: p.soundArtist, count: 0 };
      cur.count += 1;
      soundCounts.set(key, cur);
    }
  }

  const trendingHashtags = Array.from(hashtagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([tag, count]) => ({ tag, count }));

  const trendingSounds = Array.from(soundCounts.values()).sort((a, b) => b.count - a.count).slice(0, 8);

  const usersRows = db.prepare(`
    SELECT u.*,
      (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id AND f.status = 'accepted') as followers_count
    FROM users u WHERE u.status = 'active'
    ORDER BY followers_count DESC LIMIT 20
  `).all() as any[];

  const suggestedAccounts = usersRows
    .filter(u => u.id !== viewerId)
    .map(u => ({
      ...mapUserRow(u, false),
      followersCount: u.followers_count,
      isFollowing: viewerId ? Boolean(db.prepare(`SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ? AND status = 'accepted'`).get(viewerId, u.id)) : false,
    }));

  const filteredPosts = allPosts.filter(p => {
    const matchesQ = !q || p.caption.toLowerCase().includes(q) || p.hashtags.some((h: string) => h.includes(q)) || (p.soundName || '').toLowerCase().includes(q) || (p.author?.username || '').toLowerCase().includes(q);
    const matchesCat = category === 'all'
      || (category === 'shorts' && p.isShort)
      || (category === 'photos' && !p.isShort)
      || p.hashtags.some((h: string) => h.includes(category))
      || p.caption.toLowerCase().includes(category);
    return matchesQ && matchesCat;
  });

  const filteredUsers = q
    ? suggestedAccounts.filter(u => u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q) || u.bio.toLowerCase().includes(q))
    : suggestedAccounts;

  return res.json({
    trendingPosts: filteredPosts.filter(p => !p.isShort),
    popularShorts: filteredPosts.filter(p => p.isShort),
    suggestedAccounts: filteredUsers,
    trendingHashtags: q ? trendingHashtags.filter(h => h.tag.includes(q)) : trendingHashtags,
    trendingSounds: q ? trendingSounds.filter(s => s.name.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q)) : trendingSounds,
    communities: [
      { id: 'com_photo', name: '35mm & Street Photography', members: 1420, tag: 'streetphotography' },
      { id: 'com_sound', name: 'Field Recording & Synth Craft', members: 980, tag: 'sounddesign' },
      { id: 'com_ceramics', name: 'Slow Craft & Ceramics', members: 760, tag: 'ceramics' },
      { id: 'com_travel', name: 'Alpine & Visual Essays', members: 1150, tag: 'alpine' },
    ],
  });
});
