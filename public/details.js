(function () {
 const A=window.A,e=A.esc,$=A.$;
 const TYPES={rc:'RC',insurance:'Insurance',puc:'PUC',fitness:'Fitness',other:'Other'};
 const FIELDS={rc:[['rc_expiry','RC validity','date'],['owner_name','Owner name','text']],insurance:[['insurance_provider','Insurer','text'],['insurance_expiry','Insurance expiry','date']],puc:[['puc_expiry','PUC expiry','date']],fitness:[['fitness_expiry','Fitness expiry','date']],other:[]};
 const esc=(v)=>e(v==null?'':v);
 const actionsHtml=(j)=>{
  const acts=(j.actions||[]).map(a=>'<li><b>'+e(a.title)+'</b>'+(a.due?' · '+e(a.due):'')+' <span class="badge '+(a.priority==='high'?'expired':a.priority==='medium'?'due_soon':'valid')+'">'+e(a.priority||'')+'</span></li>').join('');
  const ver=(j.needs_verification||[]).map(x=>'<li>'+e(x)+'</li>').join('');
  return '<div class="ans"><p style="margin:0;white-space:pre-wrap;color:var(--ink)">'+e(j.answer||'No answer returned.')+'</p>'+(acts?'<h3 style="margin-top:14px">Suggested next steps</h3><ul>'+acts+'</ul>':'')+(ver?'<h3 style="margin-top:14px">Needs verification</h3><ul>'+ver+'</ul>':'')+'<p class="mute" style="font-size:11px;margin:12px 0 0">Confidence: '+e(j.confidence||'not provided')+'. AI explains saved information; deterministic rules remain the source of status calculations.</p></div>';
 };
 function advisorBox(vid){
  const role=A.me.profile.role;
  const chips={
   consumer:['What should I take care of in the next 30 days?','Explain the vehicle status in simple language.'],
   dealer:['Generate a pre-purchase inspection checklist.','Which fields need manual verification?'],
   insurance:['Which policy or PUC deadlines need attention?','Create a renewal follow-up list.'],
   service:['What actions should a service centre follow up on?','Which expiry dates need attention first?']
  }[role]||['Explain my vehicle status.','List missing information that needs verification.'];
  return '<div class="chips">'+chips.map(q=>'<button class="chip" type="button" data-q="'+e(q)+'">'+e(q)+'</button>').join('')+'</div><div class="row"><input id="aq" placeholder="Ask about '+(vid?'this vehicle':'your vehicle records')+'…"><button class="btn accent" id="ab">Ask AI</button></div><div id="ao"></div>';
 }
 function wireAdvisor(vid){
  const run=q=>{
   if(!q)return;$('#aq').value=q;
   A.btn($('#ab'),async()=>{
    $('#ao').innerHTML='<div class="skel" style="height:105px;margin-top:12px"></div>';
    try{$('#ao').innerHTML=actionsHtml(await A.api('/advisor',{method:'POST',body:{vehicle_id:vid||null,question:q}}));}
    catch(x){$('#ao').innerHTML='';throw x;}
   });
  };
  $('#ab').onclick=()=>run($('#aq').value.trim());
  $('#aq').onkeydown=ev=>{if(ev.key==='Enter')run($('#aq').value.trim())};
  document.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>run(b.dataset.q));
 }
 A.views.advisor=async()=>{
  const vehicles=await A.api('/vehicles/list');
  A.main('<div class="topline"><div class="crumb">AUTOINTEL / INTELLIGENCE / AI ADVISOR</div></div><div class="head"><div><div class="eyebrow">Grounded decision support</div><h1>AI vehicle advisor</h1><p>Ask focused questions about available vehicle records. Missing or uncertain information is called out explicitly.</p></div><span class="badge unknown">Source-aware AI</span></div>'+
   '<div class="grid g2"><div class="card"><h2>Ask about your records</h2><p>Choose a vehicle for a specific question or ask about your garage.</p><label>Selected vehicle (optional)</label><select id="advveh"><option value="">All my vehicles</option>'+vehicles.map(v=>'<option value="'+e(v.id)+'">'+e(v.reg_no)+' — '+e((v.make||'')+' '+(v.model||''))+'</option>').join('')+'</select><div id="advisorbox" style="margin-top:15px">'+advisorBox(null)+'</div></div>'+
   '<div class="card"><h2>How AutoIntel uses AI</h2><div class="list"><div><span>Vehicle facts</span><b>Retrieved from your records</b></div><div><span>Status calculations</span><b>Deterministic rules engine</b></div><div><span>Recommendations</span><b>AI-generated, review required</b></div><div><span>Unknown values</span><b>Flagged, not inferred</b></div></div><div class="alert" style="margin-top:13px">The advisor does not verify ownership, reveal official vehicle records, or replace a professional inspection.</div></div></div>');
  const select=$('#advveh');
  select.onchange=()=>{$('#advisorbox').innerHTML=advisorBox(select.value||null);wireAdvisor(select.value||null);};
  wireAdvisor(null);
 };
 A.views.vehicle=async(id)=>{
  const v=await A.api('/vehicles/'+id),h=v.health;
  const required=['make','model','fuel','mfg_year','owner_name','insurance_expiry','puc_expiry','rc_expiry'];
  const complete=required.filter(k=>v[k]!==null&&v[k]!==undefined&&v[k]!=='').length;
  const docRow=d=>{
   const fs=FIELDS[d.doc_type]||[],ex=d.extracted||{},fc=d.field_confidence||{},mm=d.mismatches||[];
   const review=d.status!=='confirmed'&&fs.length?'<form class="f" data-doc="'+e(d.id)+'" style="margin:12px 0">'+fs.map(f=>'<div><label>'+f[1]+(fc[f[0]]!=null?' · '+Math.round(fc[f[0]]*100)+'% confidence':'')+'</label><input name="'+f[0]+'" type="'+f[2]+'" value="'+e(ex[f[0]]||'')+'"></div>').join('')+'<div style="align-self:end"><button class="btn accent s" type="submit">Confirm values</button></div></form>':'';
   const mismatch=mm.length?'<div class="alert" style="margin-top:10px">Potential data conflict: '+mm.map(m=>e(m.field)+' (saved: '+e(m.saved)+', document: '+e(m.extracted)+')').join('; ')+'. Review the original before confirming.</div>':'';
   return '<div style="display:block"><div class="row" style="justify-content:space-between"><div><b>'+e(TYPES[d.doc_type]||d.doc_type)+'</b> · <a href="/api/documents/file?id='+encodeURIComponent(d.id)+'" target="_blank" rel="noopener">'+e(d.filename)+'</a> '+A.badge(d.status)+(d.confidence!=null?' <small class="mute">'+Math.round(d.confidence*100)+'% avg. confidence</small>':'')+'</div><button class="btn s d" data-deldoc="'+e(d.id)+'">Delete</button></div>'+mismatch+review+'</div>';
  };
  A.main('<div class="topline"><div class="crumb">AUTOINTEL / VEHICLES / PROFILE</div><a href="#/vehicles" class="btn s">← All vehicles</a></div>'+
   '<div class="head"><div class="row">'+A.ring(h.score,true)+'<div><span class="plate">'+e(v.reg_no)+'</span><h1 style="margin-top:7px">'+e((v.make||'Vehicle')+' '+(v.model||''))+'</h1><p>'+e(v.variant||'')+' · '+e(v.fuel||'Fuel unknown')+' · '+e(v.mfg_year||'Year unknown')+' · '+e(v.odometer?v.odometer.toLocaleString()+' km':'Odometer not provided')+'</p><div class="row">'+A.badge(h.grade)+' '+A.badge(v.verified?'confirmed':'unknown')+' <small class="mute">Source: '+e(v.source||'manual')+(v.retrieved_at?' · retrieved '+e(new Date(v.retrieved_at).toLocaleString()):'')+'</small></div></div></div><button class="btn d" id="del">Delete vehicle</button></div>'+
   '<div class="grid g4"><div class="card stat"><span class="overline">Vehicle score</span><b>'+h.score+' / 100</b><span>'+e(h.grade)+'</span></div><div class="card stat"><span class="overline">Profile completeness</span><b>'+Math.round(complete/required.length*100)+'%</b><span>'+complete+' of '+required.length+' key fields present</span></div><div class="card stat"><span class="overline">Documents</span><b>'+v.documents.length+'</b><span>'+v.documents.filter(d=>d.status!=='confirmed').length+' awaiting confirmation</span></div><div class="card stat"><span class="overline">Source status</span><b style="font-size:22px">'+(v.verified?'Verified':'Unverified')+'</b><span>Confirm original documents</span></div></div>'+
   '<div class="grid g2" style="margin-top:15px"><div class="card"><div class="section-head"><div><h2>Compliance & expiry dates</h2><small>Computed by the rules engine</small></div></div><div class="table-wrap"><table><thead><tr><th>Item</th><th>Expiry date</th><th>Status</th></tr></thead><tbody>'+h.items.map(i=>'<tr><td><b>'+e(i.label)+'</b><br><small class="mute">'+e(A.when(i.days))+'</small></td><td><input type="date" value="'+e(i.date||'')+'" data-k="'+e(i.key)+'"></td><td>'+A.badge(i.status)+'</td></tr>').join('')+'</tbody></table></div>'+(h.flags.length?'<h3 style="margin-top:16px">Items to address</h3><ul>'+h.flags.map(f=>'<li>'+e(f)+'</li>').join('')+'</ul>':'')+'</div>'+
   '<div class="card"><h2>Vehicle profile</h2><div class="list">'+[['Registration',v.reg_no],['Make & model',[v.make,v.model,v.variant].filter(Boolean).join(' ')],['Fuel',v.fuel],['Year',v.mfg_year],['Colour',v.color],['Owner supplied',v.owner_name],['Insurer',v.insurance_provider],['Odometer',v.odometer==null?'Not recorded':v.odometer.toLocaleString()+' km']].map(x=>'<div><span>'+e(x[0])+'</span><b>'+e(x[1]||'Not provided')+'</b></div>').join('')+'</div><p class="mute" style="font-size:12px">Ownership information is supplied by authorised sources or the user. A record alone is not proof of legal ownership.</p></div></div>'+
   '<div class="grid g2" style="margin-top:15px"><div class="card"><div class="section-head"><div><h2>Document vault & OCR</h2><small>Private file access with human confirmation</small></div></div><form id="up" class="f"><div><label>Document type</label><select name="doc_type"><option value="rc">RC</option><option value="insurance">Insurance</option><option value="puc">PUC</option><option value="fitness">Fitness</option><option value="other">Other</option></select></div><div><label>Document file</label><input type="file" name="file" accept="image/png,image/jpeg,image/webp,application/pdf" required></div><div style="align-self:end"><button class="btn accent" type="submit">Upload & extract</button></div></form><p class="mute" style="font-size:12px">PNG, JPG, WEBP or PDF up to 5 MB. Image OCR may extract fields; PDF falls back to manual review.</p><div class="list">'+(v.documents.length?v.documents.map(docRow).join(''):'<div class="empty">No documents uploaded for this vehicle yet.</div>')+'</div></div>'+
   '<div class="card"><div class="section-head"><div><h2>AI advisor</h2><small>Recommendations grounded in this record</small></div><a href="#/advisor" class="btn s">Full advisor</a></div>'+advisorBox(id)+'<div style="margin-top:18px"><h2>Reports</h2><div class="row" style="margin:12px 0"><select id="aud" style="max-width:190px"><option value="owner">Vehicle owner</option><option value="dealer">Used-car dealer</option><option value="insurance">Insurance</option><option value="service">Service centre</option></select><button class="btn p" id="gen">Generate report</button></div><div class="list">'+(v.reports.length?v.reports.map(r=>'<div><span>'+e(r.audience)+' report<br><small>'+e(new Date(r.created_at).toLocaleString())+'</small></span><a class="btn s" href="#/report/'+e(r.id)+'">Open</a></div>').join(''):'<div class="empty">No reports generated yet.</div>')+'</div></div></div></div>');
  document.querySelectorAll('input[data-k]').forEach(inp=>inp.onchange=async()=>{try{const val=inp.value;if(!val){A.toast('A blank date is not saved. Enter a date or leave the existing value.');A.route();return;}await A.api('/vehicles/'+id,{method:'PATCH',body:{[inp.dataset.k]:val}});A.toast('Date saved');A.route();}catch(x){A.fail(x);}});
  $('#del').onclick=async()=>{if(!confirm('Delete this vehicle and its associated documents and reports?'))return;try{await A.api('/vehicles/'+id,{method:'DELETE'});A.toast('Vehicle deleted');A.go('#/vehicles');}catch(x){A.fail(x);}};
  $('#up').onsubmit=ev=>{ev.preventDefault();const btn=ev.target.querySelector('button');A.btn(btn,async()=>{const fd=new FormData(ev.target);fd.append('vehicle_id',id);const r=await A.api('/documents/upload',{method:'POST',form:fd});A.toast(r.note||'Document uploaded. Review extracted fields.');A.route();});};
  document.querySelectorAll('form[data-doc]').forEach(f=>f.onsubmit=ev=>{ev.preventDefault();A.btn(f.querySelector('button'),async()=>{const fields=Object.fromEntries(new FormData(f));await A.api('/documents/confirm',{method:'POST',body:{id:f.dataset.doc,fields}});A.toast('Values confirmed and applied');A.route();});});
  document.querySelectorAll('[data-deldoc]').forEach(b=>b.onclick=async()=>{if(!confirm('Delete this private document?'))return;try{await A.api('/documents/file?id='+encodeURIComponent(b.dataset.deldoc),{method:'DELETE'});A.toast('Document deleted');A.route();}catch(x){A.fail(x);}});
  wireAdvisor(id);
  $('#gen').onclick=ev=>A.btn(ev.target,async()=>{const r=await A.api('/report',{method:'POST',body:{vehicle_id:id,audience:$('#aud').value}});A.toast('Report generated');A.go('#/report/'+r.id);});
 };
 A.views.report=async(id)=>{
  const r=await A.api('/report?id='+encodeURIComponent(id)),c=r.content||{},n=c.narrative||{},v=c.vehicle||{},h=c.health||{items:[]};
  const li=a=>(a||[]).map(x=>'<li>'+e(x)+'</li>').join('');
  A.main('<div class="topline no-print"><div class="crumb">AUTOINTEL / REPORTS / DETAIL</div><a href="#/reports" class="btn s">← Report library</a></div>'+
   '<div class="head no-print"><div><div class="eyebrow">Generated vehicle intelligence</div><h1>Vehicle report</h1><p>Structured summary, deterministic checks, next steps and unresolved verification items.</p></div><div class="row"><a class="btn accent" href="/api/report/pdf?id='+encodeURIComponent(r.id)+'">↓ Download PDF</a><button class="btn" onclick="window.print()">Print</button></div></div>'+
   '<div class="report"><div class="row" style="justify-content:space-between"><div><small class="mute">AutoIntel · '+e(r.audience)+' report</small><h1>'+e([v.make,v.model,v.variant].filter(Boolean).join(' '))+'</h1><p><span class="plate">'+e(v.reg_no)+'</span></p></div>'+(h.score!=null?A.ring(h.score,true):'')+'</div>'+
   '<p>'+A.badge(h.grade||'unknown')+' · '+e(v.fuel||'Fuel not provided')+' · '+e(v.year||v.mfg_year||'Year not provided')+' · '+(v.verified?'Verified':'Unverified data source')+'</p><h2 style="margin-top:22px">Executive summary</h2><p>'+e(n.summary||'No summary available.')+'</p><h2 style="margin-top:18px">In plain language</h2><p>'+e(n.plain_language||'No explanation available.')+'</p>'+
   '<h2 style="margin-top:20px">Compliance status</h2><div class="table-wrap"><table><thead><tr><th>Item</th><th>Expiry</th><th>Status</th></tr></thead><tbody>'+(h.items||[]).map(i=>'<tr><td>'+e(i.label)+'</td><td>'+e(i.date||'Not recorded')+'</td><td>'+A.badge(i.status||'unknown')+' '+e(A.when(i.days))+'</td></tr>').join('')+'</tbody></table></div><h2 style="margin-top:20px">Recommended checklist</h2><ul>'+li(n.checklist)+'</ul>'+
   ((n.needs_verification||[]).length?'<h2 style="margin-top:20px">Needs manual verification</h2><ul>'+li(n.needs_verification)+'</ul>':'')+'<p class="note">'+e(c.disclaimer||'Based on available saved data; not an official government record.')+'<br>Generated '+e(new Date(c.generated_at||r.created_at).toLocaleString())+'. Sources shown are those saved with the vehicle record.</p></div>');
 };
})();