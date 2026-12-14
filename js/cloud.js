// The Green Book: online features (sign-in, unit, platoons, alerts) via Firebase.
// Loaded as a module AFTER js/app.js. It talks to app.js through window.Cloud and
// window.onCloudChange. Only profile fields are shared online. Leader's book data stays on the phone.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, deleteUser }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, addDoc, onSnapshot, query, orderBy, limit, where, serverTimestamp, arrayUnion, arrayRemove, deleteField }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDGIIr-DQXESLXMHBidl59v9z4Eow3j-J0',
  authDomain: 'the-green-book-aefbe.firebaseapp.com',
  projectId: 'the-green-book-aefbe',
  storageBucket: 'the-green-book-aefbe.firebasestorage.app',
  messagingSenderId: '168730238103',
  appId: '1:168730238103:web:3cfac903a5ca003969ddd2'
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const fs = getFirestore(app);

// S is the live state the screens read from.
// access: 'none' (not requested, removed or denied), 'pending' (waiting for a leader) or 'approved'.
const S = { ready:false, user:null, me:null, unit:null, access:'none', isOwner:false, requests:[], unverified:[], log:[], shared:{}, platoon:null, platoons:[], platoonsLoaded:false, members:[], people:[], drills:[], inbox:[], error:'' };
const DAY = 864e5, INACTIVE_DAYS = 90;
let unsubs = [];
const notify = () => { if (window.onCloudChange) window.onCloudChange(); };
const SHARED = ['rank','first','last','mos','phone','email','milEmail'];   // duty position lives in I Love Me, shared with platoon leaders only
// A unit is chosen from the official list in js/units.js. Its id is stored where a typed UIC used to be.
const uname = id => (window.unitName ? window.unitName(id) : id);
const validUnit = id => !!(window.unitById && window.unitById(id));

function pub(){ const p = (window.db_profile ? window.db_profile() : {}); const o = {}; SHARED.forEach(k => o[k] = p[k] || ''); return o; }
const label = p => `${p.rank || ''} ${p.last || ''}`.trim() || 'Someone';
const me = () => S.user.uid;
const isLeader = () => !!(S.platoon && S.platoon.leaders && S.platoon.leaders.includes(me()));
// Member of the Unit Leadership group of a verified unit.
const isUnitLeader = () => !!(S.access === 'approved' && S.unit && S.unit.verified && (S.unit.leaders || []).includes(me()));
const uref = () => doc(fs, 'units', S.me.uic);
async function logEvent(text){ try { await addDoc(collection(uref(), 'log'), { text, by: label(pub()), byUid: me(), atMs: Date.now() }); } catch (e) {} }
async function alertLeaders(item){ for (const l of ((S.unit && S.unit.leaders) || [])) if (l !== me()) await sendAlert(l, item); }

function msg(e){
  const c = (e && e.code) || '';
  const map = {
    'auth/invalid-credential':'Wrong email or password.', 'auth/wrong-password':'Wrong email or password.', 'auth/user-not-found':'Wrong email or password.',
    'auth/email-already-in-use':'That email already has an account. Use Sign in.', 'auth/weak-password':'Password is too weak. Use at least 8 characters.',
    'auth/invalid-email':'That email address is not valid.', 'auth/too-many-requests':'Too many tries. Wait a minute and try again.',
    'auth/network-request-failed':'No connection. Check your signal and try again.', 'permission-denied':'Not allowed. Your sign-in or the database rules may need attention.',
    'unavailable':'No connection. Try again when you have signal.'
  };
  return map[c] || map[c.replace('firestore/','')] || (e && e.message) || 'Something went wrong.';
}

function stopAll(){ unsubs.forEach(u => { try { u(); } catch (e) {} }); unsubs = []; }

async function loadMe(){
  const snap = await getDoc(doc(fs, 'users', me()));
  S.me = snap.exists() ? snap.data() : null;
  S.unit = null; S.platoon = null; S.members = []; S.people = []; S.drills = []; S.access = 'none'; S.requests = []; S.log = []; S.shared = {}; S.unverified = [];
  stopAll();
  try { const o = await getDoc(doc(fs, 'config', 'owner')); S.isOwner = o.exists() && o.data().uid === me(); } catch (e) { S.isOwner = false; }
  if (S.isOwner) unsubs.push(onSnapshot(query(collection(fs, 'units'), where('verified', '==', false)), s => { S.unverified = s.docs.map(d => ({ uic: d.id, ...d.data() })); notify(); }, () => {}));
  if (S.me && S.me.uic) {
    subscribeInbox();
    const u = await getDoc(doc(fs, 'units', S.me.uic));
    S.unit = u.exists() ? u.data() : null;
    const aref = doc(fs, 'units', S.me.uic, 'approved', me());
    if (S.unit && (await getDoc(aref)).exists()) {
      S.access = 'approved';
      // If a leader removes this person while the app is open, drop back to the "not in a unit" screens.
      unsubs.push(onSnapshot(aref, s => { if (!s.exists() && S.access === 'approved') loadMe().catch(() => {}); }, () => {}));
      unsubs.push(onSnapshot(uref(), s => { if (s.exists()) { S.unit = s.data(); notify(); } }, () => {}));
      subscribePeople();
      if (isUnitLeader()) subscribeLeaderData();
      if (S.me.platoonId) await loadPlatoon();
      await ensurePeople();
      await Cloud.syncShared();
    } else if (S.unit && (await getDoc(doc(fs, 'units', S.me.uic, 'requests', me()))).exists()) {
      S.access = 'pending';
      // Wait for a leader: reload as soon as the approval arrives.
      unsubs.push(onSnapshot(aref, s => { if (s.exists()) loadMe().catch(() => {}); }, () => {}));
    }
  }
  notify();
}
function subscribeLeaderData(){
  unsubs.push(onSnapshot(collection(uref(), 'requests'), s => { S.requests = s.docs.map(d => ({ uid: d.id, ...d.data() })).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0)); notify(); }, () => {}));
  unsubs.push(onSnapshot(query(collection(uref(), 'log'), orderBy('atMs', 'desc'), limit(40)), s => { S.log = s.docs.map(d => ({ id: d.id, ...d.data() })); notify(); }, () => {}));
}

// The unit directory: every member of a UIC can see everyone else's basic profile.
const personRef = () => doc(fs, 'units', S.me.uic, 'people', me());
function cleanPub(){ const p = pub(), o = {}; for (const k in p) if (p[k]) o[k] = p[k]; return o; }   // never overwrite online values with blanks
async function ensurePeople(){
  try { await setDoc(personRef(), Object.assign(cleanPub(), { uid: me(), platoonId: S.me.platoonId || null, platoonName: S.platoon ? S.platoon.name : '', lastActiveMs: Date.now() }), { merge: true }); }
  catch (e) { /* the directory is best effort */ }
}
function subscribePeople(){
  // Drill dates the unit's leadership entered. Every approved member can read them.
  unsubs.push(onSnapshot(collection(fs, 'units', S.me.uic, 'drills'), s => { S.drills = s.docs.map(d => ({ id: d.id, ...d.data() })); notify(); }, () => {}));
  unsubs.push(onSnapshot(collection(fs, 'units', S.me.uic, 'people'), s => { S.people = s.docs.map(d => ({ uid: d.id, ...d.data() })); notify(); }, () => {}));
}

async function loadPlatoon(){
  const pref = doc(fs, 'units', S.me.uic, 'platoons', S.me.platoonId);
  const snap = await getDoc(pref);
  if (!snap.exists()) { await updateDoc(doc(fs, 'users', me()), { platoonId: null }); S.me.platoonId = null; S.notice = 'Your platoon no longer exists.'; return; }
  const mem = await getDoc(doc(pref, 'members', me()));
  if (!mem.exists()) { await updateDoc(doc(fs, 'users', me()), { platoonId: null }); S.me.platoonId = null; S.notice = 'A leader removed you from the platoon.'; return; }
  S.platoon = { id: snap.id, ...snap.data() };
  unsubs.push(onSnapshot(pref, s => { if (s.exists()) { S.platoon = { id: s.id, ...s.data() }; notify(); } }, () => {}));
  if (isLeader()) {
    unsubs.push(onSnapshot(collection(pref, 'members'), s => { S.members = s.docs.map(d => ({ uid: d.id, ...d.data() })); notify(); },
      e => { S.error = msg(e); notify(); }));
    // The I Love Me sections that soldiers in this platoon chose to share with their leaders.
    unsubs.push(onSnapshot(collection(pref, 'shared'), s => { S.shared = {}; s.docs.forEach(d => { S.shared[d.id] = d.data(); }); notify(); }, () => {}));
  }
}

function subscribeInbox(){
  const q = query(collection(fs, 'inbox', me(), 'items'), orderBy('createdAtMs', 'desc'), limit(50));
  unsubs.push(onSnapshot(q, s => { S.inbox = s.docs.map(d => ({ id: d.id, ...d.data() })); notify(); }, e => { S.error = msg(e); notify(); }));
}

onAuthStateChanged(auth, async user => {
  stopAll();
  Object.assign(S, { ready:false, user, me:null, unit:null, access:'none', isOwner:false, requests:[], unverified:[], log:[], shared:{}, platoon:null, platoons:[], platoonsLoaded:false, members:[], people:[], drills:[], inbox:[], error:'', notice:'' });
  if (user) { try { await loadMe(); } catch (e) { S.error = msg(e); } }
  S.ready = true;
  notify();
});

async function sendAlert(toUid, item){
  try { await addDoc(collection(fs, 'inbox', toUid, 'items'), Object.assign({ fromUid: me(), read: false, createdAtMs: Date.now(), createdAt: serverTimestamp() }, item)); }
  catch (e) { /* alert delivery is best effort */ }
}

const Cloud = {
  S, msg, isLeader, INACTIVE_DAYS,
  unread: () => S.inbox.filter(i => !i.read).length,

  signUp: (email, pw) => createUserWithEmailAndPassword(auth, email, pw),
  signIn: (email, pw) => signInWithEmailAndPassword(auth, email, pw),
  resetPw: email => sendPasswordResetEmail(auth, email),
  signOut: () => signOut(auth),
  // Permanently delete this account and the online records tied to it (profile, unit membership, platoon copies, alerts).
  async deleteAccount(){
    const u = auth.currentUser; if (!u) throw new Error('Sign in first.');
    if (S.isOwner) throw new Error('You are the app owner. Point config/owner in the Firebase console at another account before deleting this one.');
    const last = Date.parse(u.metadata.lastSignInTime || '') || 0;
    if (Date.now() - last > 4 * 60e3) throw new Error('For security, sign out, sign back in, then delete your account right away.');
    await Cloud.leaveUnit();
    try { const items = await getDocs(collection(fs, 'inbox', me(), 'items')); for (const d of items.docs) await deleteDoc(d.ref); } catch (e) {}
    await deleteUser(u);
  },

  // Connect the profile to its UIC. The first person to use a UIC becomes its administrator.
  // Ask to join a unit. A unit nobody has used yet is started by the first person, who becomes its first leader.
  // An existing unit sends a request that its Unit Leadership group approves or denies.
  async joinUnit(){
    const p = pub(), uic = (window.db_profile ? window.db_profile() : {}).uic || '';
    if (!validUnit(uic)) throw new Error('Choose your unit in your profile first.');
    if (!p.last) throw new Error('Add your name to your profile first.');
    if (S.me && S.me.uic && S.me.uic !== uic) await Cloud.leaveUnit();
    const ur = doc(fs, 'units', uic), snap = await getDoc(ur);
    if (!snap.exists()) {
      // No owner approval: a new unit is ready at once. (The fallback covers database rules that have not been updated yet.)
      const unit = { adminUid: me(), verified: true, leaders: [me()], leaderInfo: { [me()]: label(p) }, createdAt: serverTimestamp() };
      try { await setDoc(ur, unit); }
      catch (e) { if (e.code !== 'permission-denied') throw e; unit.verified = false; await setDoc(ur, unit); }
      await setDoc(doc(ur, 'approved', me()), { at: Date.now() });
      try { const o = await getDoc(doc(fs, 'config', 'owner')); if (o.exists()) await sendAlert(o.data().uid, { type:'unit', text: `${label(p)} started ${uname(uic)} and is now in its Unit Leadership.` }); } catch (e) {}
    } else if (!(await getDoc(doc(ur, 'approved', me()))).exists()) {
      await setDoc(doc(ur, 'requests', me()), Object.assign({}, p, { uid: me(), label: label(p), createdAtMs: Date.now() }));
      for (const l of (snap.data().leaders || [])) await sendAlert(l, { type:'request', text: `${label(p)} asked to join your unit. Open More, then Unit Leadership, to approve or deny.` });
    }
    await setDoc(doc(fs, 'users', me()), Object.assign({}, p, { uic, platoonId: null, updatedAt: serverTimestamp() }));
    S.platoonsLoaded = false; await loadMe();
  },
  async leaveUnit(){
    const uic = S.me && S.me.uic;
    if (uic && S.access === 'approved') {
      const leaders = (S.unit && S.unit.leaders) || [];
      if (leaders.includes(me()) && leaders.length === 1 && S.people.length > 1) throw new Error('You are the only person in Unit Leadership. Add another leader first.');
      if (S.me.platoonId) await Cloud.leavePlatoon(true);
      if (leaders.includes(me()) && leaders.length > 1) await updateDoc(uref(), { leaders: arrayRemove(me()), ['leaderInfo.' + me()]: deleteField() });
      try { await deleteDoc(personRef()); } catch (e) {}
      await logEvent(`${label(pub())} left the unit.`);
      try { await deleteDoc(doc(fs, 'units', uic, 'approved', me())); } catch (e) {}
    }
    if (uic) { try { await deleteDoc(doc(fs, 'units', uic, 'requests', me())); } catch (e) {} }
    await deleteDoc(doc(fs, 'users', me()));
    S.platoonsLoaded = false; await loadMe();
  },

  // ----- Drill dates shared with the whole unit (Unit Leadership enters them) -----
  async saveDrill(rec, id){
    if (!isUnitLeader()) throw new Error('Only Unit Leadership can change the unit drill dates.');
    const data = { title: rec.title, date: rec.date, end: rec.end || '', note: rec.note || '', byUid: me(), atMs: Date.now() };
    if (id) await updateDoc(doc(uref(), 'drills', id), data); else await addDoc(collection(uref(), 'drills'), data);
  },
  async deleteDrill(id){ if (!isUnitLeader()) throw new Error('Only Unit Leadership can change the unit drill dates.'); await deleteDoc(doc(uref(), 'drills', id)); },

  // ----- Unit Leadership group -----
  isUnitLeader,
  async approve(uid){
    const r = S.requests.find(x => x.uid === uid); if (!r) return;
    await setDoc(doc(uref(), 'approved', uid), { at: Date.now(), by: me() });
    await deleteDoc(doc(uref(), 'requests', uid));
    await sendAlert(uid, { type:'approved', text: `${label(pub())} approved you into ${uname(S.me.uic)}.` });
    await logEvent(`Approved ${r.label}.`);
  },
  async deny(uid){
    const r = S.requests.find(x => x.uid === uid); if (!r) return;
    await deleteDoc(doc(uref(), 'requests', uid));
    await sendAlert(uid, { type:'denied', text: `Your request to join ${uname(S.me.uic)} was not approved. Check your unit with your leaders.` });
    await logEvent(`Denied ${r.label}.`);
  },
  async removeFromUnit(uid){
    const p = S.people.find(x => x.uid === uid); if (!p) return;
    if ((S.unit.leaders || []).includes(uid)) throw new Error('Remove them from Unit Leadership first.');
    try { await deleteDoc(doc(uref(), 'people', uid)); } catch (e) {}
    await deleteDoc(doc(uref(), 'approved', uid));
    await sendAlert(uid, { type:'removed', text: `You were removed from ${uname(S.me.uic)}.` });
    await logEvent(`Removed ${label(p)} from the unit.`);
  },
  async addLeader(uid){
    const p = S.people.find(x => x.uid === uid); if (!p) return;
    await updateDoc(uref(), { leaders: arrayUnion(uid), ['leaderInfo.' + uid]: label(p) });
    await sendAlert(uid, { type:'leader', text: `You were added to Unit Leadership for ${uname(S.me.uic)}.` });
    await alertLeaders({ type:'leader', text: `${label(pub())} added ${label(p)} to Unit Leadership.` });
    await logEvent(`Added ${label(p)} to Unit Leadership.`);
  },
  async removeLeader(uid){
    const ls = S.unit.leaders || [];
    if (ls.length <= 1) throw new Error('Unit Leadership needs at least one person. Add a replacement first.');
    const name = (S.unit.leaderInfo && S.unit.leaderInfo[uid]) || 'A leader';
    await updateDoc(uref(), { leaders: arrayRemove(uid), ['leaderInfo.' + uid]: deleteField() });
    if (uid !== me()) await sendAlert(uid, { type:'leader', text: `You were removed from Unit Leadership for ${uname(S.me.uic)}.` });
    await alertLeaders({ type:'leader', text: `${label(pub())} removed ${name} from Unit Leadership.` });
    await logEvent(`Removed ${name} from Unit Leadership.`);
  },
  inactive: () => S.people.filter(p => p.uid !== me() && p.lastActiveMs && Date.now() - p.lastActiveMs > INACTIVE_DAYS * DAY),

  // ----- App owner: verify new units -----
  async verifyUnit(uic){
    const u = S.unverified.find(x => x.uic === uic); if (!u) return;
    await updateDoc(doc(fs, 'units', uic), { verified: true });
    await sendAlert(u.adminUid, { type:'verified', text: `${uname(uic)} is verified. You can now approve members and create platoons.` });
  },
  async rejectUnit(uic){
    const u = S.unverified.find(x => x.uic === uic); if (!u) return;
    await deleteDoc(doc(fs, 'units', uic, 'approved', u.adminUid));
    await deleteDoc(doc(fs, 'units', uic));
    await sendAlert(u.adminUid, { type:'denied', text: `${uname(uic)} was not verified. Check with your chain of command and try again.` });
  },

  // ----- I Love Me: the sections a soldier chose to share with their platoon leaders -----
  async syncShared(){
    if (!S.user || !S.me || !S.me.uic || S.access !== 'approved' || !S.me.platoonId || !window.db_shared) return;
    const sections = window.db_shared(); if (!sections) return;
    const ref = doc(fs, 'units', S.me.uic, 'platoons', S.me.platoonId, 'shared', me());
    try {
      if (!Object.keys(sections).length) await deleteDoc(ref);
      else await setDoc(ref, { uid: me(), sections, updatedMs: Date.now() });
    } catch (e) { /* sharing is best effort */ }
  },

  async loadPlatoons(){
    if (!S.me || !S.me.uic || S.platoonsLoading) return;
    S.platoonsLoading = true;
    try {
      const snap = await getDocs(collection(fs, 'units', S.me.uic, 'platoons'));
      S.platoons = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      S.platoonsLoaded = true;
    } finally { S.platoonsLoading = false; }
    notify();
  },
  async createPlatoon(name, title){
    const p = pub(), ref = doc(collection(fs, 'units', S.me.uic, 'platoons'));
    await setDoc(ref, { name, leaders: [me()], leaderInfo: { [me()]: `${label(p)} (${title})` }, createdBy: me(), createdAt: serverTimestamp() });
    await Cloud._enter(ref.id);
  },
  async _enter(pid){
    const p = pub(), pref = doc(fs, 'units', S.me.uic, 'platoons', pid);
    await setDoc(doc(pref, 'members', me()), Object.assign({}, p, { uic: S.me.uic, joinedAt: serverTimestamp() }));
    await updateDoc(doc(fs, 'users', me()), { platoonId: pid });
    S.platoonsLoaded = false; await loadMe();
  },
  // Join a platoon: the platoon's leaders get an alert and can now see this profile.
  async joinPlatoon(pid){
    const pref = doc(fs, 'units', S.me.uic, 'platoons', pid);
    const snap = await getDoc(pref);
    if (!snap.exists()) throw new Error('That platoon no longer exists.');
    const pl = snap.data(), p = pub();
    await Cloud._enter(pid);
    for (const l of (pl.leaders || [])) if (l !== me()) await sendAlert(l, { type:'joined', name: label(p), platoonId: pid, text: `${label(p)} joined ${pl.name}. Their profile is now on your roster.` });
  },
  async leavePlatoon(force){
    const pid = S.me && S.me.platoonId; if (!pid) return;
    const pref = doc(fs, 'units', S.me.uic, 'platoons', pid);
    const snap = await getDoc(pref);
    if (snap.exists()) {
      const pl = snap.data();
      if (!force && (pl.leaders || []).length === 1 && pl.leaders[0] === me()) throw new Error('You are the only leader. Make someone else a leader first, or delete the platoon.');
      if ((pl.leaders || []).includes(me())) await updateDoc(pref, { leaders: arrayRemove(me()) });
      try { await deleteDoc(doc(pref, 'shared', me())); } catch (e) {}
      await deleteDoc(doc(pref, 'members', me()));
    }
    await updateDoc(doc(fs, 'users', me()), { platoonId: null });
    S.platoonsLoaded = false; await loadMe();
  },
  async deletePlatoon(){
    const pid = S.me.platoonId, pref = doc(fs, 'units', S.me.uic, 'platoons', pid);
    const ms = await getDocs(collection(pref, 'members'));
    for (const d of ms.docs) await deleteDoc(d.ref);
    const sh = await getDocs(collection(pref, 'shared'));
    for (const d of sh.docs) await deleteDoc(d.ref);
    await deleteDoc(pref);
    await updateDoc(doc(fs, 'users', me()), { platoonId: null });
    S.platoonsLoaded = false; await loadMe();
  },
  async removeMember(uid){
    const pref = doc(fs, 'units', S.me.uic, 'platoons', S.me.platoonId);
    try { await deleteDoc(doc(pref, 'shared', uid)); } catch (e) {}
    await deleteDoc(doc(pref, 'members', uid));
  },
  async makeLeader(uid, title){
    const pref = doc(fs, 'units', S.me.uic, 'platoons', S.me.platoonId);
    const m = S.members.find(x => x.uid === uid); if (!m) return;
    await updateDoc(pref, { leaders: arrayUnion(uid), ['leaderInfo.' + uid]: `${label(m)} (${title})` });
    await sendAlert(uid, { type:'leader', platoonId: S.me.platoonId, text: `You were made a leader of ${S.platoon.name}.` });
  },

  // Keep the shared copy of the profile current after the user edits it.
  async syncProfile(){
    if (!S.user || !S.me || !S.me.uic) return;
    const p = pub();
    await updateDoc(doc(fs, 'users', me()), Object.assign({}, p, { updatedAt: serverTimestamp() }));
    if (S.me.platoonId) await setDoc(doc(fs, 'units', S.me.uic, 'platoons', S.me.platoonId, 'members', me()), p, { merge: true });
    await ensurePeople();
  },

  markRead: id => updateDoc(doc(fs, 'inbox', me(), 'items', id), { read: true }),
  deleteItem: id => deleteDoc(doc(fs, 'inbox', me(), 'items', id)),
  async clearInbox(){ for (const i of S.inbox) await Cloud.deleteItem(i.id); },
  async markAllRead(){ for (const i of S.inbox) if (!i.read) await Cloud.markRead(i.id); }
};
window.Cloud = Cloud;
notify();
