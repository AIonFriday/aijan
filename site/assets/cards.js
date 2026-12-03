// Shared session list pieces for the home page and /sessions: topics, date formatting, one list row,
// and the RSVP / "I want this" buttons. Load after app.js and sessions.js. Adds to window.AJ.
(() => {
  const { esc, me, act, countFor, wantText, NEEDED } = window.AJ;
  const { levels: LEVELS, kinds: KINDS, timeZone: tz } = window.AJ_DATA;

  // The session type as a small colored tag: Talks and demos, Office hours, Hands-on, For your group.
  const kindTag = (s) => `<span class="kind k-${s.kind}">${esc(KINDS[s.kind]?.name || '')}</span>`;

  // What people want to use AI for. Keys match TOPICS in src/sessions.js.
  const TOPICS = [
    ['work', 'My job', 'Your work, business or nonprofit'],
    ['life', 'Home and family', 'Meals, money, kids, trips'],
    ['make', 'Making things', 'Art, writing, a small website'],
    ['curious', 'Just curious', 'See what it can do'],
  ];

  // Every time is shown in New Orleans time, whatever the visitor's clock says.
  const fmt = (iso) => {
    const d = new Date(iso);
    const part = (o) => d.toLocaleString('en-US', { timeZone: tz, ...o });
    return {
      m: part({ month: 'short' }).toUpperCase(),
      d: part({ day: 'numeric' }),
      w: part({ weekday: 'short' }),
      t: part({ hour: 'numeric', minute: '2-digit' }).replace(':00', ''),
      // YYYY-MM-DD in New Orleans, for putting a session on a calendar day.
      key: d.toLocaleDateString('en-CA', { timeZone: tz }),
    };
  };

  // The line under an idea: how many want it, or nothing yet. We don't count down to five out loud.
  const wantLine = (n) => (n >= NEEDED ? 'Enough people · scheduling soon' : wantText(n));
  // Faculty from D1 (window.AJ_DATA.faculty). A guide with a faculty page gets a link to it.
  const FACULTY = window.AJ_DATA.faculty || [];
  const facultyFor = (name) => FACULTY.find((f) => f.name.toLowerCase() === String(name).toLowerCase());
  const guideName = (g) => { const f = facultyFor(g.name); return f ? `<a class="glink" href="/faculty/${f.slug}">${esc(g.name)}</a>` : esc(g.name); };
  const guideLine = (s) => (s.guides.length ? `Guided by ${s.guides.map(guideName).join(', ')}` : 'Looking for a guide');
  // A faculty member's photo, or their initials on a soft color. Groups get a rounded square. Same as avatarHtml in src/render.js.
  const avatar = (f, size = '') =>
    `<span class="av av-${f.tint}${f.isGroup ? ' grp' : ''}${size ? ` ${size}` : ''}" aria-hidden="true">${f.photo ? `<img src="${esc(f.photo)}" alt="" loading="lazy">` : esc(f.initials)}</span>`;
  // A session somewhere other than The Nieux, and one long enough to fill the day (like a hackathon).
  const away = (s) => !!s.location;
  const placeName = (s) => String(s.location || '').split(',')[0];
  const allDay = (s) => (s.lengthMin || 90) >= 360;
  const timeOf = (s) => (allDay(s) ? 'All day' : fmt(s.startsAt).t);
  // A partner event takes sign-ups on its own site: a link out instead of an RSVP button.
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  const signupLink = (s, cls = 'go') =>
    `<a class="${cls} ext" href="${esc(s.signupUrl)}" target="_blank" rel="noopener" data-signup>Sign up<span class="sr"> at ${esc(host(s.signupUrl))}</span> <span aria-hidden="true">↗</span></a>`;
  // A partner event whose RSVPs aren't open yet (tag "rsvp-pending"): a quiet note instead of a button.
  const pending = (s) => (s.tags || []).includes('rsvp-pending');
  const pendingNote = '<span class="pending">RSVPs pending</span>';
  const byTime = (a, b) => (a.startsAt > b.startsAt ? 1 : -1);
  const byWant = (a, b) => countFor(b) - countFor(a);

  function card(s) {
    const sched = s.status === 'scheduled';
    const mine = sched ? me.going.has(s.slug) : me.want.has(s.slug);
    const n = countFor(s);
    let lead = '', when, btn;
    if (sched) {
      const d = fmt(s.startsAt);
      lead = `<div class="cal" aria-hidden="true"><div class="m">${d.m}</div><div class="d">${d.d}</div></div>`;
      when = `${d.w} · ${timeOf(s)}${n && !s.signupUrl && !pending(s) ? ` · ${n} going` : ''}`;
      btn = pending(s) ? pendingNote : s.signupUrl ? signupLink(s)
        : `<button class="go" type="button" data-act="rsvp" aria-pressed="${mine}">${mine ? 'Going ✓' : 'RSVP'}</button>`;
    } else {
      when = wantLine(n);
      btn = `<button class="go in" type="button" data-act="want" aria-pressed="${mine}">${mine ? 'Want it ✓' : 'I want this'}</button>`;
    }
    const lvl = s.level === 'all' ? '' : ` · ${LEVELS[s.level]}`;
    return `<li class="s${sched ? '' : ' idea'}" data-slug="${s.slug}">${lead ? `<div class="lead">${lead}</div>` : ''}
      <div class="body"><div class="when2">${kindTag(s)}${when}</div>
        <a class="title" href="/sessions/${s.slug}">${esc(s.title)}</a>
        <p class="meta">${guideLine(s)}${lvl}${away(s) ? ` · At ${esc(placeName(s))}` : ''}</p></div>
      <div class="act">${btn}</div></li>`;
  }

  // One click handler for every RSVP and "I want this" button inside `root`.
  function wireButtons(root) {
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const slug = b.closest('[data-slug]').dataset.slug;
      const set = b.dataset.act === 'rsvp' ? me.going : me.want;
      act({ type: b.dataset.act, slug, on: !set.has(slug) });
    });
  }

  Object.assign(window.AJ, { away, placeName, allDay, timeOf, host, signupLink, pending, pendingNote, FACULTY, avatar, TOPICS, fmt, card, kindTag, wantLine, guideLine, byTime, byWant, wireButtons });
})();
