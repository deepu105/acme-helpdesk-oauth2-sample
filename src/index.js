import express from 'express';
import session from 'express-session';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { config } from './config.js';
import './db.js';
import authorizeRouter from './oauth/authorize.js';
import tokenRouter from './oauth/token.js';
import userinfoRouter from './oauth/userinfo.js';
import ticketsRouter from './routes/tickets.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = express();

app.set('view engine', 'ejs');
app.set('views', join(__dirname, 'views'));

app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(
  session({
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax' },
  })
);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'acme-helpdesk', time: new Date().toISOString() });
});

app.use('/authorize', authorizeRouter);
app.use('/token', tokenRouter);
app.use('/userinfo', userinfoRouter);
app.use('/tickets', ticketsRouter);

app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err.status ?? 500;
  res.status(status).json({ error: err.code ?? 'internal_error', error_description: err.message });
});

app.listen(config.port, () => {
  console.log(`acme-helpdesk listening on http://localhost:${config.port}`);
});
