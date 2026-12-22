import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onIdTokenChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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

export async function signInWithOwnerGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutOwner(): Promise<void> {
  await signOut(auth);
}

let cachedIdToken = '';
let cachedIdTokenUid = '';
let cachedIdTokenExpMs = 0;

onIdTokenChanged(auth, async (nextUser) => {
  if (!nextUser) {
    cachedIdToken = '';
    cachedIdTokenUid = '';
    cachedIdTokenExpMs = 0;
    return;
  }
  try {
    const token = await nextUser.getIdToken();
    cachedIdToken = token;
    cachedIdTokenUid = nextUser.uid;
    cachedIdTokenExpMs = Date.now() + 45 * 60_000;
  } catch {
    cachedIdToken = '';
  }
});

export async function getFreshIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Owner authentication session is not active.');
  }
  if (cachedIdToken && cachedIdTokenUid === user.uid && Date.now() < cachedIdTokenExpMs) {
    return cachedIdToken;
  }
  const token = await user.getIdToken();
  cachedIdToken = token;
  cachedIdTokenUid = user.uid;
  cachedIdTokenExpMs = Date.now() + 45 * 60_000;
  return token;
}
