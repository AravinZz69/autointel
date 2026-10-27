(function () {
  const A = window.A, e = A.esc, $ = A.$;

  const CHIPS = {
    consumer: ['What should I take care of for this vehicle in the next 30 days?', 'Explain my vehicle status in simple language.'],
    dealer: ['Generate a pre-purchase checklist based only on the verified information.', 'List the items that need manual verification.'],
    insurance: ['Which vehicles need attention soon?', 'Which policies expire first?'],
    service: ['Create a follow-up list based on renewal dates.', 'Which vehicles are most overdue?'],
  };

  function ansHtml(j) {
    const acts = (j.actions || []).map((a) => `<li><b>${e(a.title)}</b>${a.due ? ' · ' + e(a.due) : ''} <span class="badge ${a.priority === 'high' ? 'expired' : a.priority === 'medium' ? 'due_soon' : 'valid'}">${e(a.priority || '')}</span></li>`).join('');
    const ver = (j.needs_verification || []).map((x) => `<li>${e(x)}</li>`).join('');
    return `<div class="ans"><p style="margin:0;white-space:pre-wrap">${e(j.answer)}</p>${acts ? '<h3 style="margin-top:12px">Suggested actions</h3><ul>' + acts + '</ul>' : ''}${ver ? '<h3 style="margin-top:12px">Needs manual verification</h3><ul>' + ver + '</ul>' : ''}<p class="mute" style="font-size:12px;margin:12px 0 0">Confidence: ${e(j.confidence || 'n/a')}. AI interprets verified data and is not the source of truth.</p></div>`;
  }

  function advisorBox(vid) {
    const role = A.me.profile.role;
    return `<div class="chips">${(CHIPS[role] || CHIPS.consumer).map((c) => `<span class="chip" data-q="${e(c)}">${e(c)}</span>`).join('')}</div><div class="row"><input id="aq" placeholder="Ask about ${vid ? 'this vehicle' : 'your vehicles'}…"><button class="btn p" id="ab">Ask</button></div><div id="ao"></div>`;
  }
  function wireAdvisor(vid) {
    const run = (q) => {
      if (!q) return;
      $('#aq').value = q;
      A.btn($('#ab'), async () => {
        $('#ab').textContent = 'Thinking…';
        $('#ao').innerHTML = '<div class="skel" style="height:90px;margin-top:12px"></div>';
        try { $('#ao').innerHTML = ansHtml(await A.api('/advisor', { method: 'POST', body: { vehicle_id: vid || null, question: q } })); }
        catch (x) { $('#ao').innerHTML = ''; throw x; }
      });
    };
    $('#ab').onclick = () => run($('#aq').value.trim());
    $('#aq').onkeydown = (ev) => { if (ev.key === 'Enter') run($('#aq').value.trim()); };
    document.querySelectorAll('.chip[data-q]').forEach((c) => (c.onclick = () => run(c.dataset.q)));
  }

  A.views.advisor = async () => {
    A.main(`<div class="head"><div><h1>AI Vehicle Advisor</h1><p>Answers use only the vehicle data in your garage. Anything missing is flagged for verification.</p></div></div><div class="card">${advisorBox(null)}</div>`);
    wireAdvisor(null);
  };

  const REVIEW = { rc: [['rc_expiry', 'RC validity', 'date'], ['owner_name', 'Owner name', 'text']], insurance: [['insurance_provider', 'Insurer', 'text'], ['insurance_expiry', 'Insurance expiry', 'date']], puc: [['puc_expiry', 'PUC expiry', 'date']], fitness: [['fitness_expiry', 'Fitness expiry', 'date']], other: [] };
  const DT = { rc: 'RC', insurance: 'Insurance', puc: 'PUC', fitness: 'Fitness', other: 'Other' };

  A.views.vehicle = async (id) => {
    const v = await A.api('/vehicles/' + id);
    const h = v.health;
    const docRow = (d) => {
      const fields = REVIEW[d.doc_type] || [];
      const ex = d.extracted || {};
      const review = d.status !== 'confirmed' && fields.length ? `<form class="f" data-doc="${d.id}" style="margin:10px 0 4px">${fields.map((f) => `<div><label>${f[1]}</label><input name="${f[0]}" type="${f[2]}" value="${e(ex[f[0]] || '')}"></div>`).join('')}<div style="align-self:end"><button class="btn p s" type="submit">Confirm & apply</button></div></form>` : '';
      return `<div style="display:block"><div class="row" style="justify-content:space-between"><div><b>${e(DT[d.doc_type] || d.doc_type)}</b> · <a href="/api/documents/file?id=${d.id}" target="_blank">${e(d.filename)}</a> ${A.badge(d.status)}${d.confidence != null ? ` <small class="mute">confidence ${Math.round(d.confidence * 100)}%</small>` : ''}</div><button class="btn s d" data-deldoc="${d.id}">Delete</button></div>${review}</div>`;
    };
    A.main(`<p><a href="#/vehicles">← All vehicles</a></p>
<div class="head"><div class="row">${A.ring(h.score, true)}<div><span class="plate">${e(v.reg_no)}</span><h1 style="margin-top:6px">${e(v.make)} ${e(v.model)} <small class="mute" style="font-size:16px">${e(v.variant || '')}</small></h1><p>${A.badge(h.grade)} ${e(v.fuel || '')} · ${e(v.mfg_year || '')} · ${v.odometer ? v.odometer.toLocaleString() + ' km' : ''} · Source: ${e(v.source)} ${v.verified ? '<span class="badge valid">Verified by document</span>' : '<span class="badge unknown">Unverified</span>'}</p></div></div><button class="btn d" id="del">Delete</button></div>
<div class="grid g2"><div class="card"><h2>Compliance checks</h2><table><thead><tr><th>Item</th><th>Date</th><th>Status</th></tr></thead><tbody>${h.items.map((i) => `<tr><td>${e(i.label)}</td><td><input type="date" value="${e(i.date || '')}" data-k="${i.key}"></td><td>${A.badge(i.status)}<br><small class="mute">${A.when(i.days)}</small></td></tr>`).join('')}</tbody></table>${h.flags.length ? '<h3 style="margin-top:16px">Flags</h3><ul style="margin:0;padding-left:18px">' + h.flags.map((f) => `<li>${e(f)}</li>`).join('') + '</ul>' : ''}</div>
<div class="card"><h2>Ask AI about this vehicle</h2>${advisorBox(id)}</div></div>
<div class="grid g2" style="margin-top:16px"><div class="card"><h2>Documents</h2><form id="up" class="row"><select name="doc_type" style="max-width:150px"><option value="rc">RC</option><option value="insurance">Insurance</option><option value="puc">PUC</option><option value="fitness">Fitness</option><option value="other">Other</option></select><input type="file" name="file" accept="image/png,image/jpeg,image/webp,application/pdf" required><button class="btn p" type="submit">Upload & extract</button></form><p class="mute" style="font-size:13px">Images are read by AI. Review and confirm values before they update the vehicle.</p><div class="list">${v.documents.length ? v.documents.map(docRow).join('') : '<div class="empty">No documents yet.</div>'}</div></div>
<div class="card"><h2>Reports</h2><div class="row"><select id="aud" style="max-width:180px"><option value="owner">For owner</option><option value="dealer">For dealer</option><option value="insurance">For insurance</option><option value="service">For service centre</option></select><button class="btn p" id="gen">Generate report</button></div><div class="list" style="margin-top:10px">${v.reports.length ? v.reports.map((r) => `<div><span>${e(r.audience)} report · <small class="mute">${new Date(r.created_at).toLocaleString()}</small></span><a class="btn s" href="#/report/${r.id}">Open</a></div>`).join('') : '<div class="empty">No reports generated yet.</div>'}</div></div></div>`);
    wireAdvisor(id);
    document.querySelectorAll('input[data-k]').forEach((inp) => (inp.onchange = async () => {
      try { await A.api('/vehicles/' + id, { method: 'PATCH', body: { [inp.dataset.k]: inp.value } }); A.toast('Saved'); A.route(); } catch (x) { A.fail(x); }
    }));
    $('#del').onclick = async () => { if (!confirm('Delete this vehicle and its documents?')) return; try { await A.api('/vehicles/' + id, { method: 'DELETE' }); A.go('#/vehicles'); } catch (x) { A.fail(x); } };
    $('#gen').onclick = (ev) => A.btn(ev.target, async () => {
      ev.target.textContent = 'Generating…';
      const r = await A.api('/report', { method: 'POST', body: { vehicle_id: id, audience: $('#aud').value } });
      A.go('#/report/' + r.id);
    });
    $('#up').onsubmit = (ev) => {
      ev.preventDefault();
      const btn = ev.target.querySelector('button');
      A.btn(btn, async () => {
        btn.textContent = 'Reading document…';
        const fd = new FormData(ev.target); fd.append('vehicle_id', id);
        const r = await A.api('/documents/upload', { method: 'POST', form: fd });
        A.toast(r.note || 'Uploaded. Review the extracted fields.', !!r.note && r.status === 'needs_manual');
        A.route();
      });
    };
    document.querySelectorAll('form[data-doc]').forEach((f) => (f.onsubmit = (ev) => {
      ev.preventDefault();
      A.btn(f.querySelector('button'), async () => {
        const fields = Object.fromEntries(new FormData(f));
        await A.api('/documents/confirm', { method: 'POST', body: { id: f.dataset.doc, fields } });
        A.toast('Applied to vehicle');
        A.route();
      });
    }));
    document.querySelectorAll('[data-deldoc]').forEach((b) => (b.onclick = async () => {
      if (!confirm('Delete this document?')) return;
      try { await A.api('/documents/file?id=' + b.dataset.deldoc, { method: 'DELETE' }); A.route(); } catch (x) { A.fail(x); }
    }));
  };

  A.views.report = async (id) => {
    const r = await A.api('/report?id=' + id);
    const c = r.content, n = c.narrative || {}, v = c.vehicle, h = c.health;
    const li = (a) => (a || []).map((x) => `<li>${e(x)}</li>`).join('');
    A.main(`<div class="no-print row" style="margin-bottom:14px"><a href="#/vehicle/${r.vehicle_id}">← Back</a><button class="btn p s" onclick="window.print()">Print / Save as PDF</button></div>
<div class="report"><div class="row" style="justify-content:space-between"><div><small class="mute">AutoIntel vehicle report · ${e(r.audience)}</small><h1>${e(v.make)} ${e(v.model)} ${e(v.variant || '')}</h1><span class="plate">${e(v.reg_no)}</span></div>${A.ring(h.score, true)}</div>
<p>${A.badge(h.grade)} ${e(v.fuel || '')} · ${e(v.year || '')} · Data source: ${e(v.data_source)} (${v.verified ? 'verified' : 'unverified'})</p>
<h2 style="margin-top:20px">Summary</h2><p>${e(n.summary)}</p>
<h2>In simple words</h2><p>${e(n.plain_language)}</p>
<h2>Compliance status</h2><table><thead><tr><th>Item</th><th>Expiry</th><th>Status</th></tr></thead><tbody>${h.items.map((i) => `<tr><td>${e(i.label)}</td><td>${e(i.date || '—')}</td><td>${A.badge(i.status)} <small class="mute">${A.when(i.days)}</small></td></tr>`).join('')}</tbody></table>
<h2 style="margin-top:20px">Checklist</h2><ul>${li(n.checklist)}</ul>
${(n.needs_verification || []).length ? '<h2>Needs manual verification</h2><ul>' + li(n.needs_verification) + '</ul>' : ''}
<p class="note">${e(c.disclaimer)} Generated ${new Date(c.generated_at).toLocaleString()}.</p></div>`);
  };

  A.views.settings = async () => {
    const p = A.me.profile;
    const R = [['consumer', 'Vehicle owner'], ['dealer', 'Used-car dealer'], ['insurance', 'Insurance agent'], ['service', 'Service centre']];
    A.main(`<div class="head"><div><h1>Profile & role</h1><p>Your role tunes AI answers and report tone.</p></div></div><div class="card" style="max-width:520px"><label>Email</label><input value="${e(A.me.user.email)}" disabled><br><br><label>I am a</label><select id="role">${R.map((r) => `<option value="${r[0]}" ${p.role === r[0] ? 'selected' : ''}>${r[1]}</option>`).join('')}</select><br><br><label>Organisation (optional)</label><input id="org" value="${e(p.org_name || '')}" maxlength="80"><p><button class="btn p" id="sv">Save</button></p></div>`);
    $('#sv').onclick = (ev) => A.btn(ev.target, async () => {
      const r = await A.api('/me', { method: 'POST', body: { role: $('#role').value, org_name: $('#org').value } });
      A.me.profile = r.profile; $('#rolebadge').textContent = r.profile.role; A.toast('Profile saved');
    });
  };
})();