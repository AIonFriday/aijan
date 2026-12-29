// Home page, after the input period closed (Dec 2026): the hero's topic tiles (pick one or more, then open /sessions by
// topic), then "A few to try" (a different mix of upcoming sessions on each visit, skipping the top quarter by RSVPs), "Pick how you like to learn"
// (one card per session type: how many, what you'd walk into, the next two), "Made by New Orleans" (live counts),
// and "The people leading sessions" (every Guide's photo, in calendar order, then the featured faculty).
// Idea votes and suggestions closed before kickoff; the ideas stay in D1 and on /sessions/<slug>, just not here.
// Session data comes from /assets/sessions.js (window.AJ_DATA).
(() => {
  const { $, esc, countFor, TOPICS, fmt, guideLine, byTime, me, wireButtons, kindTag, avatar, FACULTY } = window.AJ;
  const { sessions: S, kinds: KINDS } = window.AJ_DATA;

  // Pick as many topics as you like, then "Show me sessions" opens /sessions with all of them.
  const picked = new Set();
  $('#ask').innerHTML =
    TOPICS.map(([k, v, hint]) => `<button type="button" data-t="${k}" aria-pressed="false">${v}<span>${hint}</span></button>`).join('') +
    '<div class="ask-foot"><button type="button" class="go" id="ask-go" hidden>Show me sessions</button>' +
    '<a class="all" href="/sessions">Just show me everything</a></div>';
  $('#ask').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (b) {
      picked.has(b.dataset.t) ? picked.delete(b.dataset.t) : picked.add(b.dataset.t);
      b.setAttribute('aria-pressed', picked.has(b.dataset.t));
      $('#ask-go').hidden = !picked.size;
    } else if (e.target.closest('#ask-go')) {
      // Keep the order the tiles are in, so the same picks always make the same link.
      location.href = '/sessions?topic=' + TOPICS.map(([k]) => k).filter((k) => picked.has(k)).join(',');
    }
  });

  const day = (s) => { const d = fmt(s.startsAt); return `${d.w}, ${d.m.charAt(0)}${d.m.slice(1).toLowerCase()} ${d.d}`; };
  const { signupLink, pending, pendingNote, timeOf, away, placeName } = window.AJ;
  // A partner event (like Hack Dat) takes sign-ups on its own site, so it gets a link out instead of RSVP.
  const rsvp = (s) => { if (pending(s)) return pendingNote; if (s.signupUrl) return signupLink(s); const on = me.going.has(s.slug); return `<button class="go" type="button" data-act="rsvp" aria-pressed="${on}">${on ? 'Going ✓' : 'RSVP'}</button>`; };
  const going = (s) => (countFor(s) && !s.signupUrl && !pending(s) ? ` · ${countFor(s)} going` : '');
  const at = (s) => (away(s) ? ` · At ${esc(placeName(s))}` : '');
  const row = (s) => { const d = fmt(s.startsAt); return `<li class="s" data-slug="${s.slug}"><div class="lead"><div class="cal" aria-hidden="true"><div class="m">${d.m}</div><div class="d">${d.d}</div></div></div>
    <div class="body"><div class="when2">${kindTag(s)}${d.w} · ${timeOf(s)}${going(s)}</div><a class="title" href="/sessions/${s.slug}">${esc(s.title)}</a><p class="meta">${guideLine(s)}${at(s)}</p></div>
    <div class="act">${rsvp(s)}</div></li>`; };

  const scheduled = S.filter((s) => s.status === 'scheduled').sort(byTime);
  const upcoming = () => scheduled.filter((s) => new Date(s.startsAt) >= new Date());
  // Types in the order we show them; a type with no sessions gets no card.
  const ORDER = ['hands-on', 'talk', 'office-hours', 'group', 'social'];

  let picks = null; // the shuffle, kept for the visit so the list doesn't jump when someone taps RSVP
  function render() {
    // A few to try: a different mix on each visit. The sessions already in the top quarter by RSVPs are doing fine, so they
    // sit this out and the rest get a turn. One of each type first, then fill up to five, shown in date order.
    const open = upcoming().filter((s) => !s.signupUrl && !pending(s));
    const top = new Set([...open].sort((a, b) => countFor(b) - countFor(a)).slice(0, Math.ceil(open.length / 4)).map((s) => s.slug));
    const pool = open.filter((s) => !top.has(s.slug));
    const shuffled = (picks || (picks = pool.map((s) => [Math.random(), s]).sort((a, b) => a[0] - b[0]).map(([, s]) => s)));
    const mix = [];
    for (const s of shuffled) if (mix.length < 5 && !mix.some((m) => m.kind === s.kind)) mix.push(s);
    for (const s of shuffled) if (mix.length < 5 && !mix.includes(s)) mix.push(s);
    const show = (mix.length ? mix : open.slice(0, 5)).sort(byTime);
    $('#popular').innerHTML = show.length ? `<ul class="list">${show.map(row).join('')}</ul>`
      : '<p class="empty">That’s a wrap for this January. Thanks for coming.</p>';

    const kindCard = (k) => {
      const all = scheduled.filter((s) => s.kind === k);
      if (!all.length) return '';
      const next = all.filter((s) => new Date(s.startsAt) >= new Date()).slice(0, 2);
      return `<li class="kc kc-${k}"><div class="kc-top"><span class="kind k-${k}">${esc(KINDS[k].name)}</span><span class="kc-n">${all.length} ${all.length === 1 ? 'session' : 'sessions'}</span></div>
        <p class="kc-p">${esc(KINDS[k].promise)}</p>
        ${next.length ? `<ul class="kc-up">${next.map((s) => `<li><a href="/sessions/${s.slug}"><span>${day(s)} · ${timeOf(s)}</span>${esc(s.title)}</a></li>`).join('')}</ul>` : ''}</li>`;
    };
    const cards = ORDER.map(kindCard).filter(Boolean);
    $('#kinds').innerHTML = cards.join('');
    $('#ways').hidden = !cards.length;
    $('#ways-k').textContent = `${scheduled.length} sessions, ${['', 'one way', 'two ways', 'three ways', 'four ways', 'five ways'][cards.length] || `${cards.length} ways`}`;
    $('#more').textContent = scheduled.length > 5 ? `See all ${scheduled.length} on the calendar →` : 'See the full calendar →';

    // Live counts only, and never a zero.
    const guides = new Set(scheduled.flatMap((s) => s.guides.map((g) => g.name.toLowerCase())));
    const rsvps = scheduled.reduce((n, s) => n + (s.signupUrl || pending(s) ? 0 : countFor(s)), 0);
    const stats = [
      [guides.size, 'Guides from around New Orleans'],
      [scheduled.length, 'sessions on the calendar'],
      [rsvps, 'RSVPs so far'],
    ].filter(([n]) => n > 0);
    $('#stats').innerHTML = stats.map(([n, t]) => `<li><b>${n}</b><span>${t}</span></li>`).join('');
  }

  // The faculty: every Guide in the order their first session comes up, then the featured faculty with no session of
  // their own. Photos big, names under them. Window.AJ.FACULTY is already only Guides plus featured (docs/faculty.md).
  (function faculty() {
    const byName = new Map(FACULTY.map((f) => [f.name.toLowerCase(), f]));
    const seen = new Set();
    const order = [];
    for (const s of scheduled) for (const g of s.guides) { const f = byName.get(g.name.toLowerCase()); if (f && !seen.has(f.slug)) { seen.add(f.slug); order.push(f); } }
    for (const f of FACULTY) if (!seen.has(f.slug)) order.push(f);
    $('#fac').innerHTML = order.map((f) => `<li><a href="/faculty/${f.slug}">${avatar(f)}<span class="fac-n">${esc(f.name)}</span></a></li>`).join('');
    $('#lead').hidden = !order.length;
  })();

  wireButtons($('main'));
  document.addEventListener('aj:change', render);
  render();
})();
