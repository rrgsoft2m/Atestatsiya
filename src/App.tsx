import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ArrowRight, Play, ShieldCheck } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { CASE_SPREADS, CasebookStage, PORTRAIT_URL } from './components/CasebookStage';
import { QuizRunner } from './components/QuizRunner';
import { ResultView } from './components/ResultView';
import { RoomBackdrop } from './components/RoomBackdrop';
import { TestConfigModal } from './components/TestConfigModal';
import {
  auth,
  fetchActiveQuestionsFromFirestore,
  fetchPublicSettingsFromFirestore,
  syncAttemptToFirestore,
  testConnection,
} from './firebase';
import type {
  AttemptRecord,
  PublicSummary,
  Question,
  TeacherIdentity,
  TestConfig,
} from './types';
import {
  buildSummaryFromState,
  gradeAttemptLocally,
  loadLocalAttempts,
  loadLocalPackMeta,
  loadLocalQuestions,
  saveLocalAttempt,
  saveLocalPackMeta,
  saveLocalQuestions,
} from './utils/clientData';
import {
  loadSavedTeacher,
  loadTeacherProgress,
  saveTeacher,
  updateTeacherProgress,
} from './utils/storage';

type ViewMode = 'landing' | 'quiz' | 'result' | 'admin';

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return res.ok && ct.includes('application/json');
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export default function App() {
  const [view, setView] = useState<ViewMode>('landing');
  const [activeCase, setActiveCase] = useState(0);
  const [portraitOk, setPortraitOk] = useState(true);

  const [allQuestions, setAllQuestions] = useState<Question[]>(() => loadLocalQuestions());
  const [summary, setSummary] = useState<PublicSummary>(() => {
    const meta = loadLocalPackMeta();
    const initialQuestions = loadLocalQuestions();
    const localAttempts = loadLocalAttempts();
    const uniqueTeachers = new Set(
      localAttempts.map((a) => `${a.fullName.trim().toLowerCase()}|${a.school.trim().toLowerCase()}`)
    ).size;
    return buildSummaryFromState(
      meta.packTitle,
      meta.packSubtitle,
      initialQuestions,
      localAttempts.length,
      uniqueTeachers,
      false
    );
  });
  const [teacher, setTeacher] = useState<TeacherIdentity>(() => loadSavedTeacher());
  const [formError, setFormError] = useState('');

  const [configOpen, setConfigOpen] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [activeConfig, setActiveConfig] = useState<TestConfig | null>(null);
  const [sessionQuestions, setSessionQuestions] = useState<Question[]>([]);
  const [submittingResult, setSubmittingResult] = useState(false);
  const [latestAttempt, setLatestAttempt] = useState<AttemptRecord | null>(null);

  const [progressTick, setProgressTick] = useState(0);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  useEffect(() => {
    testConnection().catch(() => {});
    const unsub = onAuthStateChanged(auth, (user) => setFirebaseUser(user));
    return unsub;
  }, []);

  const fetchSummaryAndQuestions = useCallback(async () => {
    let loadedFromServer = false;
    try {
      const [sRes, qRes] = await Promise.all([
        fetch('/api/public/summary'),
        fetch('/api/questions'),
      ]);
      if (isJsonResponse(sRes) && isJsonResponse(qRes)) {
        const [sData, qData] = await Promise.all([
          sRes.json() as Promise<PublicSummary>,
          qRes.json() as Promise<{ questions?: Question[] }>,
        ]);
        const serverQuestions = qData.questions || [];
        setSummary(sData);
        setAllQuestions(serverQuestions);
        saveLocalPackMeta(sData.packTitle, sData.packSubtitle);
        if (serverQuestions.length > 0) {
          saveLocalQuestions(serverQuestions);
        }
        loadedFromServer = true;
      }
    } catch {
      // Static hosting (e.g. Vercel) has no Express /api server — fall back below
    }

    if (loadedFromServer) return;

    const meta = loadLocalPackMeta();
    let effectiveTitle = meta.packTitle;
    let effectiveSubtitle = meta.packSubtitle;
    let effectiveQuestions = loadLocalQuestions();

    try {
      const [fsSettings, fsQuestions] = await Promise.all([
        fetchPublicSettingsFromFirestore().catch(() => null),
        fetchActiveQuestionsFromFirestore().catch(() => []),
      ]);
      if (fsSettings) {
        effectiveTitle = fsSettings.packTitle || effectiveTitle;
        effectiveSubtitle = fsSettings.packSubtitle || effectiveSubtitle;
        saveLocalPackMeta(effectiveTitle, effectiveSubtitle);
      }
      if (fsQuestions.length > 0) {
        effectiveQuestions = fsQuestions;
        saveLocalQuestions(fsQuestions);
      }
    } catch {
      // Keep local / built-in default questions
    }

    const activePool = effectiveQuestions.filter((q) => !q.disabled);
    const localAttempts = loadLocalAttempts();
    const uniqueTeachers = new Set(
      localAttempts.map((a) => `${a.fullName.trim().toLowerCase()}|${a.school.trim().toLowerCase()}`)
    ).size;

    let tgConfigured = false;
    try {
      const tgRes = await fetch('/api/public/telegram-status');
      if (isJsonResponse(tgRes)) {
        const tgData = (await tgRes.json()) as { configured?: boolean };
        tgConfigured = Boolean(tgData.configured);
      }
    } catch {
      tgConfigured = false;
    }

    setAllQuestions(activePool);
    setSummary(
      buildSummaryFromState(
        effectiveTitle,
        effectiveSubtitle,
        effectiveQuestions,
        localAttempts.length,
        uniqueTeachers,
        tgConfigured
      )
    );
  }, []);

  useEffect(() => {
    fetchSummaryAndQuestions();
  }, [fetchSummaryAndQuestions]);

  // Compute unseen and mistake counts for the current teacher
  const progress = useMemo(() => {
    void progressTick;
    return loadTeacherProgress(teacher);
  }, [teacher, progressTick]);

  const unseenCount = useMemo(() => {
    const seen = new Set(progress.seenIds);
    return allQuestions.filter((q) => !seen.has(String(q.id))).length;
  }, [allQuestions, progress.seenIds]);

  const mistakeCount = useMemo(() => {
    const validIds = new Set(allQuestions.map((q) => String(q.id)));
    return progress.mistakeIds.filter((id) => validIds.has(String(id))).length;
  }, [allQuestions, progress.mistakeIds]);

  // Keyboard navigation for Casebook spreads on landing
  useEffect(() => {
    if (view !== 'landing' || configOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'e') {
        setActiveCase((i) => Math.min(CASE_SPREADS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'q') {
        setActiveCase((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, configOpen]);

  // Responsive scale factor for the 1440x900 desktop stage
  const [stageScale, setStageScale] = useState(0.66);
  useEffect(() => {
    const updateScale = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const s = Math.min((vw * 0.62) / 1020, (vh * 0.72) / 700, 0.88);
      setStageScale(Math.max(0.32, s));
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  const handleOpenConfig = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const fn = teacher.fullName.trim();
    const sc = teacher.school.trim();
    if (fn.length < 3) {
      setFormError("Iltimos, ism va familiyangizni to'liq kiriting.");
      return;
    }
    if (sc.length < 2) {
      setFormError('Iltimos, maktabingiz nomi yoki raqamini kiriting.');
      return;
    }
    setFormError('');
    saveTeacher({ fullName: fn, school: sc });
    setTeacher({ fullName: fn, school: sc });
    setConfigOpen(true);
  };

  const handleStartTest = async (config: TestConfig) => {
    setLoadingQuestions(true);
    try {
      const category = config.category || 'all';
      let pool: Question[] = [];

      try {
        const resp = await fetch(`/api/questions?category=${encodeURIComponent(category)}`);
        if (isJsonResponse(resp)) {
          const data = (await resp.json()) as { questions?: Question[] };
          if (data.questions && data.questions.length > 0) {
            pool = data.questions;
          }
        }
      } catch {
        // Static hosting fallback below
      }

      if (pool.length === 0) {
        pool =
          category === 'all'
            ? allQuestions
            : allQuestions.filter((q) => (q.category || 'Umumiy informatika') === category);
      }

      const currentProgress = loadTeacherProgress(teacher);
      const seenSet = new Set(currentProgress.seenIds);
      const mistakeSet = new Set(currentProgress.mistakeIds);

      let ordered: Question[] = [];
      if (config.order === 'mistakes') {
        const mistakes = pool.filter((q) => mistakeSet.has(String(q.id)));
        ordered = shuffleArray(mistakes);
      } else if (config.order === 'smart') {
        const unseen = shuffleArray(pool.filter((q) => !seenSet.has(String(q.id))));
        const seen = shuffleArray(pool.filter((q) => seenSet.has(String(q.id))));
        ordered = [...unseen, ...seen];
      } else {
        ordered = shuffleArray(pool);
      }

      const selected = ordered.slice(0, Math.min(config.count, ordered.length));
      if (selected.length === 0) {
        setConfigOpen(false);
        setFormError("Tanlangan bo'limda savollar topilmadi.");
        return;
      }

      setActiveConfig(config);
      setSessionQuestions(selected);
      setConfigOpen(false);
      setView('quiz');
    } catch {
      setFormError("Savollarni yuklashda xatolik yuz berdi.");
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleFinishQuiz = async (
    answersMap: Record<string, number | null>,
    durationSeconds: number
  ) => {
    if (!activeConfig) return;
    setSubmittingResult(true);
    try {
      const payload = {
        fullName: teacher.fullName,
        school: teacher.school,
        packTitle: summary.packTitle,
        mode: activeConfig.mode,
        order: activeConfig.order,
        category: activeConfig.category,
        durationSeconds,
        timeLimitMinutes: activeConfig.durationMinutes,
        answers: sessionQuestions.map((q) => ({
          questionId: q.id,
          selectedIndex: answersMap[String(q.id)] ?? null,
        })),
      };

      let attempt: AttemptRecord | null = null;
      let serverError: string | null = null;
      let usedCustomFallback = false;

      try {
        const resp = await fetch('/api/results', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const ct = resp.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const body = (await resp.json()) as AttemptRecord & {
            error?: string;
            fallback?: boolean;
          };
          if (resp.ok && body.id) {
            attempt = body;
          } else if (body.fallback) {
            usedCustomFallback = true;
          } else {
            serverError = body.error || 'Natijani saqlab bo‘lmadi.';
          }
        }
      } catch {
        // Static hosting fallback below
      }

      if (serverError) {
        setFormError(serverError);
        setView('landing');
        return;
      }

      if (!attempt) {
        attempt = gradeAttemptLocally({
          fullName: teacher.fullName,
          school: teacher.school,
          packTitle: summary.packTitle,
          mode: activeConfig.mode,
          order: activeConfig.order,
          category: activeConfig.category,
          durationSeconds,
          timeLimitMinutes: activeConfig.durationMinutes,
          sessionQuestions,
          answersMap,
        });

        // If custom questions bypassed server scoring on Vercel, still dispatch Telegram notification
        if (usedCustomFallback && summary.telegramConfigured) {
          try {
            const tgResp = await fetch(`/api/results/${encodeURIComponent(attempt.id)}/retry-telegram`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ attempt }),
            });
            if (isJsonResponse(tgResp)) {
              const tgData = (await tgResp.json()) as {
                telegramStatus?: AttemptRecord['telegramStatus'];
                telegramError?: string;
              };
              if (tgData.telegramStatus) {
                attempt.telegramStatus = tgData.telegramStatus;
                attempt.telegramError = tgData.telegramError;
              }
            }
          } catch {
            // non-fatal
          }
        }
      }

      // Always keep a compact local copy for static/offline resilience
      saveLocalAttempt(attempt);

      // Persist Smart-Navbat seen IDs & Xatolarim mistake IDs locally per teacher
      const answeredIds = sessionQuestions.map((q) => q.id);
      const correctIds = (attempt.review || []).filter((r) => r.isCorrect).map((r) => r.questionId);
      const mistakeIds = attempt.mistakeQuestionIds || [];
      updateTeacherProgress(teacher, answeredIds, correctIds, mistakeIds);
      setProgressTick((t) => t + 1);

      if (firebaseUser && firebaseUser.emailVerified) {
        syncAttemptToFirestore(attempt).catch(() => {
          // Attempt is already saved locally (and on Express server when available)
        });
      }

      setLatestAttempt(attempt);
      setView('result');
      fetchSummaryAndQuestions();
    } catch {
      setFormError("Natijani saqlashda xatolik yuz berdi.");
      setView('landing');
    } finally {
      setSubmittingResult(false);
    }
  };

  const handleRetryMistakesDirect = async () => {
    if (!latestAttempt || latestAttempt.mistakeQuestionIds.length === 0) return;
    const mistakeSet = new Set(latestAttempt.mistakeQuestionIds.map(String));
    const retryPool = shuffleArray(allQuestions.filter((q) => mistakeSet.has(String(q.id))));
    if (retryPool.length === 0) {
      setConfigOpen(true);
      return;
    }
    setActiveConfig({
      count: retryPool.length,
      durationMinutes: 0,
      mode: 'practice',
      order: 'mistakes',
      category: 'all',
    });
    setSessionQuestions(retryPool);
    setView('quiz');
  };

  const currentSpread = CASE_SPREADS[activeCase] || CASE_SPREADS[0];

  return (
    <div className="relative min-h-screen w-full text-[#f6ece0]">
      <RoomBackdrop dimmed={view !== 'landing'} />

      {/* LANDING VIEW — Full Casebook Aesthetic + Teacher Identity Entry */}
      {view === 'landing' && (
        <div className="relative z-10 min-h-screen flex flex-col justify-between px-5 sm:px-10 lg:px-14 py-5 sm:py-7 overflow-x-clip">
          {/* Minimal Top Bar */}
          <header className="flex items-start justify-between gap-4">
            <div>
              <h1
                className="font-display font-black uppercase tracking-[0.025em] text-[#f7efe4] leading-none"
                style={{
                  fontSize: 'clamp(36px, 5vw, 68px)',
                  textShadow: '0 3px 18px rgba(45, 16, 4, 0.45)',
                }}
              >
                ATTESTATSIYA
              </h1>
              <p className="text-xs sm:text-sm font-semibold text-[#f8ede2]/90 mt-1.5 tracking-wide">
                {summary.packTitle} · Bazada{' '}
                <span className="font-extrabold text-[#f7efe4] tabular-nums">
                  {summary.activeQuestions}
                </span>{' '}
                ta savol
                {summary.totalAttempts > 0 && (
                  <>
                    {' '}
                    · <span className="tabular-nums">{summary.totalAttempts}</span> ta sinov
                  </>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setView('admin')}
              className="px-4 py-2.5 rounded-xl bg-[#2c1d14]/80 hover:bg-[#2c1d14] border border-[#c9a46a]/45 text-[#f7efe4] text-sm font-bold flex items-center gap-2 backdrop-blur-sm shadow-lg transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-4 h-4 text-[#c9a46a]" />
              Admin panel
            </button>
          </header>

          {/* Main Stage: Left (Teacher Login + Portrait) | Right (3D Casebook Stage) */}
          <main className="flex-1 grid grid-cols-1 lg:grid-cols-[410px_1fr] gap-6 lg:gap-4 items-center my-4">
            {/* Left column: Teacher entry card layered cleanly over subtle portrait */}
            <div className="relative flex flex-col justify-center">
              {portraitOk && (
                <div
                  aria-hidden="true"
                  className="hidden lg:block absolute -left-8 -top-24 w-[310px] pointer-events-none opacity-85"
                  style={{
                    aspectRatio: '660 / 876',
                    backgroundImage: `url(${PORTRAIT_URL})`,
                    backgroundSize: 'contain',
                    backgroundRepeat: 'no-repeat',
                    backgroundPosition: 'center',
                    maskImage: 'linear-gradient(#000 62%, transparent 96%)',
                    WebkitMaskImage: 'linear-gradient(#000 62%, transparent 96%)',
                    filter: 'drop-shadow(0 18px 30px rgba(50,18,4,0.3))',
                  }}
                >
                  <img
                    src={PORTRAIT_URL}
                    alt=""
                    onError={() => setPortraitOk(false)}
                    className="hidden"
                  />
                </div>
              )}

              {/* Teacher Identity Form Card */}
              <form
                onSubmit={handleOpenConfig}
                className="relative z-10 lg:mt-36 rounded-[24px] paper-surface border border-[#d5c1a4] shadow-[0_24px_60px_rgba(24,10,4,0.5)] p-5 sm:p-6 text-[#2c1d14] animate-rise-in"
              >
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h2 className="font-display text-2xl font-black text-[#2c1d14] leading-tight">
                    Testni boshlash
                  </h2>
                  <span className="text-xs font-extrabold text-[#b02a20] tabular-nums">
                    {summary.activeQuestions} ta test
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="teacher-name"
                      className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1"
                    >
                      Ism va familiya
                    </label>
                    <input
                      id="teacher-name"
                      type="text"
                      value={teacher.fullName}
                      onChange={(e) => {
                        setTeacher((t) => ({ ...t, fullName: e.target.value }));
                        if (formError) setFormError('');
                      }}
                      placeholder="Masalan: Karimova Nodira"
                      className="w-full rounded-xl bg-white border border-[#d5c1a4] px-4 py-3 text-[15px] font-semibold text-[#2c1d14] placeholder:text-[#a89079] focus:outline-none focus:ring-2 focus:ring-[#4f46b5]/40"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-school"
                      className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1"
                    >
                      Maktab
                    </label>
                    <input
                      id="teacher-school"
                      type="text"
                      value={teacher.school}
                      onChange={(e) => {
                        setTeacher((t) => ({ ...t, school: e.target.value }));
                        if (formError) setFormError('');
                      }}
                      placeholder="Masalan: 15-maktab"
                      className="w-full rounded-xl bg-white border border-[#d5c1a4] px-4 py-3 text-[15px] font-semibold text-[#2c1d14] placeholder:text-[#a89079] focus:outline-none focus:ring-2 focus:ring-[#4f46b5]/40"
                    />
                  </div>
                </div>

                {formError && (
                  <p className="mt-2.5 text-xs font-bold text-[#b02a20]">{formError}</p>
                )}

                <button
                  type="submit"
                  className="mt-4 w-full py-3.5 rounded-xl bg-[#4f46b5] hover:bg-[#433aa3] text-white font-extrabold text-base flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(79,70,181,0.34)] transition-all cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Boshlash
                  <ArrowRight className="w-4 h-4 ml-0.5" />
                </button>
              </form>
            </div>

            {/* Right column: True 3D Interactive Casebook Sketchbook */}
            <div className="flex flex-col items-center justify-center overflow-visible">
              <div
                className="relative flex items-center justify-center"
                style={{
                  width: 1020 * stageScale,
                  height: 700 * stageScale,
                }}
              >
                <div
                  style={{
                    transform: `scale(${stageScale})`,
                    transformOrigin: 'center center',
                    width: 1020,
                    height: 700,
                    flexShrink: 0,
                  }}
                >
                  <CasebookStage
                    activeCase={activeCase}
                    onChangeCase={setActiveCase}
                    totalQuestions={summary.activeQuestions}
                    packTitle={summary.packTitle}
                  />
                </div>
              </div>
            </div>
          </main>

          {/* Bottom Bar: Gamepad-style Casebook Controls (left) + Dynamic Spread Copy (right) */}
          <footer className="flex flex-col md:flex-row items-start md:items-end justify-between gap-5 pt-2">
            {/* Gamepad-style controls matching Casebook prompt */}
            <nav aria-label="Jurnal boshqaruvi" className="flex items-center select-none">
              <button
                type="button"
                onClick={() =>
                  setActiveCase((i) => (i < CASE_SPREADS.length - 1 ? i + 1 : 0))
                }
                className="group flex items-center gap-3.5 bg-transparent border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#f3d9b8] focus-visible:outline-offset-4 rounded"
              >
                <svg
                  width="40"
                  height="40"
                  viewBox="0 0 42 42"
                  className="transition-transform duration-300 group-hover:scale-110"
                >
                  <path
                    d="M15 3h12v12h12v12H27v12H15V27H3V15h12z"
                    fill="#d6cfc8"
                    stroke="#8b8580"
                    strokeWidth="1.5"
                  />
                  <polygon points="21,6 17,12 25,12" fill="#77706a" />
                  <polygon points="21,36 17,30 25,30" fill="#77706a" />
                  <polygon points="6,21 12,17 12,25" fill="#77706a" />
                  <polygon points="36,21 30,17 30,25" fill="#77706a" />
                </svg>
                <div className="text-left leading-none">
                  <div className="text-[11px] font-semibold tracking-[0.04em] text-[#f6ece0]/85 uppercase">
                    Keyingi / Oldingi
                  </div>
                  <div className="text-[22px] font-extrabold tracking-tight text-[#f7efe4]">
                    BO&apos;LIM
                  </div>
                </div>
              </button>

              <div className="w-px h-10 bg-[#f6ece0]/30 mx-6 sm:mx-8" />

              <button
                type="button"
                onClick={() => setActiveCase((i) => Math.max(0, i - 1))}
                disabled={activeCase === 0}
                className="group flex items-center gap-3.5 bg-transparent border-0 cursor-pointer disabled:opacity-50 disabled:cursor-default focus-visible:outline-2 focus-visible:outline-[#f3d9b8] focus-visible:outline-offset-4 rounded"
              >
                <svg
                  width="40"
                  height="40"
                  viewBox="0 0 42 42"
                  className="transition-transform duration-300 group-hover:scale-110 group-disabled:scale-100"
                >
                  <circle cx="21" cy="21" r="18" fill="none" stroke="#c9302c" strokeWidth="3" />
                  <text
                    x="21"
                    y="28"
                    textAnchor="middle"
                    fill="#c9302c"
                    className="font-display"
                    fontSize="21"
                    fontWeight="900"
                  >
                    B
                  </text>
                </svg>
                <div className="text-left leading-none">
                  <div className="text-[11px] font-semibold tracking-[0.04em] text-[#f6ece0]/85 uppercase">
                    Orqaga
                  </div>
                  <div className="text-[22px] font-extrabold tracking-tight text-[#f7efe4]">
                    QAYTISH
                  </div>
                </div>
              </button>
            </nav>

            {/* Casebook Copy (live region) */}
            <div
              aria-live="polite"
              className="max-w-lg text-[13.5px] sm:text-[15px] leading-relaxed text-[#f8ede2] space-y-2"
              style={{ textShadow: '0 1px 10px rgba(45,16,4,0.48)' }}
            >
              <p>{currentSpread.copyP1}</p>
              <p className="text-[#f8ede2]/85">{currentSpread.copyP2}</p>
            </div>
          </footer>
        </div>
      )}

      {/* TEST CONFIG MODAL (mirrors user screenshot) */}
      <TestConfigModal
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        summary={summary}
        teacher={teacher}
        unseenCount={unseenCount}
        mistakeCount={mistakeCount}
        onStart={handleStartTest}
        loading={loadingQuestions}
      />

      {/* QUIZ RUNNER */}
      {view === 'quiz' && activeConfig && sessionQuestions.length > 0 && (
        <QuizRunner
          questions={sessionQuestions}
          config={activeConfig}
          teacher={teacher}
          packTitle={summary.packTitle}
          onFinish={handleFinishQuiz}
          onCancel={() => setView('landing')}
          submitting={submittingResult}
        />
      )}

      {/* RESULT VIEW */}
      {view === 'result' && latestAttempt && (
        <ResultView
          attempt={latestAttempt}
          onRetryNew={() => setConfigOpen(true)}
          onRetryMistakes={handleRetryMistakesDirect}
          onGoHome={() => {
            setView('landing');
            fetchSummaryAndQuestions();
          }}
          onUpdateTelegramStatus={(telegramStatus, telegramError) => {
            setLatestAttempt((prev) =>
              prev ? { ...prev, telegramStatus, telegramError } : prev
            );
          }}
        />
      )}

      {/* ADMIN DASHBOARD */}
      {view === 'admin' && (
        <AdminDashboard
          onClose={() => {
            setView('landing');
            fetchSummaryAndQuestions();
          }}
          onDataChanged={fetchSummaryAndQuestions}
        />
      )}
    </div>
  );
}
