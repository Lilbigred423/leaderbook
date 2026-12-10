'use strict';
// My Profile and Chain of Command.
const PROFILE_FIELDS = [
  {sec:'About you'},
  {k:'rank', l:'Rank', t:'select', o:RANKS},
  {k:'first', l:'First name'},
  {k:'last', l:'Last name', req:1},
  {k:'position', l:'Duty position', ph:'e.g. Platoon Sergeant'},
  {k:'mos', l:'MOS'},
  {k:'phone', l:'Phone', t:'tel'},
  {k:'email', l:'Email', t:'email'},
  {sec:'Your unit'},
  {k:'unit', l:'Unit / platoon name', ph:'e.g. 1st PLT, B Co, 2-5 IN'},
  {k:'uic', l:'UIC', ph:'6 characters, e.g. WABC12'}
];
const UIC_RE = /^[A-Z0-9]{6}$/;
function viewProfile(){
  const body = `<form data-form="profile">${formBody(PROFILE_FIELDS, db.profile)}
    <div class="card note" style="margin-top:14px">Your UIC (Unit Identification Code) identifies your unit. Later, everyone who enters the same UIC will be able to connect with you here. For now your profile is saved on this phone only.</div>
    <button class="btn pri block" type="submit">Save profile</button></form>`;
  return {title:'My Profile', back:'#/more', body};
}
function chainSorted(){ return [...db.chain].sort((a,b) => (a.order||0) - (b.order||0)); }
function viewChain(){
  const p = db.profile, me = [p.rank, p.last].filter(Boolean).join(' ');
  const rows = chainSorted().map(c => `<button class="row" data-go="#/chain/${c.id}"><div class="main"><b>${esc(c.role)}</b><div class="sub">${esc(c.name || 'Not set — tap to add')}</div></div>${c.phone ? `<a class="btn" href="tel:${esc(c.phone.replace(/[^\d+]/g,''))}" data-act="stop">Call</a>` : ''}<span class="chev">›</span></button>`);
  const mine = `<div class="row" style="border-top:0;background:var(--card2)"><span class="dot" style="background:var(--acc)"></span><div class="main"><b>${esc(p.position || 'You')}</b><div class="sub">${esc(me || 'Set up your profile')}${p.uic ? ' · UIC ' + esc(p.uic) : ''} · you</div></div></div>`;
  const subs = sortSoldiers(db.soldiers).filter(s => s.position && /leader|sergeant|sgt|ldr/i.test(s.position)).map(s => `<button class="row" data-go="#/soldier/${s.id}"><div class="main"><b>${esc(s.position)}</b><div class="sub">${esc(nm(s))}</div></div><span class="chev">›</span></button>`);
  let body = `<h2>Above you</h2><div class="list">${rows.join('')}</div>`;
  body += `<h2>You</h2><div class="list">${mine}</div>`;
  body += `<h2>Your leaders</h2>` + (subs.length ? `<div class="list">${subs.join('')}</div>` : empty('Soldiers on your roster whose duty position includes "leader" or "sergeant" show up here.'));
  body += `<button class="btn block" data-go="#/chain/new">+ Add position</button>`;
  body += `<p class="note" style="margin-top:18px">Fill in who is above you. When unit connections are added, this will fill in automatically from people who share your UIC.</p>`;
  return {title:'Chain of Command', back:'#/more', body};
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
