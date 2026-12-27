// ABOUTME: The admin pages' API (POST /api/admin): sessions, people, faculty, the inbox and the team, for people on the admins list.
// ABOUTME: Session and faculty changes run the same tools as the admin MCP (src/mcp.js), so the rules and logs are the same.
//
// Who gets in: someone with an account on the site (src/auth.js) whose email is proven (they opened an emailed link,
// or came from Google or Apple) and is on the admins table (migrations/0008). Typing an email on the site makes an
// unproven account, so it never lets anyone in here. One level only (Andrew, Dec 8 2026): everyone on the list can do
// everything, including adding and removing other people on the Team tab. See docs/admin.md.
//
// Every request is a JSON POST { action, ...args }. worker.js only passes it on after its same-site and JSON checks.

import { runTool } from './mcp.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The MCP tools the pages may run. Keys (add_admin, remove_admin, whoami) stay in the MCP; the Team tab manages page access.
export const PAGE_TOOLS = [
  'list_sessions', 'get_session', 'add_session', 'edit_session', 'hide_session', 'show_session',
  'list_people', 'add_person', 'remove_person', 'export_people',
  'list_faculty', 'get_faculty', 'edit_faculty', 'hide_faculty', 'show_faculty',
];

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const now = () => new Date().toISOString();
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// The admins row for this signed-in user, or null.
export async function adminFor(env, user) {
  if (!user?.email || !user.emailVerified) return null;
  return env.DB.prepare('SELECT email, name FROM admins WHERE email = ? AND removed_at IS NULL').bind(String(user.email).toLowerCase()).first();
}

// Where someone stands, for the page to show the right screen. Says nothing about who is on the team.
async function whoIs(env, user) {
  if (!user) return { in: false, reason: 'out' };
  if (!user.emailVerified) return { in: false, reason: 'verify', email: user.email };
  const row = await adminFor(env, user);
  if (!row) return { in: false, reason: 'not-admin', email: user.email };
  return { in: true, admin: { email: row.email, name: row.name || user.name || '' } };
}

async function inbox(env) {
  const q = (sql) => env.DB.prepare(sql).all().then((r) => r.results);
  const [suggestions, offers, groups] = await Promise.all([
    q('SELECT s.text, s.status, s.created_at, u.name, u.email FROM suggestions s JOIN "user" u ON u.id = s.user_id ORDER BY s.created_at DESC LIMIT 300'),
    q('SELECT g.topics, g.what, g.guide_as, g.status, g.created_at, u.name, u.email FROM guide_offers g JOIN "user" u ON u.id = g.user_id ORDER BY g.created_at DESC LIMIT 300'),
    q('SELECT k.group_name, k.what, k.size, k.status, k.created_at, u.name, u.email FROM krewe_requests k JOIN "user" u ON u.id = k.user_id ORDER BY k.created_at DESC LIMIT 300'),
  ]);
  const who = (r) => ({ name: r.name || null, email: r.email, added: r.created_at, status: r.status });
  const topics = (v) => { try { return JSON.parse(v || '[]'); } catch { return []; } };
  return {
    suggestions: suggestions.map((r) => ({ ...who(r), text: r.text })),
    guideOffers: offers.map((r) => ({ ...who(r), topics: topics(r.topics), what: r.what || '', guideAs: r.guide_as || null })),
    groups: groups.map((r) => ({ ...who(r), groupName: r.group_name, what: r.what, size: r.size || null })),
  };
}

async function team(env) {
  const { results } = await env.DB.prepare('SELECT email, name, added_by, created_at FROM admins WHERE removed_at IS NULL ORDER BY created_at').all();
  return { team: results.map((r) => ({ email: r.email, name: r.name, addedBy: r.added_by, added: r.created_at })) };
}

async function addToTeam(env, me, args) {
  const email = text(args.email, 254).toLowerCase();
  if (!EMAIL.test(email)) return json({ error: 'That doesn’t look like an email address.' }, 400);
  const name = text(args.name, 80);
  await env.DB.prepare(
    'INSERT INTO admins (email, name, added_by) VALUES (?, ?, ?) ON CONFLICT (email) DO UPDATE SET name = COALESCE(NULLIF(excluded.name, \'\'), admins.name), added_by = excluded.added_by, removed_at = NULL'
  ).bind(email, name, me.email).run();
  console.log(JSON.stringify({ admin: 'team_add', by: me.email, email }));
  return json({ ok: true, email, ...(await team(env)) });
}

async function removeFromTeam(env, me, args) {
  const email = text(args.email, 254).toLowerCase();
  if (email === me.email) return json({ error: 'You can’t remove yourself. Ask someone else on the team.' }, 400);
  const res = await env.DB.prepare('UPDATE admins SET removed_at = ? WHERE email = ? AND removed_at IS NULL').bind(now(), email).run();
  if (!res.meta.changes) return json({ error: `${email} isn’t on the team.` }, 404);
  console.log(JSON.stringify({ admin: 'team_remove', by: me.email, email }));
  return json({ ok: true, email, ...(await team(env)) });
}

// body: { action: 'me' | 'tool' | 'inbox' | 'team' | 'team_add' | 'team_remove', ... }
export async function handleAdmin(env, user, body, deps) {
  const action = body?.action;
  if (action === 'me') return json(await whoIs(env, user));
  const row = await adminFor(env, user);
  if (!row) return json({ error: user ? 'You’re not on the team for this page.' : 'Open the link we emailed you first.' }, user ? 403 : 401);
  // The MCP tools check a role; on the pages everyone has the same full access.
  const me = { email: row.email, name: row.name || user.name || row.email, role: 'owner', via: 'web' };

  if (action === 'tool') {
    if (!PAGE_TOOLS.includes(body.name)) return json({ error: `Unknown tool: ${body.name}` }, 400);
    const r = await runTool(env, me, body.name, body.args, deps);
    return r.ok ? json(r.out) : json({ error: r.error }, 400);
  }
  if (action === 'inbox') return json(await inbox(env));
  if (action === 'team') return json(await team(env));
  if (action === 'team_add') return addToTeam(env, me, body);
  if (action === 'team_remove') return removeFromTeam(env, me, body);
  return json({ error: 'Unknown action.' }, 400);
}
