# Faculty

"Faculty" is Tim Williamson's word for the people and groups who lead AI January sessions. The rest of the site still calls them **Guides** (see the product rules in `AGENTS.md`); the faculty pages are where we show who they are.

What visitors see:

- **Home page grid** (`site/pages/index.html` `#fac`, drawn in `site/assets/home.js`): "The people leading sessions", after the session types and the community counts. A photo grid with names (four across on phones, eight on wide screens): every Guide in the order their first session comes up, then the featured faculty with no session of their own, with "Meet the faculty →" to `/faculty`. (Until Dec 2026 it was a sideways-scrolling row with roles and a dashed "You? Lead a session" spot.)
- **`/faculty`** (`site/pages/faculty.html` + `site/assets/faculty.js`): a card per person, then a card per organization. Each card says what they lead ("Leads 2 sessions", "5 sessions with AI Friday"), and a group's size ("2 people"). Someone with no session yet gets no session line at all. With no faculty it says "We're adding the faculty now."
- **`/faculty/<slug>`** (`site/templates/faculty.html`, filled by `facultyPage()` in `src/render.js`, served by `src/site.js`): photo, name, role, the groups they're part of, bio, links, their sessions (plus their groups' sessions, marked "With AI Friday"), the people in a group, and "What they're working on". Person or Organization JSON-LD with `memberOf` / `member`.
- **`/share`** (`site/pages/share.html` + `site/assets/share.js`): the faculty share kit. Pick your name (the same people and groups as `/faculty`) and a session, or "All of AI January". The page draws three share images in the browser on a `<canvas>` (square post, story, wide) with the person's photo, the session's day, time and title, and the site address. Two switches: the background (the hero's city map, the default, with an OpenStreetMap credit; or plain) and, for someone in a group, "Show <group>" to add it after their name. The page also fills in posts to copy (LinkedIn or Facebook, Instagram, a text, a newsletter or Slack). Each faculty page that's on `/faculty` links to it ("Is this you?"). Deep link: `/share?f=<slug>&s=<session slug>`. Kept out of search (noindex).
- **Session pages and cards**: a guide whose name matches a faculty member (ignoring case) links to their faculty page instead of their website.

## Data

Two D1 tables, from `migrations/0006_faculty.sql`. Read with `src/faculty.js`.

### faculty

| Column | What it is |
| --- | --- |
| `slug` | URL name, like `whitley-rushing`. Never changes once shared. |
| `name` | Unique (ignoring case). **Must match the name in `sessions.guides`** for the two to connect. |
| `is_group` | 1 for a company or group (square badge, "People at …" section). 0 for a person (round photo). |
| `role` | One short line, like "Director of Operations, Hello Gravel". Take it from their LinkedIn headline, shortened. |
| `bio` | A few plain sentences. Ideally their own words; ours are drafts for them to fix. |
| `photo` | `https://…` or `/assets/…`. Empty shows initials on a tinted circle (tint picked from the slug). |
| `links` | JSON `[{ label, url }]`: LinkedIn, Website, Instagram, … |
| `projects` | JSON `[{ name, about, url?, image? }]`. See the rules below. `image` must start with `https://` or `/assets/`. |
| `sort` | Lower shows first. |
| `featured` | 1 shows them on the home page and on `/faculty` even without a session of their own. |
| `visible` | 0 takes them off the site (their page 404s). |

### faculty_members

Ties people to groups: `group_slug`, `person_slug`, `title` (their part in the group, like "Host", shown as a small tag), `sort`. A person can be in several groups and still have their own page. Deleting a faculty row deletes its memberships.

## Rules (Andrew, Nov 11 2026)

- **Who’s on the home page and `/faculty`:** only people and groups **named as a session's guide**, plus anyone with `featured = 1`. Everyone else shows only on their group's page. Example: Whitley leads a session, so she's on the main page. Daniel, Michael and Max Cannon are on Hello Gravel's page only.
- **No "spots left"** or any countdown to a faculty goal.
- **Session counts are honest.** A card counts the person's own sessions. Someone who only leads through a group says "5 sessions with AI Friday", not "Leads 5 sessions".
- **Projects are things the person is building**, almost never a job title or an employer. Brook's are Sipped and Align, not "COO". Leave `projects` empty rather than pad it.
- **Every project should have a screenshot** (`image`). Prefer a real screenshot of the project's page over a logo.
- **Groups use their real names**, like "Hello Gravel" (not "Hello Gravel Krewe").

## Photos

Everyone on the faculty OK'd their photo on Nov 11, 2026, so headshots and project screenshots are committed in `site/assets/faculty/` and served at `/assets/faculty/<file>`. The repo is public: **don't commit a new person's photo without their OK.**

- **Headshots:** `<slug>.jpg`, square, about 400px. Most came from LinkedIn (with the person's OK); Eli's is from AI Friday, Laura's is from hosette.net and Diego Pinzon's is from hackdat.co.
- **Group logos:** `hello-gravel.png` here; AI Friday and The Nieux use `/assets/ai-friday-crawd.png` and `/assets/nieux-crown.png`.
- **Project screenshots:** `p-<project>.webp` (or `.png`), at most 1200px wide. A real screenshot of the project's page, not its share card (`measurethedriveway.com`'s share card is a blank color, for example).
- Keep files small: resize before committing. The build copies `site/assets/` into `dist/`, so a committed file is live on the next deploy.
- In `aijan-db`, `faculty.photo` and each project's `image` point at these paths, like `/assets/faculty/whitley-rushing.jpg`.

## Linking a session to a faculty member

1. The session's `guides` list has `{ "name": "Rob Gaudet", "url": "…" }`.
2. A `faculty` row has `name = 'Rob Gaudet'`.
3. That's it: the session page links the name to `/faculty/rob-gaudet`, and Rob's page lists the session.

If someone leads as a group (`{ "name": "AI Friday" }`), the group's page lists the session, and so does every member's page ("With AI Friday").

## Adding and editing faculty

Use the admin MCP's faculty tools (`docs/admin.md#faculty`), from Claude or by asking Beignet in Slack: `add_faculty`, `edit_faculty`, `hide_faculty` / `show_faculty`, `set_group_members`, plus `list_faculty` and `get_faculty` to look. Changes show right away, with no deploy. The tools check the rules above where they can (https-only photos and links, length limits, unique names) and their descriptions carry the rest (projects are things people build, every project gets a screenshot, photos only with the person's OK).

The order that usually works:

1. Add the group (`isGroup: true`) and each person with `add_faculty`. Use the exact name from the session's `guides`; the tool warns when no session names them.
2. Tie people to the group with `set_group_members` (the whole list, in order, with titles like "Host").
3. Mark someone `featured` only if they should be on the main page without a session of their own.

There's no delete tool. Hide someone instead: slugs never change once shared. Renaming needs `confirmRename: true` and tells you which sessions to fix with `edit_session` so their guide name matches again.

The validation lives in `validate()` in `src/faculty.js`, and `saveFaculty()` / `setMembers()` there do the writes.

## Local preview

`npm run preview` (`scripts/preview.mjs`, Node 22.13+, no Wrangler) builds the site and serves it with the Worker's own routes on `http://localhost:8787` (set `PORT` to change it), using a local stand-in for D1 (`tests/d1.mjs`) loaded with every migration plus `scripts/faculty-mock.sql`.

- `scripts/faculty-mock.sql` is **sample data for local use only. Never apply it to `aijan-db`.** It holds the real lineup's faculty with draft bios.
- Photos come from `site/assets/faculty/`. A file named `<slug>.jpg|png|webp` there wins over the row's `photo`, so you can try a new headshot by dropping it in. Project images that aren't there are left off.
- `/api/*` is stubbed, so taps and sign-in don't work in the preview.

## Tests

`tests/mcp.test.mjs` covers the faculty admin tools: round trips, name and slug clashes, renames, group members, hide and show, and validation. `tests/sessions.test.mjs` covers: the strip data and pages, a database without the faculty tables (everything still works, with no faculty), group and person ties, and who shows on the main page (session leaders and featured only).
