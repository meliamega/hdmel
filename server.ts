import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

type UserRole = 'owner' | 'staff';

interface StoredUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  salt: string;
  passwordHash: string;
  createdAt: string;
  passwordUpdatedAt: string;
}

interface AuthStoreData {
  users: StoredUser[];
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

interface SessionPayload {
  sub: string;
  username: string;
  displayName: string;
  role: UserRole;
  pwdVer: string;
  jti: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
  authPayload?: SessionPayload;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const AUTH_STORE_PATH = path.join(DATA_DIR, 'auth-store.json');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MIN_PASSWORD_LENGTH = 8;

// Read signing secret from env or generate a cryptographic per-boot secret in memory.
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const revokedTokenIds = new Set<string>();
const failedLoginBuckets = new Map<string, { count: number; resetAt: number }>();

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function ensureStoreDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function readAuthStore(): AuthStoreData {
  try {
    if (!fs.existsSync(AUTH_STORE_PATH)) {
      return { users: [] };
    }
    const raw = fs.readFileSync(AUTH_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AuthStoreData>;
    if (!parsed || !Array.isArray(parsed.users)) {
      return { users: [] };
    }
    return { users: parsed.users };
  } catch {
    return { users: [] };
  }
}

function writeAuthStore(store: AuthStoreData): void {
  ensureStoreDir();
  const tmpPath = `${AUTH_STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, AUTH_STORE_PATH);
}

function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return { salt, hash: derived.toString('hex') };
}

function verifyPasswordHash(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeCompareSecret(input: string, expected: string): boolean {
  const inputHash = crypto.createHash('sha256').update(input).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(inputHash, expectedHash);
}

function validateStrongPassword(password: string): string | null {
  if (typeof password !== 'string') {
    return 'Password wajib diisi.';
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }
  if (password.length > 128) {
    return 'Password maksimal 128 karakter.';
  }
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigitOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password);
  if (!hasLetter || !hasDigitOrSymbol) {
    return 'Password harus mengombinasikan huruf dan angka atau tanda baca agar lebih aman.';
  }
  const lowered = password.toLowerCase();
  const commonWeak = new Set(['password1', 'password123', 'admin123', '12345678', 'qwerty123']);
  if (commonWeak.has(lowered)) {
    return 'Password terlalu umum. Gunakan kombinasi yang lebih unik.';
  }
  return null;
}

function validateUsername(username: string): string | null {
  if (typeof username !== 'string') {
    return 'Username wajib diisi.';
  }
  const cleaned = username.trim();
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleaned)) {
    return 'Username harus 3–32 karakter (hanya huruf, angka, titik, garis bawah, atau hubung).';
  }
  return null;
}

function signSessionToken(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) {
      return null;
    }
    if (!decoded.jti || revokedTokenIds.has(decoded.jti)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function issueTokenForUser(user: PublicUser, pwdVer: string): string {
  return signSessionToken({
    sub: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    pwdVer,
    jti: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  });
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function checkRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const bucket = failedLoginBuckets.get(clientKey);
  if (!bucket || now >= bucket.resetAt) {
    return true;
  }
  return bucket.count < 10;
}

function recordFailedAttempt(clientKey: string): void {
  const now = Date.now();
  const bucket = failedLoginBuckets.get(clientKey);
  if (!bucket || now >= bucket.resetAt) {
    failedLoginBuckets.set(clientKey, { count: 1, resetAt: now + 60_000 });
    return;
  }
  bucket.count += 1;
}

function clearFailedAttempts(clientKey: string): void {
  failedLoginBuckets.delete(clientKey);
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah berakhir atau tidak valid. Silakan login ulang.' });
    return;
  }

  if (payload.sub === 'env-owner') {
    if (!getEnvPasscode()) {
      res.status(401).json({ error: 'Sesi tidak lagi aktif. Silakan login ulang.' });
      return;
    }
    req.authUser = {
      id: 'env-owner',
      username: payload.username,
      displayName: payload.displayName,
      role: 'owner',
      createdAt: new Date(0).toISOString(),
    };
    req.authPayload = payload;
    next();
    return;
  }

  const store = readAuthStore();
  const user = store.users.find((u) => u.id === payload.sub);
  if (!user || user.passwordUpdatedAt !== payload.pwdVer) {
    res.status(401).json({ error: 'Sesi tidak lagi valid karena akun atau password telah diubah.' });
    return;
  }

  req.authUser = toPublicUser(user);
  req.authPayload = payload;
  next();
}

function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'owner') {
    res.status(403).json({ error: 'Akses ini hanya tersedia untuk Pemilik Gudang (Owner).' });
    return;
  }
  next();
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const labelScanBuckets = new Map<string, { count: number; resetAt: number }>();

function checkLabelScanRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const bucket = labelScanBuckets.get(clientKey);
  if (!bucket || now >= bucket.resetAt) {
    labelScanBuckets.set(clientKey, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= 45) {
    return false;
  }
  bucket.count += 1;
  return true;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  app.post(
    '/api/scan-label',
    express.json({ limit: '6mb' }),
    async (req: Request, res: Response) => {
      const clientKey = getClientKey(req);
      if (!checkLabelScanRateLimit(clientKey)) {
        res.status(429).json({
          error: 'Terlalu banyak permintaan pembacaan label. Tunggu sebentar lalu coba lagi.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Layanan pembacaan label otomatis (GEMINI_API_KEY) belum aktif pada server.',
        });
        return;
      }

      const { imageBase64, mimeType } = (req.body ?? {}) as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 32) {
        res.status(400).json({ error: 'Data gambar label resi tidak valid.' });
        return;
      }

      const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
      const cleanMime =
        typeof mimeType === 'string' && allowedMimes.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase()
          : 'image/jpeg';

      const base64Data = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
      if (!base64Data || base64Data.length > 7_500_000) {
        res.status(400).json({ error: 'Ukuran gambar label terlalu besar.' });
        return;
      }

      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          store: false,
          generation_config: {
            thinking_level: 'low',
          },
          system_instruction:
            'You are an Indonesian warehouse shipping label OCR extractor. Read the shipping label image (Shopee/SPX, J&T Express, J&T Cargo, Lazada, JNE, SiCepat, Anteraja, ID Express, Ninja, Lion Parcel, Pos Indonesia, TIKI, Wahana) and extract exact fields:\n' +
            '- trackingNumber: exact waybill/AWB/resi code uppercase without spaces (empty string if unreadable).\n' +
            '- courier: courier/expedition name printed on the label (e.g. "SPX Express", "J&T Express", "J&T Cargo", "JNE", "SiCepat", "Anteraja", "Lazada Express", etc., empty string if unknown).\n' +
            '- recipientName: the CUSTOMER/RECIPIENT name (Penerima / Kepada / To), NEVER the sender/store (Pengirim/Seller). Clean masked asterisks only if readable, otherwise preserve exact recipient name (empty string if not visible).\n' +
            '- weightGrams: integer package weight converted strictly to GRAMS (e.g. "1.2 kg" -> 1200, "1,5 kg" -> 1500, "0.5 kg" -> 500, "750 gr" -> 750, "2 kg" -> 2000). Return 0 ONLY if no weight is visible anywhere on the label.\n' +
            '- paymentType: "cod" if COD/DFOD/Bayar di Tempat is printed or COD nominal > 0, "non_cod" if explicitly Non-COD/Cashless/Prepaid/COD Rp0, otherwise "unknown".\n' +
            '- codAmount: integer IDR amount to collect if COD (0 if Non-COD or not printed).\n' +
            '- itemSummary: concise product/SKU summary if printed on label (empty string if not visible).',
          input: [
            {
              type: 'image',
              mime_type: cleanMime,
              data: base64Data,
            },
            {
              type: 'text',
              text: 'Ekstrak nomor resi, ekspedisi, nama pelanggan/penerima, berat paket dalam gram, status COD/Non-COD, dan ringkasan isi paket dari foto label pengiriman ini.',
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                trackingNumber: { type: 'string' },
                courier: { type: 'string' },
                recipientName: { type: 'string' },
                weightGrams: { type: 'integer' },
                paymentType: { type: 'string', enum: ['cod', 'non_cod', 'unknown'] },
                codAmount: { type: 'integer' },
                itemSummary: { type: 'string' },
              },
              required: [
                'trackingNumber',
                'courier',
                'recipientName',
                'weightGrams',
                'paymentType',
                'codAmount',
                'itemSummary',
              ],
            },
          },
        });

        const rawJson = interaction.output_text?.trim();
        if (!rawJson) {
          res.status(502).json({ error: 'Model tidak mengembalikan hasil pembacaan label.' });
          return;
        }

        const parsed = JSON.parse(rawJson) as {
          trackingNumber?: string;
          courier?: string;
          recipientName?: string;
          weightGrams?: number;
          paymentType?: string;
          codAmount?: number;
          itemSummary?: string;
        };

        const cleanTracking = String(parsed.trackingNumber ?? '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '');
        const cleanRecipient = String(parsed.recipientName ?? '').trim();
        const weightGrams =
          typeof parsed.weightGrams === 'number' &&
          Number.isFinite(parsed.weightGrams) &&
          parsed.weightGrams > 0
            ? Math.min(500_000, Math.round(parsed.weightGrams))
            : 0;
        const codAmount =
          typeof parsed.codAmount === 'number' &&
          Number.isFinite(parsed.codAmount) &&
          parsed.codAmount > 0
            ? Math.round(parsed.codAmount)
            : 0;
        const paymentType =
          parsed.paymentType === 'cod' || codAmount > 0
            ? 'cod'
            : parsed.paymentType === 'non_cod'
              ? 'non_cod'
              : 'unknown';

        res.json({
          trackingNumber: cleanTracking,
          courier: String(parsed.courier ?? '').trim(),
          recipientName: cleanRecipient,
          weightGrams,
          paymentType,
          codAmount,
          itemSummary: String(parsed.itemSummary ?? '').trim(),
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Gagal membaca label resi melalui server.';
        console.error('scan-label error:', message);
        res.status(502).json({ error: `Gagal membaca detail label resi: ${message}` });
      }
    }
  );

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const store = readAuthStore();
    const hasEnvPasscode = getEnvPasscode().length > 0;
    res.json({
      needsSetup: store.users.length === 0 && !hasEnvPasscode,
      hasUsers: store.users.length > 0,
      hasEnvPasscode,
      minPasswordLength: MIN_PASSWORD_LENGTH,
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    const store = readAuthStore();
    if (store.users.length > 0) {
      res.status(403).json({
        error: 'Akun admin awal sudah dibuat. Silakan login menggunakan username dan password.',
      });
      return;
    }

    const { username, displayName, password } = (req.body ?? {}) as {
      username?: string;
      displayName?: string;
      password?: string;
    };

    const usernameError = validateUsername(username ?? '');
    if (usernameError) {
      res.status(400).json({ error: usernameError });
      return;
    }

    const cleanDisplayName = (displayName ?? '').trim();
    if (cleanDisplayName.length < 2 || cleanDisplayName.length > 60) {
      res.status(400).json({ error: 'Nama tampilan harus 2–60 karakter.' });
      return;
    }

    const passwordError = validateStrongPassword(password ?? '');
    if (passwordError) {
      res.status(400).json({ error: passwordError });
      return;
    }

    const nowIso = new Date().toISOString();
    const { salt, hash } = hashPassword(password!);
    const ownerUser: StoredUser = {
      id: `usr-${crypto.randomUUID()}`,
      username: username!.trim().toLowerCase(),
      displayName: cleanDisplayName,
      role: 'owner',
      salt,
      passwordHash: hash,
      createdAt: nowIso,
      passwordUpdatedAt: nowIso,
    };

    writeAuthStore({ users: [ownerUser] });
    const publicUser = toPublicUser(ownerUser);
    const token = issueTokenForUser(publicUser, ownerUser.passwordUpdatedAt);
    res.status(201).json({ token, user: publicUser });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    if (!checkRateLimit(clientKey)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan login gagal. Tunggu 1 menit lalu coba kembali.',
      });
      return;
    }

    const { username, password } = (req.body ?? {}) as {
      username?: string;
      password?: string;
    };

    if (typeof password !== 'string' || password.length === 0) {
      res.status(400).json({ error: 'Password wajib diisi.' });
      return;
    }

    const store = readAuthStore();
    const normalizedUsername = (username ?? '').trim().toLowerCase();
    const envPasscode = getEnvPasscode();

    if (store.users.length === 0 && !envPasscode) {
      res.status(400).json({ error: 'Akun admin belum diatur. Lakukan pengaturan password awal.' });
      return;
    }

    if (normalizedUsername) {
      const matched = store.users.find((u) => u.username.toLowerCase() === normalizedUsername);
      if (matched && verifyPasswordHash(password, matched.salt, matched.passwordHash)) {
        clearFailedAttempts(clientKey);
        const publicUser = toPublicUser(matched);
        const token = issueTokenForUser(publicUser, matched.passwordUpdatedAt);
        res.json({ token, user: publicUser });
        return;
      }
    }

    if (
      envPasscode &&
      (!normalizedUsername || normalizedUsername === 'admin' || normalizedUsername === 'owner') &&
      safeCompareSecret(password, envPasscode)
    ) {
      clearFailedAttempts(clientKey);
      const envOwner: PublicUser = {
        id: 'env-owner',
        username: normalizedUsername || 'owner',
        displayName: 'Pemilik Gudang',
        role: 'owner',
        createdAt: new Date(0).toISOString(),
      };
      const token = issueTokenForUser(envOwner, 'env');
      res.json({ token, user: envOwner });
      return;
    }

    recordFailedAttempt(clientKey);
    res.status(401).json({ error: 'Username atau password salah. Silakan periksa kembali.' });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.authPayload?.jti) {
      revokedTokenIds.add(req.authPayload.jti);
    }
    res.json({ ok: true });
  });

  app.post(
    '/api/auth/change-password',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const user = req.authUser!;
      if (user.id === 'env-owner') {
        res.status(400).json({
          error:
            'Anda login menggunakan ADMIN_PASSCODE dari environment server. Ubah melalui Secrets atau buat akun permanen di daftar pengguna.',
        });
        return;
      }

      const { currentPassword, newPassword } = (req.body ?? {}) as {
        currentPassword?: string;
        newPassword?: string;
      };

      if (typeof currentPassword !== 'string' || !currentPassword) {
        res.status(400).json({ error: 'Password saat ini wajib diisi.' });
        return;
      }

      const passwordError = validateStrongPassword(newPassword ?? '');
      if (passwordError) {
        res.status(400).json({ error: passwordError });
        return;
      }

      const store = readAuthStore();
      const idx = store.users.findIndex((u) => u.id === user.id);
      if (idx < 0) {
        res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
        return;
      }

      const stored = store.users[idx];
      if (!verifyPasswordHash(currentPassword, stored.salt, stored.passwordHash)) {
        res.status(401).json({ error: 'Password saat ini tidak cocok.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const { salt, hash } = hashPassword(newPassword!);
      store.users[idx] = {
        ...stored,
        salt,
        passwordHash: hash,
        passwordUpdatedAt: nowIso,
      };
      writeAuthStore(store);

      const publicUser = toPublicUser(store.users[idx]);
      const token = issueTokenForUser(publicUser, nowIso);
      res.json({ token, user: publicUser });
    }
  );

  app.get(
    '/api/auth/users',
    requireAuth,
    requireOwner,
    (_req: AuthenticatedRequest, res: Response) => {
      const store = readAuthStore();
      res.json({ users: store.users.map(toPublicUser) });
    }
  );

  app.post(
    '/api/auth/users',
    requireAuth,
    requireOwner,
    (req: AuthenticatedRequest, res: Response) => {
      const { username, displayName, password, role } = (req.body ?? {}) as {
        username?: string;
        displayName?: string;
        password?: string;
        role?: UserRole;
      };

      const usernameError = validateUsername(username ?? '');
      if (usernameError) {
        res.status(400).json({ error: usernameError });
        return;
      }

      const cleanDisplayName = (displayName ?? '').trim();
      if (cleanDisplayName.length < 2 || cleanDisplayName.length > 60) {
        res.status(400).json({ error: 'Nama petugas harus 2–60 karakter.' });
        return;
      }

      const passwordError = validateStrongPassword(password ?? '');
      if (passwordError) {
        res.status(400).json({ error: passwordError });
        return;
      }

      const targetRole: UserRole = role === 'owner' ? 'owner' : 'staff';
      const normalized = username!.trim().toLowerCase();
      const store = readAuthStore();
      if (store.users.some((u) => u.username.toLowerCase() === normalized)) {
        res.status(409).json({ error: `Username "${normalized}" sudah digunakan.` });
        return;
      }

      const nowIso = new Date().toISOString();
      const { salt, hash } = hashPassword(password!);
      const newUser: StoredUser = {
        id: `usr-${crypto.randomUUID()}`,
        username: normalized,
        displayName: cleanDisplayName,
        role: targetRole,
        salt,
        passwordHash: hash,
        createdAt: nowIso,
        passwordUpdatedAt: nowIso,
      };

      store.users.push(newUser);
      writeAuthStore(store);
      res.status(201).json({ user: toPublicUser(newUser) });
    }
  );

  app.delete(
    '/api/auth/users/:id',
    requireAuth,
    requireOwner,
    (req: AuthenticatedRequest, res: Response) => {
      const targetId = req.params.id;
      if (targetId === req.authUser?.id) {
        res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang aktif digunakan.' });
        return;
      }

      const store = readAuthStore();
      const target = store.users.find((u) => u.id === targetId);
      if (!target) {
        res.status(404).json({ error: 'Akun pengguna tidak ditemukan.' });
        return;
      }

      if (target.role === 'owner') {
        const remainingOwners = store.users.filter((u) => u.role === 'owner' && u.id !== targetId);
        if (remainingOwners.length === 0) {
          res.status(400).json({ error: 'Minimal harus tersisa satu akun Pemilik Gudang.' });
          return;
        }
      }

      writeAuthStore({ users: store.users.filter((u) => u.id !== targetId) });
      res.json({ ok: true });
    }
  );

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: hmrEnabled ? { server: httpServer } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PackSheet server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
