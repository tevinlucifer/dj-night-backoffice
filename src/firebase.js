import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

const readEnv = (key) => {
  const value = import.meta.env[key]
  return typeof value === 'string' ? value.trim() : ''
}

const firebaseApiKey = readEnv('VITE_FIREBASE_API_KEY')
const firebaseAuthDomain = readEnv('VITE_FIREBASE_AUTH_DOMAIN')
const firebaseProjectId = readEnv('VITE_FIREBASE_PROJECT_ID')
const firebaseStorageBucket = readEnv('VITE_FIREBASE_STORAGE_BUCKET')
const firebaseMessagingSenderId = readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID')
const firebaseAppId = readEnv('VITE_FIREBASE_APP_ID')

export const isFirebaseConfigured = Boolean(firebaseApiKey && firebaseProjectId)
export const firestoreDocumentsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId || '')}/databases/(default)/documents`

const firebaseConfig = {
  apiKey: firebaseApiKey || 'missing-api-key',
  authDomain: firebaseAuthDomain,
  projectId: firebaseProjectId || 'missing-project-id',
  storageBucket: firebaseStorageBucket,
  messagingSenderId: firebaseMessagingSenderId,
  appId: firebaseAppId,
}

const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig)

export const firebaseAuth = getAuth(firebaseApp)

function createFirestoreInstance(app) {
  if (!isFirebaseConfigured) {
    return getFirestore(app)
  }

  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    })
  } catch {
    return getFirestore(app)
  }
}

export const firestore = createFirestoreInstance(firebaseApp)

export class FirebaseApiError extends Error {
  constructor(message, status) {
    super(message)
    this.name = 'FirebaseApiError'
    this.status = status
  }
}

export async function firebaseRequest(url, options = {}) {
  const response = await fetch(url, options)
  const responseText = await response.text()
  let payload = null

  if (responseText) {
    try {
      payload = JSON.parse(responseText)
    } catch {
      payload = { rawText: responseText }
    }
  }

  if (!response.ok) {
    throw new FirebaseApiError(
      payload?.error?.message || `Firebase request failed (${response.status})`,
      response.status,
    )
  }

  return payload
}

export function decodeFirestoreValue(value) {
  if (!value || typeof value !== 'object') return undefined
  if ('stringValue' in value) return value.stringValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return Number(value.doubleValue)
  if ('booleanValue' in value) return value.booleanValue
  if ('timestampValue' in value) return value.timestampValue
  if ('nullValue' in value) return null
  if ('mapValue' in value) {
    return Object.fromEntries(
      Object.entries(value.mapValue.fields || {}).map(([key, fieldValue]) => [
        key,
        decodeFirestoreValue(fieldValue),
      ]),
    )
  }
  if ('arrayValue' in value) {
    return (value.arrayValue.values || []).map(decodeFirestoreValue)
  }
  return undefined
}