(function () {
  const A = (window.A = { views: {}, me: null });
  const $ = (s, r = document) => r.querySelector(s);
  A.$ = $;
  A.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const e = A.esc;

  let busy = 0;
  const apiInflight = new Map(), apiCache = new Map();
  let cacheEpoch = 0;
  function bar(on) {
    const b = $('#bar');
    if (!b) return;
    busy = Math.max(0, busy + (on ? 1 : -1));
    if (busy > 0) { b.style.opacity = 1; b.style.width = '72%'; }
    else { b.style.width = '100%'; setTimeout(() => { if (!busy) { b.style.opacity = 0; b.style.width = 0; } }, 220); }
  }
  A.api = async (path, opt = {}) => {
    const method = String(opt.method || 'GET').toUpperCase();
    const key = method + ':' + path + (opt.body ? ':' + JSON.stringify(opt.body) : '');
    const canCache = method === 'GET' && opt.cache !== false;
    const canDedupe = method === 'GET' && opt.dedupe !== false;
    const now = Date.now();
    if (canCache) {
      const cached = apiCache.get(key);
      if (cached && cached.until > now) return cached.value;
    }
    if (canDedupe && apiInflight.has(key)) return apiInflight.get(key);
    const requestEpoch = cacheEpoch;
    bar(1);
    const request = (async () => {
      const o = { method, headers: Object.assign({}, opt.headers || {}), credentials: 'same-origin' };
      if (opt.form) o.body = opt.form;
      else if (opt.body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
      if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) o.signal = AbortSignal.timeout(Math.min(30000, Math.max(1000, Number(opt.timeout) || 20000)));
      const r = await fetch('/api' + path, o);
      const t = await r.text();
      let j; try { j = JSON.parse(t); } catch (x) { j = { error: t.slice(0, 240) }; }
      if (r.status === 401) { location.href = '/login?next=/'; throw new Error('Signed out'); }
      if (!r.ok) { const err = new Error(j.error || 'Request failed (' + r.status + ')'); err.status = r.status; throw err; }
      return j;
    })();
    if (canDedupe) apiInflight.set(key, request);
    try {
      const value = await request;
      if (canCache && requestEpoch === cacheEpoch) apiCache.set(key, { value, until: Date.now() + Math.min(15000, Math.max(0, Number(opt.ttl) || 5000)) });
      if (method !== 'GET') { cacheEpoch++; apiCache.clear(); }
      return value;
    } finally {
      if (canDedupe && apiInflight.get(key) === request) apiInflight.delete(key);
      bar(0);
    }
  };
  A.debounce = (fn, wait = 250) => { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), wait); }; };
  A.setMeta = (title, description) => {
    const fullTitle = title + ' · AutoIntel';
    const summary = description || 'AutoIntel vehicle intelligence workspace for fleet records, compliance, inspections and operations.';
    document.title = fullTitle;
    let meta = document.querySelector('meta[name="description"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'description'; document.head.appendChild(meta); }
    meta.content = summary;
    let ogTitle = document.querySelector('meta[property="og:title"]');
    if (!ogTitle) { ogTitle = document.createElement('meta'); ogTitle.setAttribute('property','og:title'); document.head.appendChild(ogTitle); }
    ogTitle.content = fullTitle;
    let ogDescription = document.querySelector('meta[property="og:description"]');
    if (!ogDescription) { ogDescription = document.createElement('meta'); ogDescription.setAttribute('property','og:description'); document.head.appendChild(ogDescription); }
    ogDescription.content = summary;
  };
  const perfState = { lcp: null, cls: 0, interaction: null };
  try {
    if ('PerformanceObserver' in window) {
      new PerformanceObserver(list => { const items=list.getEntries(); if(items.length) perfState.lcp=Math.round(items[items.length-1].startTime); }).observe({type:'largest-contentful-paint',buffered:true});
      new PerformanceObserver(list => { list.getEntries().forEach(x=>{if(!x.hadRecentInput)perfState.cls+=x.value;}); }).observe({type:'layout-shift',buffered:true});
      new PerformanceObserver(list => { list.getEntries().forEach(x=>{const n=Math.round(x.duration);if(perfState.interaction==null||n>perfState.interaction)perfState.interaction=n;}); }).observe({type:'event',buffered:true,durationThreshold:16});
    }
  } catch (_) {}
  const trackedPages = new Set();
  A.trackPerf = route => {
    const stamp=route+':'+Math.floor(Date.now()/10000);
    if(trackedPages.has(stamp))return;
    trackedPages.add(stamp);
    setTimeout(()=>{
      const nav=performance.getEntriesByType('navigation')[0];
      const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
      const trace=(window.crypto&&crypto.randomUUID)?crypto.randomUUID():'ai-'+Date.now().toString(36);
      const sample={
        route:String(route||'unknown').replace(/[^a-z0-9_-]/gi,'').slice(0,40),
        trace_id:trace,
        load_ms:nav&&nav.loadEventEnd?Math.round(nav.loadEventEnd):null,
        dom_interactive_ms:nav&&nav.domInteractive?Math.round(nav.domInteractive):null,
        lcp_ms:perfState.lcp,
        cls:Math.round(perfState.cls*10000)/10000,
        interaction_ms:perfState.interaction,
        viewport_width:Math.min(10000,innerWidth),
        viewport_height:Math.min(10000,innerHeight),
        network_type:connection&&connection.effectiveType?connection.effectiveType:'unknown'
      };
      A.api('/performance',{method:'POST',body:sample,cache:false,timeout:8000}).catch(()=>{});
    },1800);
  };
  A.toast = (m, err) => {
    const d = document.createElement('div');
    d.textContent = m;
    d.className = err ? 'err' : 'success';
    d.setAttribute('role', err ? 'alert' : 'status');
    $('#toast').appendChild(d);
    setTimeout(() => d.remove(), 4200);
  };
  A.fail = (x) => A.toast(x.message || String(x), true);
  A.main = (html) => { const m = $('main'); m.innerHTML = html; m.style.animation = 'none'; m.offsetHeight; m.style.animation = ''; window.scrollTo(0, 0); };
  A.skel = (n) => '<div class="ai-skeleton-page" aria-label="Loading page" role="status"><div class="ai-skeleton-heading"><div class="skel" style="height:12px;width:150px"></div><div class="skel" style="height:32px;width:42%"></div><div class="skel" style="height:13px;width:65%"></div></div><div class="ai-skeleton-kpis">'+Array.from({length:n||4},()=>'<div class="card ai-skeleton-card"><div class="skel" style="height:12px;width:55%"></div><div class="skel" style="height:29px;width:38%;margin-top:15px"></div><div class="skel" style="height:10px;width:70%;margin-top:11px"></div></div>').join('')+'</div><div class="ai-skeleton-grid"><div class="card"><div class="skel" style="height:18px;width:38%"></div><div class="skel" style="height:205px;margin-top:18px"></div></div><div class="card"><div class="skel" style="height:18px;width:48%"></div><div class="skel" style="height:205px;margin-top:18px"></div></div></div></div>';
  A.ring = (s, big) => { const c = s >= 85 ? '#16a34a' : s >= 60 ? '#d97706' : '#dc2626'; return `<div class="ring ${big ? 'big' : ''}" style="--p:${s};--c:${c}"><span>${s}</span></div>`; };
  const LBL = { valid: 'Valid', due_soon: 'Due soon', expired: 'Expired', unknown: 'No date', pending: 'Needs review', needs_manual: 'Enter manually', confirmed: 'Confirmed' };
  A.badge = (s) => `<span class="badge ${e(s)}">${e(LBL[s] || s)}</span>`;
  A.when = (d) => (d === null || d === undefined ? '' : d < 0 ? Math.abs(d) + ' days ago' : d === 0 ? 'today' : 'in ' + d + ' days');
  A.btn = async (el, fn) => { el.disabled = true; const t = el.textContent; try { await fn(); } catch (x) { A.fail(x); } finally { el.disabled = false; el.textContent = t; } };

  const NAV = [
    ['dashboard', 'Insights', 'M3 3h7v7H3zM14 3h7v4h-7zM14 10h7v11h-7zM3 14h7v7H3z'],
    ['vehicles', 'Vehicles', 'M5 17l2-6h10l2 6M7 17v2M17 17v2M4 17h16'],
    ['add', 'Add vehicle', 'M12 5v14M5 12h14'],
    ['documents', 'Documents', 'M7 3h7l4 4v14H7zM14 3v5h5M10 13h5M10 17h5'],
    ['fleetops', 'Fleet command', 'M3 3h18v18H3zM3 9h18M9 21V9'],
    ['shipments', 'Shipment tracking', 'M3 4h11v13H3zM14 9h4l3 4v4h-7zM7 20a2 2 0 100-4 2 2 0 000 4zM18 20a2 2 0 100-4 2 2 0 000 4z'],
    ['fleet', 'Dealer & fleet', 'M3 12h18M5 12l2-6h10l2 6M6 12v5M18 12v5M4 17h16'],
    ['workspace', 'Organisations', 'M3 7h18v14H3zM7 7V4h10v3'],
    ['provider', 'Data providers', 'M4 8h16M6 8V5h12v3M6 8v11h12V8M9 12h6'],
    ['advisor', 'AI advisor', 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z'],
    ['reports', 'Reports & PDFs', 'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5'],
    ['reminders', 'Reminders', 'M18 9a6 6 0 00-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4'],
    ['admin', 'Admin & audit', 'M12 3l8 4v5c0 5-4 8-8 9-4-1-8-4-8-9V7zM9 12l2 2 4-4'],
    ['settings', 'Settings', 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6']
  ];
  const icon = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

  function landing() {
    A.setMeta('Vehicle intelligence platform','AutoIntel brings vehicle records, compliance, documents, fleet operations and shipment tracking into one source-aware workspace.');
    $('#root').innerHTML = `<div class="public-landing">
<header class="landing-nav">
  <a class="landing-brand" href="/" aria-label="AutoIntel home"><span class="landing-mark">AI</span><span>AutoIntel<small>VEHICLE INTELLIGENCE</small></span></a>
  <button class="landing-menu" id="landing-nav-toggle" type="button" aria-label="Toggle navigation" aria-expanded="false">${icon('M4 6h16M4 12h16M4 18h16')}</button>
  <nav class="landing-links" aria-label="Main navigation"><a href="#capabilities">Platform</a><a href="#how-it-works">How it works</a><a href="#teams">For teams</a><a href="#trust">Security</a><a class="landing-mobile-auth" href="/login?next=/">Sign in</a><a class="landing-mobile-auth" href="/login?next=%2F%23%2Fdashboard">Open workspace</a></nav>
  <div class="landing-nav-actions"><a class="landing-signin" href="/login?next=/">Sign in</a><a class="landing-nav-cta" href="/login?next=%2F%23%2Fdashboard">Open workspace <span>↗</span></a></div>
</header>
<main class="landing-main">
  <section class="landing-hero" aria-labelledby="landing-title">
    <div class="landing-hero-shade"></div>
    <div class="landing-hero-top"><span class="landing-eyebrow"><i></i> VEHICLE INTELLIGENCE, REIMAGINED</span><span class="landing-hero-note">A clearer view of every vehicle.</span></div>
    <div class="landing-hero-content">
      <div class="landing-hero-copy"><h1 id="landing-title">Know every vehicle.<br><span>Move with confidence.</span></h1><p>Registration details, document evidence, compliance dates and AI guidance — together in one source-aware workspace.</p>
        <div class="landing-hero-actions"><a class="landing-primary" href="/login?next=%2F%23%2Fadd">Start a vehicle check <span>↗</span></a><a class="landing-secondary" href="#capabilities">Explore the platform <span>↓</span></a></div>
        <div class="landing-proof"><span><b>01</b> Records</span><span><b>02</b> Documents</span><span><b>03</b> Decisions</span></div>
      </div>
      <aside class="landing-insight" aria-label="AutoIntel workspace preview"><div class="landing-insight-head"><span class="landing-live-dot"></span> INTELLIGENCE SNAPSHOT <span class="landing-mini-label">PREVIEW</span></div><div class="landing-insight-car"></div><div class="landing-insight-body"><div><small>WORKFLOW</small><b>Vehicle readiness</b></div><span class="landing-outline-pill">Source-aware</span></div><div class="landing-insight-lines"><div><span>Vehicle identity</span><b>Structured record</b></div><div><span>Document review</span><b>Human-confirmed</b></div><div><span>Expiry rules</span><b>Deterministic</b></div></div><p>Illustrative product preview · no live vehicle data</p></aside>
    </div>
    <form id="landing-lookup" class="landing-lookup">
      <div class="landing-lookup-intro"><span class="landing-lookup-icon">${icon('M5 17l2-6h10l2 6M7 17v2M17 17v2M4 17h16')}</span><div><b>Start with a registration</b><small>Open a private vehicle profile</small></div></div>
      <label class="landing-reg-field"><span>REGISTRATION NUMBER</span><input id="landing-reg" name="reg_no" autocomplete="off" maxlength="15" placeholder="e.g. TS09AB1234" aria-label="Vehicle registration number" required></label>
      <button type="submit" class="landing-lookup-btn">Continue <span>↗</span></button>
      <p id="landing-error" class="landing-error" role="status" aria-live="polite"></p>
    </form>
    <div class="landing-hero-disclaimer">Live registration lookups require an authorised data provider. Demo responses are labelled as synthetic.</div>
  </section>

  <section class="landing-capabilities" id="capabilities">
    <div class="landing-section-heading"><div><span class="landing-eyebrow landing-eyebrow-dark">THE AUTOINTEL PLATFORM</span><h2>Every detail. <span>In perspective.</span></h2></div><p>Less manual chasing. More clarity on what is known, what is missing and what needs attention.</p></div>
    <div class="landing-category-grid">
      <a class="landing-category landing-category-one" href="/login?next=%2F%23%2Fvehicles"><div class="landing-category-image"></div><div class="landing-category-overlay"></div><div class="landing-category-copy"><span>01 / VEHICLE RECORDS</span><h3>Profiles that tell<br>the whole story.</h3><p>Registration, specifications, sources and completeness.</p><b class="landing-round-arrow">↗</b></div></a>
      <a class="landing-category landing-category-two" href="/login?next=%2F%23%2Fdocuments"><div class="landing-category-image"></div><div class="landing-category-overlay"></div><div class="landing-category-copy"><span>02 / DOCUMENT INTELLIGENCE</span><h3>Evidence, not<br>assumptions.</h3><p>Upload RC, insurance and PUC documents for OCR review.</p><b class="landing-round-arrow">↗</b></div></a>
      <a class="landing-category landing-category-three" href="/login?next=%2F%23%2Freminders"><div class="landing-category-image"></div><div class="landing-category-overlay"></div><div class="landing-category-copy"><span>03 / COMPLIANCE</span><h3>Stay ahead of<br>every expiry.</h3><p>Clear status rules, reminders and action queues.</p><b class="landing-round-arrow">↗</b></div></a>
      <a class="landing-category landing-category-four" href="/login?next=%2F%23%2Fadvisor"><div class="landing-category-image"></div><div class="landing-category-overlay"></div><div class="landing-category-copy"><span>04 / AI ADVISOR</span><h3>Better questions.<br>Grounded answers.</h3><p>Plain-language reports and pre-purchase checklists.</p><b class="landing-round-arrow">↗</b></div></a>
    </div>
  </section>

  <section class="landing-workflows" id="how-it-works">
    <div class="landing-section-heading"><div><span class="landing-eyebrow landing-eyebrow-dark">A PRACTICAL WORKFLOW</span><h2>From raw data to<br><span>the next right action.</span></h2></div><p>AutoIntel separates recorded facts, rule-based status and AI recommendations so teams can understand how each conclusion was reached.</p></div>
    <div class="landing-workflow-grid">
      <article class="landing-workflow"><span class="landing-workflow-number">01</span><div class="landing-workflow-icon">${icon('M4 5h16M4 10h10M4 15h16M4 20h7')}</div><h3>Bring data together</h3><p>Build a vehicle profile from user-entered details and authorised provider responses, with source and retrieval timestamps.</p><span class="landing-workflow-tag">PROFILE + PROVIDER GATEWAY</span></article>
      <article class="landing-workflow"><span class="landing-workflow-number">02</span><div class="landing-workflow-icon">${icon('M7 3h7l4 4v14H6V3zM14 3v5h5M9 13h6M9 17h4')}</div><h3>Validate the evidence</h3><p>Extract document fields, capture confidence and surface conflicts for a person to review before confirming values.</p><span class="landing-workflow-tag">OCR + VALIDATION RULES</span></article>
      <article class="landing-workflow"><span class="landing-workflow-number">03</span><div class="landing-workflow-icon">${icon('M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z')}</div><h3>Decide with context</h3><p>Explain vehicle reports, prioritise deadlines and create downloadable summaries without inventing missing facts.</p><span class="landing-workflow-tag">AI ADVISOR + REPORTS</span></article>
    </div>
  </section>

  <section class="landing-teams" id="teams">
    <div class="landing-teams-visual"><div class="landing-teams-image"></div><div class="landing-teams-stamp"><span>ONE WORKSPACE</span><b>Every vehicle<br>in focus.</b><i>AutoIntel / 01</i></div></div>
    <div class="landing-teams-copy"><span class="landing-eyebrow landing-eyebrow-dark">BUILT FOR REAL WORKFLOWS</span><h2>One platform.<br><span>Different perspectives.</span></h2><p>Use the same source-aware vehicle information for different day-to-day needs — with role-specific workflows and reports.</p>
      <div class="landing-audience-list"><div><span class="landing-audience-icon">${icon('M5 17l2-6h10l2 6M7 17v2M17 17v2')}</span><div><b>Vehicle owners</b><small>Track documents, due dates and missing details.</small></div><span class="landing-audience-arrow">↗</span></div><div><span class="landing-audience-icon">${icon('M3 21h18M5 21V7l7-4 7 4v14M9 10h1M14 10h1M9 14h1M14 14h1')}</span><div><b>Dealers & fleet teams</b><small>Review inventory readiness and pre-purchase checklists.</small></div><span class="landing-audience-arrow">↗</span></div><div><span class="landing-audience-icon">${icon('M12 3l8 4v5c0 5-4 8-8 9-4-1-8-4-8-9V7z')}</span><div><b>Service & insurance workflows</b><small>Organise follow-ups and reports around available evidence.</small></div><span class="landing-audience-arrow">↗</span></div></div>
      <a class="landing-text-link" href="/login?next=%2F%23%2Fworkspace">Explore team workspaces <span>↗</span></a>
    </div>
  </section>

  <section class="landing-trust" id="trust"><div class="landing-trust-head"><span class="landing-eyebrow">BUILT AROUND TRUST</span><h2>Useful intelligence.<br><span>Clear limits.</span></h2><p>Know which data is available, how status is calculated and what still needs verification.</p></div><div class="landing-trust-grid"><div><span>${icon('M12 3l8 4v5c0 5-4 8-8 9-4-1-8-4-8-9V7z')}</span><b>Private by design</b><small>Authenticated access for private vehicle records and documents.</small></div><div><span>${icon('M4 5h16M4 10h10M4 15h16M4 20h7')}</span><b>Source-aware records</b><small>Provider, timestamp and data-completeness context.</small></div><div><span>${icon('M9 12l2 2 4-4M12 3l8 4v5c0 5-4 8-8 9-4-1-8-4-8-9V7z')}</span><b>Rules before AI</b><small>Expiry status is computed from saved dates, not guessed by a model.</small></div><div><span>${icon('M7 3h7l4 4v14H6V3zM14 3v5h5')}</span><b>Human review</b><small>Uncertain OCR values and conflicts remain visible for correction.</small></div></div></section>

  <section class="landing-cta">
    <div class="landing-cta-image"></div><div class="landing-cta-shade"></div><div class="landing-cta-copy"><span class="landing-eyebrow">MAKE THE NEXT MOVE CLEARER</span><h2>Turn vehicle records<br>into <span>decisions you can explain.</span></h2><p>Start with one registration. Add documents, review important dates and build a clearer picture from the information available.</p><a class="landing-primary" href="/login?next=%2F%23%2Fadd">Start with a vehicle <span>↗</span></a></div><div class="landing-cta-badge"><b>15</b><span>capability areas</span><small>one connected workspace</small></div>
  </section>
</main>
<footer class="landing-footer"><div class="landing-footer-main"><a class="landing-brand" href="/"><span class="landing-mark">AI</span><span>AutoIntel<small>VEHICLE INTELLIGENCE</small></span></a><p>Clarity across vehicle records, documents and decisions.</p><div class="landing-footer-start"><span>READY TO START?</span><b>Bring your vehicle records into focus.</b><a href="/login?next=%2F%23%2Fadd">Create your workspace <strong>↗</strong></a><small>Sign-in is required before private vehicle data can be saved.</small></div></div><div class="landing-footer-links"><div><b>PLATFORM</b><a href="#capabilities">Vehicle profiles</a><a href="#capabilities">Document intelligence</a><a href="#how-it-works">Rules & reminders</a></div><div><b>WORKFLOWS</b><a href="#teams">Vehicle owners</a><a href="#teams">Dealers & fleets</a><a href="#teams">Service teams</a></div><div><b>YOUR WORKSPACE</b><a href="/login?next=%2F%23%2Fdashboard">Sign in</a><a href="/login?next=%2F%23%2Fadd">Start a vehicle check</a><a href="#trust">Security & data use</a></div></div><div class="landing-footer-bottom"><span>© ${new Date().getFullYear()} AutoIntel · Vehicle intelligence workspace</span><span>Authorised data only · Review before relying on extracted values</span></div></footer>
</div>`;
    const lazyBackgrounds = [
      ['.landing-category-one .landing-category-image', "url('/assets/sedan.webp')"],
      ['.landing-category-two .landing-category-image', "url('/assets/hatchback.webp')"],
      ['.landing-category-three .landing-category-image', "url('/assets/suv.webp')"],
      ['.landing-category-four .landing-category-image', "url('/assets/truck.webp')"],
      ['.landing-teams-image', "url('/assets/two-wheeler.webp')"],
      ['.landing-cta-image', "url('/assets/truck.webp')"]
    ];
    const applyBackground = (node, value) => {
      node.style.backgroundImage = value;
      node.style.backgroundPosition = 'center';
      node.style.backgroundSize = 'cover';
      node.style.backgroundRepeat = 'no-repeat';
    };
    if ('IntersectionObserver' in window) {
      const backgroundObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            applyBackground(entry.target, entry.target.dataset.lazyBg || 'none');
            observer.unobserve(entry.target);
          }
        });
      }, { rootMargin: '180px 0px' });
      lazyBackgrounds.forEach(([selector, value]) => {
        const node = document.querySelector(selector);
        if (node) { node.dataset.lazyBg = value; backgroundObserver.observe(node); }
      });
    } else {
      lazyBackgrounds.forEach(([selector, value]) => {
        const node = document.querySelector(selector);
        if (node) applyBackground(node, value);
      });
    }
    const lookup = $('#landing-lookup');
    if (lookup) lookup.onsubmit = (ev) => {
      ev.preventDefault();
      const field = $('#landing-reg');
      const reg = String(field.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const error = $('#landing-error');
      if (!/^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/.test(reg)) {
        error.textContent = 'Enter a valid registration format, for example TS09AB1234.';
        field.focus();
        return;
      }
      try { sessionStorage.setItem('autointel_pending_reg', reg); } catch (_) {}
      location.href = '/login?next=' + encodeURIComponent('/#/add');
    };
    // Footer account CTA is the single supported next action.
    const nav = document.querySelector('.landing-links');
    const navToggle = $('#landing-nav-toggle');
    const closeLandingNav = () => {
      if (!nav || !navToggle) return;
      nav.classList.remove('landing-links-open');
      navToggle.setAttribute('aria-expanded','false');
      navToggle.setAttribute('aria-label','Open navigation');
    };
    if (nav) nav.querySelectorAll('a').forEach(a => a.addEventListener('click', closeLandingNav));
    if (navToggle && nav) navToggle.onclick = () => {
      const open = !nav.classList.contains('landing-links-open');
      nav.classList.toggle('landing-links-open', open);
      navToggle.setAttribute('aria-expanded', String(open));
      navToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    };
  }

  function shell() {
    const groups = [
      ['INSIGHTS', NAV.slice(0, 1)],
      ['FLEET OPERATIONS', NAV.slice(1, 7)],
      ['WORKSPACE', NAV.slice(7, 9)],
      ['INTELLIGENCE', NAV.slice(9, 11)],
      ['ADMINISTRATION', NAV.slice(11)]
    ];
    const userEmail = A.me.user.email || '';
    $('#root').innerHTML = `<div class="shell"><button class="btn s menu-btn" id="app-menu-toggle" type="button" aria-label="Open navigation" aria-controls="app-sidebar" aria-expanded="false">☰</button><button class="nav-backdrop" id="nav-backdrop" type="button" aria-label="Close navigation"></button>
<aside class="side" id="app-sidebar"><a class="logo" href="#/dashboard" aria-label="AutoIntel home"><i>${icon('M5 17l2-6h10l2 6M7 17v2M17 17v2').replace('currentColor', '#17211d')}</i><span>AutoIntel<small>Vehicle intelligence</small></span></a>
<nav class="nav" aria-label="Workspace navigation">${groups.map((g) => '<div class="nav-label">'+g[0]+'</div>'+g[1].map((n) => `<a href="#/${n[0]}" data-n="${n[0]}">${icon(n[2])}${n[1]}</a>`).join('')).join('')}</nav>
<div class="foot"><b><a href="mailto:${e(userEmail)}" aria-label="Email ${e(userEmail)}">${e(userEmail)}</a></b><span class="badge unknown" id="rolebadge">${e(A.me.profile.role)}</span><br><br><button type="button" class="sign-out-link" id="sign-out">Sign out</button></div></aside><main></main></div>`;
    const side = $('#app-sidebar'), menu = $('#app-menu-toggle'), backdrop = $('#nav-backdrop');
    const toggle = open => { side.classList.toggle('open', open); backdrop.classList.toggle('visible', open); menu.setAttribute('aria-expanded', String(open)); menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation'); };
    menu.onclick = () => toggle(!side.classList.contains('open'));
    backdrop.onclick = () => toggle(false);
    side.querySelectorAll('.nav a').forEach(a => a.addEventListener('click', () => toggle(false)));
    document.addEventListener('keydown', ev => { if(ev.key==='Escape') toggle(false); });
    $('#sign-out').onclick = ev => { ev.preventDefault(); A.out(); };
  }
  A.out = async () => { try { await window.hatchable.auth.signOut(); } catch (x) {} location.href = '/'; };

  const pageBundles = {
    vehicle: '/details.js',
    advisor: '/details.js',
    report: '/details.js',
    dashboard: '/fleet-ui.js',
    fleetops: '/fleet-ui.js',
    shipments: '/fleet-ui.js',
    vehicles: '/views.js',
    add: '/views.js',
    documents: '/views.js',
    fleet: '/views.js',
    workspace: '/views.js',
    provider: '/views.js',
    reports: '/views.js',
    reminders: '/views.js',
    admin: '/views.js',
    settings: '/views.js'
  };
  const loadedBundles = new Map();
  function loadBundle(src) {
    if (!src || loadedBundles.has(src)) return loadedBundles.get(src) || Promise.resolve();
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src; script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Could not load page module: ' + src));
      document.body.appendChild(script);
    });
    loadedBundles.set(src, promise);
    promise.catch(() => loadedBundles.delete(src));
    return promise;
  }
  const pageMeta = {
    dashboard:['Insights','Fleet health, costs, vehicle mix and compliance trends.'],
    vehicles:['Vehicles','Browse vehicle records, compliance scores and saved evidence.'],
    vehicle:['Vehicle profile','Review vehicle compliance, documents, inspections and condition history.'],
    report:['Vehicle report','Review a source-labelled vehicle intelligence report.'],
    add:['Add vehicle','Create or import a vehicle profile.'],
    documents:['Document vault','Upload and review vehicle documents.'],
    fleetops:['Fleet command','Fleet maintenance, vehicle assignments, capacity and dispatch operations.'],
    shipments:['Shipment tracking','Track shipments, assigned drivers, cargo, routes and delivery events.'],
    fleet:['Fleet operations','Manage drivers, work orders, expenses, inspections and fleet tasks.'],
    workspace:['Organisations','Manage organisation workspaces and permissions.'],
    provider:['Data providers','Review authorised provider configuration and health.'],
    advisor:['AI advisor','Ask questions grounded in stored fleet records.'],
    reports:['Reports','Generate and review vehicle reports.'],
    reminders:['Reminders','Review compliance and operational reminders.'],
    admin:['Admin and audit','Review system activity and administration.'],
    settings:['Settings','Manage your AutoIntel account settings.']
  };
  async function route() {
    if (!A.me || !A.me.user) return;
    const parts = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/');
    const name = parts[0];
    const meta = pageMeta[name];
    document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.n === (name === 'vehicle' ? 'vehicles' : name)));
    const side = $('.side'); if(side) side.classList.remove('open');
    const backdrop = $('#nav-backdrop'); if(backdrop) backdrop.classList.remove('visible');
    const menu = $('#app-menu-toggle'); if(menu) menu.setAttribute('aria-expanded','false');
    if (!meta) {
      A.setMeta('Page not found','The AutoIntel page you requested could not be found.');
      A.main('<section class="ai-not-found"><div class="ai-404-code">404</div><h1>Page not found</h1><p>This workspace route does not exist or may have moved.</p><a class="btn p" href="#/dashboard">Back to Insights</a><a class="btn" href="#/vehicles">Browse vehicles</a></section>');
      return;
    }
    A.setMeta(meta[0],meta[1]);
    A.main(A.skel());
    try {
      await loadBundle(pageBundles[name]);
      const view = A.views[name];
      if (typeof view !== 'function') throw new Error('This page is not available in the current build.');
      await view(parts[1]);
      A.trackPerf(name);
    } catch (x) {
      A.main(`<div class="empty ai-error-state"><h2>Unable to load this page</h2><p>${e(x.message)}</p><button class="btn" id="route-retry">Retry</button><a class="btn" href="#/dashboard">Back to Insights</a></div>`);
      const retry=$('#route-retry'); if(retry)retry.onclick=()=>route();
    }
  }
  A.go = (h) => { if (location.hash === h) route(); else location.hash = h; };

  A.views.dashboard = async () => {
    const d = await A.api('/dashboard');
    const c = d.counts;
    A.main(`<div class="topline"><div class="crumb">AUTOINTEL / OVERVIEW</div><span class="badge unknown">Live workspace</span></div>
<div class="dark-panel" style="margin-bottom:17px"><div class="eyebrow">VEHICLE INTELLIGENCE · COMMAND CENTRE</div><h1 style="font-size:clamp(28px,3.2vw,40px);max-width:700px;line-height:1.12">Know what needs attention before it becomes a problem.</h1><p>One workspace for vehicle records, document compliance, provider data and AI-assisted next steps.</p><div class="row" style="margin-top:18px;position:relative;z-index:1"><a class="btn accent" href="#/add">+ Register a vehicle</a><a class="btn" href="#/documents">Review documents</a><a class="btn" href="#/reports">View reports</a></div><div class="spark">AI</div></div>
<div class="grid g4"><div class="card stat"><span class="overline">Vehicles tracked</span><b>${c.total}</b><span>Records in your workspace</span></div><div class="card stat"><span class="overline">Healthy records</span><b style="color:var(--ok)">${c.healthy}</b><span>No current expiry flags</span></div><div class="card stat"><span class="overline">Due soon</span><b style="color:var(--warn)">${c.due_soon}</b><span>Documents need attention</span></div><div class="card stat"><span class="overline">Expired items</span><b style="color:var(--bad)">${c.expired}</b><span>Review and take action</span></div></div>
<div class="grid g2" style="margin-top:17px"><div class="card"><div class="section-head"><div><h2>Upcoming & overdue</h2><small>Next 60 days · sorted by urgency</small></div><a class="btn s" href="#/reminders">All reminders</a></div>${d.upcoming.length ? '<div class="list">' + d.upcoming.map((u) => `<div><div><b>${e(u.item)}</b> · <span class="plate">${e(u.reg_no)}</span><br><small class="mute">${e(u.label)} · ${A.when(u.days)}</small></div><div>${A.badge(u.status)} <a class="btn s" href="#/vehicle/${u.vehicle_id}">Open</a></div></div>`).join('') + '</div>' : '<div class="empty">' + (c.total ? 'Nothing due in the next 60 days.' : 'Register your first vehicle to start tracking expiry dates.') + '</div>'}</div>
<div class="card"><div class="section-head"><div><h2>Fleet health</h2><small>Rule-based status, not an AI guess</small></div><a class="btn s" href="#/vehicles">Vehicle records</a></div><div class="row">${d.avg_score === null ? '<span class="mute">No data yet</span>' : A.ring(d.avg_score, true) + '<div><b style="font-size:20px">Average score ' + d.avg_score + ' / 100</b><br><span class="mute">Calculated from available insurance, PUC, RC, fitness and road-tax dates.</span></div>'}</div>
${d.docs_to_review ? `<p style="margin-top:16px"><span class="badge pending">${d.docs_to_review} document(s) awaiting review</span></p>` : '<p class="mute" style="font-size:12px;margin-top:16px">Document review status will appear here when files are uploaded.</p>'}
<div class="chips"><a class="chip" href="#/advisor">Ask AI advisor</a><a class="chip" href="#/provider">Provider health</a><a class="chip" href="#/workspace">Organisation workspace</a><a class="chip" href="#/admin">Admin & audit</a></div></div></div>`);
  };

  A.views.vehicles = async () => {
    let list=[],cursor=null,hasMore=false,loading=false,statusFilter='all',query='';
    const photo=v=>{
      const kind=String((v.vehicle_type||'')+' '+(v.make||'')+' '+(v.model||'')).toLowerCase();
      const src=/two.?wheeler|motorcycle|scooter|bike|royal enfield|classic 350|hunter 350|bullet|splendor|activa|jupiter|ntorq|access 125/.test(kind)?'/assets/two-wheeler.webp':/truck|lorry|container|bus|ashok leyland|bharatbenz|eicher pro|tata prima/.test(kind)?'/assets/truck.webp':/suv|sport utility|nexon|creta|seltos|xuv|punch|harrier|safari|venue|brezza|scorpio|fortuner|ertiga|innova/.test(kind)?'/assets/suv.webp':/hatch|swift|altroz|i20|baleno|tiago|polo|wagon.?r|kwid|ignis|celerio/.test(kind)?'/assets/hatchback.webp':'/assets/sedan.webp';
      return '<img class="vehicle-list-photo" src="'+src+'" alt="Illustrative vehicle photo; model identity is not verified" loading="lazy" decoding="async" width="640" height="415">';
    };
    const status=v=>v.health.items.some(i=>i.status==='expired')?'expired':v.health.items.some(i=>i.status==='due_soon')?'due_soon':'valid';
    const draw=()=>{
      const filtered=list.filter(v=>(v.reg_no+' '+(v.make||'')+' '+(v.model||'')+' '+(v.variant||'')).toLowerCase().includes(query)&&(statusFilter==='all'||status(v)===statusFilter));
      $('#vl').innerHTML=filtered.length?filtered.map(v=>'<a class="card vehicle-list-card" href="#/vehicle/'+e(v.id)+'">'+photo(v)+'<div class="vehicle-list-copy"><div><span class="plate">'+e(v.reg_no)+'</span>'+A.badge(status(v))+'</div><h3>'+e([v.make,v.model].filter(Boolean).join(' ')||'Vehicle profile')+'</h3><small>'+e(v.fuel||'Fuel not recorded')+' · '+e(v.mfg_year||'Year unknown')+' · '+e(v.odometer==null?'Odometer not recorded':Number(v.odometer).toLocaleString()+' km')+'</small><div class="vehicle-list-foot"><span>Health score</span><b>'+(v.health&&v.health.score!=null?v.health.score+'/100':'Not available')+'</b></div></div></a>').join(''):'<div class="empty" style="grid-column:1/-1">No vehicles match these filters.</div>';
      $('#shown').textContent=filtered.length+' shown on this page · '+list.length+' loaded';
      $('#load-more').hidden=!hasMore;
      $('#load-more').disabled=loading;
      $('#load-more').textContent=loading?'Loading…':hasMore?'Load more vehicles':'All available records loaded';
    };
    const fetchPage=async(reset)=>{
      if(loading)return;loading=true;
      if(reset){list=[];cursor=null;hasMore=false;}
      draw();
      try{
        const path='/vehicles/list?page=1&limit=50'+(cursor?'&cursor_time='+encodeURIComponent(cursor.created_at)+'&cursor_id='+encodeURIComponent(cursor.id):'');
        const result=await A.api(path,{cache:false});
        list=reset?result.vehicles:list.concat(result.vehicles||[]);
        hasMore=!!result.has_more;cursor=result.next_cursor||null;
      }catch(x){if(!list.length)throw x;A.fail(x);}
      finally{loading=false;draw();}
    };
    A.main('<div class="topline"><div class="crumb">AUTOINTEL / VEHICLE RECORDS</div><span class="badge unknown">Private workspace</span></div><div class="head"><div><h1>Vehicle records</h1><p>Search, review and prioritise your saved vehicle profiles.</p></div><a class="btn p" href="#/add">+ Add vehicle</a></div><div class="row" style="margin-bottom:12px"><input id="q" placeholder="Search registration, make or model" aria-label="Search vehicles" autocomplete="off" style="max-width:390px"><span class="mute" id="shown">Loading first 50 records…</span></div><div class="chips" style="margin-top:0"><button class="chip active" data-filter="all">All vehicles</button><button class="chip" data-filter="expired">Expired</button><button class="chip" data-filter="due_soon">Due soon</button><button class="chip" data-filter="valid">No expiry flags</button></div><div class="grid g3" id="vl">'+Array(6).fill('<div class="card"><div class="skel" style="height:125px"></div><div class="skel" style="height:15px;width:55%;margin-top:14px"></div><div class="skel" style="height:11px;width:80%;margin-top:9px"></div></div>').join('')+'</div><div class="vehicle-pager"><button class="btn" id="load-more" hidden>Load more vehicles</button></div>');
    $('#q').oninput=A.debounce(ev=>{query=String(ev.target.value||'').toLowerCase().trim();draw();},220);
    document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{statusFilter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));draw();});
    $('#load-more').onclick=()=>A.btn($('#load-more'),()=>fetchPage(false));
    await fetchPage(true);
    if(!list.length)$('#vl').innerHTML='<div class="card empty" style="grid-column:1/-1"><h2>No vehicles yet</h2><p>Add one by registration number to start your intelligence workspace.</p><a class="btn p" href="#/add">Add vehicle</a></div>';
  };

  const F = [['reg_no', 'Registration no.', 'text'], ['make', 'Make', 'text'], ['model', 'Model', 'text'], ['variant', 'Variant', 'text'], ['fuel', 'Fuel', 'text'], ['color', 'Colour', 'text'], ['mfg_year', 'Year', 'number'], ['odometer', 'Odometer (km)', 'number'], ['owner_name', 'Owner name', 'text'], ['insurance_provider', 'Insurer', 'text'], ['insurance_expiry', 'Insurance expiry', 'date'], ['puc_expiry', 'PUC expiry', 'date'], ['rc_expiry', 'RC validity', 'date'], ['fitness_expiry', 'Fitness expiry', 'date'], ['road_tax_expiry', 'Road tax expiry', 'date']];
  A.views.add = async () => {
    A.main(`<div class="head"><div><h1>Add vehicle</h1><p>Fetch details from the provider gateway (synthetic demo data) or enter them manually.</p></div></div>
<div class="card"><div class="row"><input id="reg" placeholder="e.g. TS09AB1234" style="text-transform:uppercase;max-width:280px"><button class="btn p" id="fetch">Fetch details</button></div>
<form id="vf" style="margin-top:18px"><div class="f">${F.map((f) => `<div><label>${f[1]}</label><input name="${f[0]}" type="${f[2]}"></div>`).join('')}</div><input type="hidden" name="source" value="manual"><input type="hidden" name="provider" value=""><input type="hidden" name="retrieved_at" value=""><p style="margin-top:18px"><button class="btn p" id="save" type="submit">Save vehicle</button></p></form></div>
<div class="card" style="margin-top:16px"><h2>Bulk add (dealers & fleets)</h2><p class="mute" style="margin-top:-6px">One registration number per line or comma-separated, up to 50.</p><textarea id="bulk" rows="4" placeholder="TS09AB1234&#10;AP39CD5678"></textarea><p><button class="btn" id="bb">Add all</button></p></div>`);
    const form = $('#vf');
    try {
      const pending = sessionStorage.getItem('autointel_pending_reg');
      if (pending) {
        $('#reg').value = pending;
        form.elements.reg_no.value = pending;
        sessionStorage.removeItem('autointel_pending_reg');
      }
    } catch (_) {}
    $('#fetch').onclick = (ev) => A.btn(ev.target, async () => {
      ev.target.textContent = 'Fetching…';
      const d = await A.api('/vehicles/lookup', { method: 'POST', body: { reg: $('#reg').value } });
      F.forEach((f) => { if (d[f[0]] != null) form.elements[f[0]].value = d[f[0]]; });
      form.elements.source.value = 'synthetic';
      form.elements.provider.value = d.provider || 'mock-provider';
      form.elements.retrieved_at.value = d.retrieved_at || '';
      A.toast('Demo details loaded. Review the source label and fields before saving.');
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
    const pathname = location.pathname || '/';
    if (pathname !== '/' && pathname !== '/index.html') {
      $('#boot').classList.add('off');
      A.setMeta('Page not found','The AutoIntel page you requested could not be found. Return to the homepage or open your workspace.');
      const robots = document.querySelector('meta[name="robots"]');
      if (robots) robots.content = 'noindex,follow';
      $('#root').innerHTML = '<main class="ai-not-found public-path-404"><div class="ai-404-code">404</div><h1>This page does not exist</h1><p>The address may be incorrect, or the page may have moved.</p><div class="row"><a class="btn p" href="/">Go to AutoIntel home</a><a class="btn" href="/login?next=%2F%23%2Fdashboard">Open workspace</a></div></main>';
      return;
    }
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