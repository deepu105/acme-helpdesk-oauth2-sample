import { config as loadDotenv } from 'dotenv';

loadDotenv({ path: ['.env.local', '.env'] });

const required = [
  'OAUTH2_CLIENT_ID',
  'OAUTH2_CLIENT_SECRET',
  'OAUTH2_REDIRECT_URI',
  'JWT_SECRET',
  'SESSION_SECRET',
];

const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(
    `Missing required env vars: ${missing.join(', ')}\n` +
      `Copy .env.example to .env.local and fill them in.`
  );
  process.exit(1);
}

export const config = {
  port: Number(process.env.PORT ?? 3001),
  databasePath: process.env.DATABASE_PATH ?? 'data/helpdesk.db',
  oauth2: {
    clientId: process.env.OAUTH2_CLIENT_ID,
    clientSecret: process.env.OAUTH2_CLIENT_SECRET,
    redirectUri: process.env.OAUTH2_REDIRECT_URI,
  },
  jwtSecret: process.env.JWT_SECRET,
  sessionSecret: process.env.SESSION_SECRET,
  accessTokenTtlSeconds: 3600,
  refreshTokenTtlSeconds: 60 * 60 * 24 * 30,
  authorizationCodeTtlSeconds: 60,
};
