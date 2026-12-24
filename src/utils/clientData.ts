import { DEFAULT_QUESTIONS } from '../data/defaultQuestions';
import type {
  AdminAnalytics,
  AnswerReviewItem,
  AttemptRecord,
  PublicSummary,
  Question,
  QuestionOrder,
  SchoolStat,
  ScoreBucket,
  TeacherStat,
  TestMode,
} from '../types';

const LOCAL_QUESTIONS_KEY = 'attestatsiya_local_questions_v2';
const LOCAL_PACK_KEY = 'attestatsiya_local_pack_v1';
const LOCAL_ATTEMPTS_KEY = 'attestatsiya_local_attempts_v1';

export const DEFAULT_PACK_TITLE = 'Attestatsiya 2026 Bahorgi';
export const DEFAULT_PACK_SUBTITLE =
  "O'qituvchilar malaka toifasi va attestatsiyaga tayyorgarlik test bazasi";

export function loadLocalPackMeta(): { packTitle: string; packSubtitle: string } {
  try {
    const raw = localStorage.getItem(LOCAL_PACK_KEY);
    if (!raw) {
      return { packTitle: DEFAULT_PACK_TITLE, packSubtitle: DEFAULT_PACK_SUBTITLE };
    }
    const parsed = JSON.parse(raw) as { packTitle?: string; packSubtitle?: string };
    return {
      packTitle: parsed.packTitle?.trim() || DEFAULT_PACK_TITLE,
      packSubtitle: parsed.packSubtitle?.trim() || DEFAULT_PACK_SUBTITLE,
    };
  } catch {
    return { packTitle: DEFAULT_PACK_TITLE, packSubtitle: DEFAULT_PACK_SUBTITLE };
  }
}

export function saveLocalPackMeta(packTitle: string, packSubtitle: string): void {
  try {
    localStorage.setItem(LOCAL_PACK_KEY, JSON.stringify({ packTitle, packSubtitle }));
  } catch {
    // ignore storage errors
  }
}

export function loadLocalQuestions(): Question[] {
  try {
    const raw = localStorage.getItem(LOCAL_QUESTIONS_KEY);
    if (!raw) return DEFAULT_QUESTIONS;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as Question[];
    }
    return DEFAULT_QUESTIONS;
  } catch {
    return DEFAULT_QUESTIONS;
  }
}

export function saveLocalQuestions(questions: Question[]): void {
  try {
    localStorage.setItem(LOCAL_QUESTIONS_KEY, JSON.stringify(questions));
  } catch {
    // ignore quota errors
  }
}

export function loadLocalAttempts(): AttemptRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_ATTEMPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as AttemptRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalAttempt(attempt: AttemptRecord): void {
  try {
    const existing = loadLocalAttempts();
    const { review: _r, ...compact } = attempt;
    const next = [compact, ...existing.filter((a) => a.id !== attempt.id)].slice(0, 500);
    localStorage.setItem(LOCAL_ATTEMPTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

export function deleteLocalAttempt(id: string): void {
  try {
    const next = loadLocalAttempts().filter((a) => a.id !== id);
    localStorage.setItem(LOCAL_ATTEMPTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function buildSummaryFromState(
  packTitle: string,
  packSubtitle: string,
  questions: Question[],
  totalAttempts: number,
  uniqueTeachers: number,
  telegramConfigured = false
): PublicSummary {
  const activeQuestions = questions.filter((q) => !q.disabled);
  const imageRefCount = questions.filter((q) => q.hasImageRef).length;
  const catMap = new Map<string, number>();
  for (const q of activeQuestions) {
    const name = q.category || 'Umumiy informatika';
    catMap.set(name, (catMap.get(name) || 0) + 1);
  }
  const categories = Array.from(catMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  return {
    packTitle: packTitle || DEFAULT_PACK_TITLE,
    packSubtitle: packSubtitle || DEFAULT_PACK_SUBTITLE,
    totalQuestions: questions.length,
    activeQuestions: activeQuestions.length,
    imageRefCount,
    categories,
    totalAttempts,
    uniqueTeachers,
    telegramConfigured,
  };
}

export function buildAnalyticsFromAttempts(attemptsInput: AttemptRecord[]): AdminAnalytics {
  const attempts = [...attemptsInput].sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
  );

  const teacherMap = new Map<
    string,
    { key: string; fullName: string; school: string; attempts: AttemptRecord[] }
  >();
  const schoolMap = new Map<
    string,
    { school: string; teacherKeys: Set<string>; percentages: number[] }
  >();

  for (const a of attempts) {
    const tKey = `${a.fullName.trim().toLowerCase()}|${a.school.trim().toLowerCase()}`;
    const existing = teacherMap.get(tKey);
    if (existing) existing.attempts.push(a);
    else teacherMap.set(tKey, { key: tKey, fullName: a.fullName, school: a.school, attempts: [a] });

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
    recentAttempts: attempts.slice(0, 120),
  };
}

function getGradeLabel(pct: number): string {
  if (pct >= 86) return "A'lo (Oliy toifa darajasi)";
  if (pct >= 71) return 'Yaxshi (1-toifa darajasi)';
  if (pct >= 56) return 'Qoniqarli (2-toifa darajasi)';
  return 'Qoniqarsiz (Qayta tayyorgarlik)';
}

export function gradeAttemptLocally(params: {
  fullName: string;
  school: string;
  packTitle: string;
  mode: TestMode;
  order: QuestionOrder;
  category: string;
  durationSeconds: number;
  timeLimitMinutes: number;
  sessionQuestions: Question[];
  answersMap: Record<string, number | null>;
}): AttemptRecord {
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  const mistakeQuestionIds: Array<number | string> = [];
  const review: AnswerReviewItem[] = [];

  for (const q of params.sessionQuestions) {
    const correctIndex = q.options.findIndex((o) => o.is_correct);
    const selRaw = params.answersMap[String(q.id)];
    const selIdx =
      typeof selRaw === 'number' && selRaw >= 0 && selRaw < q.options.length ? selRaw : null;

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

  const totalQuestions = Math.max(1, review.length);
  const percentage = Number(((correctCount / totalQuestions) * 100).toFixed(1));

  return {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    fullName: params.fullName.trim(),
    school: params.school.trim(),
    packTitle: params.packTitle,
    mode: params.mode,
    order: params.order,
    category: params.category || 'all',
    totalQuestions: review.length,
    correctCount,
    wrongCount,
    unansweredCount,
    percentage,
    durationSeconds: Math.max(1, Math.round(params.durationSeconds)),
    timeLimitMinutes: params.timeLimitMinutes,
    gradeLabel: getGradeLabel(percentage),
    completedAt: new Date().toISOString(),
    telegramStatus: 'skipped',
    mistakeQuestionIds,
    review,
  };
}

export async function extractDocxTextInBrowser(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const mammothMod = await import('mammoth');
  const extractor = mammothMod.extractRawText ?? mammothMod.default?.extractRawText;
  if (!extractor) {
    throw new Error('Word parser topilmadi');
  }
  const result = await extractor({ arrayBuffer });
  return result.value || '';
}
