/**
 * PackSheet Firestore Security Rules Contract & Dirty Dozen Adversarial Suite
 * Mirrors the exact invariants enforced by firestore.rules for static verification.
 */

export interface SimulatedAuth {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface DirtyDozenCase {
  name: string;
  auth: SimulatedAuth | null;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  reason: string;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidRuleId(id: string): boolean {
  return typeof id === 'string' && VALID_ID_REGEX.test(id);
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    name: '01. Unauthenticated order create',
    auth: null,
    path: '/users/userA/orders/ord-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'request.auth == null fails isVerifiedUser()',
  },
  {
    name: '02. Unverified email spoofing admin email',
    auth: { uid: 'attacker', email: 'megaamelia2110@gmail.com', emailVerified: false },
    path: '/users/userA/manifests/MNF-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'email_verified == false blocks both standard and admin checks',
  },
  {
    name: '03. Cross-tenant PII profile get',
    auth: { uid: 'userB', email: 'b@example.com', emailVerified: true },
    path: '/users/userA',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'PII document restricted to isOwner(userId) || isAdmin()',
  },
  {
    name: '04. Cross-tenant orders list scraping',
    auth: { uid: 'userB', email: 'b@example.com', emailVerified: true },
    path: '/users/userA/orders',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list requires resource.data.ownerId == request.auth.uid && isOwner(userId)',
  },
  {
    name: '05. OwnerId spoofing on order create',
    auth: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    path: '/users/userA/orders/ord-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().ownerId must equal userId and request.auth.uid',
  },
  {
    name: '06. Shadow field injection (isAdmin / role)',
    auth: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    path: '/users/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'keys().hasOnly(...) rejects unallowed ghost/RBAC fields',
  },
  {
    name: '07. Path ID poisoning with illegal characters',
    auth: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    path: '/users/userA/orders/bad$id',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId(orderId) rejects non-[a-zA-Z0-9_-] characters',
  },
  {
    name: '08. Client-forged timestamp injection',
    auth: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    path: '/users/userA/orders/ord-1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'createdAt and updatedAt must strictly equal request.time',
  },
  {
    name: '09. Immutable createdAt modification on update',
    auth: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    path: '/users/userA/orders/ord-1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().createdAt == existing().createdAt and affectedKeys().hasOnly(...) block modification',
  },
  {
    name: '10. Terminal state lock bypass on completed manifest',
    auth: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    path: '/users/userA/manifests/MNF-20261215-01',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'existing().status == completed prevents non-admin updates',
  },
  {
    name: '11. Denial-of-wallet oversized signature payload',
    auth: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    path: '/users/userA/manifests/MNF-20261215-01',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidManifest enforces signatureDataUrl.size() <= 250000',
  },
  {
    name: '12. Self-assigned admin privilege escalation',
    auth: { uid: 'userA', email: 'a@example.com', emailVerified: true },
    path: '/admins/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: '/admins writes restricted strictly to existing isAdmin()',
  },
];

// Sanity check on Dirty Dozen fixture integrity
if (DIRTY_DOZEN_CASES.length !== 12) {
  throw new Error('Expected exactly 12 Dirty Dozen adversarial security test cases.');
}
