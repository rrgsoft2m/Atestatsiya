import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  LayoutGrid,
  XCircle,
} from 'lucide-react';
import type { Question, TeacherIdentity, TestConfig } from '../types';
import { formatDurationUz } from '../utils/storage';

interface QuizRunnerProps {
  questions: Question[];
  config: TestConfig;
  teacher: TeacherIdentity;
  packTitle: string;
  onFinish: (answers: Record<string, number | null>, durationSeconds: number) => void;
  onCancel: () => void;
  submitting?: boolean;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function QuizRunner({
  questions,
  config,
  teacher,
  packTitle,
  onFinish,
  onCancel,
  submitting = false,
}: QuizRunnerProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number | null>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showConfirmFinish, setShowConfirmFinish] = useState(false);
  const [showConfirmCancel, setShowConfirmCancel] = useState(false);
  const [showGridMobile, setShowGridMobile] = useState(false);
  const finishedRef = useRef(false);
  const answersRef = useRef(answers);
  const elapsedRef = useRef(elapsedSeconds);

  answersRef.current = answers;
  elapsedRef.current = elapsedSeconds;

  const totalLimitSec = config.mode === 'exam' ? Math.max(60, config.durationMinutes * 60) : 0;
  const remainingSec = totalLimitSec > 0 ? Math.max(0, totalLimitSec - elapsedSeconds) : 0;
  const isTimeLow = config.mode === 'exam' && remainingSec <= 120;

  const triggerFinish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setShowConfirmFinish(false);
    onFinish(answersRef.current, Math.max(1, elapsedRef.current));
  }, [onFinish]);

  // Timer loop
  useEffect(() => {
    const startTime = Date.now();
    const id = window.setInterval(() => {
      const secs = Math.floor((Date.now() - startTime) / 1000);
      setElapsedSeconds(secs);
      if (totalLimitSec > 0 && secs >= totalLimitSec) {
        window.clearInterval(id);
        triggerFinish();
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [totalLimitSec, triggerFinish]);

  const current = questions[currentIdx];
  const currentKey = String(current.id);
  const selectedIdx = answers[currentKey] ?? null;
  const answeredCount = Object.values(answers).filter((v) => v !== null && v !== undefined).length;
  const unansweredCount = questions.length - answeredCount;
  const progressPct = questions.length > 0 ? (answeredCount / questions.length) * 100 : 0;

  const handleSelectOption = useCallback(
    (optIdx: number) => {
      if (submitting) return;
      // In practice mode lock answer once picked so teacher sees instant feedback cleanly
      if (config.mode === 'practice' && answersRef.current[currentKey] !== undefined && answersRef.current[currentKey] !== null) {
        return;
      }
      setAnswers((prev) => ({ ...prev, [currentKey]: optIdx }));
    },
    [config.mode, currentKey, submitting]
  );

  // Keyboard shortcuts: 1-4 select, ArrowLeft/ArrowRight navigate
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showConfirmFinish || showConfirmCancel) return;
      if (e.key === 'ArrowRight') {
        setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIdx((i) => Math.max(0, i - 1));
      } else if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (current && idx < current.options.length) {
          handleSelectOption(idx);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, handleSelectOption, questions.length, showConfirmCancel, showConfirmFinish]);

  const showInstantFeedback = config.mode === 'practice' && selectedIdx !== null;
  const hasCodeLikeLine = current.question.includes('\n') || /[=<>;{}[\]]/.test(current.question);

  return (
    <div className="relative z-10 min-h-screen flex flex-col px-3 sm:px-6 py-4 sm:py-6 max-w-6xl mx-auto">
      {/* Top sticky bar */}
      <header className="rounded-2xl paper-surface border border-[#d5c1a4] shadow-lg px-4 sm:px-6 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wider text-[#b02a20]">
            {packTitle} · {config.mode === 'exam' ? 'Imtihon' : config.mode === 'practice' ? "Mashg'ulot" : 'Erkin test'}
          </div>
          <div className="text-sm sm:text-base font-extrabold text-[#2c1d14] truncate">
            {teacher.fullName} · {teacher.school}
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {/* Timer */}
          <div
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border font-extrabold text-sm sm:text-base tabular-nums ${
              isTimeLow
                ? 'bg-[#fdeceb] border-[#b02a20] text-[#b02a20]'
                : 'bg-[#f8f1e5] border-[#d5c1a4] text-[#2c1d14]'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              {config.mode === 'exam'
                ? formatDurationUz(remainingSec)
                : formatDurationUz(elapsedSeconds)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowGridMobile((v) => !v)}
            className="lg:hidden px-3 py-2 rounded-xl bg-[#e9dcc7] text-[#3a2618] font-bold text-sm flex items-center gap-1.5 cursor-pointer"
          >
            <LayoutGrid className="w-4 h-4" />
            <span className="tabular-nums">
              {answeredCount}/{questions.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowConfirmFinish(true)}
            disabled={submitting}
            className="px-4 py-2 rounded-xl bg-[#b02a20] hover:bg-[#942119] text-white font-bold text-sm flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Flag className="w-4 h-4" />
            {submitting ? 'Yuborilmoqda...' : 'Yakunlash'}
          </button>
        </div>

        {/* Progress bar */}
        <div className="w-full h-2 rounded-full bg-[#e4d5be] overflow-hidden mt-1">
          <div
            className="h-full bg-[#4f46b5] transition-all duration-300 rounded-full"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Workspace */}
      <div className="mt-4 sm:mt-5 flex-1 grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4 sm:gap-5 items-start">
        {/* Question Card */}
        <section className="rounded-[24px] paper-surface border border-[#d5c1a4] shadow-xl p-5 sm:p-8 text-[#2c1d14] animate-rise-in">
          <div className="flex items-center justify-between gap-3 flex-wrap pb-4 border-b border-[#dfd0b8]">
            <div className="flex items-center gap-2.5 text-sm font-bold text-[#6e523d]">
              <span className="font-display text-xl font-black text-[#b02a20] tabular-nums">
                {currentIdx + 1}-savol
              </span>
              <span className="tabular-nums">/ {questions.length}</span>
            </div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#6e523d]">
              {[current.category, current.grade].filter(Boolean).join(' · ')}
            </div>
          </div>

          <div className="mt-6">
            {hasCodeLikeLine ? (
              <div className="space-y-3">
                {current.question.split('\n').map((line, idx) => (
                  <p
                    key={idx}
                    className={
                      idx > 0 && /[=[\]{}();]/.test(line)
                        ? 'font-mono text-sm sm:text-base bg-[#efe4d0] border border-[#d5c1a4] rounded-xl px-4 py-2 text-[#2c1d14] overflow-x-auto'
                        : 'font-display text-xl sm:text-[23px] font-bold text-[#2c1d14] leading-snug'
                    }
                  >
                    {line}
                  </p>
                ))}
              </div>
            ) : (
              <h2 className="font-display text-xl sm:text-[24px] font-bold text-[#2c1d14] leading-snug">
                {current.question}
              </h2>
            )}
          </div>

          {/* Options */}
          <div className="mt-7 space-y-3">
            {current.options.map((opt, idx) => {
              const isSelected = selectedIdx === idx;
              const isCorrect = opt.is_correct;

              let stateClasses =
                'bg-[#faf4e9] border-[#d5c1a4] text-[#2c1d14] hover:border-[#4f46b5] hover:bg-white';
              if (showInstantFeedback) {
                if (isCorrect) {
                  stateClasses = 'bg-[#e6f5ec] border-[#2e6b4e] text-[#17422e]';
                } else if (isSelected && !isCorrect) {
                  stateClasses = 'bg-[#fdeceb] border-[#b02a20] text-[#7a1b14]';
                } else {
                  stateClasses = 'bg-[#f4ece0] border-[#e0d3bd] text-[#6e523d] opacity-75';
                }
              } else if (isSelected) {
                stateClasses = 'bg-[#efeeff] border-[#4f46b5] text-[#221d68] shadow-sm';
              }

              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectOption(idx)}
                  disabled={submitting}
                  className={`w-full text-left rounded-2xl border-2 px-4 sm:px-5 py-3.5 sm:py-4 flex items-start gap-3.5 transition-all cursor-pointer ${stateClasses}`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-extrabold text-sm shrink-0 mt-0.5 ${
                      showInstantFeedback && isCorrect
                        ? 'bg-[#2e6b4e] text-white'
                        : showInstantFeedback && isSelected && !isCorrect
                        ? 'bg-[#b02a20] text-white'
                        : isSelected
                        ? 'bg-[#4f46b5] text-white'
                        : 'bg-[#e8dac4] text-[#3a2618]'
                    }`}
                  >
                    {OPTION_LETTERS[idx] || idx + 1}
                  </span>
                  <span className="flex-1 text-[15px] sm:text-base font-semibold leading-snug pt-1">
                    {opt.text}
                  </span>
                  {showInstantFeedback && isCorrect && (
                    <CheckCircle2 className="w-5 h-5 text-[#2e6b4e] shrink-0 mt-1" />
                  )}
                  {showInstantFeedback && isSelected && !isCorrect && (
                    <XCircle className="w-5 h-5 text-[#b02a20] shrink-0 mt-1" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Instant feedback message in Mashg'ulot mode */}
          {showInstantFeedback && (
            <div
              className={`mt-5 rounded-xl px-4 py-3 text-sm font-bold flex items-center gap-2 ${
                current.options[selectedIdx!]?.is_correct
                  ? 'bg-[#e6f5ec] text-[#1d5239] border border-[#b4dcc5]'
                  : 'bg-[#fdeceb] text-[#8b211a] border border-[#e8b9b5]'
              }`}
            >
              {current.options[selectedIdx!]?.is_correct ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  To&apos;g&apos;ri javob!
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 shrink-0" />
                  Noto&apos;g&apos;ri. To&apos;g&apos;ri javob yashil rangda belgilandi.
                </>
              )}
            </div>
          )}

          {/* Bottom nav */}
          <div className="mt-8 pt-5 border-t border-[#dfd0b8] flex items-center justify-between gap-3 flex-wrap">
            <button
              type="button"
              onClick={() => setShowConfirmCancel(true)}
              className="text-sm font-bold text-[#6e523d] hover:text-[#b02a20] transition-colors cursor-pointer"
            >
              Chiqish
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                disabled={currentIdx === 0}
                className="px-4 py-2.5 rounded-xl bg-[#e9dcc7] hover:bg-[#decbb0] disabled:opacity-40 text-[#3a2618] font-bold text-sm flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Oldingi
              </button>

              {currentIdx < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                  className="px-5 py-2.5 rounded-xl bg-[#4f46b5] hover:bg-[#433aa3] text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                >
                  Keyingi
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowConfirmFinish(true)}
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-[#2e6b4e] hover:bg-[#24573e] text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                >
                  <Flag className="w-4 h-4" />
                  Natijani ko&apos;rish
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Navigator Sidebar */}
        <aside
          className={`${
            showGridMobile ? 'block' : 'hidden'
          } lg:block rounded-[22px] paper-surface border border-[#d5c1a4] shadow-xl p-5 text-[#2c1d14] lg:sticky lg:top-6`}
        >
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#2c1d14]">Savollar xaritasi</h3>
            <span className="text-xs font-bold text-[#6e523d] tabular-nums">
              {answeredCount} / {questions.length}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2 max-h-[360px] overflow-y-auto casebook-scroll pr-1">
            {questions.map((q, idx) => {
              const sel = answers[String(q.id)];
              const isCurrent = idx === currentIdx;
              const isAnswered = sel !== null && sel !== undefined;
              const isCorrectPractice =
                config.mode === 'practice' && isAnswered && q.options[sel]?.is_correct;
              const isWrongPractice =
                config.mode === 'practice' && isAnswered && !q.options[sel]?.is_correct;

              let cls = 'bg-[#faf4e9] border-[#d5c1a4] text-[#3a2618] hover:border-[#4f46b5]';
              if (isCorrectPractice) cls = 'bg-[#2e6b4e] border-[#2e6b4e] text-white';
              else if (isWrongPractice) cls = 'bg-[#b02a20] border-[#b02a20] text-white';
              else if (isAnswered) cls = 'bg-[#4f46b5] border-[#4f46b5] text-white';

              return (
                <button
                  key={String(q.id)}
                  type="button"
                  onClick={() => {
                    setCurrentIdx(idx);
                    setShowGridMobile(false);
                  }}
                  className={`h-10 rounded-lg border text-sm font-extrabold tabular-nums transition-all cursor-pointer ${cls} ${
                    isCurrent ? 'ring-2 ring-offset-2 ring-[#b02a20] ring-offset-[#f3e8d5]' : ''
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="mt-4 pt-3 border-t border-[#dfd0b8] text-xs text-[#6e523d] space-y-1.5">
            <div className="flex justify-between tabular-nums">
              <span>Belgilangan:</span>
              <span className="font-bold text-[#2c1d14]">{answeredCount}</span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span>Belgilanmagan:</span>
              <span className="font-bold text-[#b02a20]">{unansweredCount}</span>
            </div>
          </div>

          <p className="mt-3 text-[11px] text-[#6e523d]">
            Tezkor klavishlar: 1–4 variant tanlash, ← → savol almashtirish.
          </p>
        </aside>
      </div>

      {/* Confirm Finish Modal */}
      {showConfirmFinish && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#200f07]/70 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl paper-surface border border-[#d5c1a4] shadow-2xl p-6 text-[#2c1d14] animate-rise-in">
            <h3 className="font-display text-2xl font-black">Testni yakunlaysizmi?</h3>
            <p className="text-sm text-[#6e523d] mt-2">
              {unansweredCount > 0 ? (
                <>
                  Sizda hali <span className="font-bold text-[#b02a20]">{unansweredCount} ta</span>{' '}
                  belgilanmagan savol bor. Yakunlasangiz ular noto&apos;g&apos;ri deb hisoblanadi.
                </>
              ) : (
                "Barcha savollarga javob belgiladingiz. Natijani hisoblash va Telegram guruhga yuborishga tayyormisiz?"
              )}
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirmFinish(false)}
                className="px-4 py-2.5 rounded-xl bg-[#e9dcc7] text-[#3a2618] font-bold text-sm cursor-pointer"
              >
                Qaytish
              </button>
              <button
                type="button"
                onClick={triggerFinish}
                disabled={submitting}
                className="px-5 py-2.5 rounded-xl bg-[#2e6b4e] hover:bg-[#24573e] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'Saqlanmoqda...' : 'Ha, yakunlash'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Cancel Modal */}
      {showConfirmCancel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#200f07]/70 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl paper-surface border border-[#d5c1a4] shadow-2xl p-6 text-[#2c1d14] animate-rise-in">
            <h3 className="font-display text-2xl font-black">Testdan chiqasizmi?</h3>
            <p className="text-sm text-[#6e523d] mt-2">
              Hozirgi javoblaringiz saqlanmaydi va bosh sahifaga qaytasiz.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirmCancel(false)}
                className="px-4 py-2.5 rounded-xl bg-[#e9dcc7] text-[#3a2618] font-bold text-sm cursor-pointer"
              >
                Davom etish
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="px-5 py-2.5 rounded-xl bg-[#b02a20] text-white font-bold text-sm cursor-pointer"
              >
                Ha, chiqish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
