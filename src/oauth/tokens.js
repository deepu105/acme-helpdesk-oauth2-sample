import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { db } from '../db.js';

const hash = (token) => createHash('sha256').update(token).digest('hex');
const nowMs = () => Date.now();

export function signAccessToken({ userId, clientId, scope }) {
  return jwt.sign({ scope, client_id: clientId }, config.jwtSecret, {
    algorithm: 'HS256',
    subject: userId,
    expiresIn: config.accessTokenTtlSeconds,
    issuer: 'acme-helpdesk',
    audience: clientId,
  });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'], issuer: 'acme-helpdesk' });
}

export function issueAuthorizationCode({ userId, clientId, redirectUri, scope }) {
  const code = 'ac_' + randomBytes(24).toString('hex');
  const expiresAt = nowMs() + config.authorizationCodeTtlSeconds * 1000;
  db.prepare(
    `INSERT INTO authorization_codes (code, user_id, client_id, redirect_uri, scope, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(code, userId, clientId, redirectUri, scope, expiresAt);
  return code;
}

export function consumeAuthorizationCode(code) {
  const row = db.prepare('SELECT * FROM authorization_codes WHERE code = ?').get(code);
  if (!row) return null;
  db.prepare('DELETE FROM authorization_codes WHERE code = ?').run(code);
  if (row.expires_at < nowMs()) return null;
  return row;
}

export function issueRefreshToken({ userId, clientId, scope }) {
  const token = 'rt_' + randomBytes(32).toString('hex');
  const expiresAt = nowMs() + config.refreshTokenTtlSeconds * 1000;
  db.prepare(
    `INSERT INTO refresh_tokens (token_hash, user_id, client_id, scope, expires_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(hash(token), userId, clientId, scope, expiresAt);
  return token;
}

export function findActiveRefreshToken(token) {
  const row = db
    .prepare('SELECT * FROM refresh_tokens WHERE token_hash = ? AND revoked = 0')
    .get(hash(token));
  if (!row) return null;
  if (row.expires_at < nowMs()) return null;
  return row;
}

export function rotateRefreshToken(oldToken) {
  const existing = findActiveRefreshToken(oldToken);
  if (!existing) return null;
  db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE token_hash = ?').run(hash(oldToken));
  const next = issueRefreshToken({
    userId: existing.user_id,
    clientId: existing.client_id,
    scope: existing.scope,
  });
  return {
    refreshToken: next,
    userId: existing.user_id,
    clientId: existing.client_id,
    scope: existing.scope,
  };
}
