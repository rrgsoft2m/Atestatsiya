import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { AttemptRecord, Question } from './types';

const app = initializeApp(firebaseConfig);
// CRITICAL: Explicitly pass firestoreDatabaseId from firebase-applet-config.json
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'rrgsoft2m@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connection verification per error-handling-and-sdk.md
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied means client reached Firestore online!
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

function sanitizeDocId(raw: string): string {
  return (
    raw
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 120) || `id_${Date.now()}`
  );
}

export async function fetchPublicSettingsFromFirestore(): Promise<{
  packTitle: string;
  packSubtitle: string;
  totalQuestions: number;
  activeQuestions: number;
} | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'public'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      packTitle: typeof data.packTitle === 'string' && data.packTitle ? data.packTitle : 'Attestatsiya 2026 Bahorgi',
      packSubtitle: typeof data.packSubtitle === 'string' ? data.packSubtitle : '',
      totalQuestions: typeof data.totalQuestions === 'number' ? data.totalQuestions : 0,
      activeQuestions: typeof data.activeQuestions === 'number' ? data.activeQuestions : 0,
    };
  } catch {
    return null;
  }
}

export async function syncAttemptToFirestore(attempt: AttemptRecord): Promise<boolean> {
  const user = auth.currentUser;
  const ownerUid = user ? user.uid : 'public';

  const docId = sanitizeDocId(attempt.id);
  const path = `attempts/${docId}`;
  const correctCount = Math.max(0, Math.round(Number(attempt.correctCount) || 0));
  const wrongCount = Math.max(0, Math.round(Number(attempt.wrongCount) || 0));
  const unansweredCount = Math.max(0, Math.round(Number(attempt.unansweredCount) || 0));
  const totalQuestions = Math.max(1, Math.min(2000, correctCount + wrongCount + unansweredCount));
  const fullName = (attempt.fullName || 'Noma\'lum').trim().slice(0, 120);
  const school = (attempt.school || 'Maktab').trim().slice(0, 140);
  const completedAt =
    attempt.completedAt && attempt.completedAt.length >= 10
      ? attempt.completedAt.slice(0, 40)
      : new Date().toISOString();

  try {
    await setDoc(doc(db, 'attempts', docId), {
      ownerUid,
      fullName: fullName.length >= 2 ? fullName : `${fullName} -`,
      school: school.length >= 2 ? school : `${school} -`,
      packTitle: (attempt.packTitle || 'Attestatsiya 2026 Bahorgi').trim().slice(0, 100),
      mode: attempt.mode === 'practice' || attempt.mode === 'free' ? attempt.mode : 'exam',
      order: attempt.order === 'random' || attempt.order === 'mistakes' ? attempt.order : 'smart',
      category: (attempt.category || 'all').trim().slice(0, 80) || 'all',
      totalQuestions,
      correctCount,
      wrongCount,
      unansweredCount,
      percentage: Math.max(0, Math.min(100, Number(attempt.percentage) || 0)),
      durationSeconds: Math.min(86400, Math.max(0, Math.round(Number(attempt.durationSeconds) || 0))),
      timeLimitMinutes: Math.min(600, Math.max(0, Math.round(Number(attempt.timeLimitMinutes) || 0))),
      gradeLabel: (attempt.gradeLabel || 'Baholangan').trim().slice(0, 80),
      telegramStatus:
        attempt.telegramStatus === 'sent' || attempt.telegramStatus === 'failed'
          ? attempt.telegramStatus
          : 'skipped',
      completedAt,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncLocalAttemptsToFirestore(
  localAttempts: AttemptRecord[],
  existingCloudIds: Set<string>
): Promise<number> {
  const missing = localAttempts.filter((a) => !existingCloudIds.has(sanitizeDocId(a.id)));
  let uploaded = 0;
  for (const a of missing.slice(0, 200)) {
    try {
      const ok = await syncAttemptToFirestore(a);
      if (ok) uploaded++;
    } catch {
      // skip individual failures so remaining attempts still migrate
    }
  }
  return uploaded;
}

export async function syncSettingsToFirestore(
  packTitle: string,
  packSubtitle: string,
  totalQuestions: number,
  activeQuestions: number
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;

  const path = 'settings/public';
  try {
    await setDoc(doc(db, 'settings', 'public'), {
      packTitle: packTitle.slice(0, 100) || 'Attestatsiya 2026 Bahorgi',
      packSubtitle: packSubtitle.slice(0, 240),
      totalQuestions,
      activeQuestions,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertQuestionInFirestore(q: Question): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return false;

  const docId = sanitizeDocId(`q_${String(q.id)}`);
  const path = `questions/${docId}`;
  const opts = q.options.slice(0, 6).map((o) => ({
    text: String(o.text || '').slice(0, 600),
    is_correct: Boolean(o.is_correct),
  }));
  if (opts.length < 2) return false;

  try {
    await setDoc(doc(db, 'questions', docId), {
      question: q.question.slice(0, 2000),
      options: opts,
      category: (q.category || 'Umumiy informatika').slice(0, 80),
      grade: (q.grade || '').slice(0, 40),
      hasImageRef: Boolean(q.hasImageRef),
      disabled: Boolean(q.disabled),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteQuestionFromFirestore(id: string | number): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const docId = sanitizeDocId(`q_${String(id)}`);
  try {
    await deleteDoc(doc(db, 'questions', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `questions/${docId}`);
  }
}

export async function syncQuestionsToFirestore(questions: Question[]): Promise<number> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return 0;

  // Bounded batch sync (chunks of 150 respect Firestore 500-write batch limit)
  const capped = questions.slice(0, 2500);
  let written = 0;
  const CHUNK = 150;
  try {
    for (let i = 0; i < capped.length; i += CHUNK) {
      const batch = writeBatch(db);
      const slice = capped.slice(i, i + CHUNK);
      for (const q of slice) {
        const docId = sanitizeDocId(`q_${String(q.id)}`);
        const opts = q.options.slice(0, 6).map((o) => ({
          text: String(o.text || '').slice(0, 600),
          is_correct: Boolean(o.is_correct),
        }));
        if (opts.length < 2) continue;
        batch.set(doc(db, 'questions', docId), {
          question: q.question.slice(0, 2000),
          options: opts,
          category: (q.category || 'Umumiy informatika').slice(0, 80),
          grade: (q.grade || '').slice(0, 40),
          hasImageRef: Boolean(q.hasImageRef),
          disabled: Boolean(q.disabled),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        written++;
      }
      await batch.commit();
    }
    return written;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'questions');
  }
}

export async function fetchActiveQuestionsFromFirestore(): Promise<Question[]> {
  try {
    const q = query(
      collection(db, 'questions'),
      where('disabled', '==', false),
      limit(1000)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id.replace(/^q_/, ''),
        question: String(data.question || ''),
        options: Array.isArray(data.options) ? data.options : [],
        category: typeof data.category === 'string' ? data.category : undefined,
        grade: typeof data.grade === 'string' && data.grade ? data.grade : undefined,
        hasImageRef: Boolean(data.hasImageRef),
        disabled: Boolean(data.disabled),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'questions');
  }
}

export async function fetchAllQuestionsFromFirestore(): Promise<Question[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  try {
    const snap = await getDocs(query(collection(db, 'questions'), limit(1000)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id.replace(/^q_/, ''),
        question: String(data.question || ''),
        options: Array.isArray(data.options) ? data.options : [],
        category: typeof data.category === 'string' ? data.category : undefined,
        grade: typeof data.grade === 'string' && data.grade ? data.grade : undefined,
        hasImageRef: Boolean(data.hasImageRef),
        disabled: Boolean(data.disabled),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'questions');
  }
}

export async function fetchCloudAttempts(): Promise<AttemptRecord[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  try {
    const isBootstrappedAdmin = user.email === BOOTSTRAPPED_ADMIN_EMAIL;
    const q = isBootstrappedAdmin
      ? query(collection(db, 'attempts'), limit(500))
      : query(collection(db, 'attempts'), where('ownerUid', '==', user.uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        fullName: String(data.fullName || ''),
        school: String(data.school || ''),
        packTitle: String(data.packTitle || 'Attestatsiya 2026 Bahorgi'),
        mode: (data.mode as AttemptRecord['mode']) || 'exam',
        order: (data.order as AttemptRecord['order']) || 'smart',
        category: String(data.category || 'all'),
        totalQuestions: Number(data.totalQuestions || 0),
        correctCount: Number(data.correctCount || 0),
        wrongCount: Number(data.wrongCount || 0),
        unansweredCount: Number(data.unansweredCount || 0),
        percentage: Number(data.percentage || 0),
        durationSeconds: Number(data.durationSeconds || 0),
        timeLimitMinutes: Number(data.timeLimitMinutes || 0),
        gradeLabel: String(data.gradeLabel || ''),
        telegramStatus: (data.telegramStatus as AttemptRecord['telegramStatus']) || 'skipped',
        completedAt: String(data.completedAt || new Date().toISOString()),
        mistakeQuestionIds: [],
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'attempts');
  }
}

export async function deleteAttemptFromFirestore(id: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = sanitizeDocId(id);
  try {
    await deleteDoc(doc(db, 'attempts', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `attempts/${docId}`);
  }
}

export async function fetchCloudAttemptsCount(): Promise<number> {
  const attempts = await fetchCloudAttempts();
  return attempts.length;
}
