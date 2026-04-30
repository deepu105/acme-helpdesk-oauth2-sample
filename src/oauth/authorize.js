import { Router } from 'express';
import { config } from '../config.js';
import { findUserByEmail, verifyPassword } from '../db.js';
import { issueAuthorizationCode } from './tokens.js';

const router = Router();

const SUPPORTED_SCOPES = new Set(['openid', 'profile', 'read:tickets', 'write:tickets']);

function validateClient({ client_id, redirect_uri }) {
  if (client_id !== config.oauth2.clientId) {
    return { ok: false, error: 'unknown client_id' };
  }
  if (redirect_uri !== config.oauth2.redirectUri) {
    return { ok: false, error: 'redirect_uri does not match the registered value' };
  }
  return { ok: true };
}

function parseScopes(scope) {
  const requested = (scope ?? '').split(/\s+/).filter(Boolean);
  const unsupported = requested.filter((s) => !SUPPORTED_SCOPES.has(s));
  if (unsupported.length > 0) {
    return { ok: false, error: `unsupported scope(s): ${unsupported.join(', ')}` };
  }
  return { ok: true, scopes: requested };
}

function stashOauthRequest(req) {
  const { client_id, redirect_uri, scope, state, response_type } = req.query;
  req.session.oauthRequest = { client_id, redirect_uri, scope, state, response_type };
}

function requireOauthRequest(req, res, next) {
  if (!req.session.oauthRequest) {
    return res.status(400).send('No pending OAuth request. Start at /authorize.');
  }
  next();
}

router.get('/', (req, res) => {
  const { response_type, client_id, redirect_uri, scope } = req.query;
  if (response_type !== 'code') {
    return res.status(400).send('response_type must be "code".');
  }
  const clientCheck = validateClient({ client_id, redirect_uri });
  if (!clientCheck.ok) return res.status(400).send(clientCheck.error);
  const scopeCheck = parseScopes(scope);
  if (!scopeCheck.ok) return res.status(400).send(scopeCheck.error);

  stashOauthRequest(req);

  if (req.session.userId) {
    return res.redirect('/authorize/consent');
  }
  res.render('login', { error: null });
});

router.post('/login', requireOauthRequest, (req, res) => {
  const { email, password } = req.body;
  const user = findUserByEmail(email ?? '');
  if (!user || !verifyPassword(user, password ?? '')) {
    return res.status(401).render('login', { error: 'Invalid email or password.' });
  }
  req.session.userId = user.id;
  res.redirect('/authorize/consent');
});

router.get('/consent', requireOauthRequest, (req, res) => {
  if (!req.session.userId) return res.redirect('/authorize');
  const { scope, client_id } = req.session.oauthRequest;
  res.render('consent', {
    scopes: (scope ?? '').split(/\s+/).filter(Boolean),
    clientId: client_id,
  });
});

router.post('/consent', requireOauthRequest, (req, res) => {
  if (!req.session.userId) return res.redirect('/authorize');
  const { decision } = req.body;
  const { redirect_uri, state, scope, client_id } = req.session.oauthRequest;

  if (decision !== 'allow') {
    const url = new URL(redirect_uri);
    url.searchParams.set('error', 'access_denied');
    if (state) url.searchParams.set('state', state);
    req.session.oauthRequest = undefined;
    return res.redirect(url.toString());
  }

  const code = issueAuthorizationCode({
    userId: req.session.userId,
    clientId: client_id,
    redirectUri: redirect_uri,
    scope: scope ?? '',
  });

  const url = new URL(redirect_uri);
  url.searchParams.set('code', code);
  if (state) url.searchParams.set('state', state);
  req.session.oauthRequest = undefined;
  res.redirect(url.toString());
});

export default router;
