'use strict';
// Router, actions, form handlers, events and start-up. Loaded last.
// ---------- router ----------
let prevHash = null;
function parts(){ return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean); }
function render(scroll){
  const [a = 'home', b, c] = parts();
  let v;
  switch (a) {
    case 'roster': v = viewRoster(); break;
    case 'soldier': v = b === 'new' ? viewSoldierForm(null) : c === 'edit' ? viewSoldierForm(b) : viewSoldier(b); break;
    case 'counsel': v = b === 'new' ? viewCounselForm(null, c) : b ? viewCounselForm(b) : viewCounselList(); break;
    case 'tasks': v = viewTasks(); break;
    case 'perstat': v = viewPerstat(); break;
    case 'more': v = viewMore(); break;
    case 'profile': v = viewProfile(); break;
    case 'chain': v = b === 'new' ? viewChainForm(null) : b ? viewChainForm(b) : viewChain(); break;
    case 'note': v = viewNote(b === 'new' ? null : b); break;
    default: v = viewHome();
  }
  const tab = {soldier:'roster', perstat:'home', note:'more', profile:'more', chain:'more'}[a] || (['roster','counsel','tasks','more'].includes(a) ? a : 'home');
  document.querySelectorAll('nav.tabs a').forEach(el => el.classList.toggle('on', el.dataset.tab === tab));
  $('#hdr').innerHTML = (v.back ? `<button class="btn ghost" data-back="${v.back}" style="font-size:17px">‹ Back</button>` : '') + `<h1>${esc(v.title)}</h1>` + (v.right || '');
  $('#view').innerHTML = v.body;
  document.title = v.title + ' · The Green Book';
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
const acts = {
  demo(){
    const d = n => iso(new Date(Date.now() + n * DAY));
    const mk = (o) => Object.assign({id: uid(), status:'Present'}, o);
    const s = [
      mk({rank:'SSG', last:'Rivera', first:'Marcus', position:'Squad Leader', squad:'1st SQD', mos:'11B', dob:d(-11000), ets:d(400), acft:512, acftDate:d(-40), weapon:'Expert', qualDate:d(-90), bodyComp:'Pass', phone:'555-0101'}),
      mk({rank:'SGT', last:'Chen', first:'Alyssa', position:'Team Leader', squad:'1st SQD', mos:'11B', dob:(() => { const t = new Date(Date.now() + 5 * DAY); t.setFullYear(t.getFullYear() - 24); return iso(t); })(), ets:d(75), acft:468, acftDate:d(-200), weapon:'Sharpshooter', qualDate:d(-120)}),
      mk({rank:'SPC', last:'Okafor', first:'David', position:'Automatic Rifleman', squad:'1st SQD', mos:'11B', status:'Leave', acft:430, acftDate:d(-30), weapon:'Marksman', qualDate:d(-400), profile:'Temporary', profileExp:d(6)}),
      mk({rank:'PFC', last:'Lindqvist', first:'Emma', position:'Rifleman', squad:'2nd SQD', mos:'11B'})
    ];
    db.soldiers.push(...s);
    db.counselings.push({id:uid(), sid:s[0].id, type:'Monthly', date:d(-20), summary:'Squad performance during field exercise.', followUp:d(10)},
                        {id:uid(), sid:s[1].id, type:'Monthly', date:d(-45), summary:'Prep for promotion board.'});
    db.tasks.push({id:uid(), title:'Turn in sensitive items inventory', due:d(2)}, {id:uid(), title:'Schedule ACFT retest', due:d(-1), sid:s[1].id});
    save(); render(); toast('Sample data loaded');
  },
  delSoldier(el){
    const s = getS(el.dataset.id);
    if (!confirm(`Remove ${nm(s)} and all of their counselings?`)) return;
    db.soldiers = db.soldiers.filter(x => x.id !== s.id);
    db.counselings = db.counselings.filter(c => c.sid !== s.id);
    db.tasks.forEach(t => { if (t.sid === s.id) t.sid = ''; });
    save(); location.replace('#/roster'); toast('Soldier removed');
  },
  delCounsel(el){
    if (!confirm('Delete this counseling?')) return;
    db.counselings = db.counselings.filter(c => c.id !== el.dataset.id); save(); goBack('#/counsel'); toast('Deleted');
  },
  stop(el, e){ e.stopPropagation(); },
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
    if (!o.sid || !o.date) return toast('Soldier and date are required');
    const id = f.dataset.id;
    if (id) Object.assign(db.counselings.find(c => c.id === id), o);
    else db.counselings.push(Object.assign({id: uid()}, o));
    save(); goBack(f.dataset.back || '#/counsel'); toast('Counseling saved');
  },
  task(f, o){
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
    o.uic = (o.uic || '').toUpperCase().replace(/\s+/g, '');
    if (o.uic && !UIC_RE.test(o.uic)) return toast('UIC must be 6 letters/numbers');
    db.profile = o; save(); goBack('#/more'); toast('Profile saved');
  },
  chain(f, o){
    if (!o.role) return;
    o.order = parseInt(o.order, 10) || 99;
    const id = f.dataset.id;
    if (id) Object.assign(db.chain.find(c => c.id === id), o);
    else db.chain.push(Object.assign({id: uid()}, o));
    save(); goBack('#/chain'); toast('Saved');
  },
  settings(f, o){
    db.settings.counselor = o.counselor;
    db.settings.counselDays = Math.max(1, parseInt(o.counselDays, 10) || 30);
    save(); render(); toast('Settings saved');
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
