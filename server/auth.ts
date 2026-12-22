import type { NextFunction, Request, Response } from 'express';
import { resolveSession, type StoredUser } from './store.ts';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  isOwner: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export function warmAuthCerts(): void {
  // Local session auth needs no remote certificate warm-up.
}

export function toAuthenticatedUser(user: StoredUser): AuthenticatedUser {
  return {
    uid: user.uid,
    email: user.email,
    emailVerified: true,
    displayName: user.displayName,
    isOwner: user.isOwner,
  };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in as owner.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Empty authentication token.' });
    return;
  }

  const user = resolveSession(token);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  req.user = toAuthenticatedUser(user);
  next();
}
