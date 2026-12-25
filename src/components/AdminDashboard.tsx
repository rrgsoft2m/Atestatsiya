import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  Edit3,
  EyeOff,
  FileJson,
  FileText,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  deleteAttemptFromFirestore,
  deleteQuestionFromFirestore,
  fetchAllQuestionsFromFirestore,
  fetchCloudAttempts,
  fetchPublicSettingsFromFirestore,
  signInWithGoogle,
  signOutFirebase,
  syncLocalAttemptsToFirestore,
  syncQuestionsToFirestore,
  syncSettingsToFirestore,
  upsertQuestionInFirestore,
} from '../firebase';
import type {
  AdminAnalytics,
  Question,
  TelegramSettingsPublic,
} from '../types';
import {
  buildAnalyticsFromAttempts,
  deleteLocalAttempt,
  extractDocxTextInBrowser,
  loadLocalAttempts,
  loadLocalPackMeta,
  loadLocalQuestions,
  saveLocalPackMeta,
  saveLocalQuestions,
} from '../utils/clientData';
import {
  normalizeQuestion,
  parseQuestionsFromJson,
  parseQuestionsFromText,
} from '../utils/parser';
import { formatDurationUz } from '../utils/storage';

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return res.ok && ct.includes('application/json');
}

interface AdminDashboardProps {
  onClose: () => void;
  onDataChanged: () => void;
}

type AdminTab = 'analytics' | 'attempts' | 'questions' | 'telegram';

export function AdminDashboard({ onClose, onDataChanged }: AdminDashboardProps) {
  // Keep admin token purely in React state (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [backendAvailable, setBackendAvailable] = useState<boolean | null>(null);
  const [isServerless, setIsServerless] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [packTitle, setPackTitle] = useState('Attestatsiya 2026 Bahorgi');
  const [packSubtitle, setPackSubtitle] = useState('');
  const [telegramCfg, setTelegramCfg] = useState<TelegramSettingsPublic | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [teacherSearch, setTeacherSearch] = useState('');
  const [schoolFilter, setSchoolFilter] = useState('all');
  const [questionSearch, setQuestionSearch] = useState('');
  const [questionFilter, setQuestionFilter] = useState<'all' | 'active' | 'image' | 'disabled'>('all');

  // Upload preview state
  const [importPreview, setImportPreview] = useState<{
    filename: string;
    questions: Question[];
    skipped: number;
    imageRefCount: number;
  } | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [skipImageRefs, setSkipImageRefs] = useState(true);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Single question modal state
  const [editingQ, setEditingQ] = useState<Question | null>(null);
  const [qModalOpen, setQModalOpen] = useState(false);
  const [formQuestion, setFormQuestion] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formOptions, setFormOptions] = useState<[string, string, string, string]>(['', '', '', '']);
  const [formCorrect, setFormCorrect] = useState(0);

  // Telegram form state
  const [tgTokenInput, setTgTokenInput] = useState('');
  const [tgChatIdInput, setTgChatIdInput] = useState('');
  const [tgGroupLabel, setTgGroupLabel] = useState('');
  const [tgAutoSend, setTgAutoSend] = useState(true);
  const [tgTesting, setTgTesting] = useState(false);

  // Firebase Cloud Sync state
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [fbSyncing, setFbSyncing] = useState(false);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => setFbUser(u));
  }, []);

  const isCloudAdmin = Boolean(
    backendAvailable === false &&
      fbUser &&
      fbUser.emailVerified &&
      fbUser.email === BOOTSTRAPPED_ADMIN_EMAIL
  );
  const useBrowserDataStore = backendAvailable === false || isServerless;
  const isAuthenticated = Boolean(token) || isCloudAdmin;

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);
      if (!headers.has('Content-Type') && init.body) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url, { ...init, headers });
    },
    [token]
  );

  // Check whether Express backend API is available
  useEffect(() => {
    let active = true;
    fetch('/api/admin/auth-status')
      .then(async (r) => {
        if (!active) return;
        if (!isJsonResponse(r)) {
          setBackendAvailable(false);
          return;
        }
        const data = (await r.json()) as { needsSetup?: boolean; serverless?: boolean };
        setBackendAvailable(true);
        setIsServerless(Boolean(data.serverless));
        setNeedsSetup(Boolean(data.needsSetup));
      })
      .catch(() => {
        if (!active) return;
        setBackendAvailable(false);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadAllAdminData = useCallback(async () => {
    if (token && !isServerless) {
      try {
        const [anRes, qRes, tgRes] = await Promise.all([
          authFetch('/api/admin/analytics'),
          authFetch('/api/admin/questions'),
          authFetch('/api/admin/telegram'),
        ]);
        if (anRes.status === 401) {
          setToken(null);
          return;
        }
        if (anRes.ok) setAnalytics((await anRes.json()) as AdminAnalytics);
        if (qRes.ok) {
          const qData = (await qRes.json()) as {
            packTitle: string;
            packSubtitle: string;
            questions: Question[];
          };
          setPackTitle(qData.packTitle);
          setPackSubtitle(qData.packSubtitle);
          setQuestions(qData.questions);
        }
        if (tgRes.ok) {
          const tgData = (await tgRes.json()) as TelegramSettingsPublic;
          setTelegramCfg(tgData);
          setTgChatIdInput(tgData.chatId || '');
          setTgGroupLabel(tgData.groupLabel || '');
          setTgAutoSend(tgData.autoSend);
        }
      } catch {
        showToast('err', "Ma'lumotlarni yuklashda xato yuz berdi.");
      }
      return;
    }

    if (!isAuthenticated) return;

    // Fetch live Telegram env status from Vercel serverless API when logged in with admin password
    if (token && isServerless) {
      try {
        const tgRes = await authFetch('/api/admin/telegram');
        if (tgRes.status === 401) {
          setAuthError('Sessiya muddati tugadi yoki kalit yangilandi. Qayta kiring.');
          setToken(null);
          return;
        }
        if (isJsonResponse(tgRes)) {
          const tgData = (await tgRes.json()) as TelegramSettingsPublic;
          setTelegramCfg(tgData);
          setTgChatIdInput(tgData.chatId || '');
          setTgGroupLabel(tgData.groupLabel || '');
          setTgAutoSend(tgData.autoSend);
        }
      } catch {
        // non-fatal
      }
    }

    try {
      const localMeta = loadLocalPackMeta();
      const canReadCloudAdmin = Boolean(
        fbUser && fbUser.emailVerified && fbUser.email === BOOTSTRAPPED_ADMIN_EMAIL
      );
      const [fsSettings, fsQuestions, fsAttempts] = await Promise.all([
        fetchPublicSettingsFromFirestore().catch(() => null),
        canReadCloudAdmin ? fetchAllQuestionsFromFirestore().catch(() => []) : Promise.resolve([]),
        canReadCloudAdmin ? fetchCloudAttempts().catch(() => []) : Promise.resolve([]),
      ]);

      const resolvedTitle = fsSettings?.packTitle || localMeta.packTitle;
      const resolvedSubtitle = fsSettings?.packSubtitle || localMeta.packSubtitle;
      setPackTitle(resolvedTitle);
      setPackSubtitle(resolvedSubtitle);
      saveLocalPackMeta(resolvedTitle, resolvedSubtitle);

      const resolvedQuestions = fsQuestions.length > 0 ? fsQuestions : loadLocalQuestions();
      setQuestions(resolvedQuestions);
      if (fsQuestions.length > 0) {
        saveLocalQuestions(fsQuestions);
      }

      const localAttempts = loadLocalAttempts();
      if (canReadCloudAdmin && localAttempts.length > 0) {
        const cloudIds = new Set(fsAttempts.map((a) => a.id));
        const migratedCount = await syncLocalAttemptsToFirestore(localAttempts, cloudIds);
        if (migratedCount > 0) {
          showToast('ok', `${migratedCount} ta mahalliy natija umumiy bulut bazaga qo'shildi!`);
        }
      }

      const mergedMap = new Map<string, (typeof localAttempts)[number]>();
      for (const a of localAttempts) mergedMap.set(a.id, a);
      for (const a of fsAttempts) mergedMap.set(a.id, a);
      const mergedAttempts = Array.from(mergedMap.values());

      setAnalytics(buildAnalyticsFromAttempts(mergedAttempts));
    } catch {
      showToast('err', "Ma'lumotlarni yuklashda xato yuz berdi.");
    }
  }, [authFetch, fbUser, isAuthenticated, isServerless, showToast, token]);

  useEffect(() => {
    if (isAuthenticated) {
      loadAllAdminData();
    }
  }, [isAuthenticated, loadAllAdminData]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (needsSetup) {
      if (passwordInput.trim().length < 4) {
        setAuthError("Parol kamida 4 ta belgidan iborat bo'lishi kerak.");
        return;
      }
      if (passwordInput !== confirmPassword) {
        setAuthError('Parollar bir xil emas.');
        return;
      }
    }

    const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = (await resp.json()) as { token?: string; error?: string };
      if (!resp.ok || !data.token) {
        setAuthError(data.error || "Kirish muvaffaqiyatsiz bo'ldi.");
        return;
      }
      setNeedsSetup(false);
      setToken(data.token);
      setPasswordInput('');
      setConfirmPassword('');
    } catch {
      setAuthError("Server bilan aloqa yo'q.");
    }
  };

  const handleLogout = async () => {
    if (token) {
      await authFetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
      setToken(null);
    }
    if (backendAvailable === false) {
      await signOutFirebase().catch(() => {});
    }
  };

  // File upload handler (JSON or Word .docx)
  const handleFileSelected = async (file: File) => {
    setUploading(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.json')) {
        const text = await file.text();
        if (useBrowserDataStore) {
          const parsed = parseQuestionsFromJson(text);
          if (parsed.error) {
            showToast('err', parsed.error);
            return;
          }
          setImportPreview({
            filename: file.name,
            questions: parsed.questions,
            skipped: parsed.skipped,
            imageRefCount: parsed.questions.filter((q) => q.hasImageRef).length,
          });
          return;
        }

        const resp = await authFetch('/api/admin/questions/parse-json', {
          method: 'POST',
          body: JSON.stringify({ text }),
        });
        const data = (await resp.json()) as {
          questions?: Question[];
          skipped?: number;
          imageRefCount?: number;
          error?: string;
        };
        if (!resp.ok || !data.questions) {
          showToast('err', data.error || "JSON faylni o'qib bo'lmadi.");
          return;
        }
        setImportPreview({
          filename: file.name,
          questions: data.questions,
          skipped: data.skipped || 0,
          imageRefCount: data.imageRefCount || 0,
        });
      } else if (lower.endsWith('.docx')) {
        if (useBrowserDataStore) {
          const rawText = await extractDocxTextInBrowser(file);
          const parsed = parseQuestionsFromText(rawText);
          setImportPreview({
            filename: file.name,
            questions: parsed.questions,
            skipped: parsed.skipped,
            imageRefCount: parsed.questions.filter((q) => q.hasImageRef).length,
          });
          return;
        }

        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('read failed'));
          reader.readAsDataURL(file);
        });
        const resp = await authFetch('/api/admin/questions/parse-docx', {
          method: 'POST',
          body: JSON.stringify({ base64 }),
        });
        const data = (await resp.json()) as {
          questions?: Question[];
          skipped?: number;
          imageRefCount?: number;
          error?: string;
        };
        if (!resp.ok || !data.questions) {
          showToast('err', data.error || "Word (.docx) faylni o'qib bo'lmadi.");
          return;
        }
        setImportPreview({
          filename: file.name,
          questions: data.questions,
          skipped: data.skipped || 0,
          imageRefCount: data.imageRefCount || 0,
        });
      } else {
        showToast('err', "Faqat .json yoki .docx formatdagi fayllarni yuklash mumkin.");
      }
    } catch {
      showToast('err', "Faylni tahlil qilishda xatolik yuz berdi.");
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    setUploading(true);
    try {
      if (useBrowserDataStore) {
        const prepared = importPreview.questions.map((q) => ({
          ...q,
          disabled: skipImageRefs && q.hasImageRef ? true : Boolean(q.disabled),
        }));

        let nextQuestions: Question[];
        if (importMode === 'replace') {
          nextQuestions = prepared;
        } else {
          const existingKeys = new Set(questions.map((q) => q.question.trim().toLowerCase()));
          const additions = prepared.filter(
            (q) => !existingKeys.has(q.question.trim().toLowerCase())
          );
          nextQuestions = [...questions, ...additions];
        }

        setQuestions(nextQuestions);
        saveLocalQuestions(nextQuestions);

        const activeCount = nextQuestions.filter((q) => !q.disabled).length;
        await syncSettingsToFirestore(packTitle, packSubtitle, nextQuestions.length, activeCount);
        await syncQuestionsToFirestore(nextQuestions);

        showToast(
          'ok',
          `Firestore bazasi yangilandi! Jami: ${nextQuestions.length} ta (faol: ${activeCount} ta).`
        );
        setImportPreview(null);
        onDataChanged();
        return;
      }

      const resp = await authFetch('/api/admin/questions/import', {
        method: 'POST',
        body: JSON.stringify({
          mode: importMode,
          skipImageRefs,
          questions: importPreview.questions,
        }),
      });
      const data = (await resp.json()) as {
        totalQuestions?: number;
        activeQuestions?: number;
        error?: string;
      };
      if (!resp.ok) {
        showToast('err', data.error || "Import qilishda xatolik.");
        return;
      }
      showToast(
        'ok',
        `Baza yangilandi! Jami: ${data.totalQuestions} ta (faol: ${data.activeQuestions} ta).`
      );
      setImportPreview(null);
      await loadAllAdminData();
      onDataChanged();
    } catch {
      showToast('err', "Saqlashda xatolik yuz berdi.");
    } finally {
      setUploading(false);
    }
  };

  const handleToggleImageRefs = async (disable: boolean) => {
    if (useBrowserDataStore) {
      let affected = 0;
      const next = questions.map((q) => {
        if (q.hasImageRef) {
          affected++;
          return { ...q, disabled: disable };
        }
        return q;
      });
      setQuestions(next);
      saveLocalQuestions(next);
      const activeCount = next.filter((q) => !q.disabled).length;
      try {
        await syncQuestionsToFirestore(next.filter((q) => q.hasImageRef));
        await syncSettingsToFirestore(packTitle, packSubtitle, next.length, activeCount);
      } catch {
        // local state already updated
      }
      showToast(
        'ok',
        disable
          ? `${affected} ta rasmga bog'liq savol yashirildi (faol: ${activeCount}).`
          : `${affected} ta rasmga bog'liq savol faollashtirildi.`
      );
      onDataChanged();
      return;
    }

    const resp = await authFetch('/api/admin/questions/toggle-image-refs', {
      method: 'POST',
      body: JSON.stringify({ disable }),
    });
    if (resp.ok) {
      const d = (await resp.json()) as { affected: number; activeQuestions: number };
      showToast(
        'ok',
        disable
          ? `${d.affected} ta rasmga bog'liq savol yashirildi (faol: ${d.activeQuestions}).`
          : `${d.affected} ta rasmga bog'liq savol faollashtirildi.`
      );
      await loadAllAdminData();
      onDataChanged();
    }
  };

  const handleSavePackMeta = async () => {
    if (useBrowserDataStore) {
      const activeCount = questions.filter((q) => !q.disabled).length;
      saveLocalPackMeta(packTitle, packSubtitle);
      try {
        await syncSettingsToFirestore(packTitle, packSubtitle, questions.length, activeCount);
        showToast('ok', "To'plam nomi Firestore va brauzerda saqlandi.");
        onDataChanged();
      } catch {
        showToast('err', "Firestorega saqlashda xatolik yuz berdi.");
      }
      return;
    }

    const resp = await authFetch('/api/admin/pack', {
      method: 'PATCH',
      body: JSON.stringify({ packTitle, packSubtitle }),
    });
    if (resp.ok) {
      showToast('ok', "To'plam nomi saqlandi.");
      onDataChanged();
    } else {
      showToast('err', "Saqlab bo'lmadi.");
    }
  };

  const handleGoogleAdminSignIn = async () => {
    try {
      const user = await signInWithGoogle();
      if (user.email !== BOOTSTRAPPED_ADMIN_EMAIL) {
        showToast('err', `Bulut sinxronlash uchun ${BOOTSTRAPPED_ADMIN_EMAIL} hisobi bilan kiring.`);
      } else {
        showToast('ok', `Google hisobi ulandi: ${user.email}`);
      }
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        showToast(
          'err',
          `Domen (${host}) Firebase ruxsat berilgan domenlar ro'yxatiga qo'shilmagan. Firebase Console → Authentication → Settings → Authorized domains bo'limiga qo'shing.`
        );
      } else if (code === 'auth/popup-blocked') {
        showToast(
          'err',
          "Brauzer qalqib chiquvchi oynani (popup) blokladi. Manzil satridan popupga ruxsat bering."
        );
      } else if (code === 'auth/operation-not-allowed') {
        showToast('err', "Firebase Console da Google bilan kirish (Google provider) yoqilmagan.");
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        showToast('err', 'Google oynasi yopildi. Qayta urinib ko‘ring.');
      } else {
        const msg = err instanceof Error ? err.message : code || "noma'lum xato";
        showToast('err', `Google orqali kirishda xatolik: ${code || msg}`);
      }
    }
  };

  const handleSyncToFirestore = async () => {
    setFbSyncing(true);
    try {
      const activeCount = questions.filter((q) => !q.disabled).length;
      await syncSettingsToFirestore(packTitle, packSubtitle, questions.length, activeCount);
      const count = await syncQuestionsToFirestore(questions);
      showToast('ok', `Firestore bazasiga ${count} ta savol va sozlamalar muvaffaqiyatli sinxronlandi!`);
    } catch {
      showToast('err', "Firestore sinxronlashda ruxsat xatosi. Admin Google hisobidan kirganingizni tekshiring.");
    } finally {
      setFbSyncing(false);
    }
  };

  const openAddQuestion = () => {
    setEditingQ(null);
    setFormQuestion('');
    setFormCategory('');
    setFormOptions(['', '', '', '']);
    setFormCorrect(0);
    setQModalOpen(true);
  };

  const openEditQuestion = (q: Question) => {
    setEditingQ(q);
    setFormQuestion(q.question);
    setFormCategory(q.category || '');
    setFormOptions([
      q.options[0]?.text || '',
      q.options[1]?.text || '',
      q.options[2]?.text || '',
      q.options[3]?.text || '',
    ]);
    const cIdx = q.options.findIndex((o) => o.is_correct);
    setFormCorrect(cIdx >= 0 ? cIdx : 0);
    setQModalOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = formOptions
      .map((text, idx) => ({ text: text.trim(), is_correct: idx === formCorrect }))
      .filter((o) => o.text.length > 0);
    if (!formQuestion.trim() || opts.length < 2 || !opts.some((o) => o.is_correct)) {
      showToast('err', "Savol matni va kamida 2 ta variant (1 tasi to'g'ri) kiriting.");
      return;
    }

    if (useBrowserDataStore) {
      const normalized = normalizeQuestion(
        {
          id: editingQ?.id ?? `q_${Date.now()}`,
          question: formQuestion.trim(),
          category: formCategory.trim() || undefined,
          options: opts,
          disabled: editingQ?.disabled,
        },
        `q_${Date.now()}`
      );
      if (!normalized) {
        showToast('err', "Savol ma'lumotlari noto'g'ri.");
        return;
      }
      const next = editingQ
        ? questions.map((q) => (String(q.id) === String(editingQ.id) ? normalized : q))
        : [normalized, ...questions];
      setQuestions(next);
      saveLocalQuestions(next);
      try {
        await upsertQuestionInFirestore(normalized);
        const activeCount = next.filter((q) => !q.disabled).length;
        await syncSettingsToFirestore(packTitle, packSubtitle, next.length, activeCount);
        showToast('ok', editingQ ? 'Savol tahrirlandi.' : "Yangi savol qo'shildi.");
      } catch {
        showToast('err', "Firestorega saqlashda xatolik yuz berdi.");
      }
      setQModalOpen(false);
      onDataChanged();
      return;
    }

    const resp = await authFetch('/api/admin/questions/save', {
      method: 'POST',
      body: JSON.stringify({
        id: editingQ?.id,
        question: formQuestion.trim(),
        category: formCategory.trim() || undefined,
        options: opts,
      }),
    });
    if (resp.ok) {
      showToast('ok', editingQ ? 'Savol tahrirlandi.' : "Yangi savol qo'shildi.");
      setQModalOpen(false);
      await loadAllAdminData();
      onDataChanged();
    } else {
      const d = (await resp.json().catch(() => ({}))) as { error?: string };
      showToast('err', d.error || "Saqlashda xatolik.");
    }
  };

  const handleDeleteQuestion = async (id: string | number) => {
    if (useBrowserDataStore) {
      const next = questions.filter((q) => String(q.id) !== String(id));
      setQuestions(next);
      saveLocalQuestions(next);
      try {
        await deleteQuestionFromFirestore(id);
        const activeCount = next.filter((q) => !q.disabled).length;
        await syncSettingsToFirestore(packTitle, packSubtitle, next.length, activeCount);
      } catch {
        showToast('err', "Firestore dan o'chirishda xatolik yuz berdi.");
      }
      showToast('ok', "Savol o'chirildi.");
      onDataChanged();
      return;
    }

    const resp = await authFetch(`/api/admin/questions/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
    });
    if (resp.ok) {
      showToast('ok', "Savol o'chirildi.");
      await loadAllAdminData();
      onDataChanged();
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(questions, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'attestatsiya_savollar.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (!analytics) return;
    const header = ['Ism-familiya', 'Maktab', 'Urinishlar', 'Jami savol', "To'g'ri", "O'rtacha %", 'Eng yuqori %'];
    const rows = analytics.byTeacher.map((t) => [
      `"${t.fullName.replace(/"/g, '""')}"`,
      `"${t.school.replace(/"/g, '""')}"`,
      t.attempts,
      t.totalAnswered,
      t.totalCorrect,
      t.avgPercentage,
      t.bestPercentage,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'oqituvchilar_natijalari.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = await authFetch('/api/admin/telegram', {
      method: 'PUT',
      body: JSON.stringify({
        botToken: tgTokenInput.trim() || undefined,
        chatId: tgChatIdInput.trim(),
        autoSend: tgAutoSend,
        groupLabel: tgGroupLabel.trim(),
      }),
    });
    const data = (await resp.json()) as TelegramSettingsPublic & { error?: string };
    if (!resp.ok) {
      showToast('err', data.error || "Telegram sozlamalarini saqlab bo'lmadi.");
      return;
    }
    setTelegramCfg(data);
    setTgTokenInput('');
    showToast('ok', 'Telegram bot sozlamalari saqlandi.');
    onDataChanged();
  };

  const handleTestTelegram = async () => {
    setTgTesting(true);
    try {
      const resp = await authFetch('/api/admin/telegram/test', { method: 'POST' });
      if (resp.status === 401) {
        setToken(null);
        showToast('err', 'Sessiya muddati tugadi, iltimos qayta kiring.');
        return;
      }
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (resp.ok && data.ok) {
        showToast('ok', 'Sinov xabari Telegram guruhga yuborildi!');
      } else {
        showToast('err', data.error || "Sinov xabari yuborilmadi.");
      }
    } catch {
      showToast('err', "Server bilan aloqa uzildi.");
    } finally {
      setTgTesting(false);
    }
  };

  const handleResendAttempt = async (id: string) => {
    if (backendAvailable === false) {
      showToast(
        'err',
        "Telegram bot tokenini himoyalash uchun backend server kerak."
      );
      return;
    }
    const targetAttempt = analytics?.recentAttempts.find((a) => a.id === id);
    const resp = isServerless
      ? await fetch(`/api/results/${encodeURIComponent(id)}/retry-telegram`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ attempt: targetAttempt }),
        })
      : await authFetch(`/api/admin/attempts/${encodeURIComponent(id)}/resend-telegram`, {
          method: 'POST',
        });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      telegramStatus?: string;
      telegramError?: string;
    };
    if (data.ok || data.telegramStatus === 'sent') {
      showToast('ok', 'Natija Telegram guruhga yuborildi.');
    } else {
      showToast('err', data.telegramError || 'Yuborishda xatolik.');
    }
    loadAllAdminData();
  };

  const handleDeleteAttempt = async (id: string) => {
    if (useBrowserDataStore) {
      deleteLocalAttempt(id);
      try {
        await deleteAttemptFromFirestore(id);
      } catch {
        // ignore if local-only attempt
      }
      showToast('ok', "Natija o'chirildi.");
      loadAllAdminData();
      onDataChanged();
      return;
    }
    const resp = await authFetch(`/api/admin/attempts/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      showToast('ok', "Natija o'chirildi.");
      loadAllAdminData();
      onDataChanged();
    }
  };

  const filteredTeachers = useMemo(() => {
    if (!analytics) return [];
    return analytics.byTeacher.filter((t) => {
      if (schoolFilter !== 'all' && t.school !== schoolFilter) return false;
      if (teacherSearch.trim()) {
        const q = teacherSearch.trim().toLowerCase();
        return t.fullName.toLowerCase().includes(q) || t.school.toLowerCase().includes(q);
      }
      return true;
    });
  }, [analytics, schoolFilter, teacherSearch]);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (questionFilter === 'active' && q.disabled) return false;
      if (questionFilter === 'disabled' && !q.disabled) return false;
      if (questionFilter === 'image' && !q.hasImageRef) return false;
      if (questionSearch.trim()) {
        const s = questionSearch.trim().toLowerCase();
        return (
          q.question.toLowerCase().includes(s) ||
          (q.category || '').toLowerCase().includes(s)
        );
      }
      return true;
    });
  }, [questions, questionFilter, questionSearch]);

  const imageRefCount = useMemo(
    () => questions.filter((q) => q.hasImageRef).length,
    [questions]
  );

  // ---------- Login / First-Run Setup Gate ----------
  if (!isAuthenticated) {
    const isWrongGoogleEmail =
      backendAvailable === false &&
      Boolean(fbUser) &&
      fbUser?.email !== BOOTSTRAPPED_ADMIN_EMAIL;

    return (
      <div className="relative z-10 min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-[28px] paper-surface border border-[#d5c1a4] shadow-2xl p-7 text-[#2c1d14] animate-rise-in">
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-bold text-[#6e523d] hover:text-[#2c1d14] flex items-center gap-1.5 mb-5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Bosh sahifaga qaytish
          </button>

          <div className="w-12 h-12 rounded-2xl leather-surface text-[#c9a46a] flex items-center justify-center shadow mb-4">
            <Lock className="w-6 h-6" />
          </div>

          <h1 className="font-display text-3xl font-black text-[#2c1d14]">
            {backendAvailable === false
              ? 'Admin panel (Bulut)'
              : needsSetup
              ? "Admin parolini o'rnatish"
              : 'Admin panel'}
          </h1>
          <p className="text-sm text-[#6e523d] mt-1.5">
            {authLoading
              ? 'Tekshirilmoqda...'
              : backendAvailable === false
              ? "Ushbu joylashtirishda baza Firebase Firestore orqali boshqariladi. Admin Google hisobi bilan kiring."
              : needsSetup
              ? "Birinchi marta kirish: test bazasi va Telegram sozlamalarini himoyalash uchun parol o'rnating."
              : "Statistika, test yuklash va Telegram bot sozlamalariga kirish uchun parolni kiriting."}
          </p>

          {!authLoading && backendAvailable === false && (
            <div className="mt-6 space-y-4">
              {isWrongGoogleEmail && (
                <div className="rounded-xl bg-[#fdeceb] border border-[#e8b9b5] px-3.5 py-2.5 text-sm font-semibold text-[#8b211a]">
                  Ushbu hisob ({fbUser?.email}) admin emas. Iltimos, {BOOTSTRAPPED_ADMIN_EMAIL}{' '}
                  hisobi bilan kiring.
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleAdminSignIn}
                className="w-full py-3.5 rounded-xl bg-[#4f46b5] hover:bg-[#433aa3] text-white font-extrabold text-sm cursor-pointer transition-colors shadow-sm flex items-center justify-center gap-2"
              >
                <Cloud className="w-4 h-4" />
                Google bilan kirish (Admin)
              </button>

              {isWrongGoogleEmail && (
                <button
                  type="button"
                  onClick={() => signOutFirebase().catch(() => {})}
                  className="w-full py-2.5 rounded-xl bg-[#e9dcc7] hover:bg-[#decbb0] text-[#3a2618] font-bold text-sm cursor-pointer"
                >
                  Boshqa hisob tanlash
                </button>
              )}
            </div>
          )}

          {!authLoading && backendAvailable !== false && (
            <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1.5">
                  Admin paroli
                </label>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Kamida 4 ta belgi"
                  required
                  className="w-full rounded-xl bg-white border border-[#d5c1a4] px-4 py-3 text-sm font-semibold text-[#2c1d14] focus:outline-none focus:ring-2 focus:ring-[#4f46b5]/40"
                />
              </div>

              {needsSetup && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1.5">
                    Parolni tasdiqlang
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Parolni qayta kiriting"
                    required
                    className="w-full rounded-xl bg-white border border-[#d5c1a4] px-4 py-3 text-sm font-semibold text-[#2c1d14] focus:outline-none focus:ring-2 focus:ring-[#4f46b5]/40"
                  />
                </div>
              )}

              {authError && (
                <div className="rounded-xl bg-[#fdeceb] border border-[#e8b9b5] px-3.5 py-2.5 text-sm font-semibold text-[#8b211a]">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3.5 rounded-xl bg-[#4f46b5] hover:bg-[#433aa3] text-white font-extrabold text-sm cursor-pointer transition-colors shadow-sm"
              >
                {needsSetup ? "Parolni saqlash va kirish" : 'Kirish'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ---------- Authenticated Admin Workspace ----------
  return (
    <div className="relative z-10 min-h-screen px-3 sm:px-6 py-5 max-w-7xl mx-auto">
      {/* Header */}
      <header className="rounded-2xl paper-surface border border-[#d5c1a4] shadow-xl px-5 py-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-[#e9dcc7] hover:bg-[#decbb0] text-[#3a2618] flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Bosh sahifaga qaytish"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-widest text-[#b02a20]">
              Boshqaruv paneli
            </div>
            <h1 className="font-display text-2xl font-black text-[#2c1d14] truncate">
              {packTitle}
            </h1>
          </div>
        </div>

        <nav className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'analytics' as AdminTab, label: 'Statistika', icon: BarChart3 },
            { id: 'attempts' as AdminTab, label: 'Natijalar', icon: FileText },
            { id: 'questions' as AdminTab, label: `Testlar bazasi (${questions.length})`, icon: Database },
            { id: 'telegram' as AdminTab, label: 'Telegram Bot', icon: Send },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-2 rounded-xl text-sm font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-[#4f46b5] text-white shadow-sm'
                  : 'bg-[#e9dcc7] text-[#3a2618] hover:bg-[#decbb0]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleLogout}
            title="Chiqish"
            className="px-3 py-2 rounded-xl bg-[#fdeceb] text-[#b02a20] font-bold text-sm flex items-center gap-1.5 cursor-pointer hover:bg-[#fbdad8] whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            Chiqish
          </button>
        </nav>
      </header>

      {/* Shared Cloud Database Banner (Vercel / Static Mode) */}
      {useBrowserDataStore && (
        <div
          className={`mt-4 rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-xs sm:text-sm font-semibold ${
            fbUser?.emailVerified && fbUser?.email === BOOTSTRAPPED_ADMIN_EMAIL
              ? 'bg-[#e6f5ec] border-[#b4dcc5] text-[#1d5239]'
              : 'bg-[#fbf1df] border-[#dfc59c] text-[#5a3b20]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Cloud className="w-4 h-4 shrink-0" />
            {fbUser?.emailVerified && fbUser?.email === BOOTSTRAPPED_ADMIN_EMAIL ? (
              <span>
                Umumiy bulut baza (Firestore) ulangan — barcha qurilmalar va o&apos;qituvchilar
                natijalari bitta bazadan ko&apos;rsatilmoqda.
              </span>
            ) : (
              <span>
                {fbUser && fbUser.email !== BOOTSTRAPPED_ADMIN_EMAIL
                  ? `Hozirgi hisob (${fbUser.email}) admin emas, shuning uchun faqat shu brauzerdagi mahalliy natijalar ko'rinmoqda. `
                  : "Hozir faqat shu brauzerdagi mahalliy natijalar ko'rinmoqda. "}
                Barcha qurilmalarning umumiy natijalarini ko&apos;rish uchun admin Google hisobi (
                <b>{BOOTSTRAPPED_ADMIN_EMAIL}</b>) bilan kiring.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {fbUser?.emailVerified && fbUser?.email === BOOTSTRAPPED_ADMIN_EMAIL ? (
              <button
                type="button"
                onClick={loadAllAdminData}
                className="px-3 py-1.5 rounded-lg bg-white border border-current font-bold text-xs cursor-pointer hover:opacity-80 flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Yangilash
              </button>
            ) : (
              <>
                {fbUser && (
                  <button
                    type="button"
                    onClick={() => signOutFirebase().catch(() => {})}
                    className="px-3 py-1.5 rounded-lg bg-white/80 border border-current font-bold text-xs cursor-pointer hover:opacity-80"
                  >
                    Chiqish
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleGoogleAdminSignIn}
                  className="px-3.5 py-1.5 rounded-lg bg-[#4f46b5] text-white font-bold text-xs cursor-pointer hover:bg-[#433aa3]"
                >
                  Google bilan ulash
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`mt-4 rounded-xl px-4 py-3 text-sm font-bold border shadow-md flex items-center justify-between gap-2 ${
            toast.type === 'ok'
              ? 'bg-[#e6f5ec] border-[#b4dcc5] text-[#1d5239]'
              : 'bg-[#fdeceb] border-[#e8b9b5] text-[#8b211a]'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: STATISTIKA */}
      {tab === 'analytics' && analytics && (
        <div className="mt-5 space-y-5">
          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
            {[
              { label: "O'qituvchilar", val: analytics.uniqueTeachers, sub: `${analytics.uniqueSchools} ta maktab` },
              { label: 'Jami testlar', val: analytics.totalAttempts, sub: 'Topshirilgan' },
              { label: "O'rtacha o'zlashtirish", val: `${analytics.overallAvgPercentage}%`, sub: 'Umumiy natija' },
              { label: "O'tish ko'rsatkichi", val: `${analytics.passRate}%`, sub: '56% dan yuqori' },
              { label: 'Telegram yuborilgan', val: analytics.telegramSentCount, sub: `${analytics.telegramFailedCount} ta xato` },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-2xl paper-surface border border-[#d5c1a4] p-4 sm:p-5 text-[#2c1d14]"
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#6e523d]">
                  {k.label}
                </div>
                <div className="font-display text-3xl font-black text-[#2c1d14] tabular-nums mt-1">
                  {k.val}
                </div>
                <div className="text-xs font-semibold text-[#6e523d] mt-1">{k.sub}</div>
              </div>
            ))}
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl paper-surface border border-[#d5c1a4] p-5 text-[#2c1d14]">
              <h3 className="font-display text-xl font-black mb-4">
                Maktablar bo&apos;yicha o&apos;rtacha o&apos;zlashtirish (%)
              </h3>
              {analytics.bySchool.length === 0 ? (
                <div className="h-[240px] flex items-center justify-center text-sm text-[#6e523d]">
                  Hozircha natijalar yo&apos;q.
                </div>
              ) : (
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.bySchool.slice(0, 8)} margin={{ top: 8, right: 12, left: -12, bottom: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#d5c1a4" />
                      <XAxis dataKey="school" tick={{ fill: '#3a2618', fontSize: 11 }} interval={0} angle={-12} textAnchor="end" />
                      <YAxis domain={[0, 100]} tick={{ fill: '#6e523d', fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="avgPercentage" name="O'rtacha %" fill="#4f46b5" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-2xl paper-surface border border-[#d5c1a4] p-5 text-[#2c1d14]">
              <h3 className="font-display text-xl font-black mb-4">
                Natijalar taqsimoti
              </h3>
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.scoreDistribution} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#d5c1a4" />
                    <XAxis dataKey="range" tick={{ fill: '#3a2618', fontSize: 12 }} />
                    <YAxis allowDecimals={false} tick={{ fill: '#6e523d', fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Testlar soni" fill="#2e6b4e" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Teacher Performance Table */}
          <div className="rounded-2xl paper-surface border border-[#d5c1a4] p-5 text-[#2c1d14]">
            <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
              <h3 className="font-display text-xl font-black">
                O&apos;qituvchilar reytingi va o&apos;zlashtirish
              </h3>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#6e523d] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={teacherSearch}
                    onChange={(e) => setTeacherSearch(e.target.value)}
                    placeholder="Qidirish..."
                    className="pl-9 pr-3 py-2 rounded-xl bg-white border border-[#d5c1a4] text-sm font-semibold focus:outline-none"
                  />
                </div>
                <select
                  value={schoolFilter}
                  onChange={(e) => setSchoolFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-white border border-[#d5c1a4] text-sm font-semibold"
                >
                  <option value="all">Barcha maktablar</option>
                  {analytics.bySchool.map((s) => (
                    <option key={s.school} value={s.school}>
                      {s.school}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-3.5 py-2 rounded-xl bg-[#2e6b4e] text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer hover:bg-[#24573e]"
                >
                  <Download className="w-4 h-4" />
                  CSV eksport
                </button>
              </div>
            </div>

            {filteredTeachers.length === 0 ? (
              <p className="text-sm text-[#6e523d] py-8 text-center">
                Hali birorta o&apos;qituvchi test topshirmagan.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b-2 border-[#d5c1a4] text-xs uppercase tracking-wider text-[#6e523d]">
                      <th className="py-3 px-3">O&apos;qituvchi</th>
                      <th className="py-3 px-3">Maktab</th>
                      <th className="py-3 px-3 text-right">Urinish</th>
                      <th className="py-3 px-3 text-right">To&apos;g&apos;ri / Jami</th>
                      <th className="py-3 px-3 text-right">O&apos;rtacha %</th>
                      <th className="py-3 px-3 text-right">Eng yuqori</th>
                      <th className="py-3 px-3 text-right">Oxirgi natija</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e2d4be] tabular-nums">
                    {filteredTeachers.map((t) => (
                      <tr key={t.key} className="hover:bg-white/50">
                        <td className="py-3 px-3 font-bold text-[#2c1d14]">{t.fullName}</td>
                        <td className="py-3 px-3 text-[#6e523d]">{t.school}</td>
                        <td className="py-3 px-3 text-right font-bold">{t.attempts}</td>
                        <td className="py-3 px-3 text-right">
                          {t.totalCorrect} / {t.totalAnswered}
                        </td>
                        <td className="py-3 px-3 text-right font-extrabold text-[#4f46b5]">
                          {t.avgPercentage}%
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-[#2e6b4e]">
                          {t.bestPercentage}%
                        </td>
                        <td className="py-3 px-3 text-right font-semibold">{t.lastPercentage}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: NATIJALAR */}
      {tab === 'attempts' && analytics && (
        <div className="mt-5 rounded-2xl paper-surface border border-[#d5c1a4] p-5 text-[#2c1d14]">
          <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
            <h3 className="font-display text-xl font-black">
              Barcha test topshirishlar tarixi ({analytics.recentAttempts.length})
            </h3>
            <button
              type="button"
              onClick={loadAllAdminData}
              className="px-3.5 py-2 rounded-xl bg-[#e9dcc7] text-[#3a2618] font-bold text-sm flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Yangilash
            </button>
          </div>

          {analytics.recentAttempts.length === 0 ? (
            <p className="text-sm text-[#6e523d] py-8 text-center">Hozircha natijalar yo&apos;q.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#d5c1a4] text-xs uppercase tracking-wider text-[#6e523d]">
                    <th className="py-3 px-3">Sana</th>
                    <th className="py-3 px-3">O&apos;qituvchi</th>
                    <th className="py-3 px-3">Maktab</th>
                    <th className="py-3 px-3 text-right">Natija</th>
                    <th className="py-3 px-3 text-right">Vaqt</th>
                    <th className="py-3 px-3">Telegram</th>
                    <th className="py-3 px-3 text-right">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2d4be] tabular-nums">
                  {analytics.recentAttempts.map((a) => (
                    <tr key={a.id} className="hover:bg-white/50">
                      <td className="py-3 px-3 text-xs text-[#6e523d] whitespace-nowrap">
                        {new Date(a.completedAt).toLocaleString('uz-UZ', {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-3 font-bold">{a.fullName}</td>
                      <td className="py-3 px-3 text-[#6e523d]">{a.school}</td>
                      <td className="py-3 px-3 text-right font-extrabold">
                        {a.correctCount}/{a.totalQuestions} ({a.percentage}%)
                      </td>
                      <td className="py-3 px-3 text-right">{formatDurationUz(a.durationSeconds)}</td>
                      <td className="py-3 px-3">
                        {a.telegramStatus === 'sent' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2e6b4e]">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Yuborilgan
                          </span>
                        ) : a.telegramStatus === 'failed' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#b02a20]">
                            <XCircle className="w-3.5 h-3.5" /> Xato
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-[#6e523d]">Ulanmagan</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleResendAttempt(a.id)}
                          title="Telegramga qayta yuborish"
                          className="p-1.5 rounded-lg hover:bg-[#e9dcc7] text-[#4f46b5] cursor-pointer mr-1"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAttempt(a.id)}
                          title="O'chirish"
                          className="p-1.5 rounded-lg hover:bg-[#fdeceb] text-[#b02a20] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TESTLAR BAZASI (JSON / Word .docx Upload) */}
      {tab === 'questions' && (
        <div className="mt-5 space-y-5">
          {/* Pack title + Upload card */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl paper-surface border border-[#d5c1a4] p-5 text-[#2c1d14]">
              <h3 className="font-display text-xl font-black mb-3">
                Test to&apos;plami nomi
              </h3>
              <div className="space-y-3">
                <input
                  value={packTitle}
                  onChange={(e) => setPackTitle(e.target.value)}
                  placeholder="Masalan: Attestatsiya 2026 Bahorgi"
                  className="w-full rounded-xl bg-white border border-[#d5c1a4] px-3.5 py-2.5 text-sm font-bold"
                />
                <input
                  value={packSubtitle}
                  onChange={(e) => setPackSubtitle(e.target.value)}
                  placeholder="Qisqa tavsif..."
                  className="w-full rounded-xl bg-white border border-[#d5c1a4] px-3.5 py-2.5 text-sm"
                />
                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleSavePackMeta}
                    className="px-4 py-2 rounded-xl bg-[#4f46b5] text-white font-bold text-sm cursor-pointer"
                  >
                    Saqlash
                  </button>
                  <button
                    type="button"
                    onClick={openAddQuestion}
                    className="px-4 py-2 rounded-xl bg-[#2e6b4e] text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Savol qo&apos;shish
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="px-4 py-2 rounded-xl bg-[#e9dcc7] text-[#3a2618] font-bold text-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    JSON yuklab olish
                  </button>
                </div>

                {/* Firebase Cloud Firestore Sync Strip */}
                <div className="pt-3 mt-2 border-t border-[#dfd0b8] flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#5a3b20] min-w-0">
                    <Cloud className="w-4 h-4 text-[#4f46b5] shrink-0" />
                    <span className="truncate">
                      {fbUser
                        ? `Firebase ulangan: ${fbUser.email}`
                        : 'Firebase Firestore (bulut zaxira)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {!fbUser ? (
                      <button
                        type="button"
                        onClick={handleGoogleAdminSignIn}
                        className="px-3 py-1.5 rounded-lg bg-[#efeeff] text-[#4f46b5] border border-[#4f46b5]/30 font-bold text-xs cursor-pointer hover:bg-[#e2e0ff]"
                      >
                        Google bilan kirish
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleSyncToFirestore}
                          disabled={fbSyncing}
                          className="px-3 py-1.5 rounded-lg bg-[#4f46b5] text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                        >
                          {fbSyncing ? 'Sinxronlanmoqda...' : 'Bulutga saqlash'}
                        </button>
                        <button
                          type="button"
                          onClick={() => signOutFirebase().catch(() => {})}
                          className="px-2.5 py-1.5 rounded-lg bg-[#e9dcc7] text-[#3a2618] font-bold text-xs cursor-pointer"
                        >
                          Uzish
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Drag & Drop JSON / DOCX Upload */}
            <div
              className="rounded-2xl paper-surface border-2 border-dashed border-[#b8a385] p-5 text-[#2c1d14] flex flex-col justify-center items-center text-center hover:border-[#4f46b5] transition-colors cursor-pointer"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const file = e.dataTransfer.files?.[0];
                if (file) handleFileSelected(file);
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.docx"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileSelected(file);
                  e.target.value = '';
                }}
              />
              <div className="w-12 h-12 rounded-2xl bg-[#efeeff] text-[#4f46b5] flex items-center justify-center mb-3">
                <Upload className="w-6 h-6" />
              </div>
              <div className="font-display text-xl font-black">
                {uploading ? "Fayl tahlil qilinmoqda..." : "JSON yoki Word (.docx) yuklash"}
              </div>
              <p className="text-xs sm:text-sm text-[#6e523d] mt-1 max-w-md">
                Kompyuterdan <span className="font-bold">.json</span> yoki{' '}
                <span className="font-bold">.docx</span> faylni tanlang yoki shu yerga tashlang.
                Word faylda 1. Savol, A)/B)/C)/D) va * yoki Javob: B formati avtomatik o&apos;qiladi.
              </p>
              <div className="mt-3 flex items-center gap-3 text-xs font-bold text-[#4f46b5]">
                <span className="inline-flex items-center gap-1">
                  <FileJson className="w-4 h-4" /> .json
                </span>
                <span className="inline-flex items-center gap-1">
                  <FileText className="w-4 h-4" /> .docx
                </span>
              </div>
            </div>
          </div>

          {/* Import Preview Panel */}
          {importPreview && (
            <div className="rounded-2xl bg-[#fbf1df] border-2 border-[#c9a46a] p-5 text-[#2c1d14] animate-rise-in">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h4 className="font-display text-xl font-black">
                    Yuklashga tayyor: {importPreview.filename}
                  </h4>
                  <p className="text-sm text-[#5a3b20] mt-1 tabular-nums">
                    Topildi: <b>{importPreview.questions.length}</b> ta savol · O&apos;tkazib yuborildi:{' '}
                    <b>{importPreview.skipped}</b> ta · Rasmga bog&apos;liq:{' '}
                    <b>{importPreview.imageRefCount}</b> ta
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setImportPreview(null)}
                  className="p-2 rounded-lg hover:bg-black/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-4 text-sm font-semibold">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                  />
                  Mavjud bazaga qo&apos;shish (takrorlarsiz)
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  Eski bazani butunlay almashtirish
                </label>
                {importPreview.imageRefCount > 0 && (
                  <label className="inline-flex items-center gap-2 cursor-pointer text-[#b02a20]">
                    <input
                      type="checkbox"
                      checked={skipImageRefs}
                      onChange={(e) => setSkipImageRefs(e.target.checked)}
                    />
                    Rasmli/yuqoridagi savollarni avtomatik yashirish ({importPreview.imageRefCount} ta)
                  </label>
                )}
              </div>

              <div className="mt-4 max-h-48 overflow-y-auto casebook-scroll space-y-2 pr-1">
                {importPreview.questions.slice(0, 6).map((q, i) => (
                  <div key={i} className="bg-white/80 border border-[#dfd0b8] rounded-xl p-3 text-xs">
                    <div className="font-bold text-[#2c1d14]">{q.question}</div>
                    <div className="text-[#2e6b4e] mt-1 font-semibold">
                      To&apos;g&apos;ri javob: {q.options.find((o) => o.is_correct)?.text}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={uploading}
                  className="px-5 py-2.5 rounded-xl bg-[#4f46b5] hover:bg-[#433aa3] text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {uploading ? 'Saqlanmoqda...' : `Bazaga saqlash (${importPreview.questions.length} ta)`}
                </button>
                <button
                  type="button"
                  onClick={() => setImportPreview(null)}
                  className="px-4 py-2.5 rounded-xl bg-[#e9dcc7] text-[#3a2618] font-bold text-sm cursor-pointer"
                >
                  Bekor qilish
                </button>
              </div>
            </div>
          )}

          {/* Question List */}
          <div className="rounded-2xl paper-surface border border-[#d5c1a4] p-5 text-[#2c1d14]">
            <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#6e523d] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={questionSearch}
                    onChange={(e) => setQuestionSearch(e.target.value)}
                    placeholder="Savol qidirish..."
                    className="pl-9 pr-3 py-2 rounded-xl bg-white border border-[#d5c1a4] text-sm font-semibold"
                  />
                </div>
                <select
                  value={questionFilter}
                  onChange={(e) =>
                    setQuestionFilter(e.target.value as 'all' | 'active' | 'image' | 'disabled')
                  }
                  className="px-3 py-2 rounded-xl bg-white border border-[#d5c1a4] text-sm font-semibold"
                >
                  <option value="all">Barchasi ({questions.length})</option>
                  <option value="active">Faol ({questions.filter((q) => !q.disabled).length})</option>
                  <option value="image">Rasmga bog&apos;liq ({imageRefCount})</option>
                  <option value="disabled">Yashirilgan ({questions.filter((q) => q.disabled).length})</option>
                </select>
              </div>

              {imageRefCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleToggleImageRefs(true)}
                  className="px-3 py-2 rounded-xl bg-[#fdeceb] text-[#b02a20] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  Rasmli savollarni yashirish ({imageRefCount})
                </button>
              )}
            </div>

            <div className="max-h-[520px] overflow-y-auto casebook-scroll space-y-2.5 pr-1">
              {filteredQuestions.slice(0, 120).map((q) => (
                <div
                  key={String(q.id)}
                  className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 ${
                    q.disabled
                      ? 'bg-[#efe6d8] border-[#d5c1a4] opacity-70'
                      : 'bg-white/85 border-[#dfd0b8]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold text-[#6e523d] uppercase tracking-wider mb-1">
                      #{q.id} · {q.category || 'Umumiy'}
                      {q.hasImageRef ? " · Rasmga bog'liq" : ''}
                      {q.disabled ? ' · Yashirilgan' : ''}
                    </div>
                    <p className="text-sm font-bold text-[#2c1d14] line-clamp-2 whitespace-pre-line">
                      {q.question}
                    </p>
                    <p className="text-xs font-semibold text-[#2e6b4e] mt-1">
                      Javob: {q.options.find((o) => o.is_correct)?.text}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditQuestion(q)}
                      className="p-2 rounded-lg hover:bg-[#e9dcc7] text-[#3a2618] cursor-pointer"
                      title="Tahrirlash"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuestion(q.id)}
                      className="p-2 rounded-lg hover:bg-[#fdeceb] text-[#b02a20] cursor-pointer"
                      title="O'chirish"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {filteredQuestions.length > 120 && (
                <p className="text-center text-xs font-semibold text-[#6e523d] py-3">
                  Dastlabki 120 ta savol ko&apos;rsatildi (jami: {filteredQuestions.length} ta).
                  Qidiruv orqali filtrlang.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TELEGRAM BOT */}
      {tab === 'telegram' && (
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleSaveTelegram}
            className="rounded-2xl paper-surface border border-[#d5c1a4] p-6 text-[#2c1d14] space-y-4"
          >
            <div>
              <h3 className="font-display text-2xl font-black">Telegram Bot sozlamalari</h3>
              <p className="text-xs sm:text-sm text-[#6e523d] mt-1">
                Token faqat serverda xavfsiz saqlanadi va brauzerga hech qachon ochiq yuborilmaydi.
              </p>
            </div>

            {backendAvailable === false && (
              <div className="rounded-xl bg-[#fbf1df] border border-[#dfc59c] px-4 py-3 text-xs sm:text-sm font-semibold text-[#5a3b20]">
                Backend server ulanmagani uchun Telegram Bot Token bu yerda saqlanmaydi.
              </div>
            )}

            {isServerless && (
              <div
                className={`rounded-xl border px-4 py-3 text-xs sm:text-sm font-semibold ${
                  telegramCfg?.configured
                    ? 'bg-[#e6f5ec] border-[#b4dcc5] text-[#1d5239]'
                    : 'bg-[#fbf1df] border-[#dfc59c] text-[#5a3b20]'
                }`}
              >
                {telegramCfg?.configured ? (
                  <>
                    ✅ Telegram bot Vercel serverida ulangan! Natijalar test yakunlanganda{' '}
                    <span className="font-mono">{telegramCfg.chatId}</span> guruhiga avtomatik
                    yuboriladi. Pastdagi <b>Sinov xabari yuborish</b> tugmasi bilan tekshiring.
                  </>
                ) : (
                  <>
                    Vercel muhitida botni ishga tushirish uchun <b>Vercel → Settings → Environment Variables</b>{' '}
                    bo&apos;limiga quyidagi 2 ta o&apos;zgaruvchini qo&apos;shib, qayta deploy qiling:{' '}
                    <code className="font-mono font-bold">TELEGRAM_BOT_TOKEN</code> va{' '}
                    <code className="font-mono font-bold">TELEGRAM_CHAT_ID</code>.
                  </>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1">
                Bot Token (@BotFather)
              </label>
              <input
                type="password"
                value={tgTokenInput}
                onChange={(e) => setTgTokenInput(e.target.value)}
                placeholder={
                  telegramCfg?.maskedToken
                    ? `Saqlangan: ${telegramCfg.maskedToken} (o'zgartirish uchun yangisini kiriting)`
                    : '123456789:AAH...'
                }
                disabled={useBrowserDataStore || telegramCfg?.envControlled}
                className="w-full rounded-xl bg-white border border-[#d5c1a4] px-3.5 py-2.5 text-sm font-mono disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1">
                Guruh Chat ID (masalan: -1001234567890)
              </label>
              <input
                value={tgChatIdInput}
                onChange={(e) => setTgChatIdInput(e.target.value)}
                placeholder="-1001234567890 yoki @guruh_nomi"
                disabled={useBrowserDataStore || telegramCfg?.envControlled}
                className="w-full rounded-xl bg-white border border-[#d5c1a4] px-3.5 py-2.5 text-sm font-mono disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1">
                Guruh nomi (eslatma uchun)
              </label>
              <input
                value={tgGroupLabel}
                onChange={(e) => setTgGroupLabel(e.target.value)}
                placeholder="Attestatsiya natijalari guruhi"
                disabled={useBrowserDataStore}
                className="w-full rounded-xl bg-white border border-[#d5c1a4] px-3.5 py-2.5 text-sm disabled:opacity-60"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={tgAutoSend}
                onChange={(e) => setTgAutoSend(e.target.checked)}
                disabled={useBrowserDataStore}
              />
              Test yakunlanishi bilan natijani guruhga avtomatik yuborish
            </label>

            <div className="flex items-center gap-2.5 pt-2 flex-wrap">
              <button
                type="submit"
                disabled={useBrowserDataStore}
                className="px-5 py-2.5 rounded-xl bg-[#4f46b5] hover:bg-[#433aa3] text-white font-bold text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Sozlamalarni saqlash
              </button>
              <button
                type="button"
                onClick={handleTestTelegram}
                disabled={backendAvailable === false || tgTesting}
                className="px-5 py-2.5 rounded-xl bg-[#2e6b4e] hover:bg-[#24573e] text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
                {tgTesting ? 'Yuborilmoqda...' : 'Sinov xabari yuborish'}
              </button>
            </div>
          </form>

          {/* Guide + Sample Message Preview */}
          <div className="rounded-2xl paper-surface border border-[#d5c1a4] p-6 text-[#2c1d14] space-y-4">
            <h3 className="font-display text-2xl font-black">Qanday ulanadi?</h3>
            <ol className="text-sm text-[#3a2618] space-y-2 list-decimal list-inside">
              <li>
                Telegramda <b>@BotFather</b> ga kirib, <code>/newbot</code> buyrug&apos;i orqali bot
                yarating va tokenni nusxalang.
              </li>
              <li>
                Botni natijalar keladigan <b>Telegram guruhga qo&apos;shing</b> va unga admin
                (xabar yuborish) huquqini bering.
              </li>
              <li>
                Guruh ID sini (odatda <code>-100...</code> bilan boshlanadi) olib, chapdagi maydonga
                kiriting va <b>Sinov xabari</b> ni bosing.
              </li>
            </ol>

            <div className="rounded-xl bg-[#2c1d14] text-[#f6ece0] p-4 text-xs sm:text-sm font-mono leading-relaxed whitespace-pre-line">
              {[
                '🏆 YANGI ATTESTATSIYA NATIJASI',
                packTitle,
                '',
                "👤 O'qituvchi: Abdullayev Jasur",
                '🏫 Maktab: 45-maktab',
                "📋 Rejim: Imtihon · Smart-Navbat",
                '',
                "✅ To'g'ri: 27 / 30",
                "❌ Noto'g'ri: 3",
                '📊 Natija: 90.0%',
                '⏱ Sarflangan vaqt: 18 daq 42 son',
                "🏅 Baho: A'lo (Oliy toifa darajasi)",
              ].join('\n')}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Single Question Modal */}
      {qModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#200f07]/70 backdrop-blur-sm">
          <form
            onSubmit={handleSaveQuestion}
            className="w-full max-w-xl rounded-[24px] paper-surface border border-[#d5c1a4] shadow-2xl p-6 text-[#2c1d14] space-y-4 animate-rise-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-black">
                {editingQ ? 'Savolni tahrirlash' : "Yangi savol qo'shish"}
              </h3>
              <button
                type="button"
                onClick={() => setQModalOpen(false)}
                className="p-2 rounded-lg hover:bg-[#e9dcc7] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1">
                Savol matni
              </label>
              <textarea
                rows={3}
                value={formQuestion}
                onChange={(e) => setFormQuestion(e.target.value)}
                required
                className="w-full rounded-xl bg-white border border-[#d5c1a4] p-3 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d] mb-1">
                Bo&apos;lim (ixtiyoriy)
              </label>
              <input
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                placeholder="Masalan: MS Excel & Jadvallar"
                className="w-full rounded-xl bg-white border border-[#d5c1a4] px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-[#6e523d]">
                Variantlar (to&apos;g&apos;ri javobni belgilang)
              </label>
              {formOptions.map((val, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correctOpt"
                    checked={formCorrect === idx}
                    onChange={() => setFormCorrect(idx)}
                  />
                  <input
                    value={val}
                    onChange={(e) => {
                      const next = [...formOptions] as [string, string, string, string];
                      next[idx] = e.target.value;
                      setFormOptions(next);
                    }}
                    placeholder={`${['A', 'B', 'C', 'D'][idx]} varianti`}
                    className="flex-1 rounded-xl bg-white border border-[#d5c1a4] px-3 py-2 text-sm"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setQModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-[#e9dcc7] font-bold text-sm cursor-pointer"
              >
                Bekor
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#4f46b5] text-white font-bold text-sm cursor-pointer"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
