import { Router } from 'express';
import crypto from 'crypto';
import { db } from '../db.ts';
import {
  AuthRequest,
  clearSessionCookie,
  createSession,
  generateId,
  hashPassword,
  mapUserRow,
  requireAuth,
  setSessionCookie,
  verifyPassword,
} from '../auth.ts';

export const authRoutes = Router();

authRoutes.post('/register', (req, res) => {
  try {
    const allowReg = db.prepare(`SELECT value FROM platform_settings WHERE key = 'allow_registrations'`).get() as { value: string } | undefined;
    if (allowReg && allowReg.value === 'false') {
      return res.status(403).json({ error: 'New registrations are currently paused by an administrator' });
    }

    const { username, displayName, email, phone, password } = req.body || {};
    if (!username || !displayName || !password) {
      return res.status(400).json({ error: 'Username, display name, and password are required' });
    }
    if (!email && !phone) {
      return res.status(400).json({ error: 'Provide either an email address or phone number' });
    }
    const cleanUsername = String(username).trim().toLowerCase().replace(/[^a-z0-9_.]/g, '');
    if (cleanUsername.length < 3 || cleanUsername.length > 24) {
      return res.status(400).json({ error: 'Username must be 3–24 characters (letters, numbers, _ or .)' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    const cleanPhone = phone ? String(phone).trim() : null;

    const existing = db.prepare(`SELECT id FROM users WHERE username = ? OR (email IS NOT NULL AND email = ?) OR (phone IS NOT NULL AND phone = ?)`)
      .get(cleanUsername, cleanEmail, cleanPhone);
    if (existing) {
      return res.status(409).json({ error: 'Username, email, or phone is already registered' });
    }

    const id = generateId('usr');
    const now = new Date().toISOString();
    const passHash = hashPassword(String(password));

    db.prepare(`
      INSERT INTO users (
        id, username, display_name, email, phone, password_hash,
        online_status, last_seen_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, cleanUsername, String(displayName).trim().slice(0, 50), cleanEmail, cleanPhone, passHash, now, now);

    db.prepare(`INSERT OR IGNORE INTO notification_prefs (user_id) VALUES (?)`).run(id);

    const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id);
    const token = createSession(id, req);
    setSessionCookie(res, req, token);
    return res.status(201).json({ token, user: mapUserRow(row, true) });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Could not complete registration' });
  }
});

authRoutes.post('/login', (req, res) => {
  try {
    const { identifier, password, twoFactorCode } = req.body || {};
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Account identifier and password are required' });
    }
    const cleanId = String(identifier).trim().toLowerCase();
    const userRow = db.prepare(`
      SELECT * FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? OR phone = ?
    `).get(cleanId, cleanId, String(identifier).trim()) as any;

    if (!userRow || !verifyPassword(String(password), userRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    if (userRow.status === 'suspended') {
      return res.status(403).json({ error: 'This account has been suspended by moderation' });
    }
    if (userRow.two_factor_enabled) {
      if (!twoFactorCode) {
        return res.status(200).json({ requiresTwoFactor: true, hint: `Enter your 6-digit security code (${userRow.two_factor_secret || '246810'})` });
      }
      if (String(twoFactorCode).trim() !== (userRow.two_factor_secret || '246810')) {
        return res.status(401).json({ error: 'Invalid 2FA verification code' });
      }
    }

    const token = createSession(userRow.id, req);
    setSessionCookie(res, req, token);
    return res.json({ token, user: mapUserRow(userRow, true) });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

authRoutes.post('/forgot-password', (req, res) => {
  const { identifier } = req.body || {};
  if (!identifier) return res.status(400).json({ error: 'Email, phone, or username is required' });
  const cleanId = String(identifier).trim().toLowerCase();
  const userRow = db.prepare(`SELECT id, username FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? OR phone = ?`)
    .get(cleanId, cleanId, String(identifier).trim()) as any;

  if (!userRow) {
    return res.json({ message: 'If an account matches, a 6-digit recovery code has been generated.' });
  }
  const code = String(crypto.randomInt(100000, 999999));
  const expires = new Date(Date.now() + 15 * 60000).toISOString();
  db.prepare(`INSERT INTO password_resets (id, user_id, code, expires_at, used) VALUES (?, ?, ?, ?, 0)`)
    .run(generateId('rst'), userRow.id, code, expires);

  // Return recovery code in preview response so user can test full reset flow locally without external SMTP
  return res.json({
    message: 'Recovery code generated (valid 15 minutes).',
    previewResetCode: code,
  });
});

authRoutes.post('/reset-password', (req, res) => {
  const { identifier, code, newPassword } = req.body || {};
  if (!identifier || !code || !newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'Identifier, recovery code, and password (6+ chars) are required' });
  }
  const cleanId = String(identifier).trim().toLowerCase();
  const userRow = db.prepare(`SELECT id FROM users WHERE LOWER(username) = ? OR LOWER(email) = ? OR phone = ?`)
    .get(cleanId, cleanId, String(identifier).trim()) as any;
  if (!userRow) return res.status(400).json({ error: 'Invalid reset request' });

  const now = new Date().toISOString();
  const resetRow = db.prepare(`
    SELECT * FROM password_resets WHERE user_id = ? AND code = ? AND used = 0 AND expires_at > ? ORDER BY expires_at DESC LIMIT 1
  `).get(userRow.id, String(code).trim(), now) as any;
  if (!resetRow) return res.status(400).json({ error: 'Invalid or expired recovery code' });

  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(String(newPassword)), userRow.id);
  db.prepare(`UPDATE password_resets SET used = 1 WHERE id = ?`).run(resetRow.id);
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userRow.id);
  return res.json({ message: 'Password updated. Please sign in.' });
});

authRoutes.get('/me', requireAuth, (req: AuthRequest, res) => {
  return res.json({ user: req.user, token: req.sessionToken });
});

authRoutes.post('/logout', requireAuth, (req: AuthRequest, res) => {
  if (req.sessionToken) {
    db.prepare(`DELETE FROM sessions WHERE token = ?`).run(req.sessionToken);
  }
  if (req.user) {
    db.prepare(`UPDATE users SET online_status = 0, last_seen_at = ? WHERE id = ?`).run(new Date().toISOString(), req.user.id);
  }
  clearSessionCookie(res, req);
  return res.json({ ok: true });
});

authRoutes.post('/2fa', requireAuth, (req: AuthRequest, res) => {
  const { enabled } = req.body || {};
  const secret = enabled ? String(crypto.randomInt(100000, 999999)) : '';
  db.prepare(`UPDATE users SET two_factor_enabled = ?, two_factor_secret = ? WHERE id = ?`)
    .run(enabled ? 1 : 0, secret, req.user!.id);
  return res.json({ twoFactorEnabled: Boolean(enabled), securityCode: secret || null });
});

authRoutes.get('/sessions', requireAuth, (req: AuthRequest, res) => {
  const rows = db.prepare(`SELECT token, device_info, ip_address, created_at, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC`)
    .all(req.user!.id) as any[];
  const sessions = rows.map(r => ({
    id: r.token.slice(0, 12),
    deviceInfo: r.device_info,
    ipAddress: r.ip_address,
    createdAt: r.created_at,
    isCurrent: r.token === req.sessionToken,
  }));
  return res.json({ sessions });
});

authRoutes.delete('/sessions/:idPrefix', requireAuth, (req: AuthRequest, res) => {
  const { idPrefix } = req.params;
  db.prepare(`DELETE FROM sessions WHERE user_id = ? AND substr(token, 1, 12) = ?`).run(req.user!.id, idPrefix);
  return res.json({ ok: true });
});

authRoutes.delete('/account', requireAuth, (req: AuthRequest, res) => {
  const { password } = req.body || {};
  const row = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(req.user!.id) as any;
  if (!row || !password || !verifyPassword(String(password), row.password_hash)) {
    return res.status(401).json({ error: 'Confirm your password to permanently delete your account' });
  }
  db.prepare(`DELETE FROM users WHERE id = ?`).run(req.user!.id);
  clearSessionCookie(res, req);
  return res.json({ ok: true });
});
