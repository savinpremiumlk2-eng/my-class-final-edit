import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  setPersistence,
  type Auth,
} from 'firebase/auth';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

const KEEP_SIGNED_IN_KEY = 'myclass_keep_signed_in_v1';

function shouldPersistLocally(): boolean {
  try {
    return typeof window === 'undefined' || window.localStorage.getItem(KEEP_SIGNED_IN_KEY) !== '0';
  } catch {
    return true;
  }
}

function createAuthInstance(): Auth {
  if (typeof window === 'undefined') {
    return getAuth(app);
  }
  const initialPersistence = shouldPersistLocally()
    ? [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence]
    : [browserSessionPersistence];
  try {
    return initializeAuth(app, {
      persistence: initialPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createAuthInstance();

export async function applyAuthPersistence(remember: boolean): Promise<void> {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(KEEP_SIGNED_IN_KEY, remember ? '1' : '0');
    }
  } catch {
    // ignore storage failures
  }
  if (remember) {
    try {
      await setPersistence(auth, indexedDBLocalPersistence);
      return;
    } catch {
      // Fall back to localStorage persistence
    }
    try {
      await setPersistence(auth, browserLocalPersistence);
      return;
    } catch {
      // Fall back to session persistence
    }
  }
  try {
    await setPersistence(auth, browserSessionPersistence);
  } catch {
    // ignore in restricted environments
  }
}

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
    });
  } catch {
    return getFirestore(app);
  }
}

export const firestore = createFirestoreInstance();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const analyticsPromise: Promise<Analytics | null> = (async () => {
  try {
    if (typeof window !== 'undefined' && (await isSupported())) {
      return getAnalytics(app);
    }
  } catch {
    // Analytics may be unavailable in restricted or headless browser contexts
  }
  return null;
})();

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
