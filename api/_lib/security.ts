import crypto from 'node:crypto';
import type { AttemptRecord, QuestionOrder, TestMode } from '../../src/types.ts';

export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  json(payload: unknown): void;
  setHeader(name: string, value: string): void;
  end(): void;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

// Salted scrypt hash generated for the requested initial admin password.
// Always overridden when process.env.ADMIN_PASSCODE is configured.
const DEFAULT_ADMIN_SCRYPT_HASH =
  'b7214dc62b4d304c253e9aed16c7fa64:44f98c2cac27ba24853fa1264452c3ef27811876a69b23f1d52880122aa706719ca828568753ae995de5c52519927de3f8f373d71469960d44b32748073e202e';

function getSigningKey(): string {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret) return envSecret;
  // Derive a consistent signing key across separate Vercel serverless lambda instances
  // using server-only environment variables and the salted admin credential hash.
  const material = [
    (process.env.ADMIN_PASSCODE || '').trim(),
    (process.env.ADMIN_PASSCODE_HASH || '').trim(),
    DEFAULT_ADMIN_SCRYPT_HASH,
    (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    'session-key-v1',
  ].join('|');
  return crypto.createHash('sha256').update(material).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    crypto.timingSafeEqual(aBuf, aBuf);
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function verifyScryptHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function verifyAdminPassword(password: string): boolean {
  const clean = password.trim();
  if (!clean) return false;
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass) {
    return safeEqual(clean, envPass);
  }
  const envHash = (process.env.ADMIN_PASSCODE_HASH || '').trim();
  return verifyScryptHash(clean, envHash || DEFAULT_ADMIN_SCRYPT_HASH);
}

export function issueAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: Date.now() + SESSION_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function extractBearer(req: ApiRequest): string | undefined {
  const raw = req.headers.authorization || req.headers.Authorization;
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

export function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  const expected = crypto
    .createHmac('sha256', getSigningKey())
    .update(payload)
    .digest('base64url');
  if (!safeEqual(sig, expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return data.role === 'admin' && typeof data.exp === 'number' && Date.now() < data.exp;
  } catch {
    return false;
  }
}

export function getTelegramEnv() {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  const groupLabel = (process.env.TELEGRAM_GROUP_LABEL || 'Attestatsiya guruhi').trim();
  return {
    botToken,
    chatId,
    groupLabel,
    configured: Boolean(botToken && chatId),
  };
}

export function maskToken(token: string): string {
  if (!token) return '';
  if (token.length <= 10) return '••••••••';
  return `${token.slice(0, 6)}••••••${token.slice(-4)}`;
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function isValidBotToken(token: string): boolean {
  return /^\d{5,15}:[A-Za-z0-9_-]{20,64}$/.test(token);
}

export function isValidChatId(chatId: string): boolean {
  return /^-?\d{5,20}$/.test(chatId) || /^@[a-zA-Z0-9_]{5,32}$/.test(chatId);
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins} daq ${String(rem).padStart(2, '0')} son`;
}

export function getGradeLabel(pct: number): string {
  if (pct >= 86) return "A'lo (Oliy toifa darajasi)";
  if (pct >= 71) return 'Yaxshi (1-toifa darajasi)';
  if (pct >= 56) return 'Qoniqarli (2-toifa darajasi)';
  return 'Qoniqarsiz (Qayta tayyorgarlik)';
}

function modeLabelUz(mode: TestMode): string {
  if (mode === 'exam') return 'Imtihon';
  if (mode === 'practice') return "Mashg'ulot";
  return 'Erkin test';
}

function orderLabelUz(order: QuestionOrder): string {
  if (order === 'smart') return 'Smart-Navbat';
  if (order === 'mistakes') return 'Xatolarim';
  return 'Tasodifiy';
}

export function buildAttemptTelegramText(attempt: AttemptRecord): string {
  const dateStr = new Date(attempt.completedAt).toLocaleString('uz-UZ', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const badge =
    attempt.percentage >= 86
      ? '🏆'
      : attempt.percentage >= 71
      ? '🟢'
      : attempt.percentage >= 56
      ? '🟡'
      : '🔴';

  return [
    `${badge} <b>YANGI ATTESTATSIYA NATIJASI</b>`,
    `<b>${escapeHtml(attempt.packTitle)}</b>`,
    ``,
    `👤 <b>O'qituvchi:</b> ${escapeHtml(attempt.fullName)}`,
    `🏫 <b>Maktab:</b> ${escapeHtml(attempt.school)}`,
    `📋 <b>Rejim:</b> ${escapeHtml(modeLabelUz(attempt.mode))} · ${escapeHtml(
      orderLabelUz(attempt.order)
    )}`,
    attempt.category !== 'all' ? `🗂 <b>Bo'lim:</b> ${escapeHtml(attempt.category)}` : '',
    ``,
    `✅ <b>To'g'ri:</b> ${attempt.correctCount} / ${attempt.totalQuestions}`,
    `❌ <b>Noto'g'ri:</b> ${attempt.wrongCount}`,
    attempt.unansweredCount > 0 ? `⚪ <b>Belgilanmagan:</b> ${attempt.unansweredCount}` : '',
    `📊 <b>Natija:</b> <b>${attempt.percentage.toFixed(1)}%</b>`,
    `⏱ <b>Sarflangan vaqt:</b> ${formatDuration(attempt.durationSeconds)}`,
    `🏅 <b>Baho:</b> ${escapeHtml(attempt.gradeLabel)}`,
    `🕒 <b>Sana:</b> ${escapeHtml(dateStr)}`,
  ]
    .filter((line) => line !== undefined && (line === '' || line.trim().length > 0))
    .join('\n');
}

export async function sendTelegramHtml(text: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = getTelegramEnv();
  if (!cfg.botToken || !cfg.chatId) {
    return {
      ok: false,
      error:
        "TELEGRAM_BOT_TOKEN va TELEGRAM_CHAT_ID Vercel Environment Variables bo'limida sozlanmagan.",
    };
  }
  if (!isValidBotToken(cfg.botToken)) {
    return { ok: false, error: "TELEGRAM_BOT_TOKEN formati noto'g'ri." };
  }
  if (!isValidChatId(cfg.chatId)) {
    return { ok: false, error: "TELEGRAM_CHAT_ID formati noto'g'ri (masalan: -1001234567890)." };
  }

  try {
    const endpoint = `https://api.telegram.org/bot${cfg.botToken}/sendMessage`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: cfg.chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (!resp.ok || !data.ok) {
      return { ok: false, error: data.description || `Telegram xatosi (${resp.status})` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Tarmoq xatosi' };
  }
}

export function parseJsonBody<T>(body: unknown): T {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as T;
    } catch {
      return {} as T;
    }
  }
  if (body && typeof body === 'object') {
    return body as T;
  }
  return {} as T;
}
