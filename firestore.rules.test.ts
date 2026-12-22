/**
 * Firestore Security Rules Adversarial Specification Runner
 * Verifies the "Dirty Dozen" negative test cases against firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-owner profile read',
    operation: 'get',
    path: '/users/owner_b',
    auth: { uid: 'owner_a', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email spoofing',
    operation: 'create',
    path: '/users/owner_a',
    auth: { uid: 'owner_a', email_verified: false },
    payload: { uid: 'owner_a', displayName: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow field injection on profile',
    operation: 'create',
    path: '/users/owner_a',
    auth: { uid: 'owner_a', email_verified: true },
    payload: { uid: 'owner_a', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Forged client timestamp',
    operation: 'create',
    path: '/users/owner_a',
    auth: { uid: 'owner_a', email_verified: true },
    payload: { uid: 'owner_a', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Orphaned memory without parent profile',
    operation: 'create',
    path: '/users/owner_no_profile/memories/m1',
    auth: { uid: 'owner_no_profile', email_verified: true },
    payload: { ownerId: 'owner_no_profile', content: 'Prefer concise answers' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Memory ownerId spoofing',
    operation: 'create',
    path: '/users/owner_a/memories/m1',
    auth: { uid: 'owner_a', email_verified: true },
    payload: { ownerId: 'owner_b', content: 'Cross-tenant write' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Oversized memory content (>1000 chars)',
    operation: 'create',
    path: '/users/owner_a/memories/m1',
    auth: { uid: 'owner_a', email_verified: true },
    payload: { ownerId: 'owner_a', content: 'x'.repeat(1001) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path ID poisoning (>128 chars)',
    operation: 'create',
    path: `/users/owner_a/conversations/${'a'.repeat(129)}`,
    auth: { uid: 'owner_a', email_verified: true },
    payload: { ownerId: 'owner_a', title: 'Bad ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Message creation on non-existent conversation',
    operation: 'create',
    path: '/users/owner_a/conversations/missing_conv/messages/msg1',
    auth: { uid: 'owner_a', email_verified: true },
    payload: { ownerId: 'owner_a', conversationId: 'missing_conv', content: 'Hello' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Unbounded citationUrls array (>15 items)',
    operation: 'create',
    path: '/users/owner_a/conversations/c1/messages/msg1',
    auth: { uid: 'owner_a', email_verified: true },
    payload: {
      ownerId: 'owner_a',
      conversationId: 'c1',
      citationUrls: Array.from({ length: 16 }, (_, i) => `https://example.com/${i}`),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Immutable message content mutation',
    operation: 'update',
    path: '/users/owner_a/conversations/c1/messages/msg1',
    auth: { uid: 'owner_a', email_verified: true },
    payload: { content: 'Tampered assistant output' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket /users list query',
    operation: 'list',
    path: '/users',
    auth: { uid: 'owner_a', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
