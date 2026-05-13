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

- [Node.js](https://nodejs.org/) 20–24 (22 LTS recommended). The repo ships
  a `.tool-versions` and `.nvmrc` pinned to Node 22 so [mise](https://mise.jdx.dev/),
  [asdf](https://asdf-vm.com/), [nvm](https://github.com/nvm-sh/nvm), or
  [fnm](https://github.com/Schniz/fnm) will switch automatically on `cd`.
  Node 25+ isn't supported yet because `better-sqlite3`'s prebuilt binaries
  don't cover it.
- [Bun](https://bun.sh/) (recommended) or npm
- An [Auth0 account](https://auth0.com/signup). Only needed when you wire it
  up as a custom OAuth2 connection (the sample runs fine standalone against
  `curl`).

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

## Register via the Auth0 Dashboard

The full click-through walkthrough in three steps. For an end-to-end
tutorial (including app setup, agent integration, and a Claude Code demo),
see the Auth0 blog post linked at the top of this README.

### Prerequisites

- Sample app running on a public URL (`https://$ACME_HOST`). Start a tunnel
  with [ngrok](https://ngrok.com/) or [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
  pointed at `localhost:3001`.
- `OAUTH2_REDIRECT_URI` in `.env.local` set to
  `https://<your-tenant>.auth0.com/login/callback`, and the app restarted so
  the new value takes effect.

### 1. Create the custom OAuth2 social connection

Head to the [Auth0 Dashboard](https://manage.auth0.com/), go to
**Authentication → Social**, click **Create Connection**, scroll to the
bottom of the provider list, and pick **Custom Social Connection**.

Fill in the fields:

| Field                 | Value                                                                   |
| --------------------- | ----------------------------------------------------------------------- |
| **Name**              | `acme-helpdesk`                                                         |
| **Client ID**         | `auth0-custom-oauth2` (the value of `OAUTH2_CLIENT_ID` in `.env.local`) |
| **Client Secret**     | The `OAUTH2_CLIENT_SECRET` you generated earlier                        |
| **Authorization URL** | `https://$ACME_HOST/authorize`                                          |
| **Token URL**         | `https://$ACME_HOST/token`                                              |
| **Scope**             | `openid profile read:tickets write:tickets`                             |

Paste the **Fetch User Profile Script** into the script editor. This is the
Node.js function Auth0 runs server-side after exchanging the authorization
code, to turn the access token into a user profile:

```js
function fetchUserProfile(accessToken, ctx, cb) {
  request.get(
    {
      url: "https://$ACME_HOST/userinfo",
      headers: { Authorization: "Bearer " + accessToken },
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

Replace `$ACME_HOST` with your actual tunnel hostname. The only
non-negotiable field in the returned profile is `user_id`, which Auth0 uses
to key the connected account to the user. `email` and `name` are optional
but helpful.

> 💡 **Note**: Custom OAuth2 connections don't populate
> `ctx.userinfo_endpoint`, so hardcode the URL as shown above.

Save the connection.

### 2. Toggle Connected Accounts for Token Vault

Scroll the connection's settings down to the **Purpose** section and flip
the **Connected Accounts for Token Vault** toggle on.

This tells Auth0: _when a user authorizes this connection, don't just log
them in; also store the access and refresh tokens in [Token Vault](https://auth0.com/ai/docs/intro/token-vault)
so my applications can retrieve them later._ Without it, the connection
works for login but tokens never get stored, and `auth0-tv fetch` will have
nothing to retrieve.

### 3. (Optional) Enable the connection on your `auth0-tv` application

`auth0-tv init` handles this automatically by enabling all social
connections on the app. If you want to do it manually, go to
**Applications → Applications**, pick the application you use with
`auth0-tv`, open **Connections**, find `acme-helpdesk`, and toggle it on.

## Alternative: register via the Auth0 CLI

If you'd rather script the setup than click through the Dashboard (for CI,
demos, or teardown/rebuild), the [Auth0 CLI](https://github.com/auth0/auth0-cli)
can create the connection via the Management API.

### Prerequisites

- [Auth0 CLI](https://github.com/auth0/auth0-cli) installed
- The sample app running on a public URL (`https://$ACME_HOST`)
- [`jq`](https://jqlang.org/) installed

This recipe creates the **connection only**. After it runs, use
`auth0-tv init` (or re-run it) to handle the Token Vault plumbing:
enabling the connection on your application, configuring MRRT, client
grants, and My Account API scopes.

### Log in with the scopes needed to manage connections

The default `auth0 login` token doesn't include `create:connections`. Re-login
with the scopes you need:

```bash
auth0 login --scopes "create:connections,update:connections,read:connections,delete:connections"
```

### Create the connection

Export the two values your shell will interpolate into the payload:

```bash
export ACME_HOST=<your-ngrok-hostname>          # e.g. foo.ngrok-free.app (no https://)
export OAUTH2_CLIENT_SECRET=<from .env.local>   # the 32-byte hex secret you generated earlier
```

Drop the `fetchUserProfile` script into its own file. The unquoted here-doc
delimiter (`JS`) lets bash expand `$ACME_HOST` as it writes the file:

```bash
cat > /tmp/fetchUserProfile.js <<JS
function fetchUserProfile(accessToken, ctx, cb) {
  request.get(
    {
      url: 'https://$ACME_HOST/userinfo',
      headers: { Authorization: 'Bearer ' + accessToken },
      json: true,
    },
    function (err, _res, body) {
      if (err) return cb(err);
      cb(null, {
        user_id: body.user_id,
        email: body.email,
        name: body.name,
      });
    }
  );
}
JS
```

Compose the full connection payload. `jq` handles JSON-escaping the script
and interpolating the host and secret:

```bash
jq -n \
  --rawfile script /tmp/fetchUserProfile.js \
  --arg host "$ACME_HOST" \
  --arg secret "$OAUTH2_CLIENT_SECRET" \
  '{
    name: "acme-helpdesk",
    strategy: "oauth2",
    connected_accounts: { active: true },
    options: {
      client_id: "auth0-custom-oauth2",
      client_secret: $secret,
      authorizationURL: "https://\($host)/authorize",
      tokenURL: "https://\($host)/token",
      scope: "openid profile read:tickets write:tickets",
      scripts: { fetchUserProfile: $script }
    }
  }' > /tmp/acme-connection.json
```

Then create the connection:

```bash
auth0 api post connections --data "$(cat /tmp/acme-connection.json)" \
  | jq '{id, name, strategy, connected_accounts}'
```

Expected output:

```json
{
  "id": "con_xxxxxxxxxxxxxxxx",
  "name": "acme-helpdesk",
  "strategy": "oauth2",
  "connected_accounts": { "active": true }
}
```

> ⚠️ **Gotcha**: `connected_accounts.active` must be at the **top level** of
> the connection object, not under `options`. The Management API silently
> accepts `options.connected_accounts.active: true` but the My Account API's
> `/me/v1/connected-accounts/connect` endpoint won't recognize it and the
> flow fails with `"The specified connection does not support connected
> accounts or is not active"`. If your connection was created without the
> top-level flag, patch it:
>
> ```bash
> auth0 api patch "connections/<CONNECTION_ID>" \
>   --data '{"connected_accounts":{"active":true}}'
> ```

### Verify

```bash
auth0 api get "connections/<CONNECTION_ID>" \
  | jq '{name, top_connected_accounts: .connected_accounts, options_scope: .options.scope, enabled_clients}'
```

Then run `auth0-tv connect acme-helpdesk --scopes "openid,profile,read:tickets,write:tickets" --allowed-domains "$ACME_HOST"` to drive the user consent flow.

### Teardown

```bash
auth0 api delete "connections/<CONNECTION_ID>"
```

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

skills/
└── acme-helpdesk/
    └── SKILL.md               Claude Code skill documenting this
                               API. Copy to ~/.claude/skills/ to let
                               an agent use /tickets without guessing
```

## License

MIT.
