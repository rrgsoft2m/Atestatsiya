export interface TestOption {
  text: string;
  is_correct: boolean;
}

export interface Question {
  id: number | string;
  msg_id?: number;
  question: string;
  options: TestOption[];
  category?: string;
  grade?: string;
  hasImageRef?: boolean;
  disabled?: boolean;
  posted_at?: string;
  correct_info_available?: boolean;
}

export interface TeacherIdentity {
  fullName: string;
  school: string;
}

export type TestMode = 'practice' | 'exam' | 'free';
export type QuestionOrder = 'smart' | 'random' | 'mistakes';

export interface TestConfig {
  count: number;
  durationMinutes: number;
  mode: TestMode;
  order: QuestionOrder;
  category: string; // 'all' or specific category
}

export interface PublicSummary {
  packTitle: string;
  packSubtitle: string;
  totalQuestions: number;
  activeQuestions: number;
  imageRefCount: number;
  categories: { name: string; count: number }[];
  totalAttempts: number;
  uniqueTeachers: number;
  telegramConfigured: boolean;
}

export interface AnswerReviewItem {
  questionId: number | string;
  question: string;
  category?: string;
  options: { text: string; is_correct: boolean }[];
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
}

export interface AttemptRecord {
  id: string;
  fullName: string;
  school: string;
  packTitle: string;
  mode: TestMode;
  order: QuestionOrder;
  category: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  percentage: number;
  durationSeconds: number;
  timeLimitMinutes: number;
  gradeLabel: string;
  completedAt: string;
  telegramStatus: 'sent' | 'failed' | 'skipped';
  telegramError?: string;
  mistakeQuestionIds: Array<number | string>;
  review?: AnswerReviewItem[];
}

export interface TelegramSettingsPublic {
  configured: boolean;
  envControlled: boolean;
  maskedToken: string;
  chatId: string;
  autoSend: boolean;
  groupLabel: string;
}

export interface TeacherStat {
  key: string;
  fullName: string;
  school: string;
  attempts: number;
  totalAnswered: number;
  totalCorrect: number;
  avgPercentage: number;
  bestPercentage: number;
  lastPercentage: number;
  lastAttemptAt: string;
}

export interface SchoolStat {
  school: string;
  teachers: number;
  attempts: number;
  avgPercentage: number;
}

export interface ScoreBucket {
  range: string;
  count: number;
}

export interface AdminAnalytics {
  totalAttempts: number;
  uniqueTeachers: number;
  uniqueSchools: number;
  overallAvgPercentage: number;
  passRate: number; // >= 60%
  telegramSentCount: number;
  telegramFailedCount: number;
  byTeacher: TeacherStat[];
  bySchool: SchoolStat[];
  scoreDistribution: ScoreBucket[];
  recentAttempts: AttemptRecord[];
}
