import { verifyAccessToken } from '../oauth/tokens.js';

export function requireScope(...required) {
  return (req, res, next) => {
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
    const granted = new Set((claims.scope ?? '').split(/\s+/).filter(Boolean));
    const missing = required.filter((s) => !granted.has(s));
    if (missing.length > 0) {
      return res.status(403).json({
        error: 'insufficient_scope',
        error_description: `missing required scope(s): ${missing.join(', ')}`,
        required_scopes: required,
      });
    }
    req.auth = { sub: claims.sub, scope: Array.from(granted), clientId: claims.aud };
    next();
  };
}
