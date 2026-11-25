import { initializeApp } from 'firebase/app'
import { getFirestore } from 'firebase/firestore'
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, setPersistence, browserLocalPersistence } from 'firebase/auth'

// Firebase Web App configuration for BIBYT Exchange.
const firebaseConfig = {
  apiKey: "AIzaSyDYbrWOmGVJr0FogBdo3nWRU4t34AZwETw",
  authDomain: "bibyt-exchange.firebaseapp.com",
  projectId: "bibyt-exchange",
  storageBucket: "bibyt-exchange.firebasestorage.app",
  messagingSenderId: "773964270845",
  appId: "1:773964270845:web:5a2715eb755af589664294"
}

const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)
export const readyAuth = setPersistence(auth, browserLocalPersistence)
export const watchAuth = callback => onAuthStateChanged(auth, callback)
export const loginWithEmail = async (email, password) => {
  await readyAuth
  return signInWithEmailAndPassword(auth, email, password)
}
export const registerWithEmail = async (email, password) => {
  await readyAuth
  return createUserWithEmailAndPassword(auth, email, password)
}
export const logoutUser = () => signOut(auth)
