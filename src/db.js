import Database from 'better-sqlite3';
import bcrypt from 'bcrypt';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from './config.js';

mkdirSync(dirname(config.databasePath), { recursive: true });

export const db = new Database(config.databasePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    email         TEXT UNIQUE NOT NULL,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    team          TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tickets (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    title         TEXT NOT NULL,
    description   TEXT,
    status        TEXT NOT NULL CHECK (status IN ('open','in_progress','resolved','closed')),
    priority      TEXT NOT NULL CHECK (priority IN ('P1','P2','P3','P4')),
    assignee_id   TEXT REFERENCES users(id),
    reporter_id   TEXT NOT NULL REFERENCES users(id),
    team          TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS authorization_codes (
    code          TEXT PRIMARY KEY,
    user_id       TEXT NOT NULL REFERENCES users(id),
    client_id     TEXT NOT NULL,
    redirect_uri  TEXT NOT NULL,
    scope         TEXT NOT NULL,
    expires_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS refresh_tokens (
    token_hash    TEXT PRIMARY KEY,
    user_id       TEXT NOT NULL REFERENCES users(id),
    client_id     TEXT NOT NULL,
    scope         TEXT NOT NULL,
    expires_at    INTEGER NOT NULL,
    revoked       INTEGER NOT NULL DEFAULT 0
  );
`);

const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;

if (userCount === 0) {
  const seedUsers = [
    { id: 'user_alice', email: 'alice@acme.test', name: 'Alice Nguyen', team: 'payments' },
    { id: 'user_bob', email: 'bob@acme.test', name: 'Bob Okafor', team: 'platform' },
    { id: 'user_carol', email: 'carol@acme.test', name: 'Carol Hernandez', team: 'data' },
  ];
  const passwordHash = bcrypt.hashSync('demo1234', 10);
  const insertUser = db.prepare(
    'INSERT INTO users (id, email, name, password_hash, team) VALUES (?, ?, ?, ?, ?)'
  );
  for (const u of seedUsers) {
    insertUser.run(u.id, u.email, u.name, passwordHash, u.team);
  }

  const seedTickets = [
    [
      'Payment processor timeout spikes',
      'p99 latency breached SLO for 3 windows.',
      'open',
      'P1',
      'user_alice',
      'user_carol',
      'payments',
    ],
    [
      'Stripe webhook retries flooding logs',
      'Duplicate deliveries after a partial outage.',
      'in_progress',
      'P2',
      'user_alice',
      'user_bob',
      'payments',
    ],
    [
      'Refund endpoint 500s on missing metadata',
      'Introduced by last Tuesday deploy.',
      'open',
      'P2',
      'user_alice',
      'user_alice',
      'payments',
    ],
    [
      'Deploy pipeline OOM on monorepo build',
      'CI runner needs more RAM or a smarter cache.',
      'open',
      'P3',
      'user_bob',
      'user_bob',
      'platform',
    ],
    [
      'k8s node draining stuck on auth-service',
      'PDB blocks eviction during patch.',
      'in_progress',
      'P1',
      'user_bob',
      'user_carol',
      'platform',
    ],
    [
      'Promote Grafana dashboards to v10',
      'Blocked on plugin compatibility.',
      'resolved',
      'P4',
      'user_bob',
      'user_bob',
      'platform',
    ],
    [
      'Nightly ETL skipping late-arriving events',
      'Watermark window too tight for EU region.',
      'open',
      'P2',
      'user_carol',
      'user_carol',
      'data',
    ],
    [
      'PII columns missing masking on staging',
      'Access review flagged this last week.',
      'in_progress',
      'P1',
      'user_carol',
      'user_alice',
      'data',
    ],
    [
      'Feature store freshness alert spam',
      'Threshold miscalibrated after migration.',
      'open',
      'P3',
      'user_carol',
      'user_bob',
      'data',
    ],
    [
      'Onboarding doc links to retired tool',
      'Replace references to the old secrets manager.',
      'closed',
      'P4',
      'user_alice',
      'user_carol',
      'payments',
    ],
    [
      'Rotate database credentials in prod',
      'Quarterly compliance rotation.',
      'open',
      'P2',
      'user_bob',
      'user_alice',
      'platform',
    ],
    [
      'Backfill historical currency rates',
      'Needed for Q1 revenue recon.',
      'in_progress',
      'P3',
      'user_carol',
      'user_carol',
      'data',
    ],
  ];
  const insertTicket = db.prepare(
    `INSERT INTO tickets (title, description, status, priority, assignee_id, reporter_id, team)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const t of seedTickets) {
    insertTicket.run(...t);
  }

  console.log(`Seeded ${seedUsers.length} users and ${seedTickets.length} tickets.`);
}

export function findUserByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email);
}

export function findUserById(id) {
  return db.prepare('SELECT id, email, name, team FROM users WHERE id = ?').get(id);
}

export function verifyPassword(user, password) {
  return bcrypt.compareSync(password, user.password_hash);
}
