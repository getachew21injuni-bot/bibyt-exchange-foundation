import { initializeApp } from 'firebase/app'
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, setPersistence, browserLocalPersistence, updateProfile, GoogleAuthProvider, signInWithPopup, RecaptchaVerifier, signInWithPhoneNumber } from 'firebase/auth'
import { getFirestore, doc, setDoc, serverTimestamp } from 'firebase/firestore'
const firebaseConfig = {
  apiKey: "AIzaSyDYbrWOmGVJr0FogBdo3nWR4U4t34AZwETw",
  authDomain: "bibyt-exchange.firebaseapp.com",
  projectId: "bibyt-exchange",
  storageBucket: "bibyt-exchange.firebasestorage.app",
  messagingSenderId: "773964270845",
  appId: "1:773964270845:web:5a2715eb755af589664294"
}
const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
const db = getFirestore(app)
export const readyAuth = setPersistence(auth, browserLocalPersistence)
export const watchAuth = callback => onAuthStateChanged(auth, callback)
export const loginWithEmail = async (email, password) => { await readyAuth; return signInWithEmailAndPassword(auth, email, password) }
export const registerWithEmail = async (email, password, details = {}) => {
  await readyAuth
  const credential = await createUserWithEmailAndPassword(auth, email, password)
  const displayName = [details.firstName, details.lastName].filter(Boolean).join(' ').trim()
  if (displayName) await updateProfile(credential.user, { displayName })
  await setDoc(doc(db, 'users', credential.user.uid), { firstName: details.firstName || '', lastName: details.lastName || '', displayName: displayName || email.split('@')[0], phone: '', referralCode: details.referralCode || '', email, photoURL: '', createdAt: serverTimestamp() }, { merge: true })
  return credential
}
export const signInWithGoogle = async () => {
  await readyAuth
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  const credential = await signInWithPopup(auth, provider)
  const parts = (credential.user.displayName || '').trim().split(/\s+/)
  await setDoc(doc(db, 'users', credential.user.uid), { firstName: parts[0] || '', lastName: parts.slice(1).join(' '), displayName: credential.user.displayName || credential.user.email?.split('@')[0] || 'BIBYT User', email: credential.user.email || '', phone: credential.user.phoneNumber || '', photoURL: credential.user.photoURL || '', createdAt: serverTimestamp() }, { merge: true })
  return credential
}
let phoneVerifier = null
export const startPhoneRegistration = async (phone, containerId) => {
  await readyAuth
  if (phoneVerifier) { phoneVerifier.clear(); phoneVerifier = null }
  phoneVerifier = new RecaptchaVerifier(auth, containerId, { size: 'invisible' })
  try { return await signInWithPhoneNumber(auth, phone, phoneVerifier) }
  catch (error) { phoneVerifier.clear(); phoneVerifier = null; throw error }
}
export const completePhoneRegistration = async (confirmation, code, details = {}) => {
  const credential = await confirmation.confirm(code)
  const displayName = [details.firstName, details.lastName].filter(Boolean).join(' ').trim()
  if (displayName) await updateProfile(credential.user, { displayName })
  await setDoc(doc(db, 'users', credential.user.uid), { firstName: details.firstName || '', lastName: details.lastName || '', displayName: displayName || 'BIBYT User', phone: credential.user.phoneNumber || '', email: '', referralCode: details.referralCode || '', photoURL: '', createdAt: serverTimestamp() }, { merge: true })
  if (phoneVerifier) { phoneVerifier.clear(); phoneVerifier = null }
  return credential
}
export const logoutUser = () => signOut(auth)
