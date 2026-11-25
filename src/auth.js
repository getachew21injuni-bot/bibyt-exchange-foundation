import { initializeApp } from 'firebase/app'
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, setPersistence, browserLocalPersistence, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth'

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

export async function changeMyPassword(currentPassword, newPassword) {
  const user = auth.currentUser
  if (!user || !user.email) throw new Error('Please sign in again before changing your password.')
  if (typeof newPassword !== 'string' || newPassword.length < 8) throw new Error('New password must contain at least 8 characters.')
  const credential = EmailAuthProvider.credential(user.email, currentPassword)
  await reauthenticateWithCredential(user, credential)
  await updatePassword(user, newPassword)
}
