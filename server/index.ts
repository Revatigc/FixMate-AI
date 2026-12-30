import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

const localRequire = createRequire(import.meta.url);
const dependencyRoot = process.env.FIXMATE_NODE_MODULES;
const fallbackRequire = dependencyRoot ? createRequire(resolve(dependencyRoot, 'package.json')) : localRequire;
const load = (name: string) => { try { return localRequire(name); } catch { return fallbackRequire(name); } };
const Fastify = load('fastify').default || load('fastify');
const cors = load('@fastify/cors').default || load('@fastify/cors');
const { z } = load('zod');

const dbPath = resolve(process.env.DATABASE_PATH || './data/fixmate.db');
mkdirSync(dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(`CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY, issue TEXT NOT NULL, category TEXT NOT NULL,
  location TEXT NOT NULL, urgency TEXT NOT NULL, preferred_time TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open', created_at TEXT NOT NULL
)`);

type Ticket = { id: string; issue: string; category: string; location: string; urgency: string; preferred_time: string; status: string; created_at: string };
const listTickets = db.prepare('SELECT * FROM tickets ORDER BY created_at DESC');
const getTicket = db.prepare('SELECT * FROM tickets WHERE id = ?');
const insertTicket = db.prepare('INSERT INTO tickets VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
const updateTicket = db.prepare('UPDATE tickets SET status = ? WHERE id = ?');

const app = Fastify({ logger: true });
await app.register(cors, { origin: true });
app.get('/api/health', async () => ({ ok: true, storage: 'sqlite', assistant: process.env.GEMINI_API_KEY ? 'gemini-configured' : 'local-intake' }));
app.get('/api/tickets', async () => listTickets.all() as Ticket[]);

const intakeSchema = z.object({ text: z.string().min(3).max(1200), language: z.enum(['English', 'Hinglish']).default('English') });
app.post('/api/assistant', async (request, reply) => {
  const parsed = intakeSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: 'Please describe the maintenance issue in a little more detail.' });
  const text = parsed.data.text.trim();
  const lower = text.toLowerCase();
  const category = /water|tap|leak|pipe|drain|plumb/.test(lower) ? 'Plumbing' : /light|power|switch|socket|electric|fan/.test(lower) ? 'Electrical' : /door|lock|window|cabinet|furniture/.test(lower) ? 'Carpentry' : /ac|air.?condition|cool|heat|fridge/.test(lower) ? 'Appliance' : 'General maintenance';
  const urgency = /urgent|emergency|flood|spark|smoke|danger|asap/.test(lower) ? 'High' : /today|soon|not working/.test(lower) ? 'Medium' : 'Low';
  const room = text.match(/\b(?:room|unit|flat|apt|apartment)\s*(?:no\.?\s*)?[A-Za-z0-9-]+/i)?.[0] || '';
  const title = text.length > 72 ? `${text.slice(0, 69).trim()}…` : text;
  if (process.env.GEMINI_API_KEY) {
    try {
      const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ systemInstruction: { parts: [{ text: 'You are FixMate, a careful maintenance intake assistant. Convert the resident message into a concise, truthful draft. Do not invent a location or facts. Infer category and urgency conservatively. Output JSON only with keys reply, issue, category, location, urgency, preferred_time. Categories: General maintenance, Plumbing, Electrical, Carpentry, Appliance, Other. Urgency: Low, Medium, High. Never claim a ticket was submitted.' }] }, contents: [{ role: 'user', parts: [{ text: `Language: ${parsed.data.language}\nResident message: ${text}` }] }], generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { reply: { type: 'STRING' }, issue: { type: 'STRING' }, category: { type: 'STRING' }, location: { type: 'STRING' }, urgency: { type: 'STRING', enum: ['Low', 'Medium', 'High'] }, preferred_time: { type: 'STRING' } }, required: ['reply','issue','category','location','urgency','preferred_time'] } } })
      });
      if (response.ok) {
        const data: any = await response.json();
        const generated = JSON.parse(data.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
        const draft = createSchema.parse(generated);
        return { reply: generated.reply, draft, source: 'gemini' };
      }
      app.log.warn({ status: response.status }, 'Gemini unavailable; using local intake fallback');
    } catch (error) { app.log.warn({ error }, 'Gemini failed; using local intake fallback'); }
  }
  return { reply: `I’ve got it. This sounds like a ${category.toLowerCase()} request${urgency === 'High' ? ', and I’ve marked it as high priority' : ''}. Please review the details before I send it to your maintenance team.`, draft: { issue: title, category, location: room, urgency, preferred_time: urgency === 'High' ? 'As soon as possible' : 'Flexible' }, source: 'local-intake' };
});

const createSchema = z.object({ issue: z.string().min(3).max(500), category: z.string().min(1).max(80), location: z.string().min(1).max(120), urgency: z.enum(['Low', 'Medium', 'High']), preferred_time: z.string().min(1).max(100) });
app.post('/api/tickets', async (request, reply) => {
  const parsed = createSchema.safeParse(request.body);
  if (!parsed.success) return reply.code(400).send({ error: 'Please complete the issue, location, priority, and preferred time.' });
  const ticket: Ticket = { id: `FM-${randomUUID().slice(0, 8).toUpperCase()}`, ...parsed.data, status: 'Open', created_at: new Date().toISOString() };
  insertTicket.run(ticket.id, ticket.issue, ticket.category, ticket.location, ticket.urgency, ticket.preferred_time, ticket.status, ticket.created_at);
  return reply.code(201).send(ticket);
});
app.patch('/api/tickets/:id', async (request, reply) => {
  const body = z.object({ status: z.enum(['Open', 'In Progress', 'Resolved']) }).safeParse(request.body);
  const { id } = request.params as { id: string };
  if (!body.success) return reply.code(400).send({ error: 'Choose a valid ticket status.' });
  if (!getTicket.get(id)) return reply.code(404).send({ error: 'Ticket not found.' });
  updateTicket.run(body.data.status, id);
  return getTicket.get(id);
});

const port = Number(process.env.PORT || 8000);
await app.listen({ port, host: '0.0.0.0' });
