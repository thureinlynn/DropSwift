import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';

export const BOOTSTRAP_ADMIN_EMAILS = [
  'netcross.mm@gmail.com',
  'thureinlynn.mm@gmail.com',
] as const;

export function isBootstrapAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return BOOTSTRAP_ADMIN_EMAILS.some((adminEmail) => adminEmail.toLowerCase() === normalized);
}

const rawDatabaseId = (
  import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined
)?.trim();

const firebaseConfig = {
  apiKey:
    (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined)?.trim() ||
    'AIzaSyB44TkD1_HooCO5irpHM6xjZ0RPrfyJgPQ',
  authDomain:
    (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined)?.trim() ||
    'dropswift-f260c.firebaseapp.com',
  projectId:
    (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined)?.trim() ||
    'dropswift-f260c',
  storageBucket:
    (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined)?.trim() ||
    'dropswift-f260c.firebasestorage.app',
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined)?.trim() ||
    '578987335211',
  appId:
    (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined)?.trim() ||
    '1:578987335211:web:cae305388bbcf4204d146e',
  measurementId:
    (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID as string | undefined)?.trim() ||
    'G-4WPC8PS1KW',
};

export const firebaseProjectId = firebaseConfig.projectId;
const normalizedDatabaseId =
  rawDatabaseId &&
  rawDatabaseId !== '(default)' &&
  rawDatabaseId !== firebaseConfig.projectId
    ? rawDatabaseId
    : undefined;
export const firebaseDatabaseId = normalizedDatabaseId || '(default)';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreClient(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      normalizedDatabaseId,
    );
  } catch {
    return normalizedDatabaseId
      ? getFirestore(app, normalizedDatabaseId)
      : getFirestore(app);
  }
}

export const db = createFirestoreClient();

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isPermissionDeniedError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  if (code === 'permission-denied') return true;
  if (error instanceof Error) {
    const lower = error.message.toLowerCase();
    return (
      lower.includes('missing or insufficient permissions') ||
      lower.includes('permission-denied')
    );
  }
  return false;
}

export function getFirebaseErrorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled. Please try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Authentication. Add it under Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Console yet. Enable it under Authentication → Sign-in method.';
    case 'auth/requires-recent-login':
      return 'Please sign out and sign in again before changing your password.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'permission-denied':
      return 'Permission denied by Firestore rules. Ensure you are signed in and that the latest Firestore rules are published.';
    default: {
      if (error instanceof Error && error.message) {
        if (error.message.includes('the client is offline')) {
          return 'Unable to reach Firestore. Check your Firebase configuration and internet connection.';
        }
        if (error.message.includes('Missing or insufficient permissions')) {
          return 'Missing or insufficient permissions in Firestore.';
        }
        return error.message;
      }
      return fallback;
    }
  }
}

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  const attempt = async (): Promise<boolean> => {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  };
  try {
    return await attempt();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const isTransient =
      message.includes('the client is offline') ||
      message.includes('Could not reach Cloud Firestore backend') ||
      message.includes('unavailable');
    if (isTransient) {
      try {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        return await attempt();
      } catch (retryError) {
        const retryMsg = retryError instanceof Error ? retryError.message : String(retryError);
        if (
          retryMsg.includes('the client is offline') ||
          retryMsg.includes('Could not reach Cloud Firestore backend')
        ) {
          console.warn(
            'Firestore could not establish a live connection yet. Retrying automatically via listeners.',
          );
        }
        return false;
      }
    }
    return false;
  }
}

void testConnection();
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void testConnection();
  });
}

