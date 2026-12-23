import { initializeApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth'
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  onSnapshot,
  doc,
  setDoc as _setDoc,
  updateDoc as _updateDoc,
  deleteDoc as _deleteDoc,
  deleteField,
  query,
  where,
  writeBatch,
} from 'firebase/firestore'
import { settle, savable } from './writes.js'
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage'

const firebaseConfig = {
  apiKey: 'AIzaSyCl_v7yBddGdkldYyiKFoR8wQ73R5LdAN0',
  authDomain: 'sleevd-7214c.firebaseapp.com',
  projectId: 'sleevd-7214c',
  storageBucket: 'sleevd-7214c.firebasestorage.app',
  messagingSenderId: '176444568903',
  appId: '1:176444568903:web:0acce08ab1f18b8fe30862',
  measurementId: 'G-67S1G9KPJM',
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})
export const storage = getStorage(app, 'gs://sleevd-7214c.firebasestorage.app')

export const googleProvider = new GoogleAuthProvider()

export async function signInWithGoogle() {
  try {
    await signInWithPopup(auth, googleProvider)
  } catch (e) {
    console.error('Sign-in error:', e)
  }
}

export async function signOutUser() {
  await signOut(auth)
}

// Writes don't wait for the network (writes.js)
export const setDoc    = (ref, data, options) => settle(options ? _setDoc(ref, savable(data), options) : _setDoc(ref, savable(data)))
export const updateDoc = (ref, data) => settle(_updateDoc(ref, savable(data)))
export const deleteDoc = ref => settle(_deleteDoc(ref))

export { onAuthStateChanged, collection, onSnapshot, doc, deleteField, query, where, writeBatch, ref, uploadBytes, getDownloadURL }
