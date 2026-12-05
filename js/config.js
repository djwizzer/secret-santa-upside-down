// Configuration Firebase (projet de Raphaël).
// Colle ici le bloc "firebaseConfig" donné par la console Firebase.
// Ces valeurs sont faites pour être publiques : la sécurité vient des règles Firestore.
// Tant que c'est null, le site tourne en MODE DÉMO (données stockées dans le navigateur).
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyACL_wyDADVPOWxgS9jPKt4I6_shy2q3Gw',
  authDomain: 'secret-santa-hawkins.firebaseapp.com',
  projectId: 'secret-santa-hawkins',
  storageBucket: 'secret-santa-hawkins.firebasestorage.app',
  messagingSenderId: '508588999365',
  appId: '1:508588999365:web:4f259f5489e2387730e6ac',
};

// Domaine fictif utilisé pour les comptes des joueurs (pas de vrais e-mails).
export const EMAIL_DOMAIN = 'hawkins.party';
