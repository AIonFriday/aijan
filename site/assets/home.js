// Home page: the hero's "First up" card (the next session and its RSVP) and topic tiles (pick one or more, then open
// /sessions by topic), then two parts:
// "It starts Friday, Jan 8" (the kickoff big, then the next four) and "Who’s leading sessions" (the faculty row).
// Idea votes and suggestions closed before kickoff (Dec 2026); the ideas stay in D1 and on /sessions/<slug>, just not here.
// The page ends with "Ready to come?": RSVP to the same next session, or the calendar. Everything else lives on /sessions. Session data comes from /assets/sessions.js (window.AJ_DATA).
(() => {
  const { $, esc, countFor, TOPICS, fmt, guideLine, byTime, me, wireButtons, kindTag } = window.AJ;
  const { sessions: S } = window.AJ_DATA;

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

  const day = (s) => { const d = fmt(s.startsAt); return { ...d, label: `${d.w}, ${d.m.charAt(0)}${d.m.slice(1).toLowerCase()} ${d.d}` }; };
  const { signupLink, pending, pendingNote, timeOf, away, placeName } = window.AJ;
  // A partner event (like Hack Dat) takes sign-ups on its own site, so it gets a link out instead of RSVP.
  const rsvp = (s) => { if (pending(s)) return pendingNote; if (s.signupUrl) return signupLink(s); const on = me.going.has(s.slug); return `<button class="go" type="button" data-act="rsvp" aria-pressed="${on}">${on ? 'Going ✓' : 'RSVP'}</button>`; };
  const going = (s) => (countFor(s) && !s.signupUrl && !pending(s) ? ` · ${countFor(s)} going` : '');
  const at = (s) => (away(s) ? ` · At ${esc(placeName(s))}` : '');

  // The first session, big: right now that's the AI Friday kickoff.
  const kick = (s) => `<div class="kick" data-slug="${s.slug}"><div class="when2">${kindTag(s)}${day(s).label} · ${timeOf(s)}</div>
    <a class="title" href="/sessions/${s.slug}">${esc(s.title)}</a><p class="meta">${guideLine(s)}${going(s)}${at(s)}</p><div class="act">${rsvp(s)}</div></div>`;
  // The next few, as list rows like /sessions.
  const row = (s) => { const d = day(s); return `<li class="s" data-slug="${s.slug}"><div class="lead"><div class="cal" aria-hidden="true"><div class="m">${d.m}</div><div class="d">${d.d}</div></div></div>
    <div class="body"><div class="when2">${kindTag(s)}${d.w} · ${timeOf(s)}${going(s)}</div><a class="title" href="/sessions/${s.slug}">${esc(s.title)}</a><p class="meta">${guideLine(s)}${at(s)}</p></div>
    <div class="act">${rsvp(s)}</div></li>`; };

  function render() {
    const now = new Date().toISOString();
    const next = S.filter((s) => s.status === 'scheduled' && new Date(s.startsAt).toISOString() >= now).sort(byTime);
    const all = S.filter((s) => s.status === 'scheduled').length;
    $('#first').innerHTML = next.length
      ? kick(next[0]) + (next.length > 1 ? `<ul class="list">${next.slice(1, 5).map(row).join('')}</ul>` : '')
      : '<p class="empty">That’s a wrap for this January. Thanks for coming.</p>';
    const f = next[0];
    if (f) {
      const fu = $('#firstup'); fu.hidden = false; fu.dataset.slug = f.slug;
      fu.innerHTML = `<span class="fu-l">First up</span><a class="fu-t" href="/sessions/${f.slug}">${esc(f.title)}</a><span class="fu-w">${day(f).label} · ${timeOf(f)}</span>${rsvp(f)}`;
    }
    // The closing "Ready to come?" box: RSVP to the same next session, then the calendar.
    const end = $('#end-row');
    end.dataset.slug = f ? f.slug : '';
    end.innerHTML = (f && pending(f) ? '' : f && f.signupUrl ? signupLink(f, 'btn-big') : f ? `<button class="btn-big" type="button" data-act="rsvp" aria-pressed="${me.going.has(f.slug)}">${me.going.has(f.slug) ? 'Going ✓' : `RSVP to ${esc(f.title.replace(/^AI Friday: /, ''))}`}</button>` : '') + '<a class="end-link" href="/sessions">See the calendar →</a>';
    $('#more').textContent = all > 5 ? `See all ${all} on the calendar →` : 'See the full calendar →';
  }

  // The faculty row: everyone leading a session. Swipe on phones, wraps on wide screens.
  (function facultyRow() {
    const F = window.AJ.FACULTY;
    const item = (f) => `<li><a class="fac-i" href="/faculty/${f.slug}">${window.AJ.avatar(f)}<span class="fac-n">${esc(f.name)}</span><span class="fac-r">${esc(f.role)}</span></a></li>`;
    $('#fac').innerHTML = F.map(item).join('');
    $('#fac-head').hidden = !F.length;
  })();

  wireButtons($('main'));
  wireButtons($('#firstup'));
  wireButtons($('.end-cta'));
  document.addEventListener('aj:change', render);
  render();
})();
