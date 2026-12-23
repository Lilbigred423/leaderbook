'use strict';
// ---------- constants ----------
// The offline copy (offline/index.html) sets GB_OFFLINE: no sign-in, no database, everything typed in by hand.
// It has its own storage key so it never shares data with the online app on the same site.
const OFFLINE = !!window.GB_OFFLINE;
const KEY = OFFLINE ? 'greenbook-offline.v1' : 'leaderbook.v1';
const RANKS = ['PV1','PV2','PFC','SPC','CPL','SGT','SSG','SFC','MSG','1SG','SGM','CSM','WO1','CW2','CW3','2LT','1LT','CPT','CIV'];
const STATUSES = ['Present','Duty','Leave','Pass','Sick Call','Quarters','Appointment','TDY','School','Hospital','AWOL','Other'];
const PRESENT = ['Present','Duty'];
const COUNSEL_TYPES = ['Initial','Monthly','Quarterly','Event','Performance','Promotion','Corrective','Separation','Other'];
const MON = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const DAY = 864e5;

const SOLDIER_FIELDS = [
  {sec:'Basic'},
  {k:'rank',l:'Rank',t:'select',o:RANKS},
  {k:'last',l:'Last name',req:1},
  {k:'first',l:'First name'},
  {k:'position',l:'Duty position'},
  {k:'squad',l:'Squad / Team'},
  {k:'mos',l:'MOS'},
  {k:'status',l:'Status',t:'select',o:STATUSES},
  {sec:'Key Dates'},
  {k:'dob',l:'Date of birth',t:'date'},
  {k:'dor',l:'Date of rank',t:'date'},
  {k:'basd',l:'BASD',t:'date'},
  {k:'arrived',l:'Arrived unit',t:'date'},
  {k:'ets',l:'ETS',t:'date'},
  {sec:'Contact'},
  {k:'phone',l:'Phone',t:'tel'},
  {k:'email',l:'Civilian email',t:'email'},
  {k:'milEmail',l:'Military email',t:'email'},
  {k:'address',l:'Address',t:'area'},
  {sec:'Family / Emergency'},
  {k:'marital',l:'Marital status',t:'select',o:['Single','Married','Divorced','Separated','Widowed']},
  {k:'spouse',l:'Spouse'},
  {k:'children',l:'Children',t:'area'},
  {k:'ecName',l:'Emergency contact'},
  {k:'ecPhone',l:'Emergency phone',t:'tel'},
  {sec:'Readiness'},
  {k:'acft',l:'AFT score',t:'number'},
  {k:'acftDate',l:'AFT date',t:'date'},
  {k:'weapon',l:'Weapon qual',t:'select',o:['Expert','Sharpshooter','Marksman','Unqualified']},
  {k:'qualDate',l:'Qual date',t:'date'},
  {k:'pha',l:'PHA date',t:'date'},
  {sec:'Career'},
  {k:'schools',l:'Schools / Courses',t:'area'},
  {k:'awards',l:'Awards',t:'area'},
  {k:'goals',l:'Goals',t:'area'},
  {sec:'Notes'},
  {k:'notes',l:'Notes',t:'area'}
];
const HEADER_KEYS = ['rank','last','first','position','squad','status'];

// ---------- storage ----------
const DEFAULT_CHAIN = ['Battalion Commander','Battalion CSM','Company Commander','First Sergeant','Platoon Leader'];
function blank(){
  return {soldiers:[],counselings:[],tasks:[],drills:[],dismissed:[],notes:[],profile:{},me:{contacts:[]},chain:DEFAULT_CHAIN.map((r,i) => ({id:'c'+i, role:r, name:'', phone:'', order:i+1})),settings:{unit:'',counselDays:30}};
}
function normalize(d){
  const b = blank(); d = d || {};
  const out = {
    soldiers: Array.isArray(d.soldiers) ? d.soldiers : [],
    counselings: Array.isArray(d.counselings) ? d.counselings : [],
    tasks: Array.isArray(d.tasks) ? d.tasks : [],
    drills: Array.isArray(d.drills) ? d.drills : [],
    dismissed: Array.isArray(d.dismissed) ? d.dismissed : [],
    notes: Array.isArray(d.notes) ? d.notes : [],
    profile: Object.assign({}, d.profile || {}),
    me: Object.assign({}, d.me || {}, { contacts: Array.isArray(d.me && d.me.contacts) ? d.me.contacts : [] },
      (d.profile && d.profile.position && !(d.me && d.me.position)) ? { position: d.profile.position } : {}),   // duty position moved from My Profile to I Love Me   // me.share = which sections leaders may see
    chain: Array.isArray(d.chain) ? d.chain : b.chain,
    settings: Object.assign(b.settings, d.settings || {})
  };
  if (!out.profile.unit && out.settings.unit) out.profile.unit = out.settings.unit;
  // Counseling is only two dates per soldier now: last counseled and next due. Older counseling write-ups are reduced to those dates.
  for (const c of out.counselings) {
    const s = out.soldiers.find(x => x.id === c.sid);
    if (s && c.date && (!s.lastCounsel || c.date > s.lastCounsel)) { s.lastCounsel = c.date; s.nextCounsel = c.followUp || ''; }
  }
  out.counselings = [];
  // Medical details were removed. Only the PHA date is kept.
  out.soldiers.forEach(s => ['profile','profileExp','medpros','dental','bodyComp','bodyCompDate'].forEach(k => { delete s[k]; }));
  ['blood','profile','profileNote','profileExp','medpros','dental','bodyComp','bodyCompDate'].forEach(k => { delete out.me[k]; });   // body composition removed (the standard is now waist-to-height)
  return out;
}
function load(){ try { return normalize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch(e){ return blank(); } }
let db = load();
function applyTheme(){
  const light = db.settings.theme === 'light';
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = light ? '#f4f2ea' : '#121510';
}
applyTheme();
// Push notifications: when the setting is on and the browser allows it, a newly arrived alert also pops up as a notification.
const popped = new Set(), openedAt = Date.now() - 5000;   // only alerts that arrive after the app opened pop up
function popNewAlerts(){
  const C = window.Cloud; if (!C || !C.S.user || !db.settings.push) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  C.S.inbox.filter(i => !i.read && (i.createdAtMs || 0) >= openedAt && !popped.has(i.id)).forEach(i => {
    popped.add(i.id);
    try { new Notification('The Green Book', { body: i.text }); } catch (e) { /* some mobile browsers only allow notifications from a service worker */ }
  });
}
// Lets js/cloud.js read the profile. It sees nothing until the profile on this phone belongs to the signed-in account,
// so a different person signing in on the same phone never publishes the previous person's details.
const mineHere = () => !!(window.Cloud && Cloud.S.user && db.profile.uid === Cloud.S.user.uid);
window.db_profile = () => mineHere() ? db.profile : {};
function save(){
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { setTimeout(() => toast('Warning: could not save on this device'), 1900); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(()=>{});

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2,'0');
const today = () => { const d = new Date(); d.setHours(0,0,0,0); return d; };
const pd = s => s ? new Date(s + 'T00:00:00') : null;
const iso = d => d.getFullYear() + '-' + pad(d.getMonth()+1) + '-' + pad(d.getDate());
const daysUntil = s => Math.round((pd(s) - today()) / DAY);
const daysSince = s => -daysUntil(s);
const mil = s => { if (!s) return ''; const d = pd(s); return pad(d.getDate()) + MON[d.getMonth()] + String(d.getFullYear()).slice(2); };
const milNow = () => { const d = new Date(); return pad(d.getDate()) + MON[d.getMonth()] + String(d.getFullYear()).slice(2) + ' ' + pad(d.getHours()) + pad(d.getMinutes()); };
const getS = id => db.soldiers.find(s => s.id === id);
const nm = s => s ? `${s.rank || ''} ${s.last || ''}`.trim() : 'Unknown';
const fullNm = s => s ? `${nm(s)}${s.first ? ', ' + s.first : ''}` : 'Unknown';
const isPresent = st => PRESENT.includes(st || 'Present');
const rankIdx = r => { const i = RANKS.indexOf(r); return i < 0 ? -1 : i; };
const sortSoldiers = arr => [...arr].sort((a,b) => (a.squad||'~').localeCompare(b.squad||'~') || rankIdx(b.rank) - rankIdx(a.rank) || (a.last||'').localeCompare(b.last||''));
// Next counseling due: the date that was set, otherwise the last counseling plus the "counsel every" days.
function counselNext(s){
  if (s.nextCounsel) return s.nextCounsel;
  if (!s.lastCounsel) return '';
  const d = pd(s.lastCounsel); d.setDate(d.getDate() + (+db.settings.counselDays || 30)); return iso(d);
}
function nextBday(dob){ const b = pd(dob), t = today(); const n = new Date(t.getFullYear(), b.getMonth(), b.getDate()); if (n < t) n.setFullYear(t.getFullYear()+1); return Math.round((n - t) / DAY); }
function age(dob){ const b = pd(dob), t = today(); let a = t.getFullYear() - b.getFullYear(); if (t < new Date(t.getFullYear(), b.getMonth(), b.getDate())) a--; return a; }
function statusCls(st){ st = st || 'Present'; return isPresent(st) ? 'g' : st === 'AWOL' ? 'r' : 'a'; }
function pill(st){ return `<span class="pill ${statusCls(st)}">${esc(st || 'Present')}</span>`; }
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 1800); }
function empty(msg){ return `<div class="empty">${msg}</div>`; }
function soldierOpts(){ return sortSoldiers(db.soldiers).map(s => ({v:s.id, l:fullNm(s)})); }

// ---------- forms ----------
// Dates use three dropdowns (Month, Day, Year) instead of the phone's month/year-only picker.
// A hidden field named like the date holds the YYYY-MM-DD value that the forms read.
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function dateField(f, v){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''), Y = m ? +m[1] : 0, M = m ? +m[2] : 0, D = m ? +m[3] : 0, cy = new Date().getFullYear();
  const years = []; for (let y = cy + 15; y >= cy - 80; y--) years.push(y); if (Y && !years.includes(Y)) years.push(Y);
  const sel = (part, ph, opts, cur) => `<select class="dsel" data-part="${part}" aria-label="${esc(f.l)} ${part}" ${f.req ? 'required' : ''}><option value="">${ph}</option>${opts.map(o => `<option value="${o[0]}" ${o[0] === cur ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>`;
  return `<div class="fld dategrp" data-dk="${f.k}"><span>${esc(f.l)}</span><div class="dsel-row">
    ${sel('m', 'Month', MONTHS.map((n, i) => [i + 1, n]), M)}${sel('d', 'Day', Array.from({length:31}, (_, i) => [i + 1, i + 1]), D)}${sel('y', 'Year', years.map(y => [y, y]), Y)}
    </div><input type="hidden" name="${f.k}" value="${esc(v)}"></div>`;
}
function syncDate(grp){
  const g = p => +grp.querySelector(`[data-part=${p}]`).value, ds = grp.querySelector('[data-part=d]');
  let m = g('m'), d = g('d'), y = g('y');
  if (m && d) { const max = new Date(y || 2000, m, 0).getDate(); if (d > max) { d = max; ds.value = max; } }   // Feb 30 becomes Feb 28/29
  grp.querySelector('input[type=hidden]').value = (m && d && y) ? `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}` : '';
}
function field(f, v){
  const id = 'f_' + f.k; let input;
  if (f.t === 'date') return dateField(f, v);
  if (f.t === 'unit') {   // the official Utah National Guard unit list (js/units.js), grouped by brigade, group or wing
    const opts = (window.UNIT_GROUPS || []).map(g => `<optgroup label="${esc(g.name)}">${g.units.map(u => { const uid_ = g.k + '-' + u[0]; return `<option value="${esc(uid_)}" ${uid_ === v ? 'selected' : ''}>${esc(u[1])}</option>`; }).join('')}</optgroup>`).join('');
    return `<label class="fld"><span>${esc(f.l)}</span><select name="${f.k}" id="${id}" ${f.req ? 'required' : ''}><option value="">Select your unit…</option>${opts}</select></label>`;
  }
  if (f.t === 'select') {
    const opts = [{v:'',l:'—'}, ...f.o.map(o => typeof o === 'string' ? {v:o,l:o} : o)];
    input = `<select name="${f.k}" id="${id}" ${f.req?'required':''}>${opts.map(o => `<option value="${esc(o.v)}" ${o.v === (v ?? '') ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>`;
  } else if (f.t === 'area') {
    input = `<textarea name="${f.k}" id="${id}" rows="3">${esc(v)}</textarea>`;
  } else {
    input = `<input name="${f.k}" id="${id}" type="${f.t || 'text'}" value="${esc(v)}" ${f.req?'required':''} ${f.t==='number'?'inputmode="numeric"':''} ${f.ph?`placeholder="${esc(f.ph)}"`:''} autocomplete="${f.ac || 'off'}">`;
  }
  return `<label class="fld"><span>${esc(f.l)}</span>${input}</label>`;
}
function formBody(fields, obj){
  let h = '', open = false;
  for (const f of fields) {
    if (f.sec) { if (open) h += '</div>'; h += `<h2>${esc(f.sec)}</h2><div class="card form">`; open = true; }
    else { if (!open) { h += '<div class="card form" style="margin-top:14px">'; open = true; } h += field(f, obj[f.k]); }
  }
  return h + (open ? '</div>' : '');
}
function readForm(el){ const o = {}; new FormData(el).forEach((v,k) => o[k] = typeof v === 'string' ? v.trim() : v); return o; }

// ---------- alerts ----------
function alerts(){
  const out = [];
  for (const s of db.soldiers) {
    const n = nm(s), go = '#/soldier/' + s.id, missing = [];
    const next = counselNext(s);
    if (!s.lastCounsel) missing.push('counseling');
    if (next) { const d = daysUntil(next); if (d < 0) out.push({lvl:'red', t:n, sub:`Counseling overdue — was due ${mil(next)} (${-d} days ago)`, go}); else if (d <= 7) out.push({lvl:'amber', t:n, sub:`Counseling due ${d === 0 ? 'today' : 'in ' + d + ' days'} (${mil(next)})`, go}); }
    if (s.ets) { const d = daysUntil(s.ets); if (d >= 0 && d <= 120) out.push({lvl: d <= 60 ? 'red' : 'amber', t:n, sub:`ETS in ${d} days (${mil(s.ets)})`, go}); }
    if (!s.acftDate) missing.push('AFT'); else { const d = daysSince(s.acftDate); if (d > 180) out.push({lvl:'red', t:n, sub:`AFT is ${d} days old`, go}); }
    if (!s.qualDate) missing.push('weapon qual'); else { const d = daysSince(s.qualDate); if (d > 365) out.push({lvl:'red', t:n, sub:`Weapon qual is ${d} days old`, go}); }
    if (s.pha) { const d = daysSince(s.pha); if (d > 365) out.push({lvl:'amber', t:n, sub:`PHA is ${d} days old`, go}); }
    if (s.dob) { const d = nextBday(s.dob); if (d <= 14) out.push({lvl:'blue', t:n, sub: d === 0 ? 'Birthday today' : `Birthday in ${d} days (${mil(s.dob).slice(0,5)})`, go}); }
    if (missing.length) out.push({lvl:'amber', t:n, sub:'No record: ' + missing.join(', '), go});
  }
  for (const t of db.tasks) if (!t.done && t.due && daysUntil(t.due) < 0) out.push({lvl:'red', t:'Task overdue', sub:`${t.title} (due ${mil(t.due)})`, go:'#/tasks'});
  for (const dr of allDrills()) { const d = daysUntil(dr.date); if (d >= 0 && d <= 14) out.push({lvl:'blue', t: dr.title || 'Drill', sub: d === 0 ? 'Starts today' : `Starts in ${d} days (${mil(dr.date)})`, go:'#/calendar'}); }
  const order = {red:0, amber:1, blue:2};
  return out.filter(a => !db.dismissed.includes(akey(a))).sort((a,b) => order[a.lvl] - order[b.lvl]);
}
// A cleared alert stays cleared while it is the same alert. Numbers are ignored so it does not come back every day as the day count changes.
const akey = a => a.go + '|' + a.t + '|' + a.sub.replace(/\d+/g, '#');
function alertRowX(a){ return `<div class="row"><span class="dot ${a.lvl}"></span><button class="main" data-go="${a.go}" style="background:none;border:0;color:inherit;font:inherit;text-align:left;padding:0;cursor:pointer"><b>${esc(a.t)}</b><div class="sub">${esc(a.sub)}</div></button><button type="button" class="x" data-act="dismissAlert" data-key="${esc(akey(a))}" aria-label="Clear">×</button></div>`; }
function alertRow(a){ return `<button class="row" data-go="${a.go}"><span class="dot ${a.lvl}"></span><div class="main"><b>${esc(a.t)}</b><div class="sub">${esc(a.sub)}</div></div><span class="chev">›</span></button>`; }

// ---------- views ----------
// each view returns {title, back?, right?, body}
function btn(label, go, cls=''){ return `<button class="btn ${cls}" data-go="${go}">${label}</button>`; }

function viewHome(){
  const s = db.soldiers, present = s.filter(x => isPresent(x.status)).length;
  const tasks = db.tasks.filter(t => !t.done).sort(byDue).slice(0,5);
  let body = '';
  body += `
    <div class="stats">
      <div class="stat" data-go="#/perstat"><b>${s.length}</b><span>Assigned</span></div>
      <div class="stat" data-go="#/perstat"><b class="g">${present}</b><span>Present</span></div>
      <div class="stat" data-go="#/perstat"><b class="${s.length - present ? 'a' : ''}">${s.length - present}</b><span>Away</span></div>
    </div>
    <div class="tiles">
      <button class="tile" data-go="#/roster"><b>Roster</b><span>${s.length} soldier${s.length === 1 ? '' : 's'}</span></button>
      <button class="tile" data-go="#/tasks"><b>Tasks</b><span>${db.tasks.filter(t => !t.done).length} open</span></button>
      <button class="tile" data-go="#/chain"><b>Chain of Command</b><span>${chainSorted().filter(c => c.name).length} of ${db.chain.length} filled in</span></button>
      <button class="tile" data-go="#/counsel"><b>Counsel</b><span>${s.filter(x => { const n = counselNext(x); return n && daysUntil(n) <= 7; }).length} due soon</span></button>
      ${OFFLINE ? '' : `<button class="tile" data-go="#/account"><b>Unit</b><span>${esc(accountSummary())}</span></button>`}
    </div>`;
  if (!s.length) body += `<div style="margin-top:14px">${empty(`No soldiers yet.<br><br><button class="btn pri" data-go="#/soldier/new">+ Add your first soldier</button><br><br><button class="btn ghost" data-act="demo">or load sample data to look around</button>`)}</div>`;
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
  return {title:'Roster', back:'#/home', right: btn('+ Add', '#/soldier/new', 'pri'), body};
}
function soldierRow(s){
  const srch = [s.rank, s.last, s.first, s.position, s.squad, s.mos].join(' ').toLowerCase();
  return `<button class="row" data-go="#/soldier/${s.id}" data-s="${esc(srch)}"><div class="main"><b>${esc(nm(s))}</b>${s.first ? ', ' + esc(s.first) : ''}<div class="sub">${esc([s.position, s.mos].filter(Boolean).join(' · ') || '—')}</div></div>${pill(s.status)}<span class="chev">›</span></button>`;
}

function fmtVal(f, v, s){
  if (f.t === 'date') {
    let extra = '';
    if (f.k === 'dob') extra = ` · age ${age(v)}`;
    else if (f.k === 'ets') { const d = daysUntil(v); extra = d >= 0 ? ` · in ${d} days` : ` · ${-d} days ago`; }
    else if (['acftDate','aftDate','qualDate','arrived','pha'].includes(f.k)) extra = ` · ${daysSince(v)} days ago`;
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
      ${s.cloudUid ? '<div class="note">Joined through The Green Book. Name, position and contact info update from their profile.</div>' : ''}
      <div style="display:flex;align-items:center;gap:8px;margin-top:6px"><span style="color:var(--mut);font-size:14px">Status</span>
        <select class="status" data-status="${s.id}">${STATUSES.map(o => `<option ${o === (s.status||'Present') ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      ${phone || s.email ? `<div class="qa">${phone ? `<a class="btn" href="tel:${esc(phone)}">Call</a><a class="btn" href="sms:${esc(phone)}">Text</a>` : ''}${s.email ? `<a class="btn" href="mailto:${esc(s.email)}">Email</a>` : ''}</div>` : ''}
    </div>`;
  // counselings
  const cn = counselNext(s);
  body += `<h2>Counseling <button class="btn" data-go="#/counsel/new/${id}">Update</button></h2><div class="card kv">
    <div><dt>Last counseling</dt><dd>${s.lastCounsel ? esc(mil(s.lastCounsel)) + `<span style="color:var(--mut)"> · ${daysSince(s.lastCounsel)} days ago</span>` : 'None recorded'}</dd></div>
    <div><dt>Next counseling due</dt><dd>${cn ? esc(mil(cn)) + `<span style="color:var(--mut)"> · ${daysUntil(cn) >= 0 ? 'in ' + daysUntil(cn) + ' days' : -daysUntil(cn) + ' days overdue'}</span>` : '—'}</dd></div></div>`;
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
  if (s.cloudUid) body += sharedBlock(s.cloudUid);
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

// Counseling: just when each soldier was last counseled and when the next one is due.
function viewCounselList(){
  const rows = sortSoldiers(db.soldiers).map(s => ({s, next: counselNext(s)}))
    .sort((a, b) => (a.next || '0000').localeCompare(b.next || '0000'));
  let body = `<p class="note" style="margin:14px 4px 0">Tap a soldier to record a counseling and set the next due date. Default is every ${+db.settings.counselDays || 30} days.</p>`;
  body += !db.soldiers.length ? empty('Add soldiers to the roster first.') : `<div class="list" style="margin-top:12px">${rows.map(({s, next}) => {
    const d = next ? daysUntil(next) : null, dot = d === null || d < 0 ? (d === null ? 'amber' : 'red') : d <= 7 ? 'amber' : 'green';
    return `<button class="row" data-go="#/counsel/new/${s.id}"><span class="dot ${dot}"></span><div class="main"><b>${esc(nm(s))}</b><div class="sub">Last: ${s.lastCounsel ? esc(mil(s.lastCounsel)) : 'never'} · Next: ${next ? esc(mil(next)) + (d < 0 ? ' (overdue)' : '') : 'not set'}</div></div><span class="chev">›</span></button>`;
  }).join('')}</div>`;
  return {title:'Counseling', back:'#/home', body};
}
function counselFields(){
  return [
    {k:'sid', l:'Soldier', t:'select', o:soldierOpts(), req:1},
    {k:'lastCounsel', l:'Counseled on', t:'date', req:1},
    {k:'nextCounsel', l:'Next counseling due', t:'date'}
  ];
}
function viewCounselForm(presetSid){
  const cd = +db.settings.counselDays || 30, nx = new Date(); nx.setDate(nx.getDate() + cd);
  const c = {sid: presetSid || '', lastCounsel: iso(today()), nextCounsel: iso(nx)};
  const backTo = presetSid ? '#/soldier/' + presetSid : '#/counsel';
  const body = `<form data-form="counsel" data-back="${backTo}">${formBody(counselFields(), c)}
    <p class="note">Leave the next date as it is to counsel again in ${cd} days, or pick a different date.</p>
    <button class="btn pri block" type="submit">Save</button></form>`;
  return {title:'Counseling', back: backTo, body};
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
      <div style="margin-top:8px">${field({k:'due', l:'Due', t:'date'}, '')}${field({k:'sid', l:'Soldier (optional)', t:'select', o:soldierOpts()}, '')}</div>
      <button class="btn pri block" type="submit">Add task</button></form>`;
  body += `<h2>Open <small>${open.length || ''}</small></h2>` + (open.length ? `<div class="list">${open.map(taskRow).join('')}</div>` : empty('Nothing open.'));
  if (done.length) body += `<h2>Completed <button class="btn ghost" data-act="clearDone">Clear</button></h2><div class="list">${done.slice(0,30).map(taskRow).join('')}</div>`;
  return {title:'Tasks', back:'#/home', body};
}

// ---------- calendar: drill dates ----------
// Two kinds: unit drill dates (entered by Unit Leadership, shown to everyone approved in the unit) and private ones kept only on this phone.
let calY = new Date().getFullYear(), calM = new Date().getMonth(), calSel = iso(new Date());
const isUL = () => !!(window.Cloud && Cloud.isUnitLeader());
function allDrills(){
  const sh = (window.Cloud && Cloud.S.access === 'approved' ? Cloud.S.drills || [] : []).map(d => Object.assign({}, d, { shared: true }));
  return db.drills.map(d => Object.assign({}, d, { shared: false })).concat(sh);
}
const drillEnd = dr => (dr.end && dr.end >= dr.date ? dr.end : dr.date);
const drillOn = (dr, day) => dr.date <= day && day <= drillEnd(dr);
function drillRow(dr){
  const span = dr.end && dr.end > dr.date ? `${mil(dr.date)} – ${mil(dr.end)}` : mil(dr.date);
  return `<button class="row" data-go="#/calendar/${dr.id}"><div class="main"><b>${esc(dr.title || 'Drill')}</b><div class="sub">${esc(span)}${dr.note ? ' · ' + esc(dr.note) : ''}</div></div><span class="pill ${dr.shared ? 'g' : ''}">${dr.shared ? 'Unit' : 'Private'}</span><span class="chev">›</span></button>`;
}
function viewCalendar(){
  const all = allDrills(), first = new Date(calY, calM, 1), days = new Date(calY, calM + 1, 0).getDate(), today = iso(new Date());
  let cells = ''; for (let i = 0; i < first.getDay(); i++) cells += '<span class="cd blank"></span>';
  for (let d = 1; d <= days; d++) {
    const day = calY + '-' + pad(calM + 1) + '-' + pad(d), has = all.some(x => drillOn(x, day));
    cells += `<button class="cd${day === today ? ' today' : ''}${day === calSel ? ' sel' : ''}" data-act="calPick" data-date="${day}">${d}${has ? '<i></i>' : ''}</button>`;
  }
  const onDay = all.filter(x => drillOn(x, calSel)).sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = all.filter(x => drillEnd(x) >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 12);
  let body = `<div class="card" style="margin-top:14px">
      <div class="calhead"><button class="btn" data-act="calPrev" aria-label="Previous month">‹</button><b>${MONTHS[calM]} ${calY}</b><button class="btn" data-act="calNext" aria-label="Next month">›</button></div>
      <div class="calgrid"><span class="cw">S</span><span class="cw">M</span><span class="cw">T</span><span class="cw">W</span><span class="cw">T</span><span class="cw">F</span><span class="cw">S</span>${cells}</div>
      <button class="btn ghost" data-act="calToday" style="margin-top:6px">Today</button></div>`;
  body += `<h2>${esc(mil(calSel))} <button class="btn" data-go="#/calendar/new/${calSel}">+ Add drill</button></h2>` + (onDay.length ? `<div class="list">${onDay.map(drillRow).join('')}</div>` : empty('No drill on this day.'));
  body += `<h2>Upcoming <small>${upcoming.length || ''}</small></h2>` + (upcoming.length ? `<div class="list">${upcoming.map(drillRow).join('')}</div>` : empty('No drill dates yet. Tap + Add drill.'));
  if (window.Cloud && Cloud.S.access === 'approved' && !isUL()) body += `<p class="note" style="margin:14px 4px 0">Unit drill dates are entered by your unit's leadership. Anything you add yourself stays private on this phone.</p>`;
  return {title:'Calendar', right: btn('+ Add', '#/calendar/new/' + calSel, 'pri'), body};
}
function viewDrillForm(id, presetDate){
  const dr = id ? allDrills().find(x => x.id === id) : null;
  if (id && !dr) return {title:'Drill', back:'#/calendar', body: `<div style="margin-top:14px">${empty('Not found.')}</div>`};
  if (dr && dr.shared && !isUL()) {   // members can read unit drill dates but not change them
    const span = dr.end && dr.end > dr.date ? `${mil(dr.date)} – ${mil(dr.end)}` : mil(dr.date);
    return {title:'Drill', back:'#/calendar', body: `<div class="card" style="margin-top:14px"><b>${esc(dr.title)}</b><div class="note">${esc(span)}</div>${dr.note ? `<p>${esc(dr.note)}</p>` : ''}<div class="note">Unit drill date. Only unit leadership can change it.</div></div>`};
  }
  const v = dr || { date: presetDate || calSel, end:'', title:'Drill', note:'' };
  const canShare = isUL() && Cloud.S.unit && Cloud.S.unit.verified;
  const body = `<form data-form="drill" class="card form" style="margin-top:14px" ${dr ? `data-id="${dr.id}" data-shared="${dr.shared ? 1 : 0}"` : ''}>
      ${field({k:'title', l:'Title', req:1, ph:'e.g. October drill'}, v.title)}
      ${field({k:'date', l:'Start date', t:'date', req:1}, v.date)}
      ${field({k:'end', l:'End date (optional, for a weekend or multi-day drill)', t:'date'}, v.end)}
      ${field({k:'note', l:'Note (optional)', t:'area'}, v.note)}
      ${!dr && canShare ? field({k:'who', l:'Who can see it', t:'select', o:[{v:'unit', l:'Everyone in my unit'}, {v:'me', l:'Only me (private on this phone)'}]}, 'unit').replace(/<option value=""[^>]*>—<\/option>/, '') : ''}
      <button class="btn pri block" type="submit">${dr ? 'Save' : 'Add drill'}</button>
      ${dr ? '<button class="btn danger block" type="button" data-act="delDrill" data-id="' + dr.id + '" data-shared="' + (dr.shared ? 1 : 0) + '">Delete drill</button>' : ''}</form>`;
  return {title: dr ? 'Edit Drill' : 'New Drill', back:'#/calendar', body};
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
  let t = `PERSTAT${db.profile.uic ? ' – ' + unitName(db.profile.uic) : (db.profile.unit ? ' – ' + db.profile.unit : '')}\n${milNow()}\nAssigned: ${s.length}\nPresent: ${pdy}\n`;
  for (const st of STATUSES) if (by[st] && !PRESENT.includes(st)) t += `${st}: ${by[st].length} (${by[st].map(nm).join(', ')})\n`;
  return t.trim();
}

const PROFILE_FIELDS = [
  {sec:'About you'},
  {k:'rank', l:'Rank', t:'select', o:RANKS, req:1},
  {k:'first', l:'First name', req:1},
  {k:'last', l:'Last name', req:1},
  {k:'mos', l:'MOS', req:1, ph:'e.g. 11B'},
  {k:'phone', l:'Phone number', t:'tel', req:1, ac:'tel'},
  {k:'milEmail', l:'Military email', t:'email', req:1, ph:'name@army.mil', ac:'email'},
  {k:'email', l:'Civilian email', t:'email', req:1, ac:'email'},
  {sec:'Your unit'},
  // Internally the unit id is stored in "uic" (older versions used a typed UIC). It now holds an id from the official unit list.
  {k:'uic', l:'Your unit', t:'unit', req:1}
];
function viewProfile(){
  const body = `<form data-form="profile">${formBody(OFFLINE ? PROFILE_FIELDS.map(f => f.k === 'uic' ? {k:'unit', l:'Unit / platoon name', ph:'e.g. HHC, 1st Platoon'} : f) : PROFILE_FIELDS, db.profile)}
    <div class="card note" style="margin-top:14px">${OFFLINE ? 'This is the offline version. Everything stays on this phone and nothing is sent anywhere.' : "Pick your unit from the list, which comes from the Utah National Guard's official units page. Once a leader of your unit approves you, everyone in the unit can see your name, rank, MOS, phone and emails in the Unit Directory. Your leader's book stays on this phone."}</div>
    <button class="btn pri block" type="submit">Save profile</button></form>`;
  return {title:'My Profile', back:'#/more', body};
}
// ---------- online: account, unit, platoons, alerts (data comes from js/cloud.js) ----------
function when(ms){ if (!ms) return ''; const d = new Date(ms); return mil(iso(d)) + ' ' + pad(d.getHours()) + pad(d.getMinutes()); }
function accountSummary(){
  const C = window.Cloud; if (!C) return 'Online features unavailable';
  const s = C.S; if (!s.ready) return 'Connecting…'; if (!s.user) return 'Not signed in';
  if (!s.me || !s.me.uic) return 'Signed in · not connected to a unit';
  if (s.access === 'pending') return `${unitName(s.me.uic)} · waiting for approval`;
  if (s.access !== 'approved') return `${unitName(s.me.uic)} · not in unit`;
  return `${unitName(s.me.uic)}` + (s.platoon ? ' · ' + s.platoon.name : ' · pick a platoon');
}
const PLATOON_NAMES = ['Headquarters', '1st Platoon', '2nd Platoon', '3rd Platoon', '4th Platoon', 'Maintenance'];
function viewAccount(){
  const C = window.Cloud, back = '#/home';
  if (!C) return {title:'Unit', back, body: `<div style="margin-top:14px">${empty('Online features did not load. Check your connection and reopen the app.')}</div>`};
  const s = C.S;
  if (!s.ready) return {title:'Unit', back, body: `<div style="margin-top:14px">${empty('Connecting…')}</div>`};
  const p = db.profile;
  if (!s.user) {
    return {title:'Unit', back, body: `<form data-form="signin" class="card form" style="margin-top:14px">
      ${field({k:'email', l:'Email', t:'email', ac:'email'}, '')}
      ${field({k:'password', l:'Password (8+ characters)', t:'password', ac:'current-password'}, '')}
      <button class="btn pri block" type="submit">Sign in</button>
      <button class="btn block" type="button" data-act="signUp">Create account</button>
      <button class="btn ghost" type="button" data-act="resetPw" style="margin-top:8px">Forgot password?</button></form>
      <p class="note" style="margin-top:14px">Sign in to connect with your unit. Only your profile (rank, name, position, MOS, phone, emails) is shared, with the people in your unit. Your leader's book stays on this phone.</p>`};
  }
  let body = '';
  if (s.error) body += `<div class="card note r" style="margin-top:14px">${esc(s.error)}</div>`;
  if (s.notice) body += `<div class="card note a" style="margin-top:14px">${esc(s.notice)}</div>`;
  const uic = unitById(p.uic) ? p.uic : '';   // the unit chosen in the profile (an id from the official list)
  const un = id => esc(unitName(id));
  if (!s.me || !s.me.uic) {
    body += `<h2>Connect to your unit</h2><div class="card">`;
    if (!p.last || !uic) body += `<p class="note" style="margin-top:0">First choose your unit in your profile.</p><button class="btn pri block" data-go="#/profile">Open My Profile</button>`;
    else body += `<p class="note" style="margin-top:0">Your profile says <b>${esc(nm(p))}</b>, unit <b>${un(uic)}</b>. This sends a join request to the unit's leadership. Once approved, everyone in the unit can see your basic profile. If nobody has joined this unit yet, you start it and become its first leader.</p><button class="btn pri block" data-act="joinUnit">Request to join</button>`;
    body += `</div>`;
  } else if (s.access !== 'approved') {
    if (uic && uic !== s.me.uic) body += `<div class="card" style="margin-top:14px"><p class="note" style="margin-top:0">Your profile unit (<b>${un(uic)}</b>) is different from the unit you asked to join (<b>${un(s.me.uic)}</b>).</p><button class="btn pri block" data-act="joinUnit">Switch to ${un(uic)}</button></div>`;
    if (s.access === 'pending') body += `<h2>Waiting for approval</h2><div class="card"><p class="note" style="margin-top:0">Your request was sent to the leaders of <b>${un(s.me.uic)}</b>. This screen updates when one of them approves you. Nothing in the unit is visible until then.</p></div>`;
    else body += `<h2>Not in unit</h2><div class="card"><p class="note" style="margin-top:0">You are not in <b>${un(s.me.uic)}</b>. You may have been removed, or the request was not approved. Check your unit with your leaders.</p><button class="btn pri block" data-act="joinUnit">Request again</button></div>`;
    body += `<button class="btn danger block" data-act="leaveUnit" style="margin-top:22px">${s.access === 'pending' ? 'Cancel request' : 'Clear unit'}</button>`;
  } else {
    if (uic && uic !== s.me.uic) body += `<div class="card" style="margin-top:14px"><p class="note" style="margin-top:0">Your profile unit (<b>${un(uic)}</b>) is different from the unit you are connected to (<b>${un(s.me.uic)}</b>).</p><button class="btn pri block" data-act="joinUnit">Switch to ${un(uic)}</button></div>`;
    body += `<h2>Your unit${C.isUnitLeader() ? ' <small>unit leadership</small>' : ''}</h2><div class="card"><b>${un(s.me.uic)}</b></div>`;
    if (s.unit && !s.unit.verified) body += `<div class="card note a">This unit is waiting for the app owner to verify it. Until then nobody else can join and platoons cannot be created.</div>`;
    body += `<div class="list"><button class="row" data-go="#/unit"><div class="main"><b>Unit Directory</b><div class="sub">${s.people.length} in this unit</div></div><span class="chev">›</span></button></div>`;
    if (!s.platoon && s.unit && s.unit.verified) {
      if (!s.platoonsLoaded) body += empty('Loading platoons…');
      else body += s.platoons.length ? `<div class="list">${s.platoons.map(pl => `<div class="row"><div class="main"><b>${esc(pl.name)}</b><div class="sub">${esc(Object.values(pl.leaderInfo || {}).join(' · ') || 'No leaders listed')}</div></div><button class="btn pri" data-act="joinPlatoon" data-id="${pl.id}">Join</button></div>`).join('')}</div>` : empty('No platoons yet. Create the first one below.');
      body += `<h2>Create a platoon</h2><form data-form="platoon" class="card form">
        ${field({k:'name', l:'Platoon name', t:'select', req:1, o:PLATOON_NAMES.filter(n => !s.platoons.some(pl => pl.name === n))}, '')}
        ${field({k:'title', l:'Your role', t:'select', o:['Platoon Sergeant','Platoon Leader','Other leader']}, 'Platoon Sergeant')}
        <p class="note">You become a leader of this platoon. Anyone who joins it will alert you, and their profile will appear on your roster.</p>
        <button class="btn pri block" type="submit">Create platoon</button></form>`;
    } else if (s.platoon) {
      const pl = s.platoon, lead = C.isLeader();
      body += `<h2>Your platoon</h2><div class="card"><div style="font-size:20px;font-weight:700">${esc(pl.name)}</div><div class="note">${esc(Object.values(pl.leaderInfo || {}).join(' · '))}</div>
        <p class="note">${lead ? 'You are a leader here. New members alert you and appear on your Roster automatically.' : 'The platoon leaders were alerted when you joined.'}</p></div>`;
      if (lead) {
        const others = s.members.filter(m => m.uid !== s.user.uid);
        body += `<h2>Members <small>${others.length}</small></h2>` + (others.length ? `<div class="list">${others.map(m => `<div class="row"><div class="main"><b>${esc(nm(m))}${m.first ? ', ' + esc(m.first) : ''}</b><div class="sub">${esc(m.position || '')}${pl.leaders.includes(m.uid) ? ' · leader' : ''}</div></div>${pl.leaders.includes(m.uid) ? '' : `<button class="btn" data-act="makeLeader" data-id="${m.uid}">Make leader</button>`}<button class="btn danger" data-act="removeMember" data-id="${m.uid}">Remove</button></div>`).join('')}</div>` : empty('Nobody else has joined yet. Tell your soldiers to pick this unit and platoon.'));
      }
      body += `<button class="btn block" data-act="leavePlatoon">Leave platoon</button>`;
      if (lead) body += `<button class="btn danger block" data-act="deletePlatoon">Delete platoon</button>`;
    }
    body += `<button class="btn danger block" data-act="leaveUnit" style="margin-top:22px">Leave unit</button>`;
  }
  return {title:'Unit', back, body};
}
// ---------- Unit Leadership: approve joiners, manage the leadership group, remove people ----------
function viewLeadership(){
  const C = window.Cloud, s = C && C.S;
  if (!s || !C.isUnitLeader()) return {title:'Unit Leadership', back:'#/more', body: `<div style="margin-top:14px">${empty('Only Unit Leadership can open this. Unit leaders manage who is in the unit.')}</div>`};
  const me = s.user.uid, leaders = s.unit.leaders || [], info = s.unit.leaderInfo || {};
  let body = `<p class="note" style="margin:14px 4px 0">Any one leader can approve or deny a request. Leaders are alerted when the group changes.</p>`;
  body += `<h2>Join requests <small>${s.requests.length}</small></h2>` + (s.requests.length ? `<div class="list">${s.requests.map(r => `<div class="row"><div class="main"><b>${esc(nm(r))}${r.first ? ', ' + esc(r.first) : ''}</b><div class="sub">${esc([r.mos, r.phone, r.milEmail].filter(Boolean).join(' · ') || 'No details')}</div></div><button class="btn pri" data-act="approve" data-id="${esc(r.uid)}">Approve</button><button class="btn danger" data-act="deny" data-id="${esc(r.uid)}">Deny</button></div>`).join('')}</div>` : empty('No one is waiting.'));
  body += `<h2>Leadership group <small>${leaders.length}</small></h2><div class="list">${leaders.map(u => `<div class="row"><div class="main"><b>${esc(info[u] || 'Leader')}${u === me ? ' (you)' : ''}</b></div>${leaders.length > 1 ? `<button class="btn danger" data-act="removeLeader" data-id="${esc(u)}">Remove</button>` : ''}</div>`).join('')}</div>`;
  const cand = s.people.filter(p => !leaders.includes(p.uid));
  if (cand.length) body += `<h2>Add to leadership</h2><div class="list">${cand.map(p => `<div class="row"><div class="main"><b>${esc(nm(p))}${p.first ? ', ' + esc(p.first) : ''}</b><div class="sub">${esc(p.position || p.platoonName || '')}</div></div><button class="btn" data-act="addLeader" data-id="${esc(p.uid)}">Add</button></div>`).join('')}</div>`;
  const stale = C.inactive();
  body += `<h2>Not active in ${C.INACTIVE_DAYS}+ days <small>${stale.length}</small></h2>` + (stale.length ? `<div class="list">${stale.map(p => `<div class="row"><div class="main"><b>${esc(nm(p))}${p.first ? ', ' + esc(p.first) : ''}</b><div class="sub">Last seen ${esc(when(p.lastActiveMs))}</div></div>${leaders.includes(p.uid) ? '' : `<button class="btn danger" data-act="removeFromUnit" data-id="${esc(p.uid)}">Remove</button>`}</div>`).join('')}</div>` : empty('Everyone has been active.'));
  const others = s.people.filter(p => !leaders.includes(p.uid) && p.uid !== me && !stale.includes(p));
  if (others.length) body += `<h2>Remove someone</h2><div class="list">${others.map(p => `<div class="row"><div class="main"><b>${esc(nm(p))}${p.first ? ', ' + esc(p.first) : ''}</b></div><button class="btn danger" data-act="removeFromUnit" data-id="${esc(p.uid)}">Remove</button></div>`).join('')}</div>`;
  body += `<h2>Activity log</h2>` + (s.log.length ? `<div class="list">${s.log.map(l => `<div class="row"><div class="main"><b>${esc(l.text)}</b><div class="sub">${esc(l.by || '')} · ${esc(when(l.atMs))}</div></div></div>`).join('')}</div>` : empty('Nothing yet.'));
  return {title:'Unit Leadership', back:'#/more', body};
}
// ---------- App owner: verify brand-new units ----------
function viewOwner(){
  const C = window.Cloud, s = C && C.S;
  if (!s || !s.isOwner) return {title:'Owner', back:'#/more', body: `<div style="margin-top:14px">${empty('Not available.')}</div>`};
  const body = `<p class="note" style="margin:14px 4px 0">A new unit is verified once. Confirm with someone you know in that unit that the person who created it really belongs there, then verify it.</p>
    <h2>Units waiting <small>${s.unverified.length}</small></h2>` + (s.unverified.length ? `<div class="list">${s.unverified.map(u => `<div class="row"><div class="main"><b>${esc(unitName(u.uic))}</b><div class="sub">${esc(unitById(u.uic) ? unitById(u.uic).group + ' · ' : '')}Started by ${esc(Object.values(u.leaderInfo || {}).join(' · ') || 'unknown')}</div></div><button class="btn pri" data-act="verifyUnit" data-id="${esc(u.uic)}">Verify</button><button class="btn danger" data-act="rejectUnit" data-id="${esc(u.uic)}">Reject</button></div>`).join('')}</div>` : empty('No units are waiting.'));
  return {title:'Owner', back:'#/more', body};
}
function viewInbox(){
  const C = window.Cloud, items = C ? C.S.inbox : [];
  const al = alerts();
  let body = al.length ? `<h2>Needs attention <small>${al.length}</small></h2><div class="list">${al.map(alertRowX).join('')}</div>` : '';
  body += items.length ? `<h2>From your unit</h2><div class="list">${items.map(i => `<div class="row"><span class="dot ${i.read ? '' : 'blue'}" style="${i.read ? 'background:var(--line)' : ''}"></span><button class="main" data-act="readItem" data-id="${i.id}" style="background:none;border:0;color:inherit;font:inherit;text-align:left;padding:0;cursor:pointer;${i.read ? 'opacity:.6' : ''}"><b>${esc(i.text)}</b><div class="sub">${esc(when(i.createdAtMs))}</div></button><button type="button" class="x" data-act="clearItem" data-id="${i.id}" aria-label="Clear">×</button></div>`).join('')}</div>` + `<button class="btn block" data-act="markAllRead">Mark all read</button>`
    : (al.length ? '' : `<div style="margin-top:14px">${empty(C && C.S.user ? 'No alerts yet. You will be alerted here when someone joins your platoon.' : OFFLINE ? 'No alerts. Nothing needs attention.' : 'Sign in to receive alerts.')}</div>`);
  if (al.length || items.length) body += `<button class="btn danger block" data-act="clearAll">Clear all alerts</button>`;
  return {title:'Alerts', body};
}
// Copy new platoon members' profiles into the leader's local roster (private leader data stays local).
function syncRoster(){
  const C = window.Cloud; if (!C) return;
  const st = C.S; if (!st.user || !st.platoon || !C.isLeader()) return;
  let changed = false;
  for (const m of st.members) {
    if (m.uid === st.user.uid) continue;
    const f = {}; ['rank','first','last','mos','phone','email','milEmail'].forEach(k => { if (m[k]) f[k] = m[k]; });
    const sv = st.shared && st.shared[m.uid] && st.shared[m.uid].sections && st.shared[m.uid].sections.service;   // duty position comes from I Love Me, if shared
    if (sv && sv.position) f.position = sv.position;
    const s = db.soldiers.find(x => x.cloudUid === m.uid);
    if (!s) { db.soldiers.push(Object.assign({id: uid(), cloudUid: m.uid, status:'Present', squad:''}, f)); changed = true; }
    else for (const k in f) if (s[k] !== f[k]) { s[k] = f[k]; changed = true; }
  }
  if (changed) save();
}
// ---------- sign-in gate: nothing else is shown until the person is signed in ----------
const gate = { mode:'in', busy:false, start:Date.now(), email:'' };
window.__wasGated = true;
const isGated = () => !OFFLINE && !(window.Cloud && Cloud.S.ready && Cloud.S.user);
function gateMsg(t, ok){ const el = $('#gateMsg'); if (el) { el.textContent = t || ''; el.className = 'gate-msg' + (ok ? ' ok' : ''); } }
function gateBusy(b){ gate.busy = b; const bt = $('#gateBtn'); if (bt) bt.disabled = b; }
function gateShell(inner){ return `<div class="gate"><div class="gate-logo">GB</div><h1>The Green Book</h1>${inner}</div>`; }
function viewGate(){
  if (!window.Cloud) {
    if (Date.now() - gate.start > 8000) return gateShell(`<p class="note">Could not connect. Check your signal and try again.</p><button class="btn pri block" data-act="reload">Try again</button>`);
    return gateShell(`<p class="note">Loading…</p>`);
  }
  if (!Cloud.S.ready || Cloud.S.user) return gateShell(`<p class="note">Loading…</p>`);
  const m = gate.mode;
  const heading = {in:'Sign in to continue', up:'Create your account', reset:'Reset your password'}[m];
  const btn = {in:'Sign in', up:'Create account', reset:'Send reset email'}[m];
  let body = `<p class="gate-sub">${heading}</p>`;
  if (m === 'reset') body += `<p class="note" style="text-align:center">Enter the email you signed up with and we will send you a link to choose a new password.</p>`;
  body += `<form id="gateForm" data-form="gate" class="card form" novalidate>
    ${field({k:'email', l:'Email', t:'email', ac:'email'}, gate.email)}
    ${m === 'reset' ? '' : field({k:'password', l:m === 'up' ? 'Password (8 or more characters)' : 'Password', t:'password', ac: m === 'up' ? 'new-password' : 'current-password'}, '')}
    ${m === 'up' ? field({k:'confirm', l:'Confirm password', t:'password', ac:'new-password'}, '') : ''}
    <div id="gateMsg" class="gate-msg" role="alert"></div>
    <button id="gateBtn" class="btn pri block" type="submit">${btn}</button></form>`;
  const link = (mode, label) => `<button class="btn ghost" type="button" data-act="gateMode" data-mode="${mode}">${label}</button>`;
  body += `<div class="gate-links">${m === 'in' ? link('up', 'Create an account') + link('reset', 'Forgot password?') : m === 'up' ? link('in', 'Already have an account? Sign in') : link('in', 'Back to sign in')}</div>`;
  body += `<p class="note" style="text-align:center;margin-top:22px">Only your profile is shared with your unit. Your leader's book stays on this phone.</p>`;
  return gateShell(body);
}
async function gateSubmit(o){
  if (gate.busy) return;
  const m = gate.mode; gate.email = o.email || '';
  if (!o.email) return gateMsg('Enter your email address.');
  if (m !== 'reset' && !o.password) return gateMsg('Enter your password.');
  if (m === 'up') {
    if (o.password.length < 8) return gateMsg('Your password needs 8 or more characters.');
    if (o.password !== o.confirm) return gateMsg('The two passwords do not match.');
  }
  gateMsg(''); gateBusy(true);
  try {
    if (m === 'in') await Cloud.signIn(o.email, o.password);
    else if (m === 'up') await Cloud.signUp(o.email, o.password);
    else {
      try { await Cloud.resetPw(o.email); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
      gateMsg('If an account exists for that email, a reset link is on its way. Check your spam folder too.', true);
    }
  } catch (e) { gateMsg(Cloud.msg(e)); }
  gateBusy(false);
}
if (!OFFLINE) setTimeout(() => { if (!window.Cloud) render(false); }, 8500);

// ---------- required profile setup: new accounts fill in the basics before anything else ----------
const REQUIRED = ['rank','first','last','mos','phone','milEmail','email','uic'];
function profileComplete(){ return REQUIRED.every(k => String(db.profile[k] || '').trim()) && !!unitById(db.profile.uic); }
// A profile on this phone belongs to the account that is signed in. A different account starts blank;
// on a new phone the profile is restored from the online copy.
function claimProfile(){
  const C = window.Cloud, u = C.S.user.uid;
  if (db.profile.uid && db.profile.uid !== u) { db.profile = {}; db.me = { contacts: [] }; db.settings.counselor = ''; save(); }   // a different account never inherits someone's private details
  const me = C.S.me;
  if (me) for (const k of ['rank','first','last','position','mos','phone','milEmail','email','uic']) if (!db.profile[k] && me[k]) db.profile[k] = me[k];
  if (db.profile.uic && !unitById(db.profile.uic)) { db.profile.uic = ''; save(); }   // an old typed UIC is not on the official list: choose a unit instead
  if (db.profile.uid !== u) { db.profile.uid = u; save(); }
}
function viewProfileSetup(){
  const fields = PROFILE_FIELDS.filter(f => REQUIRED.includes(f.k));
  return `<div class="gate" style="max-width:440px"><div class="gate-logo">GB</div><h1>Welcome</h1><p class="gate-sub">Set up your profile</p>
    <p class="note" style="text-align:center">Fill in the basics and pick your unit to continue. Once a leader of your unit approves you, everyone in the unit can see these details.</p>
    <form id="setupForm" data-form="setup" class="card form">${fields.map(f => field(f, db.profile[f.k])).join('')}
      <div id="setupMsg" class="gate-msg" role="alert"></div>
      <button class="btn pri block" type="submit">Save and continue</button></form>
    <button class="btn ghost" data-act="signOut" style="margin-top:10px">Sign out</button></div>`;
}

window.onCloudChange = () => {
  popNewAlerts();
  const g = isGated();
  if (g !== window.__wasGated) {
    window.__wasGated = g; gate.mode = 'in'; gate.email = ''; gate.busy = false;   // next visit to the gate starts at Sign in
    if (document.activeElement) document.activeElement.blur();
    render(true); return;
  }
  if (g) { if (!$('#gateBtn')) render(false); return; }   // on the sign-in screen, leave the form alone
  syncRoster();
  if ($('#setupForm') || $('form[data-form=profile]')) return;   // never wipe a half-filled profile form
  const el = document.activeElement;
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
  render(false);
};
// ---------- "I Love Me": each person's own deeper record. Private, saved on this phone only. ----------
const ME_SECTIONS = [
  {id:'personal', title:'Personal', fields:[
    {k:'dob', l:'Date of birth', t:'date'},
    {k:'address', l:'Home address', t:'area'}]},
  {id:'contacts', title:'Emergency contacts', special:true},
  {id:'family', title:'Family', fields:[
    {k:'marital', l:'Marital status', t:'select', o:['Single','Married','Divorced','Separated','Widowed']},
    {k:'spouse', l:'Spouse'},
    {k:'spousePhone', l:'Spouse phone', t:'tel'},
    {k:'children', l:'Children (names and ages)', t:'area'},
    {k:'familyNotes', l:'Other dependents / family notes', t:'area'}]},
  {id:'service', title:'Service dates', fields:[
    {k:'position', l:'Duty position', ph:'e.g. Platoon Sergeant'},
    {k:'basd', l:'Entered service (BASD)', t:'date'},
    {k:'dor', l:'Date of rank', t:'date'},
    {k:'arrived', l:'Arrived at this unit', t:'date'},
    {k:'ets', l:'ETS', t:'date'}]},
  {id:'mos', title:'MOS & skills', fields:[
    {k:'pmos', l:'Primary MOS'},
    {k:'skill', l:'Skill level', t:'select', o:['10','20','30','40','50']},
    {k:'amos', l:'Additional MOS / ASI / SQI', t:'area'},
    {k:'certs', l:'Certifications & licenses', t:'area'}]},
  {id:'fitness', title:'Fitness & weapons', fields:[
    {k:'aft', l:'AFT total score', t:'number'},
    {k:'aftDate', l:'AFT date', t:'date'},
    {k:'height', l:'Height (inches)', t:'number'},
    {k:'weight', l:'Weight (lbs)', t:'number'},
    {k:'weaponType', l:'Weapon', ph:'e.g. M4, M17'},
    {k:'weapon', l:'Qualification', t:'select', o:['Expert','Sharpshooter','Marksman','Unqualified']},
    {k:'weaponScore', l:'Score', t:'number'},
    {k:'qualDate', l:'Qualification date', t:'date'}]},
  {id:'medical', title:'Health assessment', fields:[
    {k:'pha', l:'Last health assessment (PHA) date', t:'date'}]},
  {id:'career', title:'Education, awards & goals', fields:[
    {k:'schools', l:'Military schools & courses', t:'area'},
    {k:'civEd', l:'Civilian education', t:'area'},
    {k:'awards', l:'Awards & decorations', t:'area'},
    {k:'goals', l:'Goals', t:'area'}]},
  {id:'notes', title:'Private notes', fields:[{k:'notes', l:'Notes to myself', t:'area'}]}
];
const CONTACT_FIELDS = [
  {k:'name', l:'Name', req:1},
  {k:'relation', l:'Relationship', t:'select', o:['Spouse','Parent','Sibling','Child','Grandparent','Friend','Other'], req:1},
  {k:'phone', l:'Phone', t:'tel', req:1, ac:'off'},
  {k:'phone2', l:'Second phone', t:'tel'},
  {k:'email', l:'Email', t:'email'},
  {k:'primary', l:'Primary next of kin', t:'select', o:['Yes','No']},
  {k:'address', l:'Address', t:'area'}
];
// Which I Love Me sections go to the soldier's platoon leaders. Emergency contacts and service dates start on. Private notes never leave the phone.
const shareOn = id => id !== 'notes' && !!Object.assign({contacts:true, service:true}, db.me.share)[id];
window.db_shared = () => {
  const o = {}; if (!mineHere()) return null;   // not this person's phone data yet: share nothing, change nothing
  for (const sec of ME_SECTIONS) {
    if (!shareOn(sec.id)) continue;
    if (sec.special) {
      const cs = db.me.contacts.map(c => { const x = {}; CONTACT_FIELDS.forEach(f => { if (c[f.k]) x[f.k] = c[f.k]; }); return x; });
      if (cs.length) o.contacts = cs;
    } else {
      const v = {}; sec.fields.forEach(f => { if (db.me[f.k]) v[f.k] = db.me[f.k]; });
      if (Object.keys(v).length) o[sec.id] = v;
    }
  }
  return o;
};
const syncShare = () => { if (window.Cloud && Cloud.syncShared) Cloud.syncShared().catch(() => {}); };
function viewMeShare(){
  const C = window.Cloud, inPlatoon = !!(C && C.S.platoon);
  const secs = ME_SECTIONS.filter(s => s.id !== 'notes');
  const body = `<p class="note" style="margin:14px 4px 0">${inPlatoon ? `Your platoon leaders (${esc(C.S.platoon.name)}) can see only the sections you turn on. Turning one off removes it from the shared copy right away.` : 'You are not in a platoon yet. Nothing is shared until you join one. Then only your platoon leaders can see the sections you turn on.'} Private notes never leave this phone.</p>
    <form data-form="meshare"><div class="card form" style="margin-top:14px">${secs.map(s => field({k:s.id, l:s.title, t:'select', o:['Share','Do not share']}, shareOn(s.id) ? 'Share' : 'Do not share')).join('')}</div>
    <button class="btn pri block" type="submit">Save</button></form>`;
  return {title:'Sharing', back:'#/me', body};
}
// The leader's view of what one soldier chose to share.
function sharedBlock(cloudUid){
  const sh = window.Cloud && Cloud.S.shared && Cloud.S.shared[cloudUid]; if (!sh || !sh.sections) return '';
  let out = '';
  for (const sec of ME_SECTIONS) {
    const d = sh.sections[sec.special ? 'contacts' : sec.id]; if (!d) continue;
    if (sec.special) {
      out += `<h2>${esc(sec.title)}</h2><div class="list">${d.map(c => `<div class="row"><div class="main"><b>${esc(c.name || '')}${c.primary === 'Yes' ? ' ★' : ''}</b><div class="sub">${esc([c.relation, c.phone, c.phone2].filter(Boolean).join(' · '))}</div></div>${c.phone ? `<a class="btn" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}">Call</a>` : ''}</div>`).join('')}</div>`;
    } else {
      const rows = sec.fields.filter(f => d[f.k]).map(f => `<div><dt>${esc(f.l)}</dt><dd>${fmtVal(f, d[f.k])}</dd></div>`);
      if (rows.length) out += `<h2>${esc(sec.title)}</h2><div class="card kv">${rows.join('')}</div>`;
    }
  }
  return out ? `<h2 style="margin-top:22px">Shared by ${esc(nm(getS_cloud(cloudUid)))} <small>I Love Me</small></h2><p class="note" style="margin:0 4px">Only the sections this soldier chose to share. Updated ${esc(when(sh.updatedMs))}.</p>${out}` : '';
}
const getS_cloud = u => db.soldiers.find(x => x.cloudUid === u) || {};
function span(iso0){
  const a = pd(iso0), t = today(); let m = (t.getFullYear() - a.getFullYear()) * 12 + (t.getMonth() - a.getMonth());
  if (t.getDate() < a.getDate()) m--;
  if (m < 0) return ''; const y = Math.floor(m / 12);
  return (y ? y + ' yr ' : '') + (m % 12) + ' mo';
}
function meAlerts(){
  const m = db.me, out = [], go = id => '#/me/edit/' + id;
  if (!db.me.contacts.length) out.push({lvl:'amber', t:'Emergency contacts', sub:'No emergency contact on file', go:'#/me/contact/new'});
  if (m.ets) { const d = daysUntil(m.ets); if (d < 0) out.push({lvl:'red', t:'ETS', sub:`Date passed ${-d} days ago (${mil(m.ets)})`, go:go('service')}); else if (d <= 180) out.push({lvl: d <= 90 ? 'red' : 'amber', t:'ETS', sub:`In ${d} days (${mil(m.ets)})`, go:go('service')}); }
  if (!m.aftDate) out.push({lvl:'amber', t:'AFT', sub:'No AFT recorded', go:go('fitness')});
  else { const d = daysSince(m.aftDate); if (d > 180) out.push({lvl:'red', t:'AFT', sub:`Last AFT was ${d} days ago`, go:go('fitness')}); }
  if (!m.qualDate) out.push({lvl:'amber', t:'Weapon qualification', sub:'No qualification recorded', go:go('fitness')});
  else { const d = daysSince(m.qualDate); if (d > 365) out.push({lvl:'red', t:'Weapon qualification', sub:`Last qualified ${d} days ago`, go:go('fitness')}); }
  if (m.pha) { const d = daysSince(m.pha); if (d > 365) out.push({lvl:'amber', t:'Health assessment (PHA)', sub:`Last one was ${d} days ago`, go:go('medical')}); }
  if (m.dob) { const d = nextBday(m.dob); if (d <= 7) out.push({lvl:'blue', t:'Birthday', sub: d === 0 ? 'Today!' : `In ${d} days`, go:go('personal')}); }
  const order = {red:0, amber:1, blue:2};
  return out.sort((a,b) => order[a.lvl] - order[b.lvl]);
}
function viewMe(){
  const p = db.profile, m = db.me;
  let body = `<div class="card hero"><div class="nm">${esc([p.rank, p.first, p.last].filter(Boolean).join(' ') || 'Me')}</div>
    <div class="ps">${esc([m.position, p.mos, p.unit].filter(Boolean).join(' · ') || 'Basic profile')}</div>
    <div class="qa"><button class="btn" data-go="#/profile">Edit basic profile</button></div></div>
    <p class="note" style="margin:10px 4px 0">Saved on this phone and included in your backup. ${OFFLINE ? 'Nothing is sent anywhere.' : 'Your unit never sees it. Your platoon leaders see only the sections you choose to share.'}</p>
    ${OFFLINE ? '' : `<button class="row" data-go="#/me/share" style="margin-top:10px"><div class="main"><b>Sharing with platoon leaders</b><div class="sub">${esc(ME_SECTIONS.filter(s => s.id !== 'notes' && shareOn(s.id)).map(s => s.title).join(', ') || 'Nothing shared')}</div></div><span class="chev">›</span></button>`}`;
  const al = meAlerts();
  if (al.length) body += `<h2>Needs attention <small>${al.length}</small></h2><div class="list">${al.map(alertRowX).join('')}</div>`;
  for (const sec of ME_SECTIONS) {
    if (sec.special) {
      body += `<h2>${esc(sec.title)} <button class="btn" data-go="#/me/contact/new">+ Add</button></h2>`;
      body += m.contacts.length ? `<div class="list">${m.contacts.map(c => `<button class="row" data-go="#/me/contact/${c.id}"><div class="main"><b>${esc(c.name)}${c.primary === 'Yes' ? ' ★' : ''}</b><div class="sub">${esc([c.relation, c.phone].filter(Boolean).join(' · '))}</div></div>${c.phone ? `<a class="btn" href="tel:${esc(c.phone.replace(/[^\d+]/g, ''))}" data-act="stop">Call</a>` : ''}<span class="chev">›</span></button>`).join('')}</div>` : empty('No emergency contacts yet. Add as many as you like.');
      continue;
    }
    const rows = [];
    for (const f of sec.fields) { const v = m[f.k]; if (v) rows.push(`<div><dt>${esc(f.l)}</dt><dd>${fmtVal(f, v)}</dd></div>`); }
    if (sec.id === 'service') {
      if (m.basd && span(m.basd)) rows.push(`<div><dt>Time in service</dt><dd>${esc(span(m.basd))}</dd></div>`);
      if (m.dor && span(m.dor)) rows.push(`<div><dt>Time in grade</dt><dd>${esc(span(m.dor))}</dd></div>`);
    }
    body += `<h2>${esc(sec.title)} <button class="btn" data-go="#/me/edit/${sec.id}">Edit</button></h2>` + (rows.length ? `<div class="card kv">${rows.join('')}</div>` : empty('Nothing added yet.'));
  }
  return {title:'I Love Me', body};
}
function viewMeEdit(sid){
  const sec = ME_SECTIONS.find(s => s.id === sid && !s.special); if (!sec) return notFound();
  const body = `<form data-form="mesec" data-sid="${sid}"><div class="card form" style="margin-top:14px">${sec.fields.map(f => field(f, db.me[f.k])).join('')}</div>
    <button class="btn pri block" type="submit">Save</button></form>`;
  return {title:sec.title, back:'#/me', body};
}
function viewContactForm(id){
  const c = id ? db.me.contacts.find(x => x.id === id) : {primary: db.me.contacts.length ? 'No' : 'Yes'};
  if (!c) return notFound();
  const body = `<form data-form="mecontact" data-id="${id || ''}"><div class="card form" style="margin-top:14px">${CONTACT_FIELDS.map(f => field(f, c[f.k])).join('')}</div>
    <button class="btn pri block" type="submit">Save</button>
    ${id ? `<button class="btn danger block" type="button" data-act="delContact" data-id="${id}">Delete contact</button>` : ''}</form>`;
  return {title: id ? c.name : 'New Contact', back:'#/me', body};
}

// ---------- unit directory: basic profiles of everyone approved into the same unit ----------
function peopleSorted(){
  return [...(window.Cloud ? Cloud.S.people : [])].sort((a,b) => rankIdx(b.rank) - rankIdx(a.rank) || (a.last||'').localeCompare(b.last||''));
}
function viewUnit(){
  const s = window.Cloud && Cloud.S;
  if (!s || s.access !== 'approved') return {title:'Unit Directory', back:'#/account', body: `<div style="margin-top:14px">${empty('You need to be approved into a unit first.<br><br><button class="btn pri" data-go="#/account">Go to Unit</button>')}</div>`};
  const ppl = peopleSorted(), groups = {};
  ppl.forEach(p => (groups[p.platoonName || 'No platoon yet'] = groups[p.platoonName || 'No platoon yet'] || []).push(p));
  let body = ppl.length > 6 ? `<input class="search" id="rq" type="search" placeholder="Search name, MOS, platoon…">` : '';
  for (const [g, arr] of Object.entries(groups)) {
    body += `<div class="grp"><h2>${esc(g)} <small>${arr.length}</small></h2><div class="list">${arr.map(p => {
      const srch = [p.rank, p.first, p.last, p.mos, p.position, p.platoonName].join(' ').toLowerCase();
      return `<button class="row" data-go="#/person/${esc(p.uid)}" data-s="${esc(srch)}"><div class="main"><b>${esc(nm(p))}</b>${p.first ? ', ' + esc(p.first) : ''}<div class="sub">${esc([p.position, p.mos].filter(Boolean).join(' · ') || '—')}</div></div><span class="chev">›</span></button>`;
    }).join('')}</div></div>`;
  }
  if (!ppl.length) body += `<div style="margin-top:14px">${empty('Nobody is listed yet.')}</div>`;
  return {title:'Unit Directory', back:'#/account', body: `<p class="note" style="margin:14px 4px 0">${esc(unitName(s.me.uic))}</p>` + body};
}
function viewPerson(uid){
  const p = (window.Cloud ? Cloud.S.people : []).find(x => x.uid === uid);
  if (!p) return {title:'Not found', back:'#/unit', body: `<div style="margin-top:14px">${empty('That person is no longer in the unit.')}</div>`};
  const ph = (p.phone || '').replace(/[^\d+]/g, '');
  const rows = [['Rank', p.rank], ['MOS', p.mos], ['Duty position', p.position], ['Platoon', p.platoonName], ['Phone', p.phone && `<a href="tel:${esc(ph)}">${esc(p.phone)}</a>`],
    ['Military email', p.milEmail && `<a href="mailto:${esc(p.milEmail)}">${esc(p.milEmail)}</a>`], ['Civilian email', p.email && `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`]]
    .filter(r => r[1]).map(r => `<div><dt>${r[0]}</dt><dd>${['Phone','Military email','Civilian email'].includes(r[0]) ? r[1] : esc(r[1])}</dd></div>`).join('');
  const body = `<div class="card hero"><div class="nm">${esc(nm(p))}${p.first ? ', ' + esc(p.first) : ''}</div><div class="ps">${esc([p.position, p.platoonName].filter(Boolean).join(' · ') || 'No platoon yet')}</div>
    ${ph || p.milEmail || p.email ? `<div class="qa">${ph ? `<a class="btn" href="tel:${esc(ph)}">Call</a><a class="btn" href="sms:${esc(ph)}">Text</a>` : ''}${p.milEmail || p.email ? `<a class="btn" href="mailto:${esc(p.milEmail || p.email)}">Email</a>` : ''}</div>` : ''}</div>
    <div class="card kv" style="margin-top:14px">${rows}</div>`;
  return {title: nm(p), back:'#/unit', body};
}
function chainSorted(){ return [...db.chain].sort((a,b) => (a.order||0) - (b.order||0)); }
function viewChain(){
  const p = db.profile, me = [p.rank, p.last].filter(Boolean).join(' ');
  const rows = chainSorted().map(c => `<button class="row" data-go="#/chain/${c.id}"><div class="main"><b>${esc(c.role)}</b><div class="sub">${esc(c.name || 'Not set — tap to add')}</div></div>${c.phone ? `<a class="btn" href="tel:${esc(c.phone.replace(/[^\d+]/g,''))}" data-act="stop">Call</a>` : ''}<span class="chev">›</span></button>`);
  const mine = `<div class="row" style="border-top:0;background:var(--card2)"><span class="dot" style="background:var(--acc)"></span><div class="main"><b>${esc(db.me.position || 'You')}</b><div class="sub">${esc(me || 'Set up your profile')}${p.uic ? ' · ' + esc(unitName(p.uic)) : ''} · you</div></div></div>`;
  const subs = sortSoldiers(db.soldiers).filter(s => s.position && /leader|sergeant|sgt|ldr/i.test(s.position)).map(s => `<button class="row" data-go="#/soldier/${s.id}"><div class="main"><b>${esc(s.position)}</b><div class="sub">${esc(nm(s))}</div></div><span class="chev">›</span></button>`);
  let body = `<h2>Above you</h2><div class="list">${rows.join('')}</div>`;
  body += `<h2>You</h2><div class="list">${mine}</div>`;
  body += `<h2>Your leaders</h2>` + (subs.length ? `<div class="list">${subs.join('')}</div>` : empty('Soldiers on your roster whose duty position includes "leader" or "sergeant" show up here.'));
  body += `<button class="btn block" data-go="#/chain/new">+ Add position</button>`;
  body += `<p class="note" style="margin-top:18px">Fill in who is above you. When unit connections are added, this will fill in automatically from people in your unit.</p>`;
  return {title:'Chain of Command', back:'#/home', body};
}
function viewChainForm(id){
  const c = id ? db.chain.find(x => x.id === id) : {order: (Math.max(0, ...db.chain.map(x => x.order || 0)) + 1)};
  if (!c) return notFound();
  const fields = [{k:'role', l:'Position', req:1, ph:'e.g. Company Commander'}, {k:'name', l:'Name', ph:'e.g. CPT Smith'}, {k:'phone', l:'Phone', t:'tel'}, {k:'order', l:'Order (1 = top of chain)', t:'number'}];
  const body = `<form data-form="chain" data-id="${id || ''}"><div class="card form" style="margin-top:14px">${fields.map(f => field(f, c[f.k])).join('')}</div>
    <button class="btn pri block" type="submit">Save</button>
    ${id ? `<button class="btn danger block" type="button" data-act="delChain" data-id="${id}">Remove position</button>` : ''}</form>`;
  return {title: id ? c.role : 'New Position', back:'#/chain', body};
}

function viewMore(){
  const notes = [...db.notes].sort((a,b) => (b.updated||0) - (a.updated||0));
  const p = db.profile, pn = [p.rank, p.first, p.last].filter(Boolean).join(' ');
  const signedIn = window.Cloud && Cloud.S.user;
  let body = signedIn ? `<div class="card" style="margin-top:14px;display:flex;align-items:center;gap:10px"><div class="main" style="flex:1;min-width:0"><b>Signed in</b><div class="note" style="overflow:hidden;text-overflow:ellipsis">${esc(Cloud.S.user.email)}</div></div><button class="btn danger" data-act="signOut">Sign out</button></div>` : '';
  body += `<h2>Profile</h2><div class="list">
      <button class="row" data-go="#/profile"><div class="main"><b>${esc(pn || 'Set up your profile')}</b><div class="sub">${esc([db.me.position, p.uic ? unitName(p.uic) : ''].filter(Boolean).join(' · ') || 'Name, rank and unit')}</div></div><span class="chev">›</span></button>
      ${window.Cloud && Cloud.isUnitLeader() ? `<button class="row" data-go="#/leadership"><div class="main"><b>Unit Leadership</b><div class="sub">${Cloud.S.requests.length ? Cloud.S.requests.length + ' waiting for approval' : 'Approve joiners, manage leaders'}</div></div>${Cloud.S.requests.length ? `<span class="pill r">${Cloud.S.requests.length}</span>` : ''}<span class="chev">›</span></button>` : ''}
      ${window.Cloud && Cloud.S.isOwner && Cloud.S.unverified.length ? `<button class="row" data-go="#/owner"><div class="main"><b>Owner: verify units</b><div class="sub">${Cloud.S.unverified.length ? Cloud.S.unverified.length + ' waiting' : 'No units waiting'}</div></div>${Cloud.S.unverified.length ? `<span class="pill r">${Cloud.S.unverified.length}</span>` : ''}<span class="chev">›</span></button>` : ''}
    </div>`;
  body += `<h2>Notes <button class="btn" data-go="#/note/new">+ New</button></h2>`;
  body += notes.length ? `<div class="list">${notes.map(n => `<button class="row" data-go="#/note/${n.id}"><div class="main"><b>${esc(n.title || 'Untitled')}</b><div class="sub">${esc((n.body || '').slice(0,80))}</div></div><span class="chev">›</span></button>`).join('')}</div>` : empty('Meeting notes, training schedules, key info.');
  const pushOn = !!db.settings.push && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  const light = db.settings.theme === 'light';
  body += `<h2>Settings</h2><div class="card">
      ${OFFLINE ? '' : `      <div class="sw"><div class="main" style="flex:1"><b>Push notifications</b><div class="note" style="margin:2px 0 0">${pushOn ? 'On. New alerts pop up while the app is open.' : typeof Notification === 'undefined' ? 'Not supported on this browser.' : 'Off'}</div></div><button class="btn ${pushOn ? '' : 'pri'}" data-act="togglePush">${pushOn ? 'Turn off' : 'Turn on'}</button></div>
      <p class="note" style="margin:10px 0 0">Alerts reach you while the app is open. Alerts while it is fully closed need an online sending service this free setup does not have yet. On iPhone, add the app to your Home Screen first.</p>`}
      <div class="note" style="margin:16px 0 8px"><b>Background</b></div>
      <div class="seg"><button class="btn ${light ? '' : 'on'}" data-act="setTheme" data-theme="dark">Dark</button><button class="btn ${light ? 'on' : ''}" data-act="setTheme" data-theme="light">Light</button></div>
      <button class="btn danger block" data-act="${OFFLINE ? 'eraseAll' : 'deleteAccount'}" style="margin-top:18px">${OFFLINE ? 'Erase all data' : 'Delete account'}</button></div>`;  body += `<h2>Backup</h2><div class="card">
      <p class="note" style="margin-top:0">Your data lives <b>only on this phone</b>. Export a backup regularly and save it to Files or iCloud. If you clear Safari's website data, it is erased.</p>
      <button class="btn pri block" data-act="exportData">Export backup</button>
      <button class="btn block" data-act="importData">Restore from backup</button></div>`;
  body += `<h2>OPSEC / PII</h2><div class="card note">Do <b>not</b> store SSNs, DoD ID numbers, medical diagnoses, or any classified or CUI information. Keep entries to what a leader's book needs. Lock your phone with a passcode or Face ID.</div>`;
  body += `<p class="note" style="text-align:center;margin-top:24px">The Green Book · ${db.soldiers.length} soldiers</p>`;
  return {title:'More', body};
}

function viewNote(id){
  const n = id ? db.notes.find(x => x.id === id) : {};
  if (!n) return notFound();
  const body = `<form data-form="note" data-id="${id || ''}"><div class="card form" style="margin-top:14px">
    ${field({k:'title', l:'Title'}, n.title)}
    <label class="fld"><span>Note</span><textarea name="body" rows="14">${esc(n.body)}</textarea></label></div>
    <button class="btn pri block" type="submit">Save</button>
    ${id ? `<button class="btn danger block" type="button" data-act="delNote" data-id="${id}">Delete note</button>` : ''}</form>`;
  return {title: id ? 'Note' : 'New Note', back:'#/more', body};
}

function notFound(){ return {title:'Not found', back:'#/home', body: `<div style="margin-top:14px">${empty('That item no longer exists.')}</div>`}; }

// ---------- router ----------
let prevHash = null;
function parts(){ return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean); }
function render(scroll){
  const gated = isGated();
  if (!gated && !OFFLINE) claimProfile();
  const setup = !gated && !OFFLINE && !profileComplete();
  document.body.classList.toggle('gate-on', gated || setup);
  if (gated || setup) {
    $('#hdr').innerHTML = ''; $('#view').innerHTML = gated ? viewGate() : viewProfileSetup();
    document.title = (gated ? 'Sign in' : 'Set up profile') + ' · The Green Book';
    if (scroll) window.scrollTo(0, 0);
    return;
  }
  let [a = 'home', b, c] = parts();
  if (OFFLINE && ['account','unit','person','leadership','owner'].includes(a)) a = 'home';
  let v;
  switch (a) {
    case 'roster': v = viewRoster(); break;
    case 'soldier': v = b === 'new' ? viewSoldierForm(null) : c === 'edit' ? viewSoldierForm(b) : viewSoldier(b); break;
    case 'counsel': v = b === 'new' ? viewCounselForm(c) : viewCounselList(); break;
    case 'tasks': v = viewTasks(); break;
    case 'calendar': v = b === 'new' ? viewDrillForm(null, c) : b ? viewDrillForm(b) : viewCalendar(); break;
    case 'perstat': v = viewPerstat(); break;
    case 'more': v = viewMore(); break;
    case 'profile': v = viewProfile(); break;
    case 'account':
      if (window.Cloud && Cloud.S.access === 'approved' && !Cloud.S.platoon && !Cloud.S.platoonsLoaded) Cloud.loadPlatoons().catch(e => { Cloud.S.platoonsLoaded = true; Cloud.S.error = Cloud.msg(e); });
      v = viewAccount(); break;
    case 'inbox': v = viewInbox(); break;
    case 'me': v = b === 'share' ? viewMeShare() : b === 'edit' ? viewMeEdit(c) : b === 'contact' ? viewContactForm(c === 'new' ? null : c) : viewMe(); break;
    case 'unit': v = viewUnit(); break;
    case 'leadership': v = viewLeadership(); break;
    case 'owner': v = viewOwner(); break;
    case 'person': v = viewPerson(b); break;
    case 'chain': v = b === 'new' ? viewChainForm(null) : b ? viewChainForm(b) : viewChain(); break;
    case 'note': v = viewNote(b === 'new' ? null : b); break;
    default: v = viewHome();
  }
  const tab = {soldier:'home', roster:'home', tasks:'home', perstat:'home', note:'more', profile:'more', chain:'home', counsel:'home', calendar:'calendar', account:'home', inbox:'inbox', unit:'home', person:'more', leadership:'more', owner:'more'}[a] || (['me','more'].includes(a) ? a : 'home');
  document.querySelectorAll('nav.tabs a').forEach(el => el.classList.toggle('on', el.dataset.tab === tab));
  $('#hdr').innerHTML = (v.back ? `<button class="btn ghost" data-back="${v.back}" style="font-size:17px">‹ Back</button>` : '') + `<h1>${esc(v.title)}</h1>` + (v.right || '');
  $('#view').innerHTML = v.body;
  document.title = v.title + ' · The Green Book';
  const moreTab = document.querySelector('nav.tabs a[data-tab=inbox]'), n = window.Cloud ? Cloud.unread() : 0;
  let bd = moreTab.querySelector('.badge');
  if (n && !bd) { bd = document.createElement('span'); bd.className = 'badge'; moreTab.appendChild(bd); }
  if (bd) { if (n) bd.textContent = n; else bd.remove(); }
  if (scroll) window.scrollTo(0, 0);
}
function goBack(def){
  if (!prevHash) return location.replace(def);
  const here = location.hash;
  history.back();
  setTimeout(() => { if (location.hash === here) location.replace(def); }, 250);
}
window.addEventListener('hashchange', e => { prevHash = new URL(e.oldURL).hash || null; render(true); });

// ---------- actions ----------
function cloudAct(fn){
  return async (el, e) => {
    if (!window.Cloud) return toast('Online features are not available');
    try { await fn(el, e); } catch (err) { toast(Cloud.msg(err)); }
    render(false);
  };
}
const acts = {
  gateMode(el){ const f = $('#gateForm'); if (f && f.email) gate.email = f.email.value.trim(); gate.mode = el.dataset.mode; render(false); },
  reload(){ location.reload(); },
  demo(){
    const d = n => iso(new Date(Date.now() + n * DAY));
    const mk = (o) => Object.assign({id: uid(), status:'Present'}, o);
    const s = [
      mk({rank:'SSG', last:'Rivera', first:'Marcus', position:'Squad Leader', squad:'1st SQD', mos:'11B', dob:d(-11000), ets:d(400), acft:512, acftDate:d(-40), weapon:'Expert', qualDate:d(-90), phone:'555-0101'}),
      mk({rank:'SGT', last:'Chen', first:'Alyssa', position:'Team Leader', squad:'1st SQD', mos:'11B', dob:(() => { const t = new Date(Date.now() + 5 * DAY); t.setFullYear(t.getFullYear() - 24); return iso(t); })(), ets:d(75), acft:468, acftDate:d(-200), weapon:'Sharpshooter', qualDate:d(-120)}),
      mk({rank:'SPC', last:'Okafor', first:'David', position:'Automatic Rifleman', squad:'1st SQD', mos:'11B', status:'Leave', acft:430, acftDate:d(-30), weapon:'Marksman', qualDate:d(-400)}),
      mk({rank:'PFC', last:'Lindqvist', first:'Emma', position:'Rifleman', squad:'2nd SQD', mos:'11B'})
    ];
    db.soldiers.push(...s);
    s[0].lastCounsel = d(-20); s[0].nextCounsel = d(10);
    s[1].lastCounsel = d(-45); s[1].nextCounsel = d(-15);
    db.tasks.push({id:uid(), title:'Turn in sensitive items inventory', due:d(2)}, {id:uid(), title:'Schedule AFT retest', due:d(-1), sid:s[1].id});
    save(); render(); toast('Sample data loaded');
  },
  delSoldier(el){
    const s = getS(el.dataset.id);
    if (!confirm(`Remove ${nm(s)} from your roster?`)) return;
    db.soldiers = db.soldiers.filter(x => x.id !== s.id);
    db.tasks.forEach(t => { if (t.sid === s.id) t.sid = ''; });
    save(); location.replace('#/roster'); toast('Soldier removed');
  },
  stop(el, e){ e.stopPropagation(); },
  delContact(el){
    if (!confirm('Delete this emergency contact?')) return;
    db.me.contacts = db.me.contacts.filter(c => c.id !== el.dataset.id); save(); syncShare(); goBack('#/me'); toast('Deleted');
  },
  // ----- online actions (each one reports errors as a toast) -----
  readItem: cloudAct(async el => {
    await Cloud.markRead(el.dataset.id);
    const it = Cloud.S.inbox.find(i => i.id === el.dataset.id) || {};
    location.hash = it.type === 'request' ? '#/leadership' : it.type === 'unit' ? '#/owner' : it.type === 'joined' ? '#/roster' : '#/account';
  }),
  approve: cloudAct(async el => { await Cloud.approve(el.dataset.id); toast('Approved'); }),
  deny: cloudAct(async el => { if (confirm('Deny this request?')) { await Cloud.deny(el.dataset.id); toast('Denied'); } }),
  removeFromUnit: cloudAct(async el => { if (confirm('Remove this person from the unit? Their profile leaves the directory and they lose access.')) { await Cloud.removeFromUnit(el.dataset.id); toast('Removed'); } }),
  addLeader: cloudAct(async el => { if (confirm('Add this person to Unit Leadership? They can approve members and remove people. Every leader will be alerted.')) { await Cloud.addLeader(el.dataset.id); toast('Added to leadership'); } }),
  removeLeader: cloudAct(async el => { if (confirm('Remove this person from Unit Leadership? Every leader will be alerted.')) { await Cloud.removeLeader(el.dataset.id); toast('Removed from leadership'); } }),
  verifyUnit: cloudAct(async el => { await Cloud.verifyUnit(el.dataset.id); toast('Unit verified'); }),
  rejectUnit: cloudAct(async el => { if (confirm('Reject this unit? It is deleted and its creator must start again.')) { await Cloud.rejectUnit(el.dataset.id); toast('Rejected'); } }),
  markAllRead: cloudAct(async () => { await Cloud.markAllRead(); }),
  signUp: cloudAct(async () => {
    const o = readForm($('form[data-form=signin]'));
    if (!o.email || !o.password) return toast('Enter an email and password');
    if (o.password.length < 8) return toast('Password needs 8+ characters');
    await Cloud.signUp(o.email, o.password); toast('Account created');
  }),
  resetPw: cloudAct(async () => {
    const o = readForm($('form[data-form=signin]'));
    if (!o.email) return toast('Type your email first');
    await Cloud.resetPw(o.email); toast('Password reset email sent');
  }),
  signOut: cloudAct(async () => { if (confirm('Sign out of The Green Book? Your leader\'s book stays on this phone.')) await Cloud.signOut(); }),
  joinUnit: cloudAct(async () => { await Cloud.joinUnit(); toast('Connected to your unit'); }),
  leaveUnit: cloudAct(async () => { if (confirm('Leave this unit? You will be removed from your platoon and your shared profile deleted. Your leader\'s book on this phone is not affected.')) { await Cloud.leaveUnit(); toast('Left the unit'); } }),
  joinPlatoon: cloudAct(async el => { await Cloud.joinPlatoon(el.dataset.id); toast('Joined. Your leaders were alerted'); }),
  leavePlatoon: cloudAct(async () => { if (confirm('Leave this platoon?')) { await Cloud.leavePlatoon(); toast('Left the platoon'); } }),
  deletePlatoon: cloudAct(async () => { if (confirm('Delete this platoon for everyone? Members will need to pick a platoon again.')) { await Cloud.deletePlatoon(); toast('Platoon deleted'); } }),
  removeMember: cloudAct(async el => { if (confirm('Remove this soldier from the platoon? They will need to join again.')) await Cloud.removeMember(el.dataset.id); }),
  makeLeader: cloudAct(async el => { const t = prompt('Their role', 'Platoon Leader'); if (t) await Cloud.makeLeader(el.dataset.id, t.trim()); }),
  delChain(el){
    if (!confirm('Remove this position?')) return;
    db.chain = db.chain.filter(c => c.id !== el.dataset.id); save(); location.replace('#/chain');
  },
  delTask(el, e){ e.preventDefault(); db.tasks = db.tasks.filter(t => t.id !== el.dataset.id); save(); render(); },
  clearDone(){ db.tasks = db.tasks.filter(t => !t.done); save(); render(); },
  delNote(el){ if (!confirm('Delete this note?')) return; db.notes = db.notes.filter(n => n.id !== el.dataset.id); save(); location.replace('#/more'); },
  allPresent(){ if (!confirm('Set every soldier to Present?')) return; db.soldiers.forEach(s => s.status = 'Present'); save(); render(); },
  async sharePerstat(){
    const text = perstatText();
    if (navigator.share) { try { await navigator.share({text}); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); toast('Report copied'); } catch (e) { prompt('Copy this report:', text); }
  },
  async exportData(){
    const json = JSON.stringify({app:'leaderbook', v:1, exported:new Date().toISOString(), data:db}, null, 2);
    const name = `greenbook-backup-${iso(new Date())}.json`;
    const file = new File([json], name, {type:'application/json'});
    if (navigator.canShare && navigator.canShare({files:[file]})) {
      try { await navigator.share({files:[file], title:name}); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  importData(){ $('#importFile').click(); },
  calPrev(){ calM--; if (calM < 0) { calM = 11; calY--; } render(false); },
  calNext(){ calM++; if (calM > 11) { calM = 0; calY++; } render(false); },
  calToday(){ const n = new Date(); calY = n.getFullYear(); calM = n.getMonth(); calSel = iso(n); render(false); },
  calPick(el){ calSel = el.dataset.date; render(false); },
  async delDrill(el){
    if (!confirm('Delete this drill date?')) return;
    if (el.dataset.shared === '1') { try { await Cloud.deleteDrill(el.dataset.id); } catch (e) { return toast(Cloud.msg(e)); } }
    else db.drills = db.drills.filter(x => x.id !== el.dataset.id);
    save(); goBack('#/calendar'); toast('Drill deleted');
  },
  setTheme(el){ db.settings.theme = el.dataset.theme === 'light' ? 'light' : 'dark'; save(); applyTheme(); render(false); },
  dismissAlert(el){ if (!db.dismissed.includes(el.dataset.key)) db.dismissed.push(el.dataset.key); save(); render(false); },
  clearItem: cloudAct(async el => { await Cloud.deleteItem(el.dataset.id); }),
  async clearAll(){
    if (!confirm(OFFLINE ? 'Clear all alerts? They stay hidden until something about them changes.' : 'Clear all alerts? Unit alerts are deleted. Soldier alerts stay hidden until something about them changes.')) return;
    alerts().forEach(a => db.dismissed.push(akey(a))); save();
    if (window.Cloud) { try { await Cloud.clearInbox(); } catch (e) { toast(Cloud.msg(e)); } }
    render(false); toast('Alerts cleared');
  },
  async togglePush(){
    if (typeof Notification === 'undefined') return toast('This browser does not support notifications');
    if (db.settings.push && Notification.permission === 'granted') { db.settings.push = false; save(); render(false); return toast('Push notifications off'); }
    const p = await Notification.requestPermission();
    db.settings.push = p === 'granted'; save(); render(false);
    toast(p === 'granted' ? 'Push notifications on' : 'Permission was not given. Allow notifications in your browser settings.');
  },
  deleteAccount: cloudAct(async () => {
    if (!confirm('Delete your account? This removes your profile and unit membership from The Green Book and cannot be undone.')) return;
    if (!confirm('Last check. Your account, unit membership and this phone\'s leader\'s book data will be permanently deleted.')) return;
    await Cloud.deleteAccount();
    db = blank(); save(); location.hash = '#/home'; toast('Account deleted');
  }),
  eraseAll(){
    if (!confirm('Erase ALL Green Book data on this phone? This cannot be undone. Export a backup first if you need one.')) return;
    if (!confirm('Are you sure? Everything will be deleted.')) return;
    db = blank(); save(); location.replace('#/home'); render(); toast('All data erased');
  }
};

const forms = {
  soldier(f, o){
    if (!o.last) return toast('Last name is required');
    const id = f.dataset.id;
    if (id) { Object.assign(getS(id), o); save(); goBack('#/soldier/' + id); toast('Saved'); }
    else { const s = Object.assign({id: uid()}, o, {status: o.status || 'Present'}); db.soldiers.push(s); save(); location.replace('#/soldier/' + s.id); toast('Soldier added'); }
  },
  counsel(f, o){
    const s = getS(o.sid);
    if (!s || !o.lastCounsel) return toast('Soldier and date are required');
    s.lastCounsel = o.lastCounsel;
    s.nextCounsel = o.nextCounsel || '';   // blank means: last counseling plus the default days
    save(); goBack(f.dataset.back || '#/counsel'); toast('Counseling saved');
  },
  async drill(f, o){
    if (!o.title || !o.date) return toast('Add a title and a start date');
    if (o.end && o.end < o.date) return toast('The end date is before the start date');
    const rec = { title:o.title, date:o.date, end:o.end || '', note:o.note || '' }, id = f.dataset.id;
    const shared = id ? f.dataset.shared === '1' : o.who === 'unit';
    try {
      if (shared) await Cloud.saveDrill(rec, id);
      else if (id) Object.assign(db.drills.find(x => x.id === id), rec);
      else db.drills.push(Object.assign({ id: uid() }, rec));
    } catch (e) { return toast(Cloud.msg(e)); }
    calSel = o.date; calY = +o.date.slice(0, 4); calM = +o.date.slice(5, 7) - 1;
    save(); goBack('#/calendar'); toast('Drill saved');
  },  task(f, o){
    if (!o.title) return;
    db.tasks.push({id: uid(), title:o.title, due:o.due, sid:o.sid, done:false});
    save(); render(); toast('Task added');
  },
  note(f, o){
    const id = f.dataset.id;
    if (id) Object.assign(db.notes.find(n => n.id === id), o, {updated: Date.now()});
    else db.notes.push(Object.assign({id: uid(), updated: Date.now()}, o));
    save(); goBack('#/more'); toast('Note saved');
  },
  profile(f, o){
    if (!o.last) return toast('Last name is required');
    if (!OFFLINE) {
      if (!unitById(o.uic)) return toast('Choose your unit from the list');
      o.unit = unitName(o.uic);
    }
    db.profile = Object.assign({}, o, { uid: db.profile.uid }); save(); goBack('#/more'); toast('Profile saved');
    if (window.Cloud) Cloud.syncProfile().catch(() => {});
  },
  gate(f, o){ gateSubmit(o); },
  mesec(f, o){ Object.assign(db.me, o); save(); syncShare(); goBack('#/me'); toast('Saved'); },
  meshare(f, o){
    db.me.share = {}; ME_SECTIONS.forEach(s => { if (s.id !== 'notes') db.me.share[s.id] = o[s.id] === 'Share'; });
    save(); syncShare(); goBack('#/me'); toast('Sharing saved');
  },
  mecontact(f, o){
    if (!o.name || !o.phone) return toast('Name and phone are required');
    const id = f.dataset.id;
    if (o.primary === 'Yes') db.me.contacts.forEach(c => { c.primary = 'No'; });   // only one primary contact
    if (id) Object.assign(db.me.contacts.find(c => c.id === id), o);
    else db.me.contacts.push(Object.assign({id: uid()}, o));
    save(); syncShare(); goBack('#/me'); toast('Contact saved');
  },
  setup(f, o){
    const msg = t => { const el = $('#setupMsg'); if (el) el.textContent = t; };
    const missing = REQUIRED.filter(k => !String(o[k] || '').trim());
    if (missing.length) return msg('Please fill in every field.');
    if (!/^\S+@\S+\.\S+$/.test(o.milEmail) || !/^\S+@\S+\.\S+$/.test(o.email)) return msg('Check that both email addresses are valid.');
    if (!unitById(o.uic)) return msg('Choose your unit from the list.');
    db.profile = Object.assign({}, db.profile, o, { uid: Cloud.S.user.uid, unit: unitName(o.uic) });
    save();
    location.hash = '#/home'; render(true); toast('Profile saved');
    // Picking a unit is how a person connects: send the join request right away.
    (async () => {
      try {
        if (!(Cloud.S.me && Cloud.S.me.uic === o.uic)) { await Cloud.joinUnit(); toast(Cloud.S.access === 'approved' ? 'Connected to your unit' : 'Request sent to your unit leaders'); }
        else await Cloud.syncProfile();
      } catch (e) { toast(Cloud.msg(e)); }
    })();
  },
  signin(f, o){
    cloudAct(async () => {
      if (!o.email || !o.password) return toast('Enter your email and password');
      await Cloud.signIn(o.email, o.password); toast('Signed in');
    })();
  },
  platoon(f, o){
    if (!o.name) return;
    cloudAct(async () => { await Cloud.createPlatoon(o.name, o.title || 'Platoon Sergeant'); toast('Platoon created'); })();
  },
  chain(f, o){
    if (!o.role) return;
    o.order = parseInt(o.order, 10) || 99;
    const id = f.dataset.id;
    if (id) Object.assign(db.chain.find(c => c.id === id), o);
    else db.chain.push(Object.assign({id: uid()}, o));
    save(); goBack('#/chain'); toast('Saved');
  }
};

// ---------- events ----------
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]');
  if (a) { acts[a.dataset.act](a, e); return; }
  const g = e.target.closest('[data-go]');
  if (g) { e.preventDefault(); location.hash = g.dataset.go; return; }
  const b = e.target.closest('[data-back]');
  if (b) goBack(b.dataset.back);
});
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target; forms[f.dataset.form] && forms[f.dataset.form](f, readForm(f)); });
document.addEventListener('change', e => { if (e.target.classList && e.target.classList.contains('dsel')) syncDate(e.target.closest('.dategrp')); });
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.status) { const s = getS(el.dataset.status); s.status = el.value; save(); render(); toast(`${nm(s)}: ${el.value}`); }
  else if (el.dataset.task) { const t = db.tasks.find(x => x.id === el.dataset.task); t.done = el.checked; t.doneAt = Date.now(); save(); render(); }
  else if (el.id === 'importFile' && el.files[0]) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const j = JSON.parse(r.result), d = j.data || j;
        if (!Array.isArray(d.soldiers)) throw new Error('bad');
        if (!confirm(`Restore backup with ${d.soldiers.length} soldiers? This replaces everything currently on this phone.`)) return;
        db = normalize(d); save(); location.replace('#/home'); render(); toast('Backup restored');
      } catch (err) { alert('That file is not a valid Green Book backup.'); }
      el.value = '';
    };
    r.readAsText(el.files[0]);
  }
});
document.addEventListener('input', e => {
  if (e.target.id !== 'rq') return;
  const q = e.target.value.toLowerCase().trim();
  document.querySelectorAll('.grp').forEach(g => {
    let any = false;
    g.querySelectorAll('.row[data-s]').forEach(r => { const m = !q || r.dataset.s.includes(q); r.style.display = m ? '' : 'none'; any = any || m; });
    g.style.display = any ? '' : 'none';
  });
});

// ---------- home-screen icon ----------
(function(){
  const c = document.createElement('canvas'); c.width = c.height = 180; const x = c.getContext('2d');
  x.fillStyle = '#2f3a24'; x.fillRect(0,0,180,180);
  x.strokeStyle = '#c8b27a'; x.lineWidth = 10; x.lineJoin = 'round';
  [[52,0],[74,0]].forEach(([y]) => { x.beginPath(); x.moveTo(42,y+20); x.lineTo(90,y-8); x.lineTo(138,y+20); x.stroke(); });
  x.fillStyle = '#c8b27a'; x.font = 'bold 54px -apple-system, Helvetica, Arial'; x.textAlign = 'center'; x.fillText('GB', 90, 150);
  $('#touchIcon').href = c.toDataURL('image/png');
})();

render(true);
