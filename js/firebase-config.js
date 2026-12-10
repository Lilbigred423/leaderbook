// Firebase settings for The Green Book.
//
// Paste the firebaseConfig block from the Firebase console here
// (Project settings > General > Your apps > Web app > SDK setup and configuration > Config).
// These values are not secret: they identify the project, and the Firestore
// security rules (firestore.rules) are what protect the data.
//
// While apiKey still says PASTE_..., the app runs exactly as before: phone-only, no sign-in.
export const firebaseConfig = {
  apiKey: 'PASTE_API_KEY',
  authDomain: 'PASTE_PROJECT_ID.firebaseapp.com',
  projectId: 'PASTE_PROJECT_ID',
  storageBucket: 'PASTE_PROJECT_ID.firebasestorage.app',
  messagingSenderId: 'PASTE_SENDER_ID',
  appId: 'PASTE_APP_ID'
};
