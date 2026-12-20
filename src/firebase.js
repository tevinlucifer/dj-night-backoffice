const firebaseApiKey = import.meta.env.VITE_FIREBASE_API_KEY
const firebaseProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID

export const isFirebaseConfigured = Boolean(firebaseApiKey && firebaseProjectId)
export const firestoreDocumentsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId || '')}/databases/(default)/documents`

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
  const payload = responseText ? JSON.parse(responseText) : null

  if (!response.ok) {
    throw new FirebaseApiError(
      payload?.error?.message || `Firebase request failed (${response.status})`,
      response.status,
    )
  }

  return payload
}

export function decodeFirestoreValue(value) {
  if ('stringValue' in value) return value.stringValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('doubleValue' in value) return value.doubleValue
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
