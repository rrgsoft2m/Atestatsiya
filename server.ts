import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import mammoth from 'mammoth';
import { DEFAULT_QUESTIONS } from './src/data/defaultQuestions.ts';
import type {
  AdminAnalytics,
  AnswerReviewItem,
  AttemptRecord,
  PublicSummary,
  Question,
  SchoolStat,
  ScoreBucket,
  TeacherStat,
  TelegramSettingsPublic,
  TestMode,
  QuestionOrder,
} from './src/types.ts';
import {
  normalizeQuestion,
  parseQuestionsFromJson,
  parseQuestionsFromText,
} from './src/utils/parser.ts';

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

interface TelegramStoreConfig {
  botToken: string;
  chatId: string;
  autoSend: boolean;
  groupLabel: string;
}

interface StoreData {
  packTitle: string;
  packSubtitle: string;
  questions: Question[];
  attempts: AttemptRecord[];
  telegram: TelegramStoreConfig;
  adminHash: string | null; // format: saltHex:derivedKeyHex
}

function defaultStore(): StoreData {
  return {
    packTitle: 'Attestatsiya 2026 Bahorgi',
    packSubtitle: "O'qituvchilar malaka toifasi va attestatsiyaga tayyorgarlik test bazasi",
    questions: DEFAULT_QUESTIONS,
    attempts: [],
    telegram: {
      botToken: '',
      chatId: '',
      autoSend: true,
      groupLabel: 'Attestatsiya guruhi',
    },
    adminHash: null,
  };
}

function ensureStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const seeded = defaultStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(seeded, null, 2), 'utf8');
    return seeded;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const base = defaultStore();
    return {
      packTitle: typeof parsed.packTitle === 'string' && parsed.packTitle.trim() ? parsed.packTitle : base.packTitle,
      packSubtitle:
        typeof parsed.packSubtitle === 'string' && parsed.packSubtitle.trim()
          ? parsed.packSubtitle
          : base.packSubtitle,
      questions: Array.isArray(parsed.questions) && parsed.questions.length > 0 ? parsed.questions : base.questions,
      attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
      telegram: {
        botToken: typeof parsed.telegram?.botToken === 'string' ? parsed.telegram.botToken : '',
        chatId: typeof parsed.telegram?.chatId === 'string' ? parsed.telegram.chatId : '',
        autoSend: typeof parsed.telegram?.autoSend === 'boolean' ? parsed.telegram.autoSend : true,
        groupLabel:
          typeof parsed.telegram?.groupLabel === 'string' && parsed.telegram.groupLabel.trim()
            ? parsed.telegram.groupLabel
            : base.telegram.groupLabel,
      },
      adminHash: typeof parsed.adminHash === 'string' ? parsed.adminHash : null,
    };
  } catch {
    const seeded = defaultStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(seeded, null, 2), 'utf8');
    return seeded;
  }
}

let store: StoreData = ensureStore();

function persistStore(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

// ---------- Password Hashing & Session Auth ----------
const sessions = new Map<string, number>(); // token -> expiryMs
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function safeCompareStrings(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    // Burn comparable time
    crypto.timingSafeEqual(aBuf, aBuf);
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function issueSession(): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_TTL_MS);
  return token;
}

function isTokenValid(token: string | undefined): boolean {
  if (!token) return false;
  const expiry = sessions.get(token);
  if (!expiry) return false;
  if (Date.now() > expiry) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function extractBearer(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice(7).trim();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearer(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: 'Admin avtorizatsiyasi talab qilinadi.' });
    return;
  }
  next();
}

// ---------- Telegram Helper ----------
function getEffectiveTelegram(): {
  botToken: string;
  chatId: string;
  autoSend: boolean;
  groupLabel: string;
  envControlled: boolean;
} {
  const envToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const envChat = (process.env.TELEGRAM_CHAT_ID || '').trim();
  const envControlled = Boolean(envToken && envChat);
  return {
    botToken: envToken || store.telegram.botToken.trim(),
    chatId: envChat || store.telegram.chatId.trim(),
    autoSend: store.telegram.autoSend,
    groupLabel: store.telegram.groupLabel || 'Attestatsiya guruhi',
    envControlled,
  };
}

function maskToken(token: string): string {
  if (!token) return '';
  if (token.length <= 10) return '••••••••';
  return `${token.slice(0, 6)}••••••${token.slice(-4)}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isValidChatId(chatId: string): boolean {
  return /^-?\d{5,20}$/.test(chatId) || /^@[a-zA-Z0-9_]{5,32}$/.test(chatId);
}

function isValidBotToken(token: string): boolean {
  return /^\d{5,15}:[A-Za-z0-9_-]{20,64}$/.test(token);
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins} daq ${String(rem).padStart(2, '0')} son`;
}

function getGradeLabel(pct: number): string {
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

async function sendTelegramMessage(text: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = getEffectiveTelegram();
  if (!cfg.botToken || !cfg.chatId) {
    return { ok: false, error: "Telegram Bot tokeni yoki guruh ID si sozlanmagan." };
  }
  if (!isValidBotToken(cfg.botToken)) {
    return { ok: false, error: "Telegram Bot tokeni formati noto'g'ri." };
  }
  if (!isValidChatId(cfg.chatId)) {
    return { ok: false, error: "Telegram guruh ID si formati noto'g'ri (masalan: -1001234567890)." };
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
    const msg = err instanceof Error ? err.message : "Tarmoq xatosi";
    return { ok: false, error: msg };
  }
}

function buildAttemptTelegramText(attempt: AttemptRecord): string {
  const dateStr = new Date(attempt.completedAt).toLocaleString('uz-UZ', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const badge = attempt.percentage >= 86 ? '🏆' : attempt.percentage >= 71 ? '🟢' : attempt.percentage >= 56 ? '🟡' : '🔴';

  return [
    `${badge} <b>YANGI ATTESTATSIYA NATIJASI</b>`,
    `<b>${escapeHtml(attempt.packTitle)}</b>`,
    ``,
    `👤 <b>O'qituvchi:</b> ${escapeHtml(attempt.fullName)}`,
    `🏫 <b>Maktab:</b> ${escapeHtml(attempt.school)}`,
    `📋 <b>Rejim:</b> ${escapeHtml(modeLabelUz(attempt.mode))} · ${escapeHtml(orderLabelUz(attempt.order))}`,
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

function buildPublicSummary(): PublicSummary {
  const activeQuestions = store.questions.filter((q) => !q.disabled);
  const imageRefCount = store.questions.filter((q) => q.hasImageRef).length;
  const catMap = new Map<string, number>();
  for (const q of activeQuestions) {
    const name = q.category || 'Umumiy informatika';
    catMap.set(name, (catMap.get(name) || 0) + 1);
  }
  const categories = Array.from(catMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const uniqueTeachers = new Set(
    store.attempts.map((a) => `${a.fullName.trim().toLowerCase()}|${a.school.trim().toLowerCase()}`)
  ).size;

  const tg = getEffectiveTelegram();

  return {
    packTitle: store.packTitle,
    packSubtitle: store.packSubtitle,
    totalQuestions: store.questions.length,
    activeQuestions: activeQuestions.length,
    imageRefCount,
    categories,
    totalAttempts: store.attempts.length,
    uniqueTeachers,
    telegramConfigured: Boolean(tg.botToken && tg.chatId),
  };
}

function buildAnalytics(): AdminAnalytics {
  const attempts = [...store.attempts].sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
  );

  const teacherMap = new Map<string, {
    key: string;
    fullName: string;
    school: string;
    attempts: AttemptRecord[];
  }>();

  const schoolMap = new Map<string, {
    school: string;
    teacherKeys: Set<string>;
    percentages: number[];
  }>();

  for (const a of attempts) {
    const tKey = `${a.fullName.trim().toLowerCase()}|${a.school.trim().toLowerCase()}`;
    const existing = teacherMap.get(tKey);
    if (existing) {
      existing.attempts.push(a);
    } else {
      teacherMap.set(tKey, { key: tKey, fullName: a.fullName, school: a.school, attempts: [a] });
    }

    const sKey = a.school.trim().toLowerCase();
    const sExisting = schoolMap.get(sKey);
    if (sExisting) {
      sExisting.teacherKeys.add(tKey);
      sExisting.percentages.push(a.percentage);
    } else {
      schoolMap.set(sKey, {
        school: a.school,
        teacherKeys: new Set([tKey]),
        percentages: [a.percentage],
      });
    }
  }

  const byTeacher: TeacherStat[] = Array.from(teacherMap.values())
    .map((entry) => {
      const sorted = [...entry.attempts].sort(
        (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
      );
      const totalAnswered = entry.attempts.reduce((s, r) => s + r.totalQuestions, 0);
      const totalCorrect = entry.attempts.reduce((s, r) => s + r.correctCount, 0);
      const avgPct =
        entry.attempts.reduce((s, r) => s + r.percentage, 0) / Math.max(1, entry.attempts.length);
      const bestPct = Math.max(...entry.attempts.map((r) => r.percentage));
      return {
        key: entry.key,
        fullName: entry.fullName,
        school: entry.school,
        attempts: entry.attempts.length,
        totalAnswered,
        totalCorrect,
        avgPercentage: Number(avgPct.toFixed(1)),
        bestPercentage: Number(bestPct.toFixed(1)),
        lastPercentage: Number(sorted[0].percentage.toFixed(1)),
        lastAttemptAt: sorted[0].completedAt,
      };
    })
    .sort((a, b) => b.avgPercentage - a.avgPercentage || b.attempts - a.attempts);

  const bySchool: SchoolStat[] = Array.from(schoolMap.values())
    .map((entry) => ({
      school: entry.school,
      teachers: entry.teacherKeys.size,
      attempts: entry.percentages.length,
      avgPercentage: Number(
        (entry.percentages.reduce((s, p) => s + p, 0) / Math.max(1, entry.percentages.length)).toFixed(1)
      ),
    }))
    .sort((a, b) => b.avgPercentage - a.avgPercentage);

  const buckets: ScoreBucket[] = [
    { range: '0–40%', count: 0 },
    { range: '41–55%', count: 0 },
    { range: '56–70%', count: 0 },
    { range: '71–85%', count: 0 },
    { range: '86–100%', count: 0 },
  ];
  for (const a of attempts) {
    if (a.percentage <= 40) buckets[0].count++;
    else if (a.percentage <= 55) buckets[1].count++;
    else if (a.percentage <= 70) buckets[2].count++;
    else if (a.percentage <= 85) buckets[3].count++;
    else buckets[4].count++;
  }

  const overallAvg =
    attempts.length > 0
      ? Number((attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length).toFixed(1))
      : 0;
  const passCount = attempts.filter((a) => a.percentage >= 56).length;
  const passRate = attempts.length > 0 ? Number(((passCount / attempts.length) * 100).toFixed(1)) : 0;

  return {
    totalAttempts: attempts.length,
    uniqueTeachers: byTeacher.length,
    uniqueSchools: bySchool.length,
    overallAvgPercentage: overallAvg,
    passRate,
    telegramSentCount: attempts.filter((a) => a.telegramStatus === 'sent').length,
    telegramFailedCount: attempts.filter((a) => a.telegramStatus === 'failed').length,
    byTeacher,
    bySchool,
    scoreDistribution: buckets,
    recentAttempts: attempts.slice(0, 120).map(({ review: _r, ...rest }) => rest),
  };
}

// ---------- Express App ----------
async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Basic health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public summary
  app.get('/api/public/summary', (_req, res) => {
    res.json(buildPublicSummary());
  });

  // Public telegram readiness check (boolean only — never exposes token or chatId)
  app.get('/api/public/telegram-status', (_req, res) => {
    const tg = getEffectiveTelegram();
    res.json({ configured: Boolean(tg.botToken && tg.chatId) });
  });

  // Public questions for test session (strips nothing needed for practice instant feedback,
  // while final score is always recomputed server-side from store.questions)
  app.get('/api/questions', (req, res) => {
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const active = store.questions.filter((q) => !q.disabled);
    const filtered = category !== 'all' ? active.filter((q) => (q.category || 'Umumiy informatika') === category) : active;
    res.json({
      packTitle: store.packTitle,
      totalActive: active.length,
      questions: filtered,
    });
  });

  // Submit test result (computes exact score server-side & auto-sends to Telegram)
  app.post('/api/results', async (req, res) => {
    const body = req.body as {
      fullName?: unknown;
      school?: unknown;
      mode?: unknown;
      order?: unknown;
      category?: unknown;
      durationSeconds?: unknown;
      timeLimitMinutes?: unknown;
      answers?: unknown; // Array<{ questionId: string|number, selectedIndex: number|null }>
    };

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
    const school = typeof body.school === 'string' ? body.school.trim().slice(0, 140) : '';
    if (fullName.length < 2 || school.length < 2) {
      res.status(400).json({ error: "Ism-familiya va maktab nomi kiritilishi shart." });
      return;
    }

    const mode: TestMode =
      body.mode === 'practice' || body.mode === 'exam' || body.mode === 'free' ? body.mode : 'exam';
    const order: QuestionOrder =
      body.order === 'smart' || body.order === 'random' || body.order === 'mistakes' ? body.order : 'smart';
    const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim().slice(0, 80) : 'all';
    const durationSeconds =
      typeof body.durationSeconds === 'number' && Number.isFinite(body.durationSeconds)
        ? Math.max(1, Math.min(24 * 3600, Math.round(body.durationSeconds)))
        : 0;
    const timeLimitMinutes =
      typeof body.timeLimitMinutes === 'number' && Number.isFinite(body.timeLimitMinutes)
        ? Math.max(0, Math.min(600, Math.round(body.timeLimitMinutes)))
        : 0;

    if (!Array.isArray(body.answers) || body.answers.length === 0) {
      res.status(400).json({ error: "Kamida bitta savol javobi yuborilishi kerak." });
      return;
    }

    const qById = new Map<string, Question>();
    for (const q of store.questions) {
      qById.set(String(q.id), q);
    }

    let correctCount = 0;
    let wrongCount = 0;
    let unansweredCount = 0;
    const mistakeQuestionIds: Array<number | string> = [];
    const review: AnswerReviewItem[] = [];

    for (const ans of body.answers) {
      if (!ans || typeof ans !== 'object') continue;
      const aObj = ans as { questionId?: unknown; selectedIndex?: unknown };
      const q = qById.get(String(aObj.questionId));
      if (!q) continue;

      const correctIndex = q.options.findIndex((o) => o.is_correct);
      const selIdx =
        typeof aObj.selectedIndex === 'number' &&
        Number.isInteger(aObj.selectedIndex) &&
        aObj.selectedIndex >= 0 &&
        aObj.selectedIndex < q.options.length
          ? aObj.selectedIndex
          : null;

      let isCorrect = false;
      if (selIdx === null) {
        unansweredCount++;
        mistakeQuestionIds.push(q.id);
      } else if (selIdx === correctIndex) {
        correctCount++;
        isCorrect = true;
      } else {
        wrongCount++;
        mistakeQuestionIds.push(q.id);
      }

      review.push({
        questionId: q.id,
        question: q.question,
        category: q.category,
        options: q.options,
        selectedIndex: selIdx,
        correctIndex,
        isCorrect,
      });
    }

    const totalQuestions = review.length;
    if (totalQuestions === 0) {
      res.status(400).json({ error: "Yuborilgan savollar bazada topilmadi." });
      return;
    }

    const percentage = Number(((correctCount / totalQuestions) * 100).toFixed(1));
    const attempt: AttemptRecord = {
      id: `att-${crypto.randomUUID()}`,
      fullName,
      school,
      packTitle: store.packTitle,
      mode,
      order,
      category,
      totalQuestions,
      correctCount,
      wrongCount,
      unansweredCount,
      percentage,
      durationSeconds,
      timeLimitMinutes,
      gradeLabel: getGradeLabel(percentage),
      completedAt: new Date().toISOString(),
      telegramStatus: 'skipped',
      mistakeQuestionIds,
      review,
    };

    const tg = getEffectiveTelegram();
    if (tg.autoSend && tg.botToken && tg.chatId) {
      const sent = await sendTelegramMessage(buildAttemptTelegramText(attempt));
      if (sent.ok) {
        attempt.telegramStatus = 'sent';
      } else {
        attempt.telegramStatus = 'failed';
        attempt.telegramError = sent.error;
      }
    }

    store.attempts.unshift(attempt);
    if (store.attempts.length > 2000) {
      store.attempts = store.attempts.slice(0, 2000);
    }
    persistStore();

    res.status(201).json(attempt);
  });

  // Public retry telegram for a freshly completed attempt (uses server-stored record ID)
  app.post('/api/results/:id/retry-telegram', async (req, res) => {
    const attempt = store.attempts.find((a) => a.id === req.params.id);
    if (!attempt) {
      res.status(404).json({ error: 'Natija topilmadi.' });
      return;
    }
    const tg = getEffectiveTelegram();
    if (!tg.botToken || !tg.chatId) {
      res.status(400).json({ error: "Telegram bot hali sozlanmagan. Admin paneldan sozlang." });
      return;
    }
    const sent = await sendTelegramMessage(buildAttemptTelegramText(attempt));
    if (sent.ok) {
      attempt.telegramStatus = 'sent';
      attempt.telegramError = undefined;
    } else {
      attempt.telegramStatus = 'failed';
      attempt.telegramError = sent.error;
    }
    persistStore();
    res.json({ telegramStatus: attempt.telegramStatus, telegramError: attempt.telegramError });
  });

  // ---------- Admin Auth ----------
  app.get('/api/admin/auth-status', (req, res) => {
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    const needsSetup = !envPass && !store.adminHash;
    const authenticated = isTokenValid(extractBearer(req));
    res.json({
      configured: !needsSetup,
      needsSetup,
      envControlled: Boolean(envPass),
      authenticated,
      serverless: false,
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPass || store.adminHash) {
      res.status(403).json({ error: "Admin paroli allaqachon o'rnatilgan." });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 4 || password.length > 64) {
      res.status(400).json({ error: "Parol kamida 4 ta belgidan iborat bo'lishi kerak." });
      return;
    }
    store.adminHash = hashPassword(password);
    persistStore();
    const token = issueSession();
    res.status(201).json({ token });
  });

  app.post('/api/admin/login', (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password) {
      res.status(400).json({ error: 'Parolni kiriting.' });
      return;
    }
    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    let ok = false;
    if (envPass) {
      ok = safeCompareStrings(password, envPass);
    } else if (store.adminHash) {
      ok = verifyPassword(password, store.adminHash);
    } else {
      res.status(400).json({ error: "Avval admin parolini o'rnating." });
      return;
    }

    if (!ok) {
      res.status(401).json({ error: "Parol noto'g'ri." });
      return;
    }
    const token = issueSession();
    res.json({ token });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearer(req);
    if (token) sessions.delete(token);
    res.json({ ok: true });
  });

  // ---------- Protected Admin Routes ----------
  app.get('/api/admin/analytics', requireAdmin, (_req, res) => {
    res.json(buildAnalytics());
  });

  app.delete('/api/admin/attempts/:id', requireAdmin, (req, res) => {
    const idx = store.attempts.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Natija topilmadi.' });
      return;
    }
    store.attempts.splice(idx, 1);
    persistStore();
    res.json({ ok: true });
  });

  app.post('/api/admin/attempts/:id/resend-telegram', requireAdmin, async (req, res) => {
    const attempt = store.attempts.find((a) => a.id === req.params.id);
    if (!attempt) {
      res.status(404).json({ error: 'Natija topilmadi.' });
      return;
    }
    const sent = await sendTelegramMessage(buildAttemptTelegramText(attempt));
    if (sent.ok) {
      attempt.telegramStatus = 'sent';
      attempt.telegramError = undefined;
    } else {
      attempt.telegramStatus = 'failed';
      attempt.telegramError = sent.error;
    }
    persistStore();
    res.json({
      ok: sent.ok,
      telegramStatus: attempt.telegramStatus,
      telegramError: attempt.telegramError,
    });
  });

  app.get('/api/admin/questions', requireAdmin, (_req, res) => {
    res.json({
      packTitle: store.packTitle,
      packSubtitle: store.packSubtitle,
      questions: store.questions,
    });
  });

  app.patch('/api/admin/pack', requireAdmin, (req, res) => {
    const packTitle = typeof req.body?.packTitle === 'string' ? req.body.packTitle.trim().slice(0, 100) : '';
    const packSubtitle =
      typeof req.body?.packSubtitle === 'string' ? req.body.packSubtitle.trim().slice(0, 220) : '';
    if (packTitle) store.packTitle = packTitle;
    if (packSubtitle) store.packSubtitle = packSubtitle;
    persistStore();
    res.json({ packTitle: store.packTitle, packSubtitle: store.packSubtitle });
  });

  // Preview parsed JSON
  app.post('/api/admin/questions/parse-json', requireAdmin, (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    if (!text.trim()) {
      res.status(400).json({ error: "Fayl bo'sh." });
      return;
    }
    const result = parseQuestionsFromJson(text);
    if (result.error) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      questions: result.questions,
      skipped: result.skipped,
      imageRefCount: result.questions.filter((q) => q.hasImageRef).length,
    });
  });

  // Preview parsed Word (.docx)
  app.post('/api/admin/questions/parse-docx', requireAdmin, async (req, res) => {
    const base64 = typeof req.body?.base64 === 'string' ? req.body.base64 : '';
    if (!base64) {
      res.status(400).json({ error: 'Word fayli topilmadi.' });
      return;
    }
    try {
      const cleaned = base64.replace(/^data:[^;]+;base64,/, '');
      const buffer = Buffer.from(cleaned, 'base64');
      if (buffer.length > 15 * 1024 * 1024) {
        res.status(400).json({ error: 'Fayl hajmi 15 MB dan oshmasligi kerak.' });
        return;
      }
      const extracted = await mammoth.extractRawText({ buffer });
      const parsed = parseQuestionsFromText(extracted.value || '');
      res.json({
        questions: parsed.questions,
        skipped: parsed.skipped,
        imageRefCount: parsed.questions.filter((q) => q.hasImageRef).length,
        rawPreview: (extracted.value || '').slice(0, 600),
      });
    } catch {
      res.status(400).json({
        error: "Word (.docx) faylini o'qib bo'lmadi. Faqat .docx formatdagi faylni yuklang.",
      });
    }
  });

  // Commit bulk import (merge or replace)
  app.post('/api/admin/questions/import', requireAdmin, (req, res) => {
    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const skipImageRefs = Boolean(req.body?.skipImageRefs);
    const incoming = Array.isArray(req.body?.questions) ? req.body.questions : [];
    if (incoming.length === 0) {
      res.status(400).json({ error: "Import uchun savollar ro'yxati bo'sh." });
      return;
    }

    const normalized: Question[] = [];
    for (let i = 0; i < incoming.length; i++) {
      const item = incoming[i] as Partial<Question> & {
        question: string;
        options: { text: string; is_correct: boolean }[];
      };
      const norm = normalizeQuestion(item, `imp-${Date.now()}-${i}`);
      if (!norm) continue;
      if (skipImageRefs && norm.hasImageRef) {
        norm.disabled = true;
      }
      normalized.push(norm);
    }

    if (normalized.length === 0) {
      res.status(400).json({ error: "Yaroqli savollar topilmadi." });
      return;
    }

    if (mode === 'replace') {
      store.questions = normalized;
    } else {
      const seenTexts = new Set(store.questions.map((q) => q.question.trim().toLowerCase()));
      let maxNumId = store.questions.reduce(
        (m, q) => (typeof q.id === 'number' && q.id > m ? q.id : m),
        0
      );
      for (const q of normalized) {
        const key = q.question.trim().toLowerCase();
        if (seenTexts.has(key)) continue;
        seenTexts.add(key);
        maxNumId++;
        store.questions.push({ ...q, id: maxNumId });
      }
    }

    persistStore();
    res.json({
      totalQuestions: store.questions.length,
      activeQuestions: store.questions.filter((q) => !q.disabled).length,
      importedCount: normalized.length,
    });
  });

  // Add or update a single question
  app.post('/api/admin/questions/save', requireAdmin, (req, res) => {
    const body = req.body as Partial<Question> & {
      question?: string;
      options?: { text: string; is_correct: boolean }[];
    };
    const isEdit = body.id !== undefined && body.id !== null && body.id !== '';
    const norm = normalizeQuestion(
      {
        id: isEdit ? body.id : `q-${Date.now()}`,
        question: body.question || '',
        options: body.options || [],
        category: body.category,
        grade: body.grade,
        disabled: body.disabled,
      },
      `q-${Date.now()}`
    );
    if (!norm) {
      res.status(400).json({ error: "Savol matni va kamida 2 ta variant (1 tasi to'g'ri) kiritilishi kerak." });
      return;
    }

    if (isEdit) {
      const idx = store.questions.findIndex((q) => String(q.id) === String(body.id));
      if (idx !== -1) {
        store.questions[idx] = { ...store.questions[idx], ...norm, id: store.questions[idx].id };
      } else {
        store.questions.unshift(norm);
      }
    } else {
      const maxNumId = store.questions.reduce(
        (m, q) => (typeof q.id === 'number' && q.id > m ? q.id : m),
        0
      );
      norm.id = maxNumId + 1;
      store.questions.unshift(norm);
    }

    persistStore();
    res.json({ question: norm, totalQuestions: store.questions.length });
  });

  // Toggle disable/enable for image-dependent questions or single question
  app.post('/api/admin/questions/toggle-image-refs', requireAdmin, (req, res) => {
    const disable = Boolean(req.body?.disable);
    let affected = 0;
    for (const q of store.questions) {
      if (q.hasImageRef) {
        q.disabled = disable;
        affected++;
      }
    }
    persistStore();
    res.json({ affected, activeQuestions: store.questions.filter((q) => !q.disabled).length });
  });

  app.delete('/api/admin/questions/:id', requireAdmin, (req, res) => {
    const idx = store.questions.findIndex((q) => String(q.id) === String(req.params.id));
    if (idx === -1) {
      res.status(404).json({ error: 'Savol topilmadi.' });
      return;
    }
    store.questions.splice(idx, 1);
    persistStore();
    res.json({ ok: true, totalQuestions: store.questions.length });
  });

  // Telegram settings (never returns full bot token)
  app.get('/api/admin/telegram', requireAdmin, (_req, res) => {
    const cfg = getEffectiveTelegram();
    const out: TelegramSettingsPublic = {
      configured: Boolean(cfg.botToken && cfg.chatId),
      envControlled: cfg.envControlled,
      maskedToken: maskToken(cfg.botToken),
      chatId: cfg.chatId,
      autoSend: cfg.autoSend,
      groupLabel: cfg.groupLabel,
    };
    res.json(out);
  });

  app.put('/api/admin/telegram', requireAdmin, (req, res) => {
    const body = req.body as {
      botToken?: unknown;
      chatId?: unknown;
      autoSend?: unknown;
      groupLabel?: unknown;
      clearToken?: unknown;
    };

    if (body.clearToken === true) {
      store.telegram.botToken = '';
    } else if (typeof body.botToken === 'string' && body.botToken.trim()) {
      const token = body.botToken.trim();
      if (!isValidBotToken(token)) {
        res.status(400).json({ error: "Bot tokeni formati noto'g'ri (masalan: 123456789:AAH...)." });
        return;
      }
      store.telegram.botToken = token;
    }

    if (typeof body.chatId === 'string') {
      const cid = body.chatId.trim();
      if (cid && !isValidChatId(cid)) {
        res.status(400).json({ error: "Guruh Chat ID formati noto'g'ri (masalan: -1001234567890 yoki @guruh)." });
        return;
      }
      store.telegram.chatId = cid;
    }

    if (typeof body.autoSend === 'boolean') {
      store.telegram.autoSend = body.autoSend;
    }

    if (typeof body.groupLabel === 'string' && body.groupLabel.trim()) {
      store.telegram.groupLabel = body.groupLabel.trim().slice(0, 80);
    }

    persistStore();
    const cfg = getEffectiveTelegram();
    const out: TelegramSettingsPublic = {
      configured: Boolean(cfg.botToken && cfg.chatId),
      envControlled: cfg.envControlled,
      maskedToken: maskToken(cfg.botToken),
      chatId: cfg.chatId,
      autoSend: cfg.autoSend,
      groupLabel: cfg.groupLabel,
    };
    res.json(out);
  });

  app.post('/api/admin/telegram/test', requireAdmin, async (_req, res) => {
    const nowStr = new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' });
    const msg = [
      `✅ <b>Attestatsiya Casebook — sinov xabari</b>`,
      ``,
      `Telegram bot guruhga muvaffaqiyatli ulandi!`,
      `O'qituvchilar testni yakunlashi bilan natijalar shu guruhga avtomatik yuboriladi.`,
      `🕒 ${escapeHtml(nowStr)}`,
    ].join('\n');
    const result = await sendTelegramMessage(msg);
    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // Vite dev middleware vs static production serve
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Attestatsiya Casebook server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
