# acme-helpdesk-oauth2-sample

A tiny, single-process **OAuth2 provider + ticket API** written for the Auth0
blog post on using [Auth0 Token Vault](https://auth0.com/docs/secure/tokens/token-vault)
with a custom OAuth2 integration. It plays the role of an "internal
enterprise helpdesk" that an AI agent can call on a user's behalf.

> **Note**: This is a teaching sample. It is not production-ready — no
> rate limiting, opaque-token introspection, JWKS, or audit logs. Read it,
> clone it, register it in Auth0, and point your agent at it. Don't run it
> in production.

Paired post: **`TODO:` link to the Auth0 blog once it ships.**

## What it is

An Express app that exposes:

- `/authorize`, `/token`, `/userinfo` — a minimal OAuth2 authorization
  server with the `authorization_code` + `refresh_token` grants. Enough for
  Auth0's custom OAuth2 integration to treat it as a Token Vault–managed
  provider.
- `/tickets` (GET, POST, PATCH) — a small ticket API, scope-gated with
  `read:tickets` / `write:tickets`, seeded with 12 realistic tickets across
  three teams. This is what the agent actually calls.

## Prerequisites

- [Node.js](https://nodejs.org/) 20+
- [Bun](https://bun.sh/) (recommended) or npm
- An [Auth0 account](https://auth0.com/signup) — only needed when you wire
  it up as a custom OAuth2 connection (the sample runs fine standalone
  against `curl`).

## Quick start

```bash
git clone https://github.com/deepu105/acme-helpdesk-oauth2-sample.git
cd acme-helpdesk-oauth2-sample

bun install   # or npm install

cp .env.example .env.local
# Generate secrets and paste them into .env.local:
openssl rand -hex 32   # OAUTH2_CLIENT_SECRET
openssl rand -hex 32   # JWT_SECRET
openssl rand -hex 32   # SESSION_SECRET

bun run dev   # or npm run dev
```

You should see:

```
Seeded 3 users and 12 tickets.
acme-helpdesk listening on http://localhost:3001
```

Confirm:

```bash
curl -sSf http://localhost:3001/health
# {"status":"ok","service":"acme-helpdesk", …}
```

We are all set!

## Seeded users

All three users share the password `demo1234`.

| Email             | Name            | Team     | User ID      |
| ----------------- | --------------- | -------- | ------------ |
| `alice@acme.test` | Alice Nguyen    | payments | `user_alice` |
| `bob@acme.test`   | Bob Okafor      | platform | `user_bob`   |
| `carol@acme.test` | Carol Hernandez | data     | `user_carol` |

## OAuth2 endpoints

Supported scopes: `openid profile read:tickets write:tickets`.

### `GET /authorize`

Standard OAuth2 authorization endpoint. Renders a login form, then a
consent screen. On approval redirects to
`redirect_uri?code=<code>&state=<state>`.

Query parameters:

| Name            | Required | Notes                                     |
| --------------- | -------- | ----------------------------------------- |
| `response_type` | yes      | Must be `code`.                           |
| `client_id`     | yes      | Must match `OAUTH2_CLIENT_ID`.            |
| `redirect_uri`  | yes      | Must match `OAUTH2_REDIRECT_URI` exactly. |
| `scope`         | yes      | Space-separated list of supported scopes. |
| `state`         | no       | Echoed back to the redirect.              |

### `POST /token`

`Content-Type: application/x-www-form-urlencoded`. Client credentials are
passed in the body (`client_id`, `client_secret`).

Two grant types:

- `grant_type=authorization_code` — exchanges a `code` for an access
  token + refresh token. The `redirect_uri` must match the one used at
  `/authorize`.
- `grant_type=refresh_token` — rotates the refresh token (old one is
  revoked) and returns a new access token.

Response:

```json
{
  "access_token": "eyJ…",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "rt_…",
  "scope": "openid profile read:tickets write:tickets"
}
```

### `GET /userinfo`

Bearer-token protected. Returns the profile of the token's subject:

```json
{
  "sub": "user_alice",
  "user_id": "user_alice",
  "email": "alice@acme.test",
  "name": "Alice Nguyen",
  "picture": null
}
```

`user_id` is the field Auth0's custom OAuth2 fetch-user-profile script
reads; `sub` covers the OIDC case.

## Ticket API

All endpoints require a valid bearer token. Scope gates below.

| Method  | Path           | Scope           |
| ------- | -------------- | --------------- |
| `GET`   | `/tickets`     | `read:tickets`  |
| `GET`   | `/tickets/:id` | `read:tickets`  |
| `POST`  | `/tickets`     | `write:tickets` |
| `PATCH` | `/tickets/:id` | `write:tickets` |

### `GET /tickets` filters

All optional, combinable:

- `?assignee=me` — tickets assigned to the caller (resolved from the
  token's `sub`).
- `?assignee=user_alice` — tickets assigned to a specific user.
- `?status=open|in_progress|resolved|closed`
- `?team=payments|platform|data`
- `?priority=P1|P2|P3|P4`

### `POST /tickets` body

```json
{
  "title": "Payment processor timeout",
  "description": "p99 latency breached SLO.",
  "priority": "P1",
  "team": "payments",
  "assignee_id": "user_alice"
}
```

`reporter_id` is set to the caller. `status` defaults to `open`.

### `PATCH /tickets/:id` body

Any subset of `title`, `description`, `status`, `priority`,
`assignee_id`, `team`.

## Registering as an Auth0 custom OAuth2 connection

For the end-to-end tutorial, see the Auth0 blog post (link above). The
short version:

1. **Expose the sample on a public URL.** Auth0 needs to reach
   `/authorize`, `/token`, and `/userinfo`. A [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
   or [ngrok](https://ngrok.com/) tunnel pointed at `localhost:3001` works.
2. **Set `OAUTH2_REDIRECT_URI`** in `.env.local` to
   `https://<your-tenant>.auth0.com/login/callback` and restart the server.
3. In the Auth0 Dashboard, **Authentication → Social → Create Connection →
   Custom OAuth2**. Fill in:
   - **Name**: `acme-helpdesk` (or any slug — you'll use this with
     `auth0-tv connect <name>`)
   - **Client ID**: value of `OAUTH2_CLIENT_ID`
   - **Client Secret**: value of `OAUTH2_CLIENT_SECRET`
   - **Authorization URL**: `https://<public-url>/authorize`
   - **Token URL**: `https://<public-url>/token`
   - **Scope**: `openid profile read:tickets write:tickets`
   - **Fetch User Profile Script**: see below
4. Toggle **Connected Accounts for Token Vault** → on.
5. Enable the connection on the Auth0 application you use with `auth0-tv`.

### Fetch User Profile Script

Auth0 evaluates this Node.js function server-side to populate the user
profile after exchanging the access token.

```js
function fetchUserProfile(accessToken, ctx, cb) {
  request.get(
    {
      url: ctx.userinfo_endpoint,
      headers: { Authorization: 'Bearer ' + accessToken },
      json: true,
    },
    (err, _res, body) => {
      if (err) return cb(err);
      cb(null, {
        user_id: body.user_id,
        email: body.email,
        name: body.name,
      });
    }
  );
}
```

> 💡 **Note**: Auth0 injects `ctx.userinfo_endpoint` from the connection
> configuration. If your tenant version doesn't expose it, hardcode
> `https://<public-url>/userinfo` instead.

## Project layout

```
src/
├── index.js                   Express bootstrap + health check
├── config.js                  Env loading + validation
├── db.js                      SQLite schema, migrations, seed
├── oauth/
│   ├── authorize.js           GET /authorize, login + consent
│   ├── token.js               POST /token (auth_code + refresh grants)
│   ├── userinfo.js            GET /userinfo
│   └── tokens.js              JWT + code + refresh helpers
├── middleware/
│   └── requireScope.js        Bearer parse + scope check
├── routes/
│   └── tickets.js             Ticket CRUD
└── views/
    ├── login.ejs
    └── consent.ejs
```

## License

MIT.
