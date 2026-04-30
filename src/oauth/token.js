import { Router } from 'express';
import { config } from '../config.js';
import {
  consumeAuthorizationCode,
  issueRefreshToken,
  rotateRefreshToken,
  signAccessToken,
} from './tokens.js';

const router = Router();

function validateClientCredentials({ client_id, client_secret }) {
  return client_id === config.oauth2.clientId && client_secret === config.oauth2.clientSecret;
}

function respondError(res, status, code, description) {
  return res.status(status).json({ error: code, error_description: description });
}

router.post('/', (req, res) => {
  const { grant_type, client_id, client_secret } = req.body;

  if (!validateClientCredentials({ client_id, client_secret })) {
    return respondError(res, 401, 'invalid_client', 'client authentication failed');
  }

  if (grant_type === 'authorization_code') {
    const { code, redirect_uri } = req.body;
    const entry = consumeAuthorizationCode(code);
    if (!entry) {
      return respondError(res, 400, 'invalid_grant', 'authorization code is invalid or expired');
    }
    if (entry.client_id !== client_id || entry.redirect_uri !== redirect_uri) {
      return respondError(res, 400, 'invalid_grant', 'client_id or redirect_uri mismatch');
    }
    const accessToken = signAccessToken({
      userId: entry.user_id,
      clientId: client_id,
      scope: entry.scope,
    });
    const refreshToken = issueRefreshToken({
      userId: entry.user_id,
      clientId: client_id,
      scope: entry.scope,
    });
    return res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: config.accessTokenTtlSeconds,
      refresh_token: refreshToken,
      scope: entry.scope,
    });
  }

  if (grant_type === 'refresh_token') {
    const { refresh_token } = req.body;
    if (!refresh_token) {
      return respondError(res, 400, 'invalid_request', 'refresh_token is required');
    }
    const rotated = rotateRefreshToken(refresh_token);
    if (!rotated) {
      return respondError(res, 400, 'invalid_grant', 'refresh_token is invalid or expired');
    }
    if (rotated.clientId !== client_id) {
      return respondError(
        res,
        400,
        'invalid_grant',
        'refresh_token does not belong to this client'
      );
    }
    const accessToken = signAccessToken({
      userId: rotated.userId,
      clientId: rotated.clientId,
      scope: rotated.scope,
    });
    return res.json({
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: config.accessTokenTtlSeconds,
      refresh_token: rotated.refreshToken,
      scope: rotated.scope,
    });
  }

  return respondError(
    res,
    400,
    'unsupported_grant_type',
    `grant_type "${grant_type}" is not supported`
  );
});

export default router;
