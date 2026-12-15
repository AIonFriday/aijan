// The aijan-web Worker. It serves the built site from dist/ (env.ASSETS), draws the pages that come from the
// sessions table in D1 (src/site.js: /sessions/:slug, its share image, /assets/sessions.js, the sitemap and llms.txt),
// and answers /api/*:
//   /api/auth/*                      accounts (Better Auth: Google, Apple, emailed link). See src/auth.js.
//   GET  /api/me                     who's in on this device, what they've tapped, live counts, which buttons work
//   POST /api/start                  a signed-out tap with just an email   body { email, tap }
//   POST /api/sessions/:slug/rsvp    RSVP, or undo it            body { on: true|false }
//   POST /api/sessions/:slug/want    "I want this", or undo it   body { on: true|false }
//   POST /api/sessions/:slug/guide   "I could guide this"
//   POST /api/suggestions            suggest an idea (goes to review)
//   POST /api/guide-offers           the offer-to-guide form on /guide
//   POST /api/krewes                 bring-your-krewe request
//   POST /api/slack/events           Slack events: Beignet answers @mentions in the admin channel. See src/slack-bot.js.
//   POST /api/admin                  the admin pages at /admin, for people on the team. See src/admin.js.
//   POST /mcp                        the admin MCP (one key per admin). See src/mcp.js and docs/admin.md.
// Data lives in D1 (aijan-db). See docs/architecture.md and docs/schema.md.

import { makeAuth, providers, BASE_PATH } from './auth.js';
import { site } from './site.js';
import { useFiles, renderSession } from '../scripts/og.mjs';
// Text and font files, bundled into the Worker by the "rules" in wrangler.jsonc.
import session from '../site/templates/session.html';
import faculty from '../site/templates/faculty.html';
import head from '../site/partials/head.html';
import header from '../site/partials/header.html';
import footer from '../site/partials/footer.html';
import sheet from '../site/partials/sheet.html';
import points from '../site/assets/nola-points.js';
import logoSvg from '../site/assets/brand/ai-january-compact-lockup-color.svg';
import display from '../scripts/fonts/BricolageGrotesque-ExtraBold.ttf';
import body from '../scripts/fonts/AtkinsonHyperlegible-Regular.ttf';
import bold from '../scripts/fonts/AtkinsonHyperlegible-Bold.ttf';
import mono from '../scripts/fonts/IBMPlexMono-SemiBold.ttf';
import * as api from './api.js';
import { sendTapNote, sendCancelNote } from './email.js';
import { postTap } from './slack.js';
import { handleMcp } from './mcp.js';
import { handleAdmin } from './admin.js';
import { handleSlackEvents, SlackBotBase } from './slack-bot.js';

useFiles({
  fonts: { 'BricolageGrotesque-ExtraBold.ttf': display, 'AtkinsonHyperlegible-Regular.ttf': body, 'AtkinsonHyperlegible-Bold.ttf': bold, 'IBMPlexMono-SemiBold.ttf': mono },
  points,
  logoSvg,
});
const pages = { templates: { session, faculty, head, header, footer, sheet }, renderSession };

// What the admin tools need from the Worker: a new email gets a Better Auth account, the same kind a tap on the site makes.
const adminDeps = (env, origin) => ({
  createUser: async (e, email, name) => {
    const ctx = await (await makeAuth(env, new Request(origin))).$context;
    return (await ctx.internalAdapter.createUser({ email, name, emailVerified: false })).id;
  },
});

// Beignet in Slack, one instance per Slack event. See src/slack-bot.js.
export class SlackBot extends SlackBotBase {
  deps(origin) {
    return adminDeps(this.env, origin || 'https://joinaijanuary.com');
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Where the button in a "here's what you picked" email lands. The utm tags let analytics tell email visits from direct ones.
const EMAIL_ME = '/me?utm_source=email&utm_medium=email&utm_campaign=tap_note';
const later = (ctx, p) => ctx?.waitUntil ? ctx.waitUntil(p.catch((e) => console.error(e))) : p.catch((e) => console.error(e));

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/api/health') return api.json({ ok: true, service: 'aijan-web' });
    if (path === '/mcp') {
      try {
        return await handleMcp(request, env, adminDeps(env, url.origin));
      } catch (e) {
        console.error(e);
        return api.err(500, 'Something went wrong on our end.');
      }
    }
    if (path === '/api/slack/events') {
      try {
        // Each Slack event gets its own Durable Object, which answers it from an alarm (src/slack-bot.js).
        return await handleSlackEvents(request, env, (mention) =>
          env.SLACK_BOT.get(env.SLACK_BOT.idFromName(mention.id || crypto.randomUUID())).fetch('https://slack-bot/', { method: 'POST', body: JSON.stringify(mention) }));
      } catch (e) {
        console.error(e);
        return api.err(500, 'Something went wrong on our end.');
      }
    }
    if (!path.startsWith('/api/')) {
      try {
        return (await site(request, env, ctx, pages)) || env.ASSETS.fetch(request);
      } catch (e) {
        console.error(e);
        return new Response('Something went wrong on our end.', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    }

    try {
      if (!env.DB || !env.BETTER_AUTH_SECRET) return api.err(503, 'Saving isn’t set up yet.');
      const mail = {};
      const auth = await makeAuth(env, request, mail);

      if (path.startsWith(BASE_PATH + '/')) return auth.handler(request);

      const signedIn = await auth.api.getSession({ headers: request.headers });
      const user = signedIn?.user || null;

      if (path === '/api/me' && request.method === 'GET') {
        const [counts, taps] = await Promise.all([api.counts(env), user ? api.mine(env, user.id) : null]);
        return api.json({
          user: user && { name: user.name, email: user.email, image: user.image },
          ...(taps || { rsvp: [], want: [], guide: [] }),
          counts,
          providers: providers(env),
        });
      }

      if (request.method !== 'POST') return api.err(405, 'Method not allowed');
      // Writes only come from our own pages: JSON bodies (which need a CORS preflight from anywhere else)
      // and, when the browser sends one, an Origin that matches.
      const origin = request.headers.get('Origin');
      if (origin && origin !== url.origin) return api.err(403, 'Wrong origin');
      if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) return api.err(415, 'Send JSON');
      const body = await request.json().catch(() => ({}));
      // The admin pages. Only people on the team whose email is proven get past 'me' (src/admin.js).
      if (path === '/api/admin') return handleAdmin(env, user, body, adminDeps(env, url.origin));
      // Tells the organizers in Slack. Never holds up or breaks the tap itself.
      const tellOrganizers = (tap, person, result) =>
        later(ctx, api.session(env, tap.slug).then((session) => postTap(env, { tap, person, result, session, origin: url.origin })));
      // For the routes below, which hand their response straight back to the browser.
      const tellAfter = async (tap, res) => {
        if (res.ok) tellOrganizers(tap, user, await res.clone().json());
        return res;
      };

      // Email first: a signed-out tap with just an email. The tap counts now; the email carries the details
      // and a one-time link to My sessions. See emailFirst in src/auth.js for who stays in on this device.
      if (path === '/api/start') {
        if (user) return api.err(409, 'You’re already in on this device.');
        const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
        if (!EMAIL.test(email)) return api.err(400, 'That doesn’t look like an email address.');
        const tap = body.tap && typeof body.tap === 'object' ? body.tap : {};
        if (!api.TAP_TYPES.includes(tap.type)) return api.err(400, 'Unknown tap.');
        if (!providers(env).includes('email')) return api.err(503, 'Email isn’t set up yet.');
        // Each of these makes an account, emails the address and posts in Slack, so one visitor only gets so many a minute
        // (START_LIMIT in wrangler.jsonc). Off where the binding isn't set, like the tests.
        if (env.START_LIMIT && !(await env.START_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') || 'unknown' })).success) {
          return api.err(429, 'That’s a lot at once. Wait a minute and try again.');
        }

        const { headers: set, response: who } = await auth.api.emailFirst({ body: { email }, headers: request.headers, returnHeaders: true });
        const res = await api.run(env, { id: who.userId }, tap);
        if (!res.ok) return res;
        const result = await res.json();
        tellOrganizers(tap, { email }, result);
        if (await api.canEmail(env, email)) {
          // Only what kind of tap it was and which session: nothing the person typed goes into the email.
          mail.tapNote = { tap: { type: tap.type, slug: tap.slug }, session: await api.session(env, tap.slug), count: result.count };
          later(ctx, auth.api.signInMagicLink({ body: { email, callbackURL: EMAIL_ME }, headers: request.headers }));
        }
        const out = api.json({ ...result, signedIn: who.isNew });
        for (const c of set.getSetCookie ? set.getSetCookie() : []) out.headers.append('Set-Cookie', c);
        return out;
      }

      if (!user) return api.err(401, 'Add your email first.');

      const m = path.match(/^\/api\/sessions\/([a-z0-9-]+)\/(rsvp|want|guide)$/);
      if (m) {
        const res = await api.toggle(env, user, m[1], m[2], body);
        // People who are in on this device get the RSVP in writing too, with the calendar invite.
        // Taking an RSVP back sends a cancel for that invite, so it comes off their calendar.
        if (res.ok && m[2] === 'rsvp') {
          const local = /^http:\/\/(localhost|127\.0\.0\.1)/.test(url.origin);
          const note = { to: user.email, origin: url.origin, url: `${url.origin}${EMAIL_ME}`, local };
          later(ctx, api.session(env, m[1]).then((session) => (body.on !== false
            ? sendTapNote(env, { ...note, tap: { type: 'rsvp', slug: m[1] }, session, oneTime: false })
            : session?.startsAt && sendCancelNote(env, { ...note, session }))));
        }
        return tellAfter({ ...body, type: m[2], slug: m[1] }, res);
      }
      if (path === '/api/suggestions') return tellAfter({ ...body, type: 'suggest' }, await api.suggest(env, user, body));
      if (path === '/api/guide-offers') return tellAfter({ ...body, type: 'guideOffer' }, await api.offerToGuide(env, user, body));
      if (path === '/api/krewes') return tellAfter({ ...body, type: 'krewe' }, await api.kreweRequest(env, user, body));
      return api.err(404, 'Not found');
    } catch (e) {
      console.error(e);
      return api.err(500, 'Something went wrong on our end.');
    }
  },
};
