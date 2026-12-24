import type { TeacherIdentity } from '../types';

const TEACHER_KEY = 'attestatsiya_teacher_v1';
const PROGRESS_PREFIX = 'attestatsiya_progress_v1_';

export interface TeacherProgress {
  seenIds: string[];
  mistakeIds: string[];
}

export function loadSavedTeacher(): TeacherIdentity {
  try {
    const raw = localStorage.getItem(TEACHER_KEY);
    if (!raw) return { fullName: '', school: '' };
    const parsed = JSON.parse(raw) as Partial<TeacherIdentity>;
    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      school: typeof parsed.school === 'string' ? parsed.school : '',
    };
  } catch {
    return { fullName: '', school: '' };
  }
}

export function saveTeacher(identity: TeacherIdentity): void {
  try {
    localStorage.setItem(TEACHER_KEY, JSON.stringify(identity));
  } catch {
    // ignore quota issues
  }
}

function progressStorageKey(identity: TeacherIdentity): string {
  const norm = `${identity.fullName.trim().toLowerCase()}|${identity.school.trim().toLowerCase()}`;
  return `${PROGRESS_PREFIX}${encodeURIComponent(norm || 'guest')}`;
}

export function loadTeacherProgress(identity: TeacherIdentity): TeacherProgress {
  try {
    const raw = localStorage.getItem(progressStorageKey(identity));
    if (!raw) return { seenIds: [], mistakeIds: [] };
    const parsed = JSON.parse(raw) as Partial<TeacherProgress>;
    return {
      seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds.map(String) : [],
      mistakeIds: Array.isArray(parsed.mistakeIds) ? parsed.mistakeIds.map(String) : [],
    };
  } catch {
    return { seenIds: [], mistakeIds: [] };
  }
}

export function updateTeacherProgress(
  identity: TeacherIdentity,
  answeredIds: Array<string | number>,
  correctIds: Array<string | number>,
  mistakeIds: Array<string | number>
): TeacherProgress {
  const prev = loadTeacherProgress(identity);
  const seenSet = new Set(prev.seenIds);
  answeredIds.forEach((id) => seenSet.add(String(id)));

  const mistakeSet = new Set(prev.mistakeIds);
  correctIds.forEach((id) => mistakeSet.delete(String(id)));
  mistakeIds.forEach((id) => mistakeSet.add(String(id)));

  const next: TeacherProgress = {
    seenIds: Array.from(seenSet),
    mistakeIds: Array.from(mistakeSet),
  };

  try {
    localStorage.setItem(progressStorageKey(identity), JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function formatDurationUz(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
