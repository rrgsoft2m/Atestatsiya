import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Home,
  RefreshCw,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import type { AttemptRecord } from '../types';
import { formatDurationUz } from '../utils/storage';

interface ResultViewProps {
  attempt: AttemptRecord;
  onRetryNew: () => void;
  onRetryMistakes: () => void;
  onGoHome: () => void;
  onUpdateTelegramStatus: (status: AttemptRecord['telegramStatus'], error?: string) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function ResultView({
  attempt,
  onRetryNew,
  onRetryMistakes,
  onGoHome,
  onUpdateTelegramStatus,
}: ResultViewProps) {
  const [filter, setFilter] = useState<'all' | 'wrong' | 'correct'>('all');
  const [retryingTg, setRetryingTg] = useState(false);

  const reviewItems = attempt.review || [];
  const filteredReview = reviewItems.filter((item) => {
    if (filter === 'wrong') return !item.isCorrect;
    if (filter === 'correct') return item.isCorrect;
    return true;
  });

  const stampColor =
    attempt.percentage >= 71
      ? 'border-[#2e6b4e] text-[#2e6b4e]'
      : attempt.percentage >= 56
      ? 'border-[#a6663b] text-[#a6663b]'
      : 'border-[#b02a20] text-[#b02a20]';

  const stampShort =
    attempt.percentage >= 86
      ? "A'LO"
      : attempt.percentage >= 71
      ? 'YAXSHI'
      : attempt.percentage >= 56
      ? 'QONIQARLI'
      : 'QAYTA SINOV';

  const handleRetryTelegram = async () => {
    setRetryingTg(true);
    try {
      const resp = await fetch(`/api/results/${encodeURIComponent(attempt.id)}/retry-telegram`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attempt: {
            id: attempt.id,
            fullName: attempt.fullName,
            school: attempt.school,
            packTitle: attempt.packTitle,
            mode: attempt.mode,
            order: attempt.order,
            category: attempt.category,
            totalQuestions: attempt.totalQuestions,
            correctCount: attempt.correctCount,
            wrongCount: attempt.wrongCount,
            unansweredCount: attempt.unansweredCount,
            durationSeconds: attempt.durationSeconds,
            timeLimitMinutes: attempt.timeLimitMinutes,
            completedAt: attempt.completedAt,
          },
        }),
      });
      const ct = resp.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        onUpdateTelegramStatus(
          'skipped',
          "Telegram bot tokenini himoyalash uchun backend server kerak (Vercel static rejimida mavjud emas)."
        );
        return;
      }
      const data = (await resp.json()) as {
        telegramStatus?: AttemptRecord['telegramStatus'];
        telegramError?: string;
        error?: string;
      };
      if (resp.ok && data.telegramStatus) {
        onUpdateTelegramStatus(data.telegramStatus, data.telegramError);
      } else {
        onUpdateTelegramStatus('failed', data.error || data.telegramError || "Yuborib bo'lmadi");
      }
    } catch {
      onUpdateTelegramStatus('failed', "Server bilan aloqa uzildi");
    } finally {
      setRetryingTg(false);
    }
  };

  return (
    <div className="relative z-10 min-h-screen px-3 sm:px-6 py-6 sm:py-10 max-w-4xl mx-auto">
      {/* Main Archival Result Card */}
      <div className="relative rounded-[28px] paper-surface border border-[#d5c1a4] shadow-[0_24px_70px_rgba(20,8,2,0.5)] p-6 sm:p-9 text-[#2c1d14] overflow-hidden animate-rise-in">
        {/* Rubber Stamp */}
        <div
          className={`hidden sm:flex flex-col items-center justify-center absolute right-8 top-8 w-36 h-24 rounded-xl border-[4px] border-double font-display font-black tracking-widest uppercase opacity-90 animate-stamp-in pointer-events-none ${stampColor}`}
        >
          <span className="text-xl leading-none">{stampShort}</span>
          <span className="text-xs font-sans font-bold tracking-normal mt-1 tabular-nums">
            {attempt.percentage.toFixed(1)}%
          </span>
        </div>

        <div className="max-w-xl">
          <div className="text-xs font-bold uppercase tracking-widest text-[#b02a20]">
            {attempt.packTitle} · Natija varaqasi
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-black text-[#2c1d14] mt-1 leading-tight">
            {attempt.fullName}
          </h1>
          <p className="text-sm sm:text-base font-semibold text-[#6e523d] mt-1">
            {attempt.school} · {attempt.gradeLabel}
          </p>
        </div>

        {/* Big Percentage + Stat Grid */}
        <div className="mt-7 grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="col-span-2 sm:col-span-1 rounded-2xl bg-[#4f46b5] text-white p-4 text-center flex flex-col justify-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/80">
              Natija
            </div>
            <div className="font-display text-3xl font-black tabular-nums mt-0.5">
              {attempt.percentage.toFixed(1)}%
            </div>
          </div>

          <div className="rounded-2xl bg-[#e6f5ec] border border-[#b4dcc5] p-4 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#2e6b4e]">
              To&apos;g&apos;ri
            </div>
            <div className="font-display text-3xl font-black text-[#1d5239] tabular-nums mt-0.5">
              {attempt.correctCount}
            </div>
          </div>

          <div className="rounded-2xl bg-[#fdeceb] border border-[#e8b9b5] p-4 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#b02a20]">
              Noto&apos;g&apos;ri
            </div>
            <div className="font-display text-3xl font-black text-[#8b211a] tabular-nums mt-0.5">
              {attempt.wrongCount}
            </div>
          </div>

          <div className="rounded-2xl bg-[#f8f1e5] border border-[#dfd0b8] p-4 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#6e523d]">
              Belgilanmagan
            </div>
            <div className="font-display text-3xl font-black text-[#3a2618] tabular-nums mt-0.5">
              {attempt.unansweredCount}
            </div>
          </div>

          <div className="rounded-2xl bg-[#f8f1e5] border border-[#dfd0b8] p-4 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#6e523d]">
              Vaqt
            </div>
            <div className="font-display text-2xl font-black text-[#3a2618] tabular-nums mt-1">
              {formatDurationUz(attempt.durationSeconds)}
            </div>
          </div>
        </div>

        {/* Telegram Delivery Status Strip */}
        <div
          className={`mt-5 rounded-2xl px-4 py-3 border flex items-center justify-between gap-3 flex-wrap text-sm ${
            attempt.telegramStatus === 'sent'
              ? 'bg-[#e6f5ec] border-[#b4dcc5] text-[#1d5239]'
              : attempt.telegramStatus === 'failed'
              ? 'bg-[#fdeceb] border-[#e8b9b5] text-[#8b211a]'
              : 'bg-[#fbf1df] border-[#dfc59c] text-[#5a3b20]'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {attempt.telegramStatus === 'sent' ? (
              <Send className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {attempt.telegramStatus === 'sent'
                ? "Natija Telegram guruhga muvaffaqiyatli yuborildi."
                : attempt.telegramStatus === 'failed'
                ? `Telegramga yuborishda xato: ${attempt.telegramError || "Ulanishni tekshiring"}`
                : attempt.telegramError ||
                  "Telegram bot hali ulanmagan (natija brauzer va serverda saqlandi)."}
            </span>
          </div>
          {attempt.telegramStatus !== 'sent' && (
            <button
              type="button"
              onClick={handleRetryTelegram}
              disabled={retryingTg}
              className="px-3 py-1.5 rounded-lg bg-white border border-current font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:opacity-80 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retryingTg ? 'animate-spin' : ''}`} />
              Qayta yuborish
            </button>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onRetryNew}
            className="px-5 py-3 rounded-xl bg-[#4f46b5] hover:bg-[#433aa3] text-white font-bold text-sm flex items-center gap-2 cursor-pointer transition-colors shadow-sm"
          >
            <RotateCcw className="w-4 h-4" />
            Yangi test boshlash
          </button>

          {attempt.mistakeQuestionIds.length > 0 && (
            <button
              type="button"
              onClick={onRetryMistakes}
              className="px-5 py-3 rounded-xl bg-[#b02a20] hover:bg-[#942119] text-white font-bold text-sm flex items-center gap-2 cursor-pointer transition-colors"
            >
              <AlertTriangle className="w-4 h-4" />
              Xatolarim ustida ishlash ({attempt.mistakeQuestionIds.length})
            </button>
          )}

          <button
            type="button"
            onClick={onGoHome}
            className="px-5 py-3 rounded-xl bg-[#e9dcc7] hover:bg-[#decbb0] text-[#3a2618] font-bold text-sm flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Home className="w-4 h-4" />
            Bosh sahifa
          </button>
        </div>
      </div>

      {/* Detailed Answer Review */}
      {reviewItems.length > 0 && (
        <section className="mt-6 rounded-[24px] paper-surface border border-[#d5c1a4] shadow-xl p-5 sm:p-8 text-[#2c1d14]">
          <div className="flex items-center justify-between gap-3 flex-wrap pb-4 border-b border-[#dfd0b8]">
            <h2 className="font-display text-2xl font-black">Javoblar tahlili</h2>
            <div className="flex items-center gap-1.5 bg-[#e9dcc7] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  filter === 'all' ? 'bg-white text-[#2c1d14] shadow-sm' : 'text-[#6e523d]'
                }`}
              >
                Barchasi ({reviewItems.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('wrong')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  filter === 'wrong' ? 'bg-white text-[#b02a20] shadow-sm' : 'text-[#6e523d]'
                }`}
              >
                Xatolar ({reviewItems.filter((i) => !i.isCorrect).length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('correct')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  filter === 'correct' ? 'bg-white text-[#2e6b4e] shadow-sm' : 'text-[#6e523d]'
                }`}
              >
                To&apos;g&apos;ri ({reviewItems.filter((i) => i.isCorrect).length})
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            {filteredReview.map((item, idx) => (
              <div
                key={`${item.questionId}-${idx}`}
                className={`rounded-2xl border p-4 sm:p-5 ${
                  item.isCorrect
                    ? 'bg-[#f4fbf6] border-[#b4dcc5]'
                    : 'bg-[#fef6f5] border-[#e8b9b5]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {item.isCorrect ? (
                    <CheckCircle2 className="w-5 h-5 text-[#2e6b4e] shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-5 h-5 text-[#b02a20] shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm sm:text-base font-bold text-[#2c1d14] whitespace-pre-line">
                      {item.question}
                    </p>
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                      {item.options.map((opt, oIdx) => {
                        const isSel = item.selectedIndex === oIdx;
                        const isCor = item.correctIndex === oIdx;
                        return (
                          <div
                            key={oIdx}
                            className={`rounded-xl px-3 py-2 border font-medium flex items-start gap-2 ${
                              isCor
                                ? 'bg-[#e2f2e9] border-[#2e6b4e] text-[#17422e] font-bold'
                                : isSel && !isCor
                                ? 'bg-[#fdeceb] border-[#b02a20] text-[#7a1b14] line-through'
                                : 'bg-white/70 border-[#dfd0b8] text-[#6e523d]'
                            }`}
                          >
                            <span className="font-extrabold">{OPTION_LETTERS[oIdx] || oIdx + 1})</span>
                            <span>{opt.text}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
