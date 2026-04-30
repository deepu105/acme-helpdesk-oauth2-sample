import { Router } from 'express';
import { findUserById } from '../db.js';
import { verifyAccessToken } from './tokens.js';

const router = Router();

router.get('/', (req, res) => {
  const authHeader = req.get('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return res
      .status(401)
      .json({ error: 'invalid_token', error_description: 'missing bearer token' });
  }
  let claims;
  try {
    claims = verifyAccessToken(match[1]);
  } catch {
    return res
      .status(401)
      .json({ error: 'invalid_token', error_description: 'token is invalid or expired' });
  }
  const user = findUserById(claims.sub);
  if (!user) {
    return res
      .status(401)
      .json({ error: 'invalid_token', error_description: 'user no longer exists' });
  }
  res.json({
    sub: user.id,
    user_id: user.id,
    email: user.email,
    name: user.name,
    picture: null,
  });
});

export default router;
