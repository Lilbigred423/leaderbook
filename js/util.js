'use strict';
// Small helpers and form builders.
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
const lastCounsel = sid => db.counselings.filter(c => c.sid === sid && c.date).sort((a,b) => b.date.localeCompare(a.date))[0];
function nextBday(dob){ const b = pd(dob), t = today(); const n = new Date(t.getFullYear(), b.getMonth(), b.getDate()); if (n < t) n.setFullYear(t.getFullYear()+1); return Math.round((n - t) / DAY); }
function age(dob){ const b = pd(dob), t = today(); let a = t.getFullYear() - b.getFullYear(); if (t < new Date(t.getFullYear(), b.getMonth(), b.getDate())) a--; return a; }
function statusCls(st){ st = st || 'Present'; return isPresent(st) ? 'g' : st === 'AWOL' ? 'r' : 'a'; }
function pill(st){ return `<span class="pill ${statusCls(st)}">${esc(st || 'Present')}</span>`; }
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 1800); }
function empty(msg){ return `<div class="empty">${msg}</div>`; }
function soldierOpts(){ return sortSoldiers(db.soldiers).map(s => ({v:s.id, l:fullNm(s)})); }

// ---------- forms ----------
function field(f, v){
  const id = 'f_' + f.k; let input;
  if (f.t === 'select') {
    const opts = [{v:'',l:'—'}, ...f.o.map(o => typeof o === 'string' ? {v:o,l:o} : o)];
    input = `<select name="${f.k}" id="${id}" ${f.req?'required':''}>${opts.map(o => `<option value="${esc(o.v)}" ${o.v === (v ?? '') ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>`;
  } else if (f.t === 'area') {
    input = `<textarea name="${f.k}" id="${id}" rows="3">${esc(v)}</textarea>`;
  } else {
    input = `<input name="${f.k}" id="${id}" type="${f.t || 'text'}" value="${esc(v)}" ${f.req?'required':''} ${f.t==='number'?'inputmode="numeric"':''} ${f.ph?`placeholder="${esc(f.ph)}"`:''} autocomplete="off">`;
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
