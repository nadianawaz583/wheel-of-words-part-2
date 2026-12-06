import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { db } from './db.ts';

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string;
  coverUrl: string;
  bio: string;
  location: string;
  website: string;
  isPrivate: boolean;
  isVerified: boolean;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  onlineStatus: boolean;
  showLastSeen: boolean;
  showOnlineStatus: boolean;
  lastSeenAt: string;
  twoFactorEnabled: boolean;
  messagePrivacy: 'everyone' | 'followers' | 'nobody';
  safetyMode: boolean;
  birthday: string;
  createdAt: string;
}

export interface AuthRequest extends Request {
  user?: PublicUser;
  sessionToken?: string;
}

export function mapUserRow(row: any, includePrivate = false): PublicUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: includePrivate ? row.email : null,
    phone: includePrivate ? row.phone : null,
    avatarUrl: row.avatar_url || '',
    coverUrl: row.cover_url || '',
    bio: row.bio || '',
    location: row.location || '',
    website: row.website || '',
    isPrivate: Boolean(row.is_private),
    isVerified: Boolean(row.is_verified),
    role: row.role === 'admin' ? 'admin' : 'user',
    status: row.status === 'suspended' ? 'suspended' : 'active',
    onlineStatus: Boolean(row.online_status),
    showLastSeen: Boolean(row.show_last_seen),
    showOnlineStatus: Boolean(row.show_online_status),
    lastSeenAt: row.last_seen_at,
    twoFactorEnabled: Boolean(row.two_factor_enabled),
    messagePrivacy: row.message_privacy || 'everyone',
    safetyMode: Boolean(row.safety_mode),
    birthday: includePrivate ? (row.birthday || '') : '',
    createdAt: row.created_at,
  };
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const parts = cookieHeader.split(';').map(c => c.trim());
    for (const part of parts) {
      if (part.startsWith('wow_session=')) {
        return decodeURIComponent(part.slice('wow_session='.length));
      }
    }
  }
  return null;
}

export function getUserByToken(token: string): PublicUser | null {
  if (!token) return null;
  const now = new Date().toISOString();
  const row = db.prepare(`
    SELECT u.* FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ?
  `).get(token, now) as any;
  if (!row || row.status === 'suspended') return null;
  return mapUserRow(row, true);
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  // If using cookie-only auth on state mutations, verify same-origin or custom header
  if (!req.headers.authorization && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const xRequested = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    if (!xRequested && origin && host && !origin.includes(String(host))) {
      return res.status(403).json({ error: 'Cross-site request rejected' });
    }
  }
  const user = getUserByToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Session expired or invalid' });
  }
  req.user = user;
  req.sessionToken = token;
  next();
}

export function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (token) {
    const user = getUserByToken(token);
    if (user) {
      req.user = user;
      req.sessionToken = token;
    }
  }
  next();
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required' });
  }
  next();
}

export function createSession(userId: string, req: Request): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const ua = String(req.headers['user-agent'] || 'Web Client').slice(0, 120);
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1').split(',')[0].trim();

  db.prepare(`
    INSERT INTO sessions (token, user_id, device_info, ip_address, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(token, userId, ua, ip, now.toISOString(), expires.toISOString());

  db.prepare(`UPDATE users SET online_status = 1, last_seen_at = ? WHERE id = ?`).run(now.toISOString(), userId);
  return token;
}

export function setSessionCookie(res: Response, req: Request, token: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (isHttps) {
    res.setHeader('Set-Cookie', `wow_session=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${14 * 24 * 3600}`);
  } else {
    res.setHeader('Set-Cookie', `wow_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${14 * 24 * 3600}`);
  }
}

export function clearSessionCookie(res: Response, req: Request) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (isHttps) {
    res.setHeader('Set-Cookie', `wow_session=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`);
  } else {
    res.setHeader('Set-Cookie', `wow_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  }
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password: string, hash: string): boolean {
  return bcrypt.compareSync(password, hash);
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}
