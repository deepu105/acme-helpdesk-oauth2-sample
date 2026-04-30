import { Router } from 'express';
import { db } from '../db.js';
import { requireScope } from '../middleware/requireScope.js';

const router = Router();

const VALID_STATUS = new Set(['open', 'in_progress', 'resolved', 'closed']);
const VALID_PRIORITY = new Set(['P1', 'P2', 'P3', 'P4']);

function serializeTicket(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assignee_id: row.assignee_id,
    reporter_id: row.reporter_id,
    team: row.team,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

router.get('/', requireScope('read:tickets'), (req, res) => {
  const filters = [];
  const params = [];
  const { assignee, status, team, priority } = req.query;

  if (assignee) {
    filters.push('assignee_id = ?');
    params.push(assignee === 'me' ? req.auth.sub : assignee);
  }
  if (status) {
    if (!VALID_STATUS.has(status))
      return res
        .status(400)
        .json({ error: 'invalid_request', error_description: `bad status: ${status}` });
    filters.push('status = ?');
    params.push(status);
  }
  if (team) {
    filters.push('team = ?');
    params.push(team);
  }
  if (priority) {
    if (!VALID_PRIORITY.has(priority))
      return res
        .status(400)
        .json({ error: 'invalid_request', error_description: `bad priority: ${priority}` });
    filters.push('priority = ?');
    params.push(priority);
  }

  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM tickets ${where} ORDER BY priority ASC, updated_at DESC`)
    .all(...params);
  res.json({ tickets: rows.map(serializeTicket), count: rows.length });
});

router.get('/:id', requireScope('read:tickets'), (req, res) => {
  const row = db.prepare('SELECT * FROM tickets WHERE id = ?').get(Number(req.params.id));
  if (!row)
    return res.status(404).json({ error: 'not_found', error_description: 'ticket not found' });
  res.json(serializeTicket(row));
});

router.post('/', requireScope('write:tickets'), (req, res) => {
  const { title, description, priority, team, assignee_id } = req.body;
  if (!title || !priority || !team) {
    return res.status(400).json({
      error: 'invalid_request',
      error_description: 'title, priority, and team are required',
    });
  }
  if (!VALID_PRIORITY.has(priority)) {
    return res
      .status(400)
      .json({ error: 'invalid_request', error_description: `bad priority: ${priority}` });
  }
  const info = db
    .prepare(
      `INSERT INTO tickets (title, description, status, priority, assignee_id, reporter_id, team)
       VALUES (?, ?, 'open', ?, ?, ?, ?)`
    )
    .run(title, description ?? null, priority, assignee_id ?? null, req.auth.sub, team);
  const created = db.prepare('SELECT * FROM tickets WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(serializeTicket(created));
});

router.patch('/:id', requireScope('write:tickets'), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);
  if (!existing)
    return res.status(404).json({ error: 'not_found', error_description: 'ticket not found' });

  const allowed = ['title', 'description', 'status', 'priority', 'assignee_id', 'team'];
  const updates = [];
  const params = [];
  for (const key of allowed) {
    if (req.body[key] === undefined) continue;
    if (key === 'status' && !VALID_STATUS.has(req.body.status)) {
      return res
        .status(400)
        .json({ error: 'invalid_request', error_description: `bad status: ${req.body.status}` });
    }
    if (key === 'priority' && !VALID_PRIORITY.has(req.body.priority)) {
      return res
        .status(400)
        .json({
          error: 'invalid_request',
          error_description: `bad priority: ${req.body.priority}`,
        });
    }
    updates.push(`${key} = ?`);
    params.push(req.body[key]);
  }
  if (updates.length === 0) {
    return res
      .status(400)
      .json({ error: 'invalid_request', error_description: 'no updatable fields provided' });
  }
  updates.push("updated_at = datetime('now')");
  params.push(id);
  db.prepare(`UPDATE tickets SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(id);
  res.json(serializeTicket(updated));
});

export default router;
