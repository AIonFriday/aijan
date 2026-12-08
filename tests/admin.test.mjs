// ABOUTME: Tests for the admin pages' API (src/admin.js): who gets in, the team list, and that session tools run as on the MCP.
// ABOUTME: tests/d1.mjs (Node SQLite with every migration) stands in for D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeD1 } from './d1.mjs';
import { handleAdmin } from '../src/admin.js';
import { hashKey, newKey } from '../src/mcp.js';

async function setup() {
  const DB = fakeD1();
  const db = DB.raw;
  // Someone with an MCP key before 0008 ran starts on the team: run the copy again now that a key exists.
  db.prepare('INSERT INTO admin_keys (id, name, email, key_hash, role) VALUES (?, ?, ?, ?, ?)').run('k1', 'Andrew', 'Andrew@Example.com', await hashKey(newKey()), 'owner');
  db.exec("INSERT OR IGNORE INTO admins (email, name, added_by) SELECT lower(email), name, 'admin key' FROM admin_keys WHERE revoked_at IS NULL");
  const env = { DB };
  let users = 0;
  const deps = { createUser: async (e, email, name) => { const id = `u${++users}`; db.prepare('INSERT INTO "user" (id, name, email, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)').run(id, name, email, 'now', 'now'); return id; } };
  const call = async (user, body) => {
    const res = await handleAdmin(env, user, body, deps);
    return { status: res.status, ...(await res.json()) };
  };
  const andrew = { name: 'Andrew', email: 'andrew@example.com', emailVerified: true };
  return { db, call, andrew };
}

test('only proven emails on the team get in', async () => {
  const { call, andrew } = await setup();
  assert.deepEqual(await call(null, { action: 'me' }), { status: 200, in: false, reason: 'out' });
  // Typing someone's email on the site makes an unproven account: that never gets in.
  assert.equal((await call({ ...andrew, emailVerified: false }, { action: 'me' })).reason, 'verify');
  assert.equal((await call({ ...andrew, emailVerified: false }, { action: 'team' })).status, 403);
  assert.equal((await call({ email: 'stranger@example.com', emailVerified: true }, { action: 'me' })).reason, 'not-admin');
  assert.equal((await call({ email: 'stranger@example.com', emailVerified: true }, { action: 'tool', name: 'list_sessions' })).status, 403);
  assert.equal((await call(null, { action: 'inbox' })).status, 401);
  const me = await call(andrew, { action: 'me' });
  assert.equal(me.in, true);
  assert.equal(me.admin.email, 'andrew@example.com');
});

test('anyone on the team can add and remove people, but not themselves', async () => {
  const { call, andrew } = await setup();
  const added = await call(andrew, { action: 'team_add', email: ' Sam@Example.com ', name: 'Sam' });
  assert.equal(added.email, 'sam@example.com');
  assert.deepEqual(added.team.map((t) => t.email), ['andrew@example.com', 'sam@example.com']);
  const sam = { email: 'sam@example.com', emailVerified: true };
  assert.equal((await call(sam, { action: 'me' })).in, true);
  // Same full access: Sam can add someone too.
  assert.equal((await call(sam, { action: 'team_add', email: 'lee@example.com' })).ok, true);
  assert.match((await call(sam, { action: 'team_remove', email: 'sam@example.com' })).error, /yourself/);
  assert.equal((await call(andrew, { action: 'team_remove', email: 'sam@example.com' })).ok, true);
  assert.equal((await call(sam, { action: 'me' })).in, false);
  assert.equal((await call(andrew, { action: 'team_add', email: 'nope' })).status, 400);
  // Adding them back works.
  await call(andrew, { action: 'team_add', email: 'sam@example.com' });
  assert.equal((await call(sam, { action: 'me' })).in, true);
});

test('runs the session tools, but not the MCP key tools', async () => {
  const { call, andrew } = await setup();
  const made = await call(andrew, { action: 'tool', name: 'add_session', args: { title: 'Coffee and AI', description: 'Bring a laptop.', level: 'all', topics: ['curious'], status: 'scheduled', startsAt: '2027-01-12T08:00:00-06:00' } });
  assert.equal(made.slug, 'coffee-and-ai');
  await call(andrew, { action: 'tool', name: 'add_person', args: { slug: made.slug, email: 'pat@example.com', kind: 'rsvp', name: 'Pat' } });
  const { people } = await call(andrew, { action: 'tool', name: 'list_people', args: { slug: made.slug } });
  assert.deepEqual(people.map((p) => p.email), ['pat@example.com']);
  assert.match((await call(andrew, { action: 'tool', name: 'edit_session', args: { slug: made.slug } })).error, /Nothing to change/);
  assert.equal((await call(andrew, { action: 'tool', name: 'add_admin', args: { name: 'X', email: 'x@example.com' } })).status, 400);
  assert.equal((await call(andrew, { action: 'nope' })).status, 400);
});

test('the inbox lists suggestions, guide offers and group requests with who sent them', async () => {
  const { db, call, andrew } = await setup();
  db.prepare('INSERT INTO "user" (id, name, email, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)').run('p1', 'Pat', 'pat@example.com', 'now', 'now');
  db.prepare('INSERT INTO suggestions (id, text, user_id) VALUES (?, ?, ?)').run('s1', 'AI for brass bands', 'p1');
  db.prepare('INSERT INTO guide_offers (id, user_id, topics, what) VALUES (?, ?, ?, ?)').run('g1', 'p1', '["Making things"]', 'Music with AI');
  db.prepare('INSERT INTO krewe_requests (id, group_name, what, size, user_id) VALUES (?, ?, ?, ?, ?)').run('k1', 'Second line club', 'Flyers', '10-20', 'p1');
  const d = await call(andrew, { action: 'inbox' });
  assert.equal(d.suggestions[0].text, 'AI for brass bands');
  assert.equal(d.suggestions[0].email, 'pat@example.com');
  assert.deepEqual(d.guideOffers[0].topics, ['Making things']);
  assert.equal(d.groups[0].groupName, 'Second line club');
});
