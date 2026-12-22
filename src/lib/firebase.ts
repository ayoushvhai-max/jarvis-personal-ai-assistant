/**
 * Local session authentication (no Firebase, no Google Cloud, no billing).
 * The server stores users + sessions in storage/jarvis-db.json.
 */

export interface LocalUser {
  uid: string;
  email: string;
  displayName: string;
  isOwner: boolean;
  emailVerified: boolean;
}

const TOKEN_KEY = 'jarvis_session_token_v1';
const USER_KEY = 'jarvis_session_user_v1';

type Listener = (user: LocalUser | null) => void;
const listeners = new Set<Listener>();

let currentUser: LocalUser | null = null;
let currentToken = '';

function readStored(): { token: string; user: LocalUser | null } {
  try {
    const token = localStorage.getItem(TOKEN_KEY) || '';
    const raw = localStorage.getItem(USER_KEY);
    const user = raw ? (JSON.parse(raw) as LocalUser) : null;
    return { token, user };
  } catch {
    return { token: '', user: null };
  }
}

function writeStored(token: string, user: LocalUser | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    // ignore storage errors
  }
}

function emit(): void {
  for (const listener of listeners) {
    try {
      listener(currentUser);
    } catch {
      // ignore listener errors
    }
  }
}

function setSession(token: string, user: LocalUser | null): void {
  currentToken = token;
  currentUser = user;
  writeStored(token, user);
  emit();
}

// Restore session on load
{
  const stored = readStored();
  currentToken = stored.token;
  currentUser = stored.user;
}

export function onAuthStateChanged(_auth: unknown, callback: Listener): () => void {
  listeners.add(callback);
  // Defer initial callback so React state is ready
  setTimeout(() => callback(currentUser), 0);
  return () => {
    listeners.delete(callback);
  };
}

export async function signInWithOwnerGoogle(): Promise<LocalUser> {
  throw new Error('Google sign-in is disabled in the free build. Use email and password.');
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string,
): Promise<LocalUser> {
  const res = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, displayName }),
  });
  const data = (await res.json()) as { token?: string; user?: LocalUser; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Could not create the account.');
  }
  setSession(data.token, { ...data.user, emailVerified: true });
  return currentUser!;
}

export async function signInWithEmail(email: string, password: string): Promise<LocalUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json()) as { token?: string; user?: LocalUser; error?: string };
  if (!res.ok || !data.token || !data.user) {
    throw new Error(data.error || 'Incorrect email or password.');
  }
  setSession(data.token, { ...data.user, emailVerified: true });
  return currentUser!;
}

export async function signOutOwner(): Promise<void> {
  const token = currentToken;
  setSession('', null);
  if (token) {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // ignore network errors on sign-out
    }
  }
}

export async function getFreshIdToken(): Promise<string> {
  if (!currentToken) {
    throw new Error('Owner authentication session is not active.');
  }
  return currentToken;
}

export function getCurrentUser(): LocalUser | null {
  return currentUser;
}
