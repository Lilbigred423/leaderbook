// The Green Book: online features (sign-in, UIC, platoons, alerts) via Firebase.
// Loaded as a module AFTER js/app.js. It talks to app.js through window.Cloud and
// window.onCloudChange. Only profile fields are shared online. Leader's book data stays on the phone.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, addDoc, onSnapshot, query, orderBy, limit, serverTimestamp, arrayUnion, arrayRemove }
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
const S = { ready:false, user:null, me:null, unit:null, platoon:null, platoons:[], platoonsLoaded:false, members:[], people:[], inbox:[], error:'' };
let unsubs = [];
const notify = () => { if (window.onCloudChange) window.onCloudChange(); };
const SHARED = ['rank','first','last','position','mos','phone','email','milEmail'];
const UIC_RE = /^[A-Z0-9]{6}$/;

function pub(){ const p = (window.db_profile ? window.db_profile() : {}); const o = {}; SHARED.forEach(k => o[k] = p[k] || ''); return o; }
const label = p => `${p.rank || ''} ${p.last || ''}`.trim() || 'Someone';
const me = () => S.user.uid;
const isLeader = () => !!(S.platoon && S.platoon.leaders && S.platoon.leaders.includes(me()));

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
  S.unit = null; S.platoon = null; S.members = []; S.people = [];
  stopAll();
  if (S.me && S.me.uic) {
    const u = await getDoc(doc(fs, 'units', S.me.uic));
    S.unit = u.exists() ? u.data() : null;
    subscribeInbox();
    subscribePeople();
    if (S.me.platoonId) await loadPlatoon();
    await ensurePeople();
  }
  notify();
}

// The unit directory: every member of a UIC can see everyone else's basic profile.
const personRef = () => doc(fs, 'units', S.me.uic, 'people', me());
function cleanPub(){ const p = pub(), o = {}; for (const k in p) if (p[k]) o[k] = p[k]; return o; }   // never overwrite online values with blanks
async function ensurePeople(){
  try { await setDoc(personRef(), Object.assign(cleanPub(), { uid: me(), platoonId: S.me.platoonId || null, platoonName: S.platoon ? S.platoon.name : '' }), { merge: true }); }
  catch (e) { /* the directory is best effort */ }
}
function subscribePeople(){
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
  }
}

function subscribeInbox(){
  const q = query(collection(fs, 'inbox', me(), 'items'), orderBy('createdAtMs', 'desc'), limit(50));
  unsubs.push(onSnapshot(q, s => { S.inbox = s.docs.map(d => ({ id: d.id, ...d.data() })); notify(); }, e => { S.error = msg(e); notify(); }));
}

onAuthStateChanged(auth, async user => {
  stopAll();
  Object.assign(S, { ready:false, user, me:null, unit:null, platoon:null, platoons:[], platoonsLoaded:false, members:[], people:[], inbox:[], error:'', notice:'' });
  if (user) { try { await loadMe(); } catch (e) { S.error = msg(e); } }
  S.ready = true;
  notify();
});

async function sendAlert(toUid, item){
  try { await addDoc(collection(fs, 'inbox', toUid, 'items'), Object.assign({ fromUid: me(), read: false, createdAtMs: Date.now(), createdAt: serverTimestamp() }, item)); }
  catch (e) { /* alert delivery is best effort */ }
}

const Cloud = {
  S, msg, isLeader,
  unread: () => S.inbox.filter(i => !i.read).length,

  signUp: (email, pw) => createUserWithEmailAndPassword(auth, email, pw),
  signIn: (email, pw) => signInWithEmailAndPassword(auth, email, pw),
  resetPw: email => sendPasswordResetEmail(auth, email),
  signOut: () => signOut(auth),

  // Connect the profile to its UIC. The first person to use a UIC becomes its administrator.
  async joinUnit(){
    const p = pub(), uic = ((window.db_profile ? window.db_profile() : {}).uic || '').toUpperCase();
    if (!UIC_RE.test(uic)) throw new Error('Add a valid 6-character UIC to your profile first.');
    if (!p.last) throw new Error('Add your name to your profile first.');
    if (S.me && S.me.platoonId) await Cloud.leavePlatoon(true);
    if (S.me && S.me.uic && S.me.uic !== uic) { try { await deleteDoc(personRef()); } catch (e) {} }
    const uref = doc(fs, 'units', uic);
    const snap = await getDoc(uref);
    if (!snap.exists()) await setDoc(uref, { adminUid: me(), createdAt: serverTimestamp() });
    await setDoc(doc(fs, 'users', me()), Object.assign({}, p, { uic, platoonId: null, updatedAt: serverTimestamp() }));
    S.platoonsLoaded = false; await loadMe();
  },
  async leaveUnit(){
    if (S.me && S.me.platoonId) await Cloud.leavePlatoon(true);
    if (S.me && S.me.uic) { try { await deleteDoc(personRef()); } catch (e) {} }
    await deleteDoc(doc(fs, 'users', me()));
    S.platoonsLoaded = false; await loadMe();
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
      await deleteDoc(doc(pref, 'members', me()));
    }
    await updateDoc(doc(fs, 'users', me()), { platoonId: null });
    S.platoonsLoaded = false; await loadMe();
  },
  async deletePlatoon(){
    const pid = S.me.platoonId, pref = doc(fs, 'units', S.me.uic, 'platoons', pid);
    const ms = await getDocs(collection(pref, 'members'));
    for (const d of ms.docs) await deleteDoc(d.ref);
    await deleteDoc(pref);
    await updateDoc(doc(fs, 'users', me()), { platoonId: null });
    S.platoonsLoaded = false; await loadMe();
  },
  async removeMember(uid){ await deleteDoc(doc(fs, 'units', S.me.uic, 'platoons', S.me.platoonId, 'members', uid)); },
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
  async markAllRead(){ for (const i of S.inbox) if (!i.read) await Cloud.markRead(i.id); }
};
window.Cloud = Cloud;
notify();
