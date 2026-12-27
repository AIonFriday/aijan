# Admin

There are two ways in: the **admin pages** at `/admin`, for anyone on the team in a browser, and the **admin MCP** at `/mcp`, for Claude and Beignet. Both run the same tools, so the rules are the same.

## The admin pages

`https://joinaijanuary.com/admin` (code: `site/pages/admin.html`, `site/assets/admin.js`, `src/admin.js`; tests: `tests/admin.test.mjs`).

- **Sessions:** every session and idea, hidden and cancelled ones too, with how many RSVPed or want it. Open one to see who (name, email, when), copy their emails, download a CSV door list, add or remove someone, hide or show it, and edit any field but the link. "New session" adds one.
- **Inbox:** ideas people suggested, offers to guide from /guide, and group requests from /krewe, with who sent them. Read only.
- **Faculty:** everyone on the faculty pages. Edit a role, bio, links, featured and order, or hide someone. Names, photos and projects stay with Beignet or the MCP (names must match session guides, and photos need the person's OK).
- **Team:** who can use the page. Add someone by email or remove them.

**Who gets in.** One level only (Andrew, Dec 8 2026): everyone on the team can see and change everything, emails included, and add or remove other people. Nobody can remove themselves. The list is the `admins` table (`migrations/0008_admins.sql`); everyone who had an MCP key when it ran starts on it.

They get in with the site's own accounts (`docs/auth.md`): type the email on /admin and open the link we send, or use Google or Apple with the same email. Only a **proven** email counts. Typing an email on the site makes an unproven account (email first), so typing someone else's email never gets anyone in. Adding someone sends nothing: tell them to go to /admin.

**How it works.** The page talks to `POST /api/admin` with `{ action, … }`: `me`, `tool` (one of the MCP tools in `PAGE_TOOLS`, run with `runTool` from `src/mcp.js`, so every change is logged with the person's email and `via: "web"`), `inbox`, `team`, `team_add`, `team_remove`. The Worker's same-site and JSON checks run first. The page loads no analytics (`noTrack` in `scripts/build.mjs`), since it shows emails, and is `noindex`.

To try it locally with made-up people: `npm run preview`, then open `http://localhost:8787/admin`.

## Admin MCP

Organizers can also update the site by asking Claude (or any MCP client) to use the admin tools at `https://joinaijanuary.com/mcp`. Each admin has their own key. Changes show on the site right away, because sessions and faculty live in D1.

The code is `src/mcp.js`, the keys table is `migrations/0003_admin_keys.sql`, and the tests are `tests/mcp.test.mjs`.

### Tools

| Tool | What it does |
| --- | --- |
| `list_sessions` | Every session, including hidden and cancelled ones, with RSVP, want and guide counts |
| `get_session` | One session: every field, its counts and its page link |
| `add_session` | A new session. The slug is made from the title and never changes |
| `edit_session` | Change any field but the slug. Set `status` to `cancelled` to cancel. `guides` is a list of `{ name, url }`; the optional `url` (a website or LinkedIn) links the name on the session page |
| `hide_session` / `show_session` | Take a session off the site and put it back, keeping everyone's taps |
| `list_people` | Who RSVPed, wants it, or is guiding, with names and emails |
| `add_person` | Add someone by email as an RSVP, a want, or an approved guide. Sends no email |
| `remove_person` | Take someone off a session |
| `export_people` | A CSV of one session's people, for a door list |
| `whoami` | Which key you're using. Owners also see every admin key |
| `add_admin` | Make a key for a new admin (shown once). Owner only |
| `remove_admin` | Turn off someone's key right away. Owner only |
| Faculty tools | `list_faculty`, `get_faculty`, `add_faculty`, `edit_faculty`, `hide_faculty`, `show_faculty`, `set_group_members`. See [Faculty](#faculty) below |

RSVPs only go on scheduled sessions and wants only on ideas, the same rule as the buttons on the site.

To add an "AI for…" group to vote on, add an idea titled "AI for …" (like "AI for musicians") with `kind` set to `group`. It shows as a button in the "AI for…" row on /sessions instead of a full card. Keep that row short.

Three other tags change how a session works:

- `rsvp-pending`: a partner event whose RSVPs aren't open yet (like the StartupNOLA meetup). It shows "RSVPs pending" where the RSVP button goes, with no count.
- `paid`: a partner event that sells its own tickets (like Team Fleur de Que's Fall Fest party). The page, its search summary and its share image say "Tickets required" instead of "Free". Put the price in the description.
- `hold`: a hidden session that only blocks off time so nothing else gets booked then (like the private founder session before that meetup). Add it, then `hide_session` it. It never shows on the site, but `list_sessions` lists it, so check there before picking a time.

## Faculty

The people and groups on `/faculty` and `/faculty/<slug>` (see `docs/faculty.md` for who shows where and the rules). Changes show on the site right away.

| Tool | What it does |
| --- | --- |
| `list_faculty` | Everyone, hidden ones too: photo or not, project count, groups and members, how many sessions they lead, and whether they're on the main page (`onMainPage`) |
| `get_faculty` | One person or group: every field, their groups or people, their sessions (and their groups' sessions), and the page link |
| `add_faculty` | A new person, or a group with `isGroup: true`. The slug is made from the name and never changes. Warns (but still saves) when no session names them as a guide |
| `edit_faculty` | Change any field but the slug. `links` and `projects` replace the whole list. A rename needs `confirmRename: true` and lists the sessions that stop linking |
| `hide_faculty` / `show_faculty` | Take someone off the site (their page 404s) and put them back |
| `set_group_members` | Set a group's whole list of people, in order, each with an optional `title` like "Host" |

There's no delete: hide someone instead, since their page link may already be shared.

Things the tools check:

- The **name must match the guide name on their sessions** (ignoring case), or the two don't link. Names are unique, ignoring case.
- `photo`, link `url`s and project `url`s are `https://` only. A photo or project `image` can also be a committed `/assets/…` file. Leave `photo` out or `null` for initials, and only add one with the person's OK.
- Limits: name 80 characters, role 120, bio 1200; up to 8 links (label 30) and 15 projects (name 60, about 200).
- Group members must already be faculty and must be people, not groups.

### Examples

Ask in plain words; Claude (or Beignet) picks the tool. What it sends looks like this.

Add a person:

```json
{ "name": "add_faculty", "arguments": {
  "name": "Whitley Rushing",
  "role": "Director of Operations, Hello Gravel",
  "bio": "Runs operations at Hello Gravel and leans on AI across work and home.",
  "links": [{ "label": "LinkedIn", "url": "https://www.linkedin.com/in/whitley-rushing/" }]
} }
```

Make a group:

```json
{ "name": "add_faculty", "arguments": {
  "name": "Hello Gravel", "isGroup": true,
  "role": "Online gravel delivery, from New Orleans",
  "links": [{ "label": "Website", "url": "https://hellogravel.com" }],
  "projects": [{ "name": "Measure the Driveway", "about": "Trace your driveway on a map and see how much gravel to order.", "url": "https://measurethedriveway.com/", "image": "https://example.com/driveway.png" }]
} }
```

Set its people (the whole list, in the order to show them):

```json
{ "name": "set_group_members", "arguments": {
  "group": "hello-gravel",
  "members": [{ "slug": "daniel-crowley", "title": "Co-founder and CEO" }, { "slug": "whitley-rushing", "title": "Director of Operations" }]
} }
```

Beignet in Slack can use all of these tools too, faculty ones included, except `add_admin` and `remove_admin`. See `docs/slack.md`.

## Keys

- A key looks like `aj_` plus 43 characters. Only its SHA-256 hash is stored, in `admin_keys`. Nobody can read a key back out, so a lost key is replaced, not recovered.
- Roles: `owner` can add and remove admins; `organizer` can do everything else.
- `remove_admin` turns a key off on its next call. You can't remove your own key.
- The key goes in a header, never in the URL.

### The first key

Run this once, then save the key it prints somewhere safe (a password manager):

```sh
node scripts/admin-key.mjs "Andrew Dunn" andrew@example.com owner
```

It prints the `npx wrangler d1 execute aijan-db --remote --command "INSERT …"` line that stores the hash. After that, owners make keys with `add_admin`.

## Connecting

Claude Code:

```sh
claude mcp add --transport http aijan-admin https://joinaijanuary.com/mcp --header "Authorization: Bearer aj_…"
```

Other clients: point them at `https://joinaijanuary.com/mcp` (Streamable HTTP) and add the header `Authorization: Bearer aj_…`.

claude.ai and the Claude apps only take a request header in a beta, set by an organization Owner, and that header is shared by the whole organization. If organizers need the tools there, the next step is OAuth through Better Auth's MCP plugin; the tools stay the same.

For local testing, `npm run dev`, make a key with `scripts/admin-key.mjs` and run its command with `--local`, then use `http://localhost:8787/mcp`.

## How it works

- Stateless JSON-RPC over `POST /mcp`, answered as JSON. No sessions, no streaming, no packages. `GET` gets a 405.
- A request with an `Origin` from another site is refused, so a web page can't call it from someone's browser.
- Every tool call is logged to the Worker logs with the admin's email.
- New people added by email get the same kind of account a tap on the site makes (Better Auth `user`, not verified). They can get into My sessions later with an emailed link.
