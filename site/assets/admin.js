// The admin pages (/admin) for the AI January team: every session with who RSVPed and who wants it, editing,
// the inbox (ideas, offers to guide, group requests), faculty, and who's on the team. One level: everyone on the team can do it all.
// All data comes from POST /api/admin (src/admin.js), which runs the same tools as the admin MCP. Nothing is cached:
// each view asks again, so two organizers see the same thing. Emails show here, so this page has no analytics.
(() => {
  const { $, esc, say, isEmail, lastEmail } = window.AJ;
  const TZ = 'America/Chicago';
  const KIND_NAMES = { talk: 'Talks and demos', 'office-hours': 'Office hours', 'hands-on': 'Hands-on', group: 'For your group' };
  const LEVEL_NAMES = { all: 'All levels', new: 'New to AI', sometimes: 'Now and then', daily: 'Daily' };
  const TOPIC_NAMES = { work: 'My job', life: 'Home and family', make: 'Making things', curious: 'Just curious' };
  const STATUS_NAMES = { scheduled: 'Scheduled', proposed: 'Idea', cancelled: 'Cancelled' };
  const view = $('#adm-view');
  let admin = null;

  // ---------- talking to the server ----------
  async function api(action, extra = {}) {
    const res = await fetch('/api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ action, ...extra }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { status: res.status });
    return data;
  }
  const tool = (name, args = {}) => api('tool', { name, args });

  // ---------- small helpers ----------
  const fmt = (iso, o) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, ...o });
  const when = (iso) => (iso ? fmt(iso, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).replace(':00', '') : '');
  const day = (iso) => (iso ? fmt(iso, { month: 'short', day: 'numeric' }) : '');
  // "2027-01-12T09:00:00-06:00" -> "2027-01-12T09:00" in New Orleans time, for <input type=datetime-local>.
  function toLocalInput(iso) {
    if (!iso) return '';
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  }
  // And back, with New Orleans' offset on that date (-06:00 in winter, -05:00 in summer).
  function fromLocalInput(v) {
    if (!v) return '';
    const name = new Date(`${v}:00Z`).toLocaleString('en-US', { timeZone: TZ, timeZoneName: 'longOffset' });
    const off = (name.match(/GMT([+-]\d\d:\d\d)/) || [])[1] || '-06:00';
    return `${v}:00${off}`;
  }
  const badge = (text, tone = '') => `<span class="adm-badge${tone ? ` ${tone}` : ''}">${esc(text)}</span>`;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const loading = () => { view.innerHTML = '<p class="lede">Loading…</p>'; };
  const failed = (e) => { view.innerHTML = `<p class="lede">${esc(e.message)}</p><p><a href="#sessions">Back to sessions</a></p>`; };
  function download(name, text) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: name });
    document.body.append(a);
    a.click();
    a.remove();
  }
  async function copy(text, what) {
    try { await navigator.clipboard.writeText(text); say(`Copied ${what}.`); } catch { say('Your browser didn’t let us copy. Select and copy them instead.'); }
  }
  // A destructive button asks once more on the button itself (no pop-up), then runs.
  function twoStep(b, run) {
    if (b.dataset.armed) return run();
    b.dataset.armed = '1';
    const label = b.textContent;
    b.textContent = 'Tap again to confirm';
    setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = label; } }, 4000);
  }
  async function busy(b, run) {
    b.disabled = true;
    try { await run(); } catch (e) { say(e.message); } finally { if (b.isConnected) b.disabled = false; }
  }

  // ---------- sessions ----------
  let filter = 'scheduled';
  let search = '';
  async function sessionsView() {
    loading();
    let list;
    try { ({ sessions: list } = await tool('list_sessions')); } catch (e) { return failed(e); }
    const live = list.filter((s) => s.visible && s.status !== 'cancelled' && !s.example);
    const sum = (k) => live.reduce((n, s) => n + s.taps[k], 0);
    const groups = {
      scheduled: list.filter((s) => s.status === 'scheduled' && s.visible),
      proposed: list.filter((s) => s.status === 'proposed' && s.visible).sort((a, b) => b.taps.want - a.taps.want),
      hidden: list.filter((s) => !s.visible || s.status === 'cancelled'),
      all: list,
    };
    const names = { scheduled: 'Scheduled', proposed: 'Ideas', hidden: 'Hidden and cancelled', all: 'All' };
    view.innerHTML = `
      <div class="adm-stats">
        <div><b>${groups.scheduled.length}</b><span>scheduled</span></div>
        <div><b>${groups.proposed.length}</b><span>ideas</span></div>
        <div><b>${sum('rsvp')}</b><span>RSVPs</span></div>
        <div><b>${sum('want')}</b><span>“I want this”</span></div>
      </div>
      <div class="adm-bar">
        <div class="adm-filters" role="group" aria-label="Show">${Object.keys(names).map((k) => `<button type="button" class="pill" data-f="${k}" aria-pressed="${k === filter}">${names[k]} <small>${groups[k].length}</small></button>`).join('')}</div>
        <a class="go" href="#new">New session</a>
      </div>
      <label class="adm-search"><span class="sr">Search sessions</span><input type="text" id="adm-q" placeholder="Search by title or guide" value="${esc(search)}"></label>
      <ul class="adm-list" id="adm-sessions"></ul>`;
    const paint = () => {
      const q = search.trim().toLowerCase();
      const rows = groups[filter].filter((s) => !q || s.title.toLowerCase().includes(q) || s.guides.some((g) => g.name.toLowerCase().includes(q)));
      $('#adm-sessions').innerHTML = rows.length ? rows.map(sessionRow).join('') : '<li class="adm-empty">Nothing here.</li>';
    };
    view.querySelector('.adm-filters').addEventListener('click', (e) => {
      const b = e.target.closest('[data-f]');
      if (!b) return;
      filter = b.dataset.f;
      view.querySelectorAll('[data-f]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      paint();
    });
    $('#adm-q').addEventListener('input', (e) => { search = e.target.value; paint(); });
    paint();
  }

  function sessionRow(s) {
    const lead = s.status === 'scheduled' ? `<span class="adm-when">${esc(when(s.startsAt))}</span>` : `<span class="adm-when">${esc(STATUS_NAMES[s.status])}</span>`;
    const tags = [
      s.kind ? badge(KIND_NAMES[s.kind] || s.kind) : '',
      !s.visible ? badge('Hidden', 'warn') : '',
      s.status === 'cancelled' ? badge('Cancelled', 'warn') : '',
      s.tags.includes('hold') ? badge('Hold') : '',
      s.example ? badge('Example') : '',
    ].join('');
    const counts = [
      s.status === 'scheduled' ? `<b>${s.taps.rsvp}</b> going` : `<b>${s.taps.want}</b> want it`,
      s.taps.guide ? `${plural(s.taps.guide, 'guide offer', 'guide offers')}` : '',
    ].filter(Boolean).join(' · ');
    const guides = s.guides.map((g) => g.name).join(', ');
    return `<li><a class="adm-row" href="#s/${s.slug}">
      <span class="adm-main">${lead}<span class="adm-title">${esc(s.title)}</span>
        <span class="adm-sub">${guides ? esc(guides) : 'Needs a guide'} ${tags}</span></span>
      <span class="adm-count">${counts}</span></a></li>`;
  }

  async function sessionView(slug) {
    loading();
    let s, taps, people;
    try {
      [{ session: s, taps }, { people }] = await Promise.all([tool('get_session', { slug }), tool('list_people', { slug })]);
    } catch (e) { return failed(e); }
    const by = (k) => people.filter((p) => p.kind === k);
    const place = s.location || 'The Nieux';
    const facts = [s.startsAt ? when(s.startsAt) : 'Not scheduled', s.startsAt ? `${s.lengthMin || 90} min` : '', place].filter(Boolean).join(' · ');
    const main = s.status === 'scheduled' ? ['rsvp', 'Going'] : ['want', 'Want it'];
    view.innerHTML = `
      <p class="adm-back"><a href="#sessions">← All sessions</a></p>
      <div class="adm-head">
        <div>
          <h2 class="as-h3 adm-h">${esc(s.title)}</h2>
          <p class="adm-facts">${esc(facts)}</p>
          <p class="adm-facts">${badge(STATUS_NAMES[s.status])} ${s.kind ? badge(KIND_NAMES[s.kind] || s.kind) : ''} ${s.visible ? '' : badge('Hidden from the site', 'warn')}</p>
        </div>
        <div class="adm-actions">
          ${s.visible ? `<a class="linkbtn" href="/sessions/${s.slug}" target="_blank" rel="noopener">See the page</a>` : ''}
          <button type="button" class="small" id="adm-vis">${s.visible ? 'Hide from the site' : 'Show on the site'}</button>
        </div>
      </div>

      <section class="adm-card">
        <div class="adm-card-h"><h3>People <small>${people.length}</small></h3>
          <div class="adm-actions">
            <button type="button" class="small" id="adm-copy" ${people.length ? '' : 'disabled'}>Copy emails</button>
            <button type="button" class="small" id="adm-csv" ${people.length ? '' : 'disabled'}>Download CSV</button>
          </div></div>
        ${peopleGroup(main[1], by(main[0]), main[0])}
        ${by('guide').length ? peopleGroup('Offered to guide', by('guide'), 'guide') : ''}
        <form class="adm-add" id="adm-add" novalidate>
          <h4>Add someone</h4>
          <div class="adm-grid3">
            <label>Email<input type="email" name="email" required autocomplete="off" placeholder="name@example.com"></label>
            <label>Name <small>(if new)</small><input type="text" name="name" autocomplete="off"></label>
            <label>As<select name="kind">
              <option value="${main[0]}">${s.status === 'scheduled' ? 'Going (RSVP)' : 'Wants it'}</option>
              <option value="guide">Guide</option></select></label>
          </div>
          <p class="adm-note">This doesn’t send them an email.</p>
          <button class="go" type="submit">Add</button>
        </form>
      </section>

      <details class="adm-card" id="adm-edit-box"><summary><h3>Edit details</h3></summary>
        ${sessionForm(s)}
      </details>`;

    $('#adm-vis').addEventListener('click', (e) => busy(e.target, async () => {
      await tool(s.visible ? 'hide_session' : 'show_session', { slug });
      say(s.visible ? 'Hidden. RSVPs and wants are kept.' : 'It’s back on the site.');
      sessionView(slug);
    }));
    $('#adm-copy')?.addEventListener('click', () => copy([...new Set(people.map((p) => p.email))].join(', '), plural(new Set(people.map((p) => p.email)).size, 'email', 'emails')));
    $('#adm-csv')?.addEventListener('click', (e) => busy(e.target, async () => download(`${slug}-people.csv`, (await tool('export_people', { slug })).csv)));
    view.querySelector('.adm-card').addEventListener('click', (e) => {
      const b = e.target.closest('[data-remove]');
      if (!b) return;
      twoStep(b, () => busy(b, async () => {
        await tool('remove_person', { slug, email: b.dataset.remove, kind: b.dataset.kind });
        say('Removed.');
        sessionView(slug);
      }));
    });
    $('#adm-add').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const email = f.email.value.trim();
      if (!isEmail(email)) { say('That doesn’t look like an email address.'); f.email.focus(); return; }
      busy(f.querySelector('button'), async () => {
        const r = await tool('add_person', { slug, email, kind: f.kind.value, ...(f.name.value.trim() ? { name: f.name.value.trim() } : {}) });
        say(r.added ? 'Added.' : 'They were already on it.');
        sessionView(slug);
      });
    });
    wireSessionForm(s);
  }

  function peopleGroup(title, list, kind) {
    const rows = list.map((p) => `<tr>
      <td>${p.name ? esc(p.name) : '<span class="adm-dim">No name</span>'}${p.guideAs ? `<br><small>for ${esc(p.guideAs)}</small>` : ''}</td>
      <td><a href="mailto:${esc(p.email)}">${esc(p.email)}</a></td>
      <td class="adm-dim">${esc(day(p.added))}</td>
      <td><button type="button" class="small" data-remove="${esc(p.email)}" data-kind="${kind}">Remove</button></td></tr>`).join('');
    return `<h4>${esc(title)} <small>${list.length}</small></h4>
      ${list.length ? `<div class="adm-table"><table><thead><tr><th>Name</th><th>Email</th><th>Added</th><th><span class="sr">Remove</span></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="adm-empty">Nobody yet.</p>'}`;
  }

  // The edit form, also used blank for a new session.
  function sessionForm(s = {}) {
    const opt = (map, v) => Object.entries(map).map(([k, name]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(name)}</option>`).join('');
    const guides = (s.guides || []).map((g) => (g.url ? `${g.name} | ${g.url}` : g.name)).join('\n');
    return `<form class="adm-form" id="adm-session-form" novalidate>
      <label>Title<input type="text" name="title" maxlength="120" value="${esc(s.title || '')}"></label>
      <label>Description<textarea name="description" rows="4">${esc(s.description || '')}</textarea></label>
      <div class="adm-grid3">
        <label>Status<select name="status">${opt(STATUS_NAMES, s.status || 'proposed')}</select></label>
        <label>Day and time <small>(New Orleans)</small><input type="datetime-local" name="startsAt" value="${toLocalInput(s.startsAt)}"></label>
        <label>Minutes<input type="number" name="lengthMin" min="15" max="600" step="15" value="${s.lengthMin || 90}"></label>
      </div>
      <div class="adm-grid3">
        <label>Type<select name="kind">${opt(KIND_NAMES, s.kind || 'hands-on')}</select></label>
        <label>Level<select name="level">${opt(LEVEL_NAMES, s.level || 'all')}</select></label>
        <label>Place <small>(blank is The Nieux)</small><input type="text" name="location" value="${esc(s.location || '')}"></label>
      </div>
      <fieldset><legend>Topics</legend>${Object.entries(TOPIC_NAMES).map(([k, name]) => `<label class="adm-check"><input type="checkbox" name="topics" value="${k}"${(s.topics || []).includes(k) ? ' checked' : ''}> ${esc(name)}</label>`).join('')}</fieldset>
      <label>Guides <small>(one per line; add a link after a bar, like Hello Gravel | https://hellogravel.com)</small><textarea name="guides" rows="3">${esc(guides)}</textarea></label>
      <div class="adm-grid2">
        <label>Tags <small>(commas; hold, rsvp-pending, ai-for)</small><input type="text" name="tags" value="${esc((s.tags || []).join(', '))}"></label>
        <label>Partner sign-up link <small>(only if they take sign-ups elsewhere)</small><input type="text" name="signupUrl" value="${esc(s.signupUrl || '')}" placeholder="https://"></label>
      </div>
      <p class="adm-note">${s.slug ? `Changes show on the site right away. The link stays /sessions/${esc(s.slug)}.` : 'It shows on the site as soon as you save. The link is made from the title and never changes.'}</p>
      <button class="go" type="submit">${s.slug ? 'Save changes' : 'Add session'}</button>
    </form>`;
  }

  function readSessionForm(f) {
    const guides = f.guides.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [name, url] = l.split('|').map((x) => x.trim());
      return url ? { name, url } : { name };
    });
    return {
      title: f.title.value.trim(),
      description: f.description.value.trim(),
      status: f.status.value,
      startsAt: fromLocalInput(f.startsAt.value),
      lengthMin: Number(f.lengthMin.value) || 90,
      kind: f.kind.value,
      level: f.level.value,
      location: f.location.value.trim() || null,
      topics: [...f.querySelectorAll('[name=topics]:checked')].map((x) => x.value),
      guides,
      tags: f.tags.value.split(',').map((t) => t.trim()).filter(Boolean),
      signupUrl: f.signupUrl.value.trim() || null,
    };
  }

  // Only send what changed, so an edit never rewrites a field nobody touched.
  function changes(before, after) {
    const norm = { location: before.location || null, signupUrl: before.signupUrl || null, lengthMin: before.lengthMin || 90, startsAt: before.startsAt || '' };
    const out = {};
    for (const [k, v] of Object.entries(after)) {
      const was = k in norm ? norm[k] : before[k];
      if (k === 'startsAt' ? (v ? new Date(v).getTime() : 0) !== (was ? new Date(was).getTime() : 0) : JSON.stringify(v) !== JSON.stringify(was ?? null)) out[k] = v;
    }
    if (out.startsAt === '') delete out.startsAt;
    return out;
  }

  function wireSessionForm(s) {
    $('#adm-session-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const data = readSessionForm(f);
      if (!data.title) { say('Add a title.'); f.title.focus(); return; }
      busy(f.querySelector('button[type=submit]'), async () => {
        if (!s) {
          const args = { ...data };
          if (!args.startsAt) delete args.startsAt;
          const r = await tool('add_session', args);
          say('Added.');
          location.hash = `#s/${r.slug}`;
          return;
        }
        const diff = changes(s, data);
        if (!Object.keys(diff).length) { say('Nothing changed.'); return; }
        await tool('edit_session', { slug: s.slug, ...diff });
        say('Saved.');
        sessionView(s.slug);
      });
    });
  }

  function newSessionView() {
    view.innerHTML = `<p class="adm-back"><a href="#sessions">← All sessions</a></p>
      <h2 class="as-h3 adm-h">New session</h2>
      <p class="adm-facts">Leave it as an idea to let people say “I want this”, or schedule it with a day and time.</p>
      <section class="adm-card">${sessionForm()}</section>`;
    wireSessionForm(null);
  }

  // ---------- inbox ----------
  async function inboxView() {
    loading();
    let d;
    try { d = await api('inbox'); } catch (e) { return failed(e); }
    const who = (r) => `<span class="adm-sub">${r.name ? `${esc(r.name)} · ` : ''}<a href="mailto:${esc(r.email)}">${esc(r.email)}</a> · ${esc(day(r.added))}</span>`;
    const section = (title, note, rows, draw) => `<section class="adm-card"><div class="adm-card-h"><h3>${title} <small>${rows.length}</small></h3></div>
      <p class="adm-note">${note}</p>
      ${rows.length ? `<ul class="adm-inbox">${rows.map(draw).join('')}</ul>` : '<p class="adm-empty">Nothing yet.</p>'}</section>`;
    view.innerHTML =
      section('Ideas people suggested', 'From “Suggest one” on the site. None of these show until someone adds it as a session.', d.suggestions,
        (r) => `<li><p>${esc(r.text)}</p>${who(r)}</li>`) +
      section('Offers to guide', 'From the form on /guide.', d.guideOffers,
        (r) => `<li><p>${r.topics.length ? `<b>${esc(r.topics.join(', '))}</b>` : ''}${r.what ? `${r.topics.length ? '<br>' : ''}${esc(r.what)}` : ''}</p>${r.guideAs ? `<span class="adm-sub">For ${esc(r.guideAs)}</span>` : ''}${who(r)}</li>`) +
      section('Group requests', 'From “Bring a group”.', d.groups,
        (r) => `<li><p><b>${esc(r.groupName)}</b>${r.size ? ` · ${esc(r.size)} people` : ''}<br>${esc(r.what)}</p>${who(r)}</li>`);
  }

  // ---------- faculty ----------
  async function facultyView() {
    loading();
    let faculty;
    try { ({ faculty } = await tool('list_faculty')); } catch (e) { return failed(e); }
    view.innerHTML = `<p class="adm-note">People and groups on the faculty pages. Only session guides and featured faculty show on /faculty; everyone else shows on their group’s page.</p>
      <ul class="adm-list">${faculty.map((f) => `<li><a class="adm-row" href="#f/${f.slug}">
        <span class="adm-main"><span class="adm-title">${esc(f.name)}</span>
          <span class="adm-sub">${esc(f.role || '')} ${f.isGroup ? badge('Group') : ''}${f.featured ? badge('Featured') : ''}${f.visible ? '' : badge('Hidden', 'warn')}${f.visible && !f.onMainPage ? badge('Not on /faculty') : ''}${f.hasPhoto ? '' : badge('No photo')}</span></span>
        <span class="adm-count">${f.leads ? plural(f.leads, 'session', 'sessions') : ''}</span></a></li>`).join('')}</ul>`;
  }

  async function facultyOne(slug) {
    loading();
    let d;
    try { d = await tool('get_faculty', { slug }); } catch (e) { return failed(e); }
    const f = d.faculty;
    const links = (f.links || []).map((l) => `${l.label} | ${l.url}`).join('\n');
    const ties = f.isGroup ? (d.people || []).map((p) => p.name) : (d.groups || []).map((g) => g.name);
    view.innerHTML = `<p class="adm-back"><a href="#faculty">← All faculty</a></p>
      <div class="adm-head">
        <div class="adm-person">
          ${f.photo ? `<img src="${esc(f.photo)}" alt="" width="64" height="64">` : ''}
          <div><h2 class="as-h3 adm-h">${esc(f.name)}</h2>
          <p class="adm-facts">${ties.length ? `${f.isGroup ? 'People' : 'Part of'}: ${esc(ties.join(', '))}` : ''}</p></div>
        </div>
        <div class="adm-actions">
          ${f.visible ? `<a class="linkbtn" href="/faculty/${f.slug}" target="_blank" rel="noopener">See the page</a>` : ''}
          <button type="button" class="small" id="adm-fvis">${f.visible ? 'Hide from the site' : 'Show on the site'}</button>
        </div>
      </div>
      ${d.sessions.length ? `<section class="adm-card"><h3>Sessions</h3><ul class="adm-plain">${d.sessions.map((s) => `<li><a href="#s/${s.slug}">${esc(s.title)}</a> <span class="adm-dim">${esc(s.startsAt ? when(s.startsAt) : STATUS_NAMES[s.status])}${s.via ? ` · with ${esc(s.via)}` : ''}</span></li>`).join('')}</ul></section>` : ''}
      <section class="adm-card"><h3>Edit</h3>
      <form class="adm-form" id="adm-fac-form" novalidate>
        <label>Role <small>(one short line)</small><input type="text" name="role" maxlength="120" value="${esc(f.role || '')}"></label>
        <label>Bio<textarea name="bio" rows="5" maxlength="1200">${esc(f.bio || '')}</textarea></label>
        <label>Links <small>(one per line: Label | https://…)</small><textarea name="links" rows="3">${esc(links)}</textarea></label>
        <div class="adm-grid2">
          <label class="adm-check"><input type="checkbox" name="featured"${f.featured ? ' checked' : ''}> Featured on /faculty even without a session</label>
          <label>Order <small>(lower shows first)</small><input type="number" name="sort" value="${f.sort ?? 100}"></label>
        </div>
        <p class="adm-note">To change a name, photo or projects, ask Beignet in Slack: names must match the guide name on sessions, and photos need the person’s OK.</p>
        <button class="go" type="submit">Save changes</button>
      </form></section>`;
    $('#adm-fvis').addEventListener('click', (e) => busy(e.target, async () => {
      await tool(f.visible ? 'hide_faculty' : 'show_faculty', { slug });
      say(f.visible ? 'Hidden.' : 'It’s back on the site.');
      facultyOne(slug);
    }));
    $('#adm-fac-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.target;
      const after = {
        role: form.role.value.trim(),
        bio: form.bio.value.trim(),
        links: form.links.value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [label, url] = l.split('|').map((x) => x.trim()); return { label, url: url || '' }; }),
        featured: form.featured.checked,
        sort: Number(form.sort.value) || 100,
      };
      const diff = {};
      for (const [k, v] of Object.entries(after)) if (JSON.stringify(v) !== JSON.stringify(k === 'links' ? (f.links || []).map((l) => ({ label: l.label, url: l.url })) : f[k] ?? (k === 'role' || k === 'bio' ? '' : null))) diff[k] = v;
      if (!Object.keys(diff).length) { say('Nothing changed.'); return; }
      busy(form.querySelector('button'), async () => {
        await tool('edit_faculty', { slug, ...diff });
        say('Saved.');
        facultyOne(slug);
      });
    });
  }

  // ---------- team ----------
  async function teamView() {
    loading();
    let team;
    try { ({ team } = await api('team')); } catch (e) { return failed(e); }
    view.innerHTML = `<section class="adm-card"><div class="adm-card-h"><h3>Who can use this page <small>${team.length}</small></h3></div>
      <p class="adm-note">Everyone here can see and change everything, emails included, and can add or remove people.</p>
      <div class="adm-table"><table><thead><tr><th>Name</th><th>Email</th><th>Added</th><th><span class="sr">Remove</span></th></tr></thead><tbody>
      ${team.map((t) => `<tr><td>${esc(t.name || '')}</td><td>${esc(t.email)}</td><td class="adm-dim">${esc(day(t.added))}</td>
        <td>${t.email !== admin.email ? `<button type="button" class="small" data-out="${esc(t.email)}">Remove</button>` : '<span class="adm-dim">You</span>'}</td></tr>`).join('')}
      </tbody></table></div></section>
      <section class="adm-card"><h3>Add someone</h3>
      <form class="adm-form" id="adm-team-form" novalidate>
        <div class="adm-grid2">
          <label>Email<input type="email" name="email" autocomplete="off" placeholder="name@example.com"></label>
          <label>Name<input type="text" name="name" autocomplete="off"></label>
        </div>
        <p class="adm-note">Then send them to joinaijanuary.com/admin. They type this email and open the link we send them (or use Google or Apple with the same email). Nothing is emailed when you add them.</p>
        <button class="go" type="submit">Add to the team</button>
      </form></section>`;
    view.querySelectorAll('[data-out]').forEach((b) => b.addEventListener('click', () => twoStep(b, () => busy(b, async () => {
      await api('team_remove', { email: b.dataset.out });
      say('Removed. They’re out right away.');
      teamView();
    }))));
    $('#adm-team-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      if (!isEmail(f.email.value.trim())) { say('That doesn’t look like an email address.'); f.email.focus(); return; }
      busy(f.querySelector('button'), async () => {
        await api('team_add', { email: f.email.value.trim(), name: f.name.value.trim() });
        say('Added.');
        teamView();
      });
    });
  }

  // ---------- routing ----------
  function route() {
    const h = decodeURIComponent(location.hash.slice(1)) || 'sessions';
    const [tab, slug] = h.split('/');
    const section = { s: 'sessions', new: 'sessions', f: 'faculty' }[tab] || tab;
    document.querySelectorAll('[data-tab]').forEach((a) => (a.dataset.tab === section ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    if (tab === 's' && slug) sessionView(slug);
    else if (tab === 'new') newSessionView();
    else if (tab === 'inbox') inboxView();
    else if (tab === 'faculty') facultyView();
    else if (tab === 'f' && slug) facultyOne(slug);
    else if (tab === 'team') teamView();
    else sessionsView();
    window.scrollTo(0, 0);
  }

  // ---------- who's here ----------
  async function start() {
    let who;
    try { who = await api('me'); } catch (e) { who = { in: false, reason: e.status === 503 ? 'off' : 'error' }; }
    $('#adm-wait').hidden = true;
    if (!who.in) {
      $('#adm-out').hidden = false;
      const why = {
        verify: `You’re in as ${esc(who.email)} on this device, but we need to check it’s really you. Type it below and open the link we send.`,
        'not-admin': `${esc(who.email)} isn’t on the team for this page. Ask someone on the team to add you, or use the email they added.`,
        off: 'Sign-in isn’t set up here.',
        error: 'We couldn’t reach the server. Try again in a minute.',
      }[who.reason];
      if (why) $('#adm-why').innerHTML = why;
      $('#adm-email').value = who.email || lastEmail();
      return;
    }
    admin = who.admin;
    $('#adm-who').hidden = false;
    $('#adm-who').innerHTML = `${esc(admin.name || admin.email)} · <button class="small" type="button" data-signout>Sign out</button>`;
    $('#adm-who [data-signout]').addEventListener('click', window.AJ.signOut);
    $('#adm-in').hidden = false;
    window.addEventListener('hashchange', route);
    route();
  }

  $('#adm-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('#adm-email');
    const email = input.value.trim();
    $('#adm-email-err').hidden = isEmail(email);
    if (!isEmail(email)) { input.focus(); return; }
    const b = $('button[type=submit]', e.target);
    b.disabled = true;
    try {
      const res = await fetch('/api/auth/sign-in/magic-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email, callbackURL: '/admin', errorCallbackURL: '/admin?signin=expired' }) });
      if (!res.ok) throw new Error();
      $('#adm-sent-to').textContent = email;
      $('#adm-sent').hidden = false;
      $('#adm-sent').focus();
    } catch { say('We couldn’t send that. Check the address and try again.'); }
    b.disabled = false;
  });

  start();
})();
