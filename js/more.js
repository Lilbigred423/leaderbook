'use strict';
// More tab, notes, not-found.
function viewMore(){
  const notes = [...db.notes].sort((a,b) => (b.updated||0) - (a.updated||0));
  const p = db.profile, pn = [p.rank, p.first, p.last].filter(Boolean).join(' ');
  let body = `<h2>Profile</h2><div class="list">
      <button class="row" data-go="#/profile"><div class="main"><b>${esc(pn || 'Set up your profile')}</b><div class="sub">${esc([p.position, p.uic ? 'UIC ' + p.uic : ''].filter(Boolean).join(' · ') || 'Name, position and UIC')}</div></div><span class="chev">›</span></button>
      <button class="row" data-go="#/chain"><div class="main"><b>Chain of Command</b><div class="sub">${esc(chainSorted().filter(c => c.name).length + ' of ' + db.chain.length + ' filled in')}</div></div><span class="chev">›</span></button></div>`;
  body += `<h2>Notes <button class="btn" data-go="#/note/new">+ New</button></h2>`;
  body += notes.length ? `<div class="list">${notes.map(n => `<button class="row" data-go="#/note/${n.id}"><div class="main"><b>${esc(n.title || 'Untitled')}</b><div class="sub">${esc((n.body || '').slice(0,80))}</div></div><span class="chev">›</span></button>`).join('')}</div>` : empty('Meeting notes, training schedules, key info.');
  body += `<form data-form="settings"><h2>Settings</h2><div class="card form">
      ${field({k:'counselor', l:'Default counselor name', ph:'e.g. SSG Doe'}, db.settings.counselor || [db.profile.rank, db.profile.last].filter(Boolean).join(' '))}
      ${field({k:'counselDays', l:'Counsel every (days)', t:'number'}, db.settings.counselDays)}
      <button class="btn pri block" type="submit">Save settings</button></div></form>`;
  body += `<h2>Backup</h2><div class="card">
      <p class="note" style="margin-top:0">Your data lives <b>only on this phone</b>. Export a backup regularly and save it to Files or iCloud. If you clear Safari's website data, it is erased.</p>
      <button class="btn pri block" data-act="exportData">Export backup</button>
      <button class="btn block" data-act="importData">Restore from backup</button></div>`;
  body += `<h2>OPSEC / PII</h2><div class="card note">Do <b>not</b> store SSNs, DoD ID numbers, medical diagnoses, or any classified or CUI information. Keep entries to what a leader's book needs. Lock your phone with a passcode or Face ID.</div>`;
  body += `<h2>Danger zone</h2><button class="btn danger block" data-act="eraseAll" style="margin-top:0">Erase all data</button>`;
  body += `<p class="note" style="text-align:center;margin-top:24px">The Green Book · ${db.soldiers.length} soldiers · ${db.counselings.length} counselings</p>`;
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
