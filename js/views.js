'use strict';
// Alerts and the main views: home, roster, soldier, counseling, tasks, PERSTAT.
// ---------- alerts ----------
function alerts(){
  const out = [], cd = +db.settings.counselDays || 30;
  for (const s of db.soldiers) {
    const n = nm(s), go = '#/soldier/' + s.id, missing = [];
    const lc = lastCounsel(s.id);
    if (!lc) missing.push('counseling');
    else { const d = daysSince(lc.date); if (d > cd) out.push({lvl:'red', t:n, sub:`Counseling overdue — last one ${d} days ago`, go}); }
    if (lc && lc.followUp) { const d = daysUntil(lc.followUp); if (d <= 7) out.push({lvl: d < 0 ? 'red' : 'amber', t:n, sub: d < 0 ? `Counseling follow-up ${-d} days past (${mil(lc.followUp)})` : `Counseling follow-up ${d === 0 ? 'today' : 'in ' + d + ' days'}`, go}); }
    if (s.ets) { const d = daysUntil(s.ets); if (d >= 0 && d <= 120) out.push({lvl: d <= 60 ? 'red' : 'amber', t:n, sub:`ETS in ${d} days (${mil(s.ets)})`, go}); }
    if (!s.acftDate) missing.push('ACFT'); else { const d = daysSince(s.acftDate); if (d > 180) out.push({lvl:'red', t:n, sub:`ACFT is ${d} days old`, go}); }
    if (!s.qualDate) missing.push('weapon qual'); else { const d = daysSince(s.qualDate); if (d > 365) out.push({lvl:'red', t:n, sub:`Weapon qual is ${d} days old`, go}); }
    if (s.bodyComp === 'Fail') out.push({lvl:'red', t:n, sub:'Failed body composition', go});
    if (s.profile && s.profile !== 'None' && s.profileExp) { const d = daysUntil(s.profileExp); if (d < 0) out.push({lvl:'red', t:n, sub:`Profile expired ${mil(s.profileExp)}`, go}); else if (d <= 14) out.push({lvl:'amber', t:n, sub:`Profile expires in ${d} days`, go}); }
    if (s.medpros === 'Red' || s.dental === '3' || s.dental === '4') out.push({lvl:'red', t:n, sub:`Medical readiness: ${[s.medpros === 'Red' ? 'MEDPROS red' : '', (s.dental === '3' || s.dental === '4') ? 'dental class ' + s.dental : ''].filter(Boolean).join(', ')}`, go});
    if (s.dob) { const d = nextBday(s.dob); if (d <= 14) out.push({lvl:'blue', t:n, sub: d === 0 ? 'Birthday today' : `Birthday in ${d} days (${mil(s.dob).slice(0,5)})`, go}); }
    if (missing.length) out.push({lvl:'amber', t:n, sub:'No record: ' + missing.join(', '), go});
  }
  for (const t of db.tasks) if (!t.done && t.due && daysUntil(t.due) < 0) out.push({lvl:'red', t:'Task overdue', sub:`${t.title} (due ${mil(t.due)})`, go:'#/tasks'});
  const order = {red:0, amber:1, blue:2};
  return out.sort((a,b) => order[a.lvl] - order[b.lvl]);
}
function alertRow(a){ return `<button class="row" data-go="${a.go}"><span class="dot ${a.lvl}"></span><div class="main"><b>${esc(a.t)}</b><div class="sub">${esc(a.sub)}</div></div><span class="chev">›</span></button>`; }

// ---------- views ----------
// each view returns {title, back?, right?, body}
function btn(label, go, cls=''){ return `<button class="btn ${cls}" data-go="${go}">${label}</button>`; }

function viewHome(){
  const s = db.soldiers, present = s.filter(x => isPresent(x.status)).length;
  const al = alerts();
  const tasks = db.tasks.filter(t => !t.done).sort(byDue).slice(0,5);
  let body = `
    <div class="stats">
      <div class="stat" data-go="#/perstat"><b>${s.length}</b><span>Assigned</span></div>
      <div class="stat" data-go="#/perstat"><b class="g">${present}</b><span>Present</span></div>
      <div class="stat" data-go="#/perstat"><b class="${s.length - present ? 'a' : ''}">${s.length - present}</b><span>Away</span></div>
    </div>
    <h2>Alerts <small>${al.length || ''}</small></h2>`;
  if (!s.length) body += empty(`No soldiers yet.<br><br><button class="btn pri" data-go="#/soldier/new">+ Add your first soldier</button><br><br><button class="btn ghost" data-act="demo">or load sample data to look around</button>`);
  else body += al.length ? `<div class="list">${al.map(alertRow).join('')}</div>` : empty('All clear. Nothing needs attention.');
  body += `<h2>Open tasks</h2>` + (tasks.length ? `<div class="list">${tasks.map(taskRow).join('')}</div>` : empty('No open tasks.'));
  return {title: db.profile.unit || 'The Green Book', right: btn('PERSTAT', '#/perstat'), body};
}

function viewRoster(){
  const list = sortSoldiers(db.soldiers);
  const groups = {};
  list.forEach(s => (groups[s.squad || 'Unassigned'] = groups[s.squad || 'Unassigned'] || []).push(s));
  let body = list.length ? `<input class="search" id="rq" type="search" placeholder="Search name, position, MOS…">` : '';
  if (!list.length) body += `<div style="margin-top:14px">${empty('No soldiers yet. Tap <b>+ Add</b> to start your roster.')}</div>`;
  for (const [g, arr] of Object.entries(groups)) {
    body += `<div class="grp"><h2>${esc(g)} <small>${arr.length}</small></h2><div class="list">${arr.map(soldierRow).join('')}</div></div>`;
  }
  return {title:'Roster', right: btn('+ Add', '#/soldier/new', 'pri'), body};
}
function soldierRow(s){
  const srch = [s.rank, s.last, s.first, s.position, s.squad, s.mos].join(' ').toLowerCase();
  return `<button class="row" data-go="#/soldier/${s.id}" data-s="${esc(srch)}"><div class="main"><b>${esc(nm(s))}</b>${s.first ? ', ' + esc(s.first) : ''}<div class="sub">${esc([s.position, s.mos].filter(Boolean).join(' · ') || '—')}</div></div>${pill(s.status)}<span class="chev">›</span></button>`;
}

function fmtVal(f, v, s){
  if (f.t === 'date') {
    let extra = '';
    if (f.k === 'dob') extra = ` · age ${age(v)}`;
    else if (f.k === 'ets' || f.k === 'profileExp') { const d = daysUntil(v); extra = d >= 0 ? ` · in ${d} days` : ` · ${-d} days ago`; }
    else if (['acftDate','qualDate','bodyCompDate','arrived'].includes(f.k)) extra = ` · ${daysSince(v)} days ago`;
    return esc(mil(v)) + `<span style="color:var(--mut)">${extra}</span>`;
  }
  if (f.t === 'tel') return `<a href="tel:${esc(v.replace(/[^\d+]/g,''))}">${esc(v)}</a>`;
  if (f.t === 'email') return `<a href="mailto:${esc(v)}">${esc(v)}</a>`;
  return esc(v);
}

function viewSoldier(id){
  const s = getS(id); if (!s) return notFound();
  const phone = (s.phone || '').replace(/[^\d+]/g,'');
  let body = `<div class="card hero">
      <div class="nm">${esc(nm(s))}${s.first ? ', ' + esc(s.first) : ''}</div>
      <div class="ps">${esc([s.position, s.squad, s.mos].filter(Boolean).join(' · ') || 'No position set')}</div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:6px"><span style="color:var(--mut);font-size:14px">Status</span>
        <select class="status" data-status="${s.id}">${STATUSES.map(o => `<option ${o === (s.status||'Present') ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      ${phone || s.email ? `<div class="qa">${phone ? `<a class="btn" href="tel:${esc(phone)}">Call</a><a class="btn" href="sms:${esc(phone)}">Text</a>` : ''}${s.email ? `<a class="btn" href="mailto:${esc(s.email)}">Email</a>` : ''}</div>` : ''}
    </div>`;
  // counselings
  const cs = db.counselings.filter(c => c.sid === id).sort((a,b) => (b.date||'').localeCompare(a.date||''));
  body += `<h2>Counselings <button class="btn" data-go="#/counsel/new/${id}">+ Add</button></h2>`;
  body += cs.length ? `<div class="list">${cs.map(c => counselRow(c, false)).join('')}</div>` : empty('No counselings recorded.');
  // tasks
  const ts = db.tasks.filter(t => t.sid === id && !t.done).sort(byDue);
  if (ts.length) body += `<h2>Open tasks</h2><div class="list">${ts.map(taskRow).join('')}</div>`;
  // detail sections
  let cur = null, rows = [];
  const flush = () => { if (cur && rows.length) body += `<h2>${esc(cur)}</h2><div class="card kv">${rows.join('')}</div>`; rows = []; };
  for (const f of SOLDIER_FIELDS) {
    if (f.sec) { flush(); cur = f.sec; continue; }
    if (HEADER_KEYS.includes(f.k)) continue;
    const v = s[f.k]; if (!v) continue;
    rows.push(`<div><dt>${esc(f.l)}</dt><dd>${fmtVal(f, v, s)}</dd></div>`);
  }
  flush();
  body += `<button class="btn block" data-go="#/soldier/${id}/edit">Edit soldier</button>`;
  return {title: nm(s), back:'#/roster', right: btn('Edit', `#/soldier/${id}/edit`), body};
}

function viewSoldierForm(id){
  const s = id ? getS(id) : {status:'Present'}; if (!s) return notFound();
  let body = `<form data-form="soldier" data-id="${id || ''}">${formBody(SOLDIER_FIELDS, s)}
    <button class="btn pri block" type="submit">Save</button>
    ${id ? `<button class="btn danger block" type="button" data-act="delSoldier" data-id="${id}">Remove soldier</button>` : ''}
    </form>`;
  return {title: id ? 'Edit ' + nm(s) : 'New Soldier', back: id ? '#/soldier/' + id : '#/roster', body};
}

function counselRow(c, showName = true){
  const s = getS(c.sid);
  const head = showName ? `<b>${esc(nm(s))}</b> · ${esc(c.type || 'Counseling')}` : `<b>${esc(c.type || 'Counseling')}</b>`;
  return `<button class="row" data-go="#/counsel/${c.id}"><div class="main">${head}<div class="sub">${esc(mil(c.date))}${c.summary ? ' — ' + esc(c.summary) : ''}</div></div><span class="chev">›</span></button>`;
}

function viewCounselList(){
  const cd = +db.settings.counselDays || 30;
  const due = sortSoldiers(db.soldiers).map(s => { const lc = lastCounsel(s.id); return {s, d: lc ? daysSince(lc.date) : null}; })
    .filter(x => x.d === null || x.d > cd).sort((a,b) => (b.d ?? 1e9) - (a.d ?? 1e9));
  let body = `<h2>Due (every ${cd} days) <small>${due.length || ''}</small></h2>`;
  body += !db.soldiers.length ? empty('Add soldiers to the roster first.') : due.length ? `<div class="list">${due.map(x => `<button class="row" data-go="#/counsel/new/${x.s.id}"><span class="dot ${x.d === null ? 'amber' : 'red'}"></span><div class="main"><b>${esc(nm(x.s))}</b><div class="sub">${x.d === null ? 'Never counseled' : `Last counseled ${x.d} days ago`}</div></div><span class="btn">+ Counsel</span></button>`).join('')}</div>` : empty('Everyone is current. Good work.');
  const all = [...db.counselings].sort((a,b) => (b.date||'').localeCompare(a.date||''));
  body += `<h2>History <small>${all.length || ''}</small></h2>` + (all.length ? `<div class="list">${all.map(c => counselRow(c)).join('')}</div>` : empty('No counselings recorded yet.'));
  return {title:'Counseling', right: db.soldiers.length ? btn('+ New', '#/counsel/new', 'pri') : '', body};
}

function counselFields(){
  return [
    {k:'sid', l:'Soldier', t:'select', o:soldierOpts(), req:1},
    {k:'type', l:'Type', t:'select', o:COUNSEL_TYPES},
    {k:'date', l:'Date', t:'date', req:1},
    {k:'counselor', l:'Counselor'},
    {k:'summary', l:'Purpose / key points', t:'area'},
    {k:'plan', l:'Plan of action', t:'area'},
    {k:'followUp', l:'Follow-up date', t:'date'},
    {k:'signed', l:'DA 4856 signed', t:'select', o:['Yes','No','Refused']}
  ];
}
function viewCounselForm(id, presetSid){
  const c = id ? db.counselings.find(x => x.id === id) : {sid: presetSid || '', date: iso(today()), type:'Monthly', counselor: db.settings.counselor || ''};
  if (!c) return notFound();
  const backTo = presetSid ? '#/soldier/' + presetSid : '#/counsel';
  const body = `<form data-form="counsel" data-id="${id || ''}" data-back="${backTo}">${formBody(counselFields(), c)}
    <button class="btn pri block" type="submit">Save</button>
    ${id ? `<button class="btn danger block" type="button" data-act="delCounsel" data-id="${id}">Delete counseling</button>` : ''}</form>`;
  return {title: id ? 'Counseling' : 'New Counseling', back: backTo, body};
}

function byDue(a,b){ return (a.due || '9999').localeCompare(b.due || '9999'); }
function taskRow(t){
  const s = t.sid ? getS(t.sid) : null;
  const od = !t.done && t.due && daysUntil(t.due) < 0;
  const sub = [t.due ? `<span class="${od ? 'r' : ''}">Due ${esc(mil(t.due))}</span>` : '', s ? esc(nm(s)) : ''].filter(Boolean).join(' · ');
  return `<label class="row task ${t.done ? 'done' : ''}"><input type="checkbox" data-task="${t.id}" ${t.done ? 'checked' : ''}><div class="main">${esc(t.title)}${sub ? `<div class="sub">${sub}</div>` : ''}</div><button type="button" class="x" data-act="delTask" data-id="${t.id}" aria-label="Delete">×</button></label>`;
}
function viewTasks(){
  const open = db.tasks.filter(t => !t.done).sort(byDue);
  const done = db.tasks.filter(t => t.done).sort((a,b) => (b.doneAt||0) - (a.doneAt||0));
  let body = `<form data-form="task" class="card form" style="margin-top:14px">
      ${field({k:'title', l:'New task', req:1, ph:'e.g. Turn in DA 31s to CO'}, '')}
      <div class="inline" style="margin-top:8px">${field({k:'due', l:'Due', t:'date'}, '')}${field({k:'sid', l:'Soldier (optional)', t:'select', o:soldierOpts()}, '')}</div>
      <button class="btn pri block" type="submit">Add task</button></form>`;
  body += `<h2>Open <small>${open.length || ''}</small></h2>` + (open.length ? `<div class="list">${open.map(taskRow).join('')}</div>` : empty('Nothing open.'));
  if (done.length) body += `<h2>Completed <button class="btn ghost" data-act="clearDone">Clear</button></h2><div class="list">${done.slice(0,30).map(taskRow).join('')}</div>`;
  return {title:'Tasks', body};
}

function viewPerstat(){
  const s = sortSoldiers(db.soldiers), counts = {};
  s.forEach(x => { const st = x.status || 'Present'; counts[st] = (counts[st] || 0) + 1; });
  const pdy = s.filter(x => isPresent(x.status)).length;
  let body = `<div class="stats"><div class="stat"><b>${s.length}</b><span>Assigned</span></div><div class="stat"><b class="g">${pdy}</b><span>Present</span></div><div class="stat"><b class="${s.length - pdy ? 'a' : ''}">${s.length - pdy}</b><span>Away</span></div></div>`;
  body += `<div class="chips">${STATUSES.filter(st => counts[st]).map(st => `<span class="pill ${statusCls(st)}">${st}: ${counts[st]}</span>`).join('')}</div>`;
  body += `<div class="qa"><button class="btn pri" data-act="sharePerstat">Copy / Send report</button><button class="btn" data-act="allPresent">All present</button></div>`;
  body += `<h2>Soldiers</h2>` + (s.length ? `<div class="list">${s.map(x => `<div class="row"><div class="main"><b>${esc(nm(x))}</b><div class="sub">${esc(x.squad || '')}</div></div><select class="status" data-status="${x.id}">${STATUSES.map(o => `<option ${o === (x.status || 'Present') ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`).join('')}</div>` : empty('No soldiers on the roster.'));
  return {title:'PERSTAT', back:'#/home', body};
}
function perstatText(){
  const s = sortSoldiers(db.soldiers), by = {};
  s.forEach(x => { const st = x.status || 'Present'; (by[st] = by[st] || []).push(x); });
  const pdy = s.filter(x => isPresent(x.status)).length;
  let t = `PERSTAT${db.profile.unit ? ' – ' + db.profile.unit : ''}${db.profile.uic ? ' (' + db.profile.uic + ')' : ''}\n${milNow()}\nAssigned: ${s.length}\nPresent: ${pdy}\n`;
  for (const st of STATUSES) if (by[st] && !PRESENT.includes(st)) t += `${st}: ${by[st].length} (${by[st].map(nm).join(', ')})\n`;
  return t.trim();
}
