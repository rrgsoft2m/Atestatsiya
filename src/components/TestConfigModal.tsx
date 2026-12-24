import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Feather,
  GraduationCap,
  Minus,
  Play,
  Plus,
  Shuffle,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import type {
  PublicSummary,
  QuestionOrder,
  TeacherIdentity,
  TestConfig,
  TestMode,
} from '../types';

interface TestConfigModalProps {
  open: boolean;
  onClose: () => void;
  summary: PublicSummary;
  teacher: TeacherIdentity;
  unseenCount: number;
  mistakeCount: number;
  onStart: (config: TestConfig) => void;
  loading?: boolean;
}

const QUICK_COUNTS = [5, 10, 15, 20, 25, 30, 40, 50];
const TIME_PRESETS = [5, 10, 15, 20, 30, 40, 45, 60, 90, 120];

export function TestConfigModal({
  open,
  onClose,
  summary,
  teacher,
  unseenCount,
  mistakeCount,
  onStart,
  loading = false,
}: TestConfigModalProps) {
  const [category, setCategory] = useState<string>('all');
  const [order, setOrder] = useState<QuestionOrder>('smart');
  const [mode, setMode] = useState<TestMode>('exam');
  const [count, setCount] = useState<number>(10);
  const [durationMinutes, setDurationMinutes] = useState<number>(20);
  const [customTimeTouched, setCustomTimeTouched] = useState(false);

  const availableTotal = useMemo(() => {
    if (order === 'mistakes') return Math.max(0, mistakeCount);
    if (category === 'all') return summary.activeQuestions;
    return summary.categories.find((c) => c.name === category)?.count ?? summary.activeQuestions;
  }, [category, order, mistakeCount, summary]);

  const maxAllowed = Math.max(1, availableTotal);
  const effectiveCount = Math.min(Math.max(1, count), maxAllowed);

  // Sync default count when opened or when available total shrinks
  useEffect(() => {
    if (!open) return;
    if (availableTotal === 0) return;
    if (count > availableTotal) {
      setCount(availableTotal);
    } else if (count < 1) {
      setCount(Math.min(10, availableTotal));
    }
  }, [open, availableTotal, count]);

  // Auto-calculate sensible exam duration (2 min per question) unless manually adjusted
  useEffect(() => {
    if (!customTimeTouched) {
      setDurationMinutes(Math.max(5, Math.min(180, effectiveCount * 2)));
    }
  }, [effectiveCount, customTimeTouched]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sliderPct = maxAllowed > 1 ? ((effectiveCount - 1) / (maxAllowed - 1)) * 100 : 100;
  const quickChoices = QUICK_COUNTS.filter((n) => n < availableTotal);

  const cannotStart = availableTotal === 0 || loading;

  const handleSubmit = () => {
    if (cannotStart) return;
    onStart({
      count: effectiveCount,
      durationMinutes: mode === 'exam' ? durationMinutes : 0,
      mode,
      order,
      category: order === 'mistakes' ? 'all' : category,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#200f07]/70 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="config-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[540px] rounded-[28px] paper-surface text-[#3a2618] shadow-[0_30px_80px_rgba(20,8,2,0.55)] border border-[#d5c1a4] p-5 sm:p-7 animate-rise-in my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="config-modal-title"
              className="font-display text-2xl sm:text-[28px] font-black text-[#2c1d14] leading-tight tracking-tight"
            >
              {summary.packTitle}
            </h2>
            <p className="text-sm text-[#6e523d] mt-1 truncate">
              {teacher.fullName} · {teacher.school} · Bazada{' '}
              <span className="font-bold text-[#3a2618] tabular-nums">
                {summary.activeQuestions}
              </span>{' '}
              ta savol
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="w-10 h-10 rounded-xl bg-[#e8dac4] hover:bg-[#dcc8aa] text-[#3a2618] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Question Count Card (mirrors user screenshot) */}
        <div className="mt-5 rounded-[22px] bg-[#f8f1e5] border border-[#dfd0b8] p-5">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setCount((c) => Math.max(1, c - 1))}
              disabled={effectiveCount <= 1}
              aria-label="Kamaytirish"
              className="w-12 h-12 rounded-full bg-white border border-[#d5c1a4] text-[#3a2618] flex items-center justify-center shadow-sm hover:bg-[#f3e8d5] disabled:opacity-40 cursor-pointer transition-colors"
            >
              <Minus className="w-5 h-5" />
            </button>

            <div className="text-center">
              <div className="flex items-baseline justify-center gap-2">
                <span className="font-display text-4xl font-black text-[#4f46b5] tabular-nums leading-none">
                  {availableTotal === 0 ? 0 : effectiveCount}
                </span>
                <span className="text-base font-bold text-[#3a2618]">ta savol</span>
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[#6e523d] mt-1.5 flex items-center justify-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                {mode === 'exam' ? (
                  <span>
                    Imtihon rejimida:{' '}
                    <span className="font-bold text-[#3a2618] tabular-nums">
                      {durationMinutes} daqiqa
                    </span>
                  </span>
                ) : (
                  <span>Vaqt cheklovi yo&apos;q</span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setCount((c) => Math.min(maxAllowed, c + 1))}
              disabled={effectiveCount >= maxAllowed}
              aria-label="Ko'paytirish"
              className="w-12 h-12 rounded-full bg-white border border-[#d5c1a4] text-[#3a2618] flex items-center justify-center shadow-sm hover:bg-[#f3e8d5] disabled:opacity-40 cursor-pointer transition-colors"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          {/* Slider */}
          <div className="mt-5 px-1">
            <input
              type="range"
              min={1}
              max={maxAllowed}
              value={effectiveCount}
              onChange={(e) => setCount(Number(e.target.value))}
              aria-label="Savollar soni"
              className="w-full casebook-slider cursor-pointer"
              style={{
                background: `linear-gradient(90deg, #4f46b5 0%, #4f46b5 ${sliderPct}%, #e2d4be ${sliderPct}%, #e2d4be 100%)`,
              }}
            />
          </div>

          {/* Quick count buttons */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {quickChoices.map((n) => {
              const active = effectiveCount === n;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  className={`px-3.5 py-1.5 rounded-full text-sm font-bold tabular-nums transition-all cursor-pointer border whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#4f46b5] text-white border-[#4f46b5] shadow-sm'
                      : 'bg-white text-[#3a2618] border-[#d5c1a4] hover:border-[#4f46b5]/50'
                  }`}
                >
                  {n}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setCount(maxAllowed)}
              disabled={availableTotal === 0}
              className={`px-3.5 py-1.5 rounded-full text-sm font-bold tabular-nums transition-all cursor-pointer border whitespace-nowrap shrink-0 disabled:opacity-45 ${
                availableTotal > 0 && effectiveCount === availableTotal
                  ? 'bg-[#4f46b5] text-white border-[#4f46b5] shadow-sm'
                  : 'bg-white text-[#3a2618] border-[#d5c1a4] hover:border-[#4f46b5]/50'
              }`}
            >
              Barchasi ({availableTotal})
            </button>
          </div>
        </div>

        {/* Category Filter + Time Selector row */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1">
              Mavzu bo&apos;limi
            </label>
            <select
              value={category}
              disabled={order === 'mistakes'}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl bg-white border border-[#d5c1a4] px-3 py-2 text-sm font-semibold text-[#3a2618] focus:outline-none focus:ring-2 focus:ring-[#4f46b5]/40 disabled:opacity-55"
            >
              <option value="all">Barcha bo&apos;limlar ({summary.activeQuestions})</option>
              {summary.categories.map((cat) => (
                <option key={cat.name} value={cat.name}>
                  {cat.name} ({cat.count})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1">
              Imtihon vaqti (daqiqa)
            </label>
            <select
              value={durationMinutes}
              disabled={mode !== 'exam'}
              onChange={(e) => {
                setCustomTimeTouched(true);
                setDurationMinutes(Number(e.target.value));
              }}
              className="w-full rounded-xl bg-white border border-[#d5c1a4] px-3 py-2 text-sm font-semibold text-[#3a2618] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#4f46b5]/40 disabled:opacity-55"
            >
              {!TIME_PRESETS.includes(durationMinutes) && (
                <option value={durationMinutes}>{durationMinutes} daqiqa</option>
              )}
              {TIME_PRESETS.map((m) => (
                <option key={m} value={m}>
                  {m} daqiqa
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Savollar tartibi */}
        <div className="mt-5">
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-[15px] font-extrabold text-[#2c1d14]">Savollar tartibi</h3>
            <span className="text-xs font-bold text-[#2e6b4e] bg-[#e2f2e9] px-2.5 py-0.5 rounded-full tabular-nums">
              {unseenCount} ta yangi
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setOrder('smart')}
              className={`rounded-2xl p-3 text-center border-2 transition-all cursor-pointer flex flex-col items-center justify-center min-h-[92px] ${
                order === 'smart'
                  ? 'bg-[#efeeff] border-[#4f46b5] shadow-sm'
                  : 'bg-[#f8f1e5] border-[#dfd0b8] hover:border-[#b8a385]'
              }`}
            >
              <Sparkles className={`w-5 h-5 mb-1.5 ${order === 'smart' ? 'text-[#4f46b5]' : 'text-[#6e523d]'}`} />
              <div className="text-[13px] sm:text-sm font-extrabold text-[#2c1d14] leading-tight">
                Smart-Navbat
              </div>
              <div className="text-[11px] font-medium text-[#6e523d] mt-0.5">Yangi savollar</div>
            </button>

            <button
              type="button"
              onClick={() => setOrder('random')}
              className={`rounded-2xl p-3 text-center border-2 transition-all cursor-pointer flex flex-col items-center justify-center min-h-[92px] ${
                order === 'random'
                  ? 'bg-[#efeeff] border-[#4f46b5] shadow-sm'
                  : 'bg-[#f8f1e5] border-[#dfd0b8] hover:border-[#b8a385]'
              }`}
            >
              <Shuffle className="w-5 h-5 mb-1.5 text-[#1d7ab8]" />
              <div className="text-[13px] sm:text-sm font-extrabold text-[#2c1d14] leading-tight">
                Tasodifiy
              </div>
              <div className="text-[11px] font-medium text-[#6e523d] mt-0.5">Aralash test</div>
            </button>

            <button
              type="button"
              onClick={() => setOrder('mistakes')}
              className={`rounded-2xl p-3 text-center border-2 transition-all cursor-pointer flex flex-col items-center justify-center min-h-[92px] ${
                order === 'mistakes'
                  ? 'bg-[#fdf0ee] border-[#b02a20] shadow-sm'
                  : 'bg-[#f8f1e5] border-[#dfd0b8] hover:border-[#b8a385]'
              }`}
            >
              <AlertTriangle className="w-5 h-5 mb-1.5 text-[#b02a20]" />
              <div className="text-[13px] sm:text-sm font-extrabold text-[#2c1d14] leading-tight">
                Xatolarim
              </div>
              <div className="text-[11px] font-bold text-[#b02a20] mt-0.5 tabular-nums">
                {mistakeCount} ta xato
              </div>
            </button>
          </div>
        </div>

        {/* Rejimni tanlang */}
        <div className="mt-5">
          <h3 className="text-[15px] font-extrabold text-[#2c1d14] mb-2.5">Rejimni tanlang</h3>
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setMode('practice')}
              className={`rounded-2xl p-3 text-center border-2 transition-all cursor-pointer flex flex-col items-center justify-center min-h-[104px] ${
                mode === 'practice'
                  ? 'bg-[#efeeff] border-[#4f46b5] shadow-sm'
                  : 'bg-[#f8f1e5] border-[#dfd0b8] hover:border-[#b8a385]'
              }`}
            >
              <div className="w-10 h-10 rounded-full bg-[#4f46b5] text-white flex items-center justify-center mb-1.5 shadow-sm">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div className="text-[13px] sm:text-sm font-extrabold text-[#2c1d14] leading-tight">
                Mashg&apos;ulot
              </div>
              <div className="text-[11px] font-medium text-[#6e523d] mt-0.5">
                Vaqt yo&apos;q · Tekshirish
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('exam')}
              className={`rounded-2xl p-3 text-center border-2 transition-all cursor-pointer flex flex-col items-center justify-center min-h-[104px] ${
                mode === 'exam'
                  ? 'bg-[#efeeff] border-[#4f46b5] shadow-sm'
                  : 'bg-[#f8f1e5] border-[#dfd0b8] hover:border-[#b8a385]'
              }`}
            >
              <div className="w-10 h-10 rounded-full bg-[#1584bd] text-white flex items-center justify-center mb-1.5 shadow-sm">
                <Timer className="w-5 h-5" />
              </div>
              <div className="text-[13px] sm:text-sm font-extrabold text-[#2c1d14] leading-tight">
                Imtihon
              </div>
              <div className="text-[11px] font-medium text-[#6e523d] mt-0.5 tabular-nums">
                {durationMinutes} daqiqa
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('free')}
              className={`rounded-2xl p-3 text-center border-2 transition-all cursor-pointer flex flex-col items-center justify-center min-h-[104px] ${
                mode === 'free'
                  ? 'bg-[#efeeff] border-[#4f46b5] shadow-sm'
                  : 'bg-[#f8f1e5] border-[#dfd0b8] hover:border-[#b8a385]'
              }`}
            >
              <div className="w-10 h-10 rounded-full bg-[#189862] text-white flex items-center justify-center mb-1.5 shadow-sm">
                <Feather className="w-5 h-5" />
              </div>
              <div className="text-[13px] sm:text-sm font-extrabold text-[#2c1d14] leading-tight">
                Erkin test
              </div>
              <div className="text-[11px] font-medium text-[#6e523d] mt-0.5">
                Vaqt yo&apos;q · Oxirida
              </div>
            </button>
          </div>
        </div>

        {/* Telegram status notice strip */}
        <div className="mt-4 rounded-2xl border border-dashed border-[#c9a46a] bg-[#fbf1df] px-4 py-2.5 text-center text-xs sm:text-[13px] font-semibold text-[#5a3b20]">
          {summary.telegramConfigured
            ? "Telegram bot ulangan · Natijalar yakunda guruhga avtomatik yuboriladi"
            : "Natija ekranda to'liq ko'rsatiladi · Telegram guruhni Admin paneldan ulang"}
        </div>

        {/* Action footer */}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onClose}
            className="py-3.5 px-5 rounded-2xl bg-[#e9dcc7] hover:bg-[#decbb0] text-[#3a2618] font-bold text-base transition-colors cursor-pointer"
          >
            Bekor
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={cannotStart}
            className="py-3.5 px-5 rounded-2xl bg-[#4f46b5] hover:bg-[#433aa3] disabled:opacity-50 text-white font-extrabold text-base flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(79,70,181,0.32)] transition-all cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            {loading ? 'Yuklanmoqda...' : 'Boshlash'}
          </button>
        </div>

        {order === 'mistakes' && mistakeCount === 0 && (
          <p className="mt-3 text-center text-xs font-semibold text-[#b02a20]">
            Hozircha saqlangan xato savollaringiz yo&apos;q. Smart-Navbat yoki Tasodifiy rejimni tanlang.
          </p>
        )}
      </div>
    </div>
  );
}
