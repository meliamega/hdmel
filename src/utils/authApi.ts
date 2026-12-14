export type AuthRole = 'owner' | 'staff';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: AuthRole;
  createdAt: string;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  hasUsers: boolean;
  hasEnvPasscode: boolean;
  minPasswordLength: number;
}

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
}

export interface PasswordStrength {
  minLength: boolean;
  hasLetter: boolean;
  hasDigitOrSymbol: boolean;
  hasMixedCaseAndSymbol: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Belum Memenuhi' | 'Cukup' | 'Kuat' | 'Sangat Kuat';
  isValid: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrength {
  const minLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigitOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);
  const hasUpperAndLower = /[A-Z]/.test(password) && /[a-z]/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);
  const hasMixedCaseAndSymbol = password.length >= 10 && hasUpperAndLower && hasSymbol;

  const isValid = minLength && hasLetter && hasDigitOrSymbol;
  let score: 0 | 1 | 2 | 3 | 4 = 0;
  if (password.length > 0) score = 1;
  if (minLength && (hasLetter || hasDigitOrSymbol)) score = 2;
  if (isValid) score = 3;
  if (isValid && (hasMixedCaseAndSymbol || password.length >= 12)) score = 4;

  const label =
    !isValid
      ? 'Belum Memenuhi'
      : score === 4
        ? 'Sangat Kuat'
        : 'Kuat';

  return {
    minLength,
    hasLetter,
    hasDigitOrSymbol,
    hasMixedCaseAndSymbol,
    score,
    label: isValid ? label : password.length >= 6 ? 'Cukup' : 'Belum Memenuhi',
    isValid,
  };
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Terjadi kesalahan saat memproses permintaan.');
  }
  return data;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status');
  return parseJsonResponse<AuthStatusResponse>(res);
}

export async function setupInitialAdmin(payload: {
  username: string;
  displayName: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<AuthSessionResponse>(res);
}

export async function loginWithPassword(payload: {
  username: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<AuthSessionResponse>(res);
}

export async function logoutSession(token: string): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}

export async function changeOwnPassword(
  token: string,
  payload: { currentPassword: string; newPassword: string }
): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<AuthSessionResponse>(res);
}

export async function fetchUsers(token: string): Promise<AuthUser[]> {
  const res = await fetch('/api/auth/users', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonResponse<{ users: AuthUser[] }>(res);
  return data.users;
}

export async function createStaffUser(
  token: string,
  payload: { username: string; displayName: string; password: string; role: AuthRole }
): Promise<AuthUser> {
  const res = await fetch('/api/auth/users', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ user: AuthUser }>(res);
  return data.user;
}

export async function deleteStaffUser(token: string, userId: string): Promise<void> {
  const res = await fetch(`/api/auth/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseJsonResponse<{ ok: boolean }>(res);
}
