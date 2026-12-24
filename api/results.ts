import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AnswerReviewItem, AttemptRecord, Question, QuestionOrder, TestMode } from '../src/types.ts';
import {
  buildAttemptTelegramText,
  getGradeLabel,
  getTelegramEnv,
  parseJsonBody,
  sendTelegramHtml,
  type ApiRequest,
  type ApiResponse,
} from './_lib/security.ts';

let cachedQuestionMap: Map<string, Question> | null = null;
function getQuestionMap(): Map<string, Question> {
  if (cachedQuestionMap) return cachedQuestionMap;
  const candidates = [
    path.resolve(process.cwd(), 'src/data/defaultQuestions.json'),
    new URL('../src/data/defaultQuestions.json', import.meta.url),
  ];
  let parsed: Question[] = [];
  for (const target of candidates) {
    try {
      const raw = fs.readFileSync(target, 'utf8');
      const data = JSON.parse(raw) as unknown;
      if (Array.isArray(data)) {
        parsed = data as Question[];
        break;
      }
    } catch {
      // try next path
    }
  }
  const map = new Map<string, Question>();
  for (const q of parsed) {
    map.set(String(q.id), q);
  }
  cachedQuestionMap = map;
  return map;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = parseJsonBody<{
    fullName?: unknown;
    school?: unknown;
    packTitle?: unknown;
    mode?: unknown;
    order?: unknown;
    category?: unknown;
    durationSeconds?: unknown;
    timeLimitMinutes?: unknown;
    answers?: unknown;
  }>(req.body);

  const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';
  const school = typeof body.school === 'string' ? body.school.trim().slice(0, 140) : '';
  if (fullName.length < 2 || school.length < 2) {
    res.status(400).json({ error: "Ism-familiya va maktab nomi kiritilishi shart." });
    return;
  }

  const packTitle =
    typeof body.packTitle === 'string' && body.packTitle.trim()
      ? body.packTitle.trim().slice(0, 100)
      : 'Attestatsiya 2026 Bahorgi';
  const mode: TestMode =
    body.mode === 'practice' || body.mode === 'exam' || body.mode === 'free' ? body.mode : 'exam';
  const order: QuestionOrder =
    body.order === 'smart' || body.order === 'random' || body.order === 'mistakes'
      ? body.order
      : 'smart';
  const category =
    typeof body.category === 'string' && body.category.trim()
      ? body.category.trim().slice(0, 80)
      : 'all';
  const durationSeconds =
    typeof body.durationSeconds === 'number' && Number.isFinite(body.durationSeconds)
      ? Math.max(1, Math.min(24 * 3600, Math.round(body.durationSeconds)))
      : 0;
  const timeLimitMinutes =
    typeof body.timeLimitMinutes === 'number' && Number.isFinite(body.timeLimitMinutes)
      ? Math.max(0, Math.min(600, Math.round(body.timeLimitMinutes)))
      : 0;

  if (!Array.isArray(body.answers) || body.answers.length === 0) {
    res.status(400).json({ error: 'Kamida bitta savol javobi yuborilishi kerak.' });
    return;
  }

  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  const mistakeQuestionIds: Array<number | string> = [];
  const review: AnswerReviewItem[] = [];

  const questionMap = getQuestionMap();
  for (const ans of body.answers) {
    if (!ans || typeof ans !== 'object') continue;
    const aObj = ans as { questionId?: unknown; selectedIndex?: unknown };
    const q = questionMap.get(String(aObj.questionId));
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
    // Signal client to grade locally for custom Firestore-uploaded questions not present in bundled JSON
    res.status(422).json({ error: 'custom_questions', fallback: true });
    return;
  }

  const percentage = Number(((correctCount / totalQuestions) * 100).toFixed(1));
  const attempt: AttemptRecord = {
    id: `att-${crypto.randomUUID()}`,
    fullName,
    school,
    packTitle,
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

  const tg = getTelegramEnv();
  if (tg.configured) {
    const sent = await sendTelegramHtml(buildAttemptTelegramText(attempt));
    if (sent.ok) {
      attempt.telegramStatus = 'sent';
    } else {
      attempt.telegramStatus = 'failed';
      attempt.telegramError = sent.error;
    }
  }

  res.status(201).json(attempt);
}
