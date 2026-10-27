(function () {
  const A = (window.A = { views: {}, me: null });
  const $ = (s, r = document) => r.querySelector(s);
  A.$ = $;
  A.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const e = A.esc;

  let busy = 0;
  function bar(on) {
    const b = $('#bar');
    busy += on ? 1 : -1;
    if (busy > 0) { b.style.opacity = 1; b.style.width = '70%'; }
    else { b.style.width = '100%'; setTimeout(() => { if (!busy) { b.style.opacity = 0; b.style.width = 0; } }, 250); }
  }
  A.api = async (path, opt = {}) => {
    bar(1);
    try {
      const o = { method: opt.method || 'GET', headers: {}, credentials: 'same-origin' };
      if (opt.form) o.body = opt.form;
      else if (opt.body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
      const r = await fetch('/api' + path, o);
      const t = await r.text();
      let j; try { j = JSON.parse(t); } catch (x) { j = { error: t.slice(0, 200) }; }
      if (r.status === 401) { location.href = '/login?next=/'; throw new Error('Signed out'); }
      if (!r.ok) throw new Error(j.error || 'Request failed (' + r.status + ')');
      return j;
    } finally { bar(0); }
  };
  A.toast = (m, err) => {
    const d = document.createElement('div');
    d.textContent = m; if (err) d.className = 'err';
    $('#toast').appendChild(d); setTimeout(() => d.remove(), 3800);
  };
  A.fail = (x) => A.toast(x.message || String(x), true);
  A.main = (html) => { const m = $('main'); m.innerHTML = html; m.style.animation = 'none'; m.offsetHeight; m.style.animation = ''; window.scrollTo(0, 0); };
  A.skel = (n) => '<div class="grid g4">' + Array(n || 4).fill('<div class="card"><div class="skel" style="height:56px"></div></div>').join('') + '</div><div class="card skel" style="height:220px;margin-top:16px"></div>';
  A.ring = (s, big) => { const c = s >= 85 ? '#16a34a' : s >= 60 ? '#d97706' : '#dc2626'; return `<div class="ring ${big ? 'big' : ''}" style="--p:${s};--c:${c}"><span>${s}</span></div>`; };
  const LBL = { valid: 'Valid', due_soon: 'Due soon', expired: 'Expired', unknown: 'No date', pending: 'Needs review', needs_manual: 'Enter manually', confirmed: 'Confirmed' };
  A.badge = (s) => `<span class="badge ${e(s)}">${e(LBL[s] || s)}</span>`;
  A.when = (d) => (d === null || d === undefined ? '' : d < 0 ? Math.abs(d) + ' days ago' : d === 0 ? 'today' : 'in ' + d + ' days');
  A.btn = async (el, fn) => { el.disabled = true; const t = el.textContent; try { await fn(); } catch (x) { A.fail(x); } finally { el.disabled = false; el.textContent = t; } };

  const NAV = [['dashboard', 'Dashboard', 'M3 12l9-9 9 9M5 10v10h14V10'], ['vehicles', 'My Vehicles', 'M5 17l2-6h10l2 6M7 17v2M17 17v2'], ['add', 'Add Vehicle', 'M12 5v14M5 12h14'], ['advisor', 'AI Advisor', 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z'], ['settings', 'Profile & Role', 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6']];
  const icon = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

  function landing() {
    $('#root').innerHTML = `<div class="hero"><div class="in"><div class="logo" style="justify-content:center"><i>${icon('M5 17l2-6h10l2 6M7 17v2M17 17v2').replace('currentColor', '#fff')}</i>AutoIntel</div>
<h1>Turn vehicle data into <span style="color:var(--brand)">actionable intelligence</span></h1>
<p>Track every registration, insurance and PUC deadline. Upload documents, get AI explanations grounded in verified data, and share clean reports.</p>
<div class="feat"><span>Expiry rules engine</span><span>Document OCR</span><span>AI Vehicle Advisor</span><span>Dealer fleet view</span><span>Smart reminders</span></div>
<a class="btn p" href="/login?next=/" style="padding:13px 26px;font-size:16px">Sign in with email</a>
<p style="font-size:13px;margin-top:22px">Passwordless sign-in. Demo uses synthetic vehicle data only.</p></div></div>`;
  }

  function shell() {
    $('#root').innerHTML = `<div class="shell"><button class="btn s menu-btn" onclick="document.querySelector('.side').classList.toggle('open')">Menu</button>
<aside class="side"><div class="logo"><i>${icon('M5 17l2-6h10l2 6M7 17v2M17 17v2').replace('currentColor', '#fff')}</i>AutoIntel</div>
<nav class="nav">${NAV.map((n) => `<a href="#/${n[0]}" data-n="${n[0]}">${icon(n[2])}${n[1]}</a>`).join('')}</nav>
<div class="foot"><b>${e(A.me.user.email)}</b><span class="badge unknown" id="rolebadge">${e(A.me.profile.role)}</span><br><br><a href="#" onclick="A.out();return false">Sign out</a></div></aside><main></main></div>`;
  }
  A.out = async () => { try { await window.hatchable.auth.signOut(); } catch (x) {} location.href = '/'; };

  async function route() {
    if (!A.me || !A.me.user) return;
    const parts = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/');
    const name = parts[0];
    document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.n === (name === 'vehicle' ? 'vehicles' : name)));
    document.querySelector('.side').classList.remove('open');
    const v = A.views[name] || A.views.dashboard;
    A.main(A.skel());
    try { await v(parts[1]); } catch (x) { A.main(`<div class="empty"><h2>Something went wrong</h2><p>${e(x.message)}</p><a class="btn" href="#/dashboard">Back to dashboard</a></div>`); }
  }
  A.go = (h) => { if (location.hash === h) route(); else location.hash = h; };

  A.views.dashboard = async () => {
    const d = await A.api('/dashboard');
    const c = d.counts;
    A.main(`<div class="head"><div><h1>Dashboard</h1><p>Your vehicle health at a glance.</p></div><a class="btn p" href="#/add">+ Add vehicle</a></div>
<div class="grid g4"><div class="card stat"><b>${c.total}</b><span>Vehicles</span></div><div class="card stat"><b style="color:var(--ok)">${c.healthy}</b><span>Healthy</span></div><div class="card stat"><b style="color:var(--warn)">${c.due_soon}</b><span>Due within 30 days</span></div><div class="card stat"><b style="color:var(--bad)">${c.expired}</b><span>With expired items</span></div></div>
<div class="grid g2" style="margin-top:16px"><div class="card"><h2>Upcoming & overdue</h2>${d.upcoming.length ? '<div class="list">' + d.upcoming.map((u) => `<div><div><b>${e(u.item)}</b> · <span class="plate">${e(u.reg_no)}</span><br><small class="mute">${e(u.label)} · ${A.when(u.days)}</small></div><div>${A.badge(u.status)} <a class="btn s" href="#/vehicle/${u.vehicle_id}">Open</a></div></div>`).join('') + '</div>' : '<div class="empty">' + (c.total ? 'Nothing due in the next 60 days.' : 'Add your first vehicle to see deadlines here.') + '</div>'}</div>
<div class="card"><h2>Fleet health</h2><div class="row">${d.avg_score === null ? '<span class="mute">No data yet</span>' : A.ring(d.avg_score, true) + '<div><b style="font-size:18px">Average score ' + d.avg_score + '</b><br><span class="mute">Based on insurance, PUC, RC, fitness and road tax.</span></div>'}</div>
${d.docs_to_review ? `<p style="margin-top:16px"><span class="badge pending">${d.docs_to_review} document(s) awaiting review</span></p>` : ''}
<div class="chips"><a class="chip" href="#/advisor">Ask the AI advisor</a><a class="chip" href="#/add">Bulk add vehicles</a><a class="chip" href="#/settings">Set my role</a></div></div></div>`);
  };

  A.views.vehicles = async () => {
    const list = await A.api('/vehicles/list');
    const draw = (q) => {
      const f = list.filter((v) => (v.reg_no + ' ' + v.make + ' ' + v.model).toLowerCase().includes(q.toLowerCase()));
      $('#vl').innerHTML = f.length ? f.map((v) => `<div class="card veh" onclick="A.go('#/vehicle/${v.id}')">${A.ring(v.health.score)}<div style="flex:1;min-width:0"><span class="plate">${e(v.reg_no)}</span><h3 style="margin-top:6px">${e(v.make)} ${e(v.model)}</h3><small>${e(v.fuel || '')} · ${e(v.mfg_year || '')}</small></div>${A.badge(v.health.items.some((i) => i.status === 'expired') ? 'expired' : v.health.items.some((i) => i.status === 'due_soon') ? 'due_soon' : 'valid')}</div>`).join('') : '<div class="empty">No vehicles match.</div>';
    };
    A.main(`<div class="head"><div><h1>My Vehicles</h1><p>${list.length} in your garage</p></div><a class="btn p" href="#/add">+ Add vehicle</a></div>${list.length ? '<input id="q" placeholder="Search by registration, make or model" style="margin-bottom:16px;max-width:380px">' : ''}<div class="grid g3" id="vl"></div>`);
    if (!list.length) $('#vl').innerHTML = '<div class="card empty" style="grid-column:1/-1"><h2>No vehicles yet</h2><p>Add one by registration number to get started.</p><a class="btn p" href="#/add">Add vehicle</a></div>';
    else { draw(''); $('#q').oninput = (ev) => draw(ev.target.value); }
  };

  const F = [['reg_no', 'Registration no.', 'text'], ['make', 'Make', 'text'], ['model', 'Model', 'text'], ['variant', 'Variant', 'text'], ['fuel', 'Fuel', 'text'], ['color', 'Colour', 'text'], ['mfg_year', 'Year', 'number'], ['odometer', 'Odometer (km)', 'number'], ['owner_name', 'Owner name', 'text'], ['insurance_provider', 'Insurer', 'text'], ['insurance_expiry', 'Insurance expiry', 'date'], ['puc_expiry', 'PUC expiry', 'date'], ['rc_expiry', 'RC validity', 'date'], ['fitness_expiry', 'Fitness expiry', 'date'], ['road_tax_expiry', 'Road tax expiry', 'date']];
  A.views.add = async () => {
    A.main(`<div class="head"><div><h1>Add vehicle</h1><p>Fetch details from the provider gateway (synthetic demo data) or enter them manually.</p></div></div>
<div class="card"><div class="row"><input id="reg" placeholder="e.g. TS09AB1234" style="text-transform:uppercase;max-width:280px"><button class="btn p" id="fetch">Fetch details</button></div>
<form id="vf" style="margin-top:18px"><div class="f">${F.map((f) => `<div><label>${f[1]}</label><input name="${f[0]}" type="${f[2]}"></div>`).join('')}</div><input type="hidden" name="source" value="manual"><p style="margin-top:18px"><button class="btn p" id="save" type="submit">Save vehicle</button></p></form></div>
<div class="card" style="margin-top:16px"><h2>Bulk add (dealers & fleets)</h2><p class="mute" style="margin-top:-6px">One registration number per line or comma-separated, up to 50.</p><textarea id="bulk" rows="4" placeholder="TS09AB1234&#10;AP39CD5678"></textarea><p><button class="btn" id="bb">Add all</button></p></div>`);
    const form = $('#vf');
    $('#fetch').onclick = (ev) => A.btn(ev.target, async () => {
      ev.target.textContent = 'Fetching…';
      const d = await A.api('/vehicles/lookup', { method: 'POST', body: { reg: $('#reg').value } });
      F.forEach((f) => { if (d[f[0]] != null) form.elements[f[0]].value = d[f[0]]; });
      form.elements.source.value = 'synthetic';
      A.toast('Details loaded. Review and save.');
    });
    form.onsubmit = (ev) => {
      ev.preventDefault();
      A.btn($('#save'), async () => {
        const b = Object.fromEntries(new FormData(form));
        const r = await A.api('/vehicles/create', { method: 'POST', body: b });
        A.toast('Vehicle added');
        A.go('#/vehicle/' + r.id);
      });
    };
    $('#bb').onclick = (ev) => A.btn(ev.target, async () => {
      ev.target.textContent = 'Adding…';
      const regs = $('#bulk').value.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
      if (!regs.length) throw new Error('Enter at least one registration number');
      const r = await A.api('/vehicles/create', { method: 'POST', body: { regs } });
      A.toast(`Added ${r.added}. Skipped ${r.skipped.length}, invalid ${r.invalid.length}.`);
      if (r.added) A.go('#/vehicles');
    });
  };

  async function boot() {
    try {
      A.me = await A.api('/me');
    } catch (x) { A.me = null; }
    $('#boot').classList.add('off');
    if (!A.me || !A.me.user) return landing();
    shell();
    window.addEventListener('hashchange', route);
    route();
  }
  A.route = route;
  window.addEventListener('load', boot);
})();