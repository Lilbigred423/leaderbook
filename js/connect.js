// Unit connection through Firebase (sign-in, shared profile, UIC, platoons, alerts).
//
// This file is a module. It exposes window.cloud for the rest of the app.
// If js/firebase-config.js still holds the placeholder, nothing is loaded and
// cloud.configured is false, so the app stays phone-only.
//
// Privacy: only the fields in SHARED_FIELDS ever leave the phone. Counselings,
// notes, tasks and readiness are never sent. The Firestore rules enforce the
// same list on the server.
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.0';
export const SHARED_FIELDS = ['rank', 'first', 'last', 'position', 'mos', 'phone', 'email'];
const UIC_RE = /^[A-Z0-9]{6}$/;

const configured = !!firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith('PASTE');
const listeners = new Set();
let fb = null;          // loaded SDK functions
let auth = null, fs = null;
let user = null;        // Firebase user, or null
let place = null;       // {uic, pid} from users/{uid}, or null
let readyPromise = null;

function emit(){ listeners.forEach(fn => { try { fn(state()); } catch (e) { console.error(e); } }); }
function state(){ return {configured, signedIn: !!user, uid: user && user.uid, email: user && user.email, uic: place && place.uic || '', pid: place && place.pid || ''}; }
function need(){ if (!user) throw new Error('Sign in first'); }
function cleanUic(uic){ const u = String(uic || '').toUpperCase().replace(/\s+/g, ''); if (!UIC_RE.test(u)) throw new Error('UIC must be 6 letters/numbers'); return u; }

// Copy only the allowed profile fields, trimmed and size-limited.
export function sharedProfile(p){
  const lim = {rank:5, first:40, last:40, position:60, mos:10, phone:30, email:100};
  const out = {};
  for (const k of SHARED_FIELDS) { const v = String((p && p[k]) || '').trim().slice(0, lim[k]); if (v) out[k] = v; }
  if (!out.last) throw new Error('Last name is required in My Profile');
  return out;
}
function displayName(p){ return [p.rank, p.last].filter(Boolean).join(' ') + (p.first ? ', ' + p.first : ''); }

async function init(){
  if (!configured) return state();
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    const [app, a, f] = await Promise.all([
      import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`)
    ]);
    fb = {...app, ...a, ...f};
    const fa = fb.initializeApp(firebaseConfig);
    auth = fb.getAuth(fa);
    fs = fb.initializeFirestore(fa, {localCache: fb.persistentLocalCache()});
    // Local testing only: http://localhost:PORT/?emulator=1 talks to the Firebase emulators.
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has('emulator')) {
      fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings: true});
      fb.connectFirestoreEmulator(fs, '127.0.0.1', 8080);
    }
    await new Promise(resolve => {
      fb.onAuthStateChanged(auth, async u => {
        user = u; place = null;
        if (u) { try { const s = await fb.getDoc(fb.doc(fs, 'users', u.uid)); place = s.exists() ? s.data() : null; } catch (e) { console.warn(e); } }
        emit(); resolve();
      });
    });
    return state();
  })();
  return readyPromise;
}

// ---------- sign-in ----------
async function signUp(email, password){ await init(); const c = await fb.createUserWithEmailAndPassword(auth, email, password); return c.user.uid; }
async function signIn(email, password){ await init(); const c = await fb.signInWithEmailAndPassword(auth, email, password); return c.user.uid; }
async function signOut(){ await init(); await fb.signOut(auth); }
async function resetPassword(email){ await init(); await fb.sendPasswordResetEmail(auth, email); }

// ---------- unit (UIC) ----------
// Looks up the UIC. If nobody has used it yet, creates it and makes you its administrator.
async function joinUnit(uic){
  await init(); need(); uic = cleanUic(uic);
  const ref = fb.doc(fs, 'units', uic);
  let snap = await fb.getDoc(ref), created = false;
  if (!snap.exists()) {
    try { await fb.setDoc(ref, {admin: user.uid, createdAt: fb.serverTimestamp()}); created = true; }
    catch (e) { snap = await fb.getDoc(ref); if (!snap.exists()) throw e; } // someone else created it first
  }
  place = {uic, pid: ''};
  await fb.setDoc(fb.doc(fs, 'users', user.uid), {uic, pid: '', updatedAt: fb.serverTimestamp()});
  emit();
  return {uic, created, admin: created ? user.uid : snap.data().admin};
}

async function listPlatoons(uic){
  await init(); need(); uic = cleanUic(uic || (place && place.uic));
  const q = await fb.getDocs(fb.collection(fs, 'units', uic, 'platoons'));
  return q.docs.map(d => ({id: d.id, name: d.data().name, leaders: d.data().leaders || [], leaderInfo: d.data().leaderInfo || {}}))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- platoons ----------
// Creates a platoon with you as its leader, and puts your profile on it.
async function createPlatoon(name, profile){
  await init(); need();
  const uic = cleanUic(place && place.uic), p = sharedProfile(profile);
  name = String(name || '').trim().slice(0, 40); if (!name) throw new Error('Platoon name is required');
  const pref = fb.doc(fb.collection(fs, 'units', uic, 'platoons'));
  const b = fb.writeBatch(fs);
  b.set(pref, {name, leaders: [user.uid], leaderInfo: {[user.uid]: leaderCard(p)}, createdBy: user.uid, createdAt: fb.serverTimestamp()});
  b.set(fb.doc(pref, 'members', user.uid), {...p, uic, pid: pref.id, joinedAt: fb.serverTimestamp(), updatedAt: fb.serverTimestamp()});
  b.set(fb.doc(fs, 'users', user.uid), {uic, pid: pref.id, updatedAt: fb.serverTimestamp()});
  await b.commit();
  place = {uic, pid: pref.id}; emit();
  return pref.id;
}
function leaderCard(p){ const o = {}; ['rank', 'first', 'last', 'position'].forEach(k => { if (p[k]) o[k] = p[k]; }); return o; }

// Joins a platoon: shares your profile with its leaders and sends them a "joined" alert.
async function joinPlatoon(pid, profile){
  await init(); need();
  const uic = cleanUic(place && place.uic), p = sharedProfile(profile);
  const pref = fb.doc(fs, 'units', uic, 'platoons', pid);
  const b = fb.writeBatch(fs);
  if (place && place.pid && place.pid !== pid) b.delete(fb.doc(fs, 'units', uic, 'platoons', place.pid, 'members', user.uid));
  b.set(fb.doc(pref, 'members', user.uid), {...p, uic, pid, joinedAt: fb.serverTimestamp(), updatedAt: fb.serverTimestamp()});
  b.set(fb.doc(fb.collection(pref, 'alerts')), {type: 'joined', uid: user.uid, name: displayName(p), createdAt: fb.serverTimestamp()});
  b.set(fb.doc(fs, 'users', user.uid), {uic, pid, updatedAt: fb.serverTimestamp()});
  await b.commit();
  place = {uic, pid}; emit();
}

// Pushes the shared fields of My Profile to your platoon (call after saving My Profile).
async function syncProfile(profile){
  await init(); if (!user || !place || !place.pid) return false;
  const p = sharedProfile(profile);
  const ref = fb.doc(fs, 'units', place.uic, 'platoons', place.pid, 'members', user.uid);
  const cur = await fb.getDoc(ref);
  await fb.setDoc(ref, {...p, uic: place.uic, pid: place.pid, joinedAt: cur.exists() ? cur.data().joinedAt : fb.serverTimestamp(), updatedAt: fb.serverTimestamp()});
  return true;
}

async function leave(){
  await init(); need(); if (!place) return;
  const b = fb.writeBatch(fs);
  if (place.pid) b.delete(fb.doc(fs, 'units', place.uic, 'platoons', place.pid, 'members', user.uid));
  b.delete(fb.doc(fs, 'users', user.uid));
  await b.commit();
  place = null; emit();
}

// ---------- leaders only ----------
async function listMembers(pid){
  await init(); need(); pid = pid || place.pid;
  const q = await fb.getDocs(fb.collection(fs, 'units', place.uic, 'platoons', pid, 'members'));
  return q.docs.map(d => ({uid: d.id, ...d.data()}));
}
// Calls fn(alerts) now and whenever a new soldier joins. Returns a function that stops listening.
function watchAlerts(fn, pid){
  if (!fs || !user || !place) return () => {};
  pid = pid || place.pid;
  const q = fb.query(fb.collection(fs, 'units', place.uic, 'platoons', pid, 'alerts'), fb.orderBy('createdAt', 'desc'), fb.limit(50));
  return fb.onSnapshot(q, s => fn(s.docs.map(d => ({id: d.id, ...d.data(), createdAt: d.data().createdAt ? d.data().createdAt.toMillis() : Date.now()}))), e => console.warn(e));
}
async function dismissAlert(id, pid){ await init(); need(); await fb.deleteDoc(fb.doc(fs, 'units', place.uic, 'platoons', pid || place.pid, 'alerts', id)); }
async function removeMember(uid, pid){ await init(); need(); await fb.deleteDoc(fb.doc(fs, 'units', place.uic, 'platoons', pid || place.pid, 'members', uid)); }
// Adds another leader. They must already have joined the platoon.
async function addLeader(uid, pid){
  await init(); need(); pid = pid || place.pid;
  const pref = fb.doc(fs, 'units', place.uic, 'platoons', pid);
  const m = await fb.getDoc(fb.doc(pref, 'members', uid)); if (!m.exists()) throw new Error('That soldier has not joined this platoon');
  await fb.updateDoc(pref, {leaders: fb.arrayUnion(uid), [`leaderInfo.${uid}`]: leaderCard(m.data())});
}

window.cloud = {
  configured, init, state, onChange(fn){ listeners.add(fn); return () => listeners.delete(fn); },
  signUp, signIn, signOut, resetPassword,
  joinUnit, listPlatoons, createPlatoon, joinPlatoon, syncProfile, leave,
  listMembers, watchAlerts, dismissAlert, removeMember, addLeader, sharedProfile
};
if (configured) init().catch(e => console.warn('Firebase did not start:', e));
