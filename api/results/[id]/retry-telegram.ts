import type { AttemptRecord, QuestionOrder, TestMode } from '../../../src/types.ts';
import {
  buildAttemptTelegramText,
  getGradeLabel,
  getTelegramEnv,
  parseJsonBody,
  sendTelegramHtml,
  type ApiRequest,
  type ApiResponse,
} from '../../_lib/security.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const tg = getTelegramEnv();
  if (!tg.configured) {
    res.status(400).json({
      telegramStatus: 'skipped',
      telegramError:
        "TELEGRAM_BOT_TOKEN va TELEGRAM_CHAT_ID Vercel Environment Variables bo'limida sozlanmagan.",
    });
    return;
  }

  const body = parseJsonBody<{ attempt?: Partial<AttemptRecord> }>(req.body);
  const raw = body.attempt;
  if (!raw || typeof raw.fullName !== 'string' || typeof raw.school !== 'string') {
    res.status(400).json({ error: "Natija ma'lumotlari yetarli emas." });
    return;
  }

  const totalQuestions = Math.max(1, Math.min(2000, Math.round(Number(raw.totalQuestions) || 0)));
  const correctCount = Math.max(0, Math.min(totalQuestions, Math.round(Number(raw.correctCount) || 0)));
  const wrongCount = Math.max(0, Math.min(totalQuestions, Math.round(Number(raw.wrongCount) || 0)));
  const unansweredCount = Math.max(
    0,
    Math.min(totalQuestions, Math.round(Number(raw.unansweredCount) || 0))
  );
  const percentage = Number(((correctCount / totalQuestions) * 100).toFixed(1));
  const mode: TestMode =
    raw.mode === 'practice' || raw.mode === 'exam' || raw.mode === 'free' ? raw.mode : 'exam';
  const order: QuestionOrder =
    raw.order === 'smart' || raw.order === 'random' || raw.order === 'mistakes'
      ? raw.order
      : 'smart';

  const safeAttempt: AttemptRecord = {
    id: typeof raw.id === 'string' ? raw.id.slice(0, 80) : `att-${Date.now()}`,
    fullName: raw.fullName.trim().slice(0, 120),
    school: raw.school.trim().slice(0, 140),
    packTitle:
      typeof raw.packTitle === 'string' && raw.packTitle.trim()
        ? raw.packTitle.trim().slice(0, 100)
        : 'Attestatsiya 2026 Bahorgi',
    mode,
    order,
    category:
      typeof raw.category === 'string' && raw.category.trim()
        ? raw.category.trim().slice(0, 80)
        : 'all',
    totalQuestions,
    correctCount,
    wrongCount,
    unansweredCount,
    percentage,
    durationSeconds: Math.max(0, Math.min(86400, Math.round(Number(raw.durationSeconds) || 0))),
    timeLimitMinutes: Math.max(0, Math.min(600, Math.round(Number(raw.timeLimitMinutes) || 0))),
    gradeLabel: getGradeLabel(percentage),
    completedAt:
      typeof raw.completedAt === 'string' && !Number.isNaN(Date.parse(raw.completedAt))
        ? raw.completedAt
        : new Date().toISOString(),
    telegramStatus: 'skipped',
    mistakeQuestionIds: [],
  };

  const sent = await sendTelegramHtml(buildAttemptTelegramText(safeAttempt));
  if (sent.ok) {
    res.status(200).json({ telegramStatus: 'sent' });
  } else {
    res.status(400).json({ telegramStatus: 'failed', telegramError: sent.error });
  }
}
