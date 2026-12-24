import { Question } from '../types';

export const IMAGE_REF_REGEX =
  /⬆️|savol yuqorida|ushbu rasmda|rasmda keltirilgan|rasmdagi|yuqoridagi rasmda|belgisi qanday ma[’'ʻ]?noni|sxemada ko[’'ʻ]?rsatilgan|jadvalda keltirilgan|rasmga qarab/i;

export function stripQuestionPrefix(raw: string): string {
  return raw
    .replace(/^\s*\[\s*\d+\s*\/\s*\d+\s*\]\s*/g, '')
    .replace(/\u200b/g, '')
    .trim();
}

export function detectGrade(questionText: string): string {
  const m = questionText.match(/\((\d+(?:[–-]\d+)?-sinf)\)/i);
  if (m) {
    return m[1].replace('-', '–');
  }
  return '';
}

export function detectCategory(questionText: string): string {
  const t = questionText.toLowerCase();
  if (/ms excel|elektron jadval|katak|formula|rounddown|sqrt|average|=if\(|diagramma|diapazon/.test(t)) {
    return 'MS Excel & Jadvallar';
  }
  if (/ms word|matn dastur|kolontitul|hoshiya|shrift|abzats|gipermurojaat|imloviy|taqdimot|slayd|powerpoint/.test(t)) {
    return 'MS Office & Taqdimot';
  }
  if (/python|javascript|html|css|scratch|algoritm|sikl|dastur|oop|obyektga yo|debagging|linker|kod parchasi|teg/.test(t)) {
    return 'Dasturlash & Veb';
  }
  if (/ma[’'ʻ]?lumotlar bazasi|relyatsion|ierarxik|access|sql|like\s|flat/.test(t)) {
    return "Ma'lumotlar bazasi";
  }
  if (/shifr|fishing|fayervol|ssl|tsl|sertifikat|blokcheyn|kiber|parol|xavfsiz|axloqiy|sezar/.test(t)) {
    return 'Kiberxavfsizlik & Huquq';
  }
  if (/tarmoq|kabel|ip-manzil|domen|url|brauzer|modem|svich|topologiya|4g|internet|email|pochta|gmail|forward|cc|wi-fi|lan|veb-sayt|ensiklopediya|mooc|smm/.test(t)) {
    return 'Tarmoqlar & Internet';
  }
  if (/grafik|rastrli|rgb|animatsiya|tween|kadr|xolst|tiff|png|3d|audio|ovoz|video|cd |fotokadr|mediapleyer|cad|punkt/.test(t)) {
    return 'Grafika & Multimedia';
  }
  if (/xotira|ram|rom|protsessor|arifmetik|bit|bayt|mantiq|implikatsiya|konyunksiya|mulohaza|sensor|robot|kompyuter|windows|utilita|trekpad|monoblok|interfeys|ochiq kod|kibernetika|informatika|morze/.test(t)) {
    return 'Nazariya & Arxitektura';
  }
  return 'Umumiy informatika';
}

export function normalizeQuestion(raw: Partial<Question> & { question: string; options: { text: string; is_correct: boolean }[] }, fallbackId: number | string): Question | null {
  if (!raw || typeof raw.question !== 'string' || !Array.isArray(raw.options)) {
    return null;
  }
  const cleanedQ = stripQuestionPrefix(raw.question);
  if (!cleanedQ) return null;

  const cleanedOpts = raw.options
    .filter((o) => o && typeof o.text === 'string' && o.text.trim().length > 0)
    .map((o) => ({
      text: o.text.replace(/\u200b/g, '').trim(),
      is_correct: Boolean(o.is_correct),
    }));

  if (cleanedOpts.length < 2) return null;

  const correctCount = cleanedOpts.filter((o) => o.is_correct).length;
  if (correctCount === 0) return null;

  const grade = raw.grade || detectGrade(cleanedQ);
  const category = raw.category || detectCategory(cleanedQ);
  const hasImageRef = raw.hasImageRef ?? IMAGE_REF_REGEX.test(cleanedQ);

  return {
    id: raw.id ?? fallbackId,
    msg_id: raw.msg_id,
    question: cleanedQ,
    options: cleanedOpts,
    category,
    grade: grade || undefined,
    hasImageRef,
    disabled: Boolean(raw.disabled),
    posted_at: raw.posted_at,
    correct_info_available: true,
  };
}

/**
 * Parses uploaded JSON text supporting:
 * 1) Array of { id, question, options: [{ text, is_correct }] } (exact user format)
 * 2) Object with { questions: [...] } wrapper
 * 3) Alternative formats: { question, options: string[], answer | correctIndex | correct }
 */
export function parseQuestionsFromJson(jsonText: string): { questions: Question[]; skipped: number; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { questions: [], skipped: 0, error: "JSON fayl formati noto'g'ri. Sintaksisni tekshiring." };
  }

  let items: unknown[] = [];
  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown[] }).questions)) {
    items = (parsed as { questions: unknown[] }).questions;
  } else {
    return { questions: [], skipped: 0, error: "JSON ichida savollar ro'yxati (array) topilmadi." };
  }

  const questions: Question[] = [];
  let skipped = 0;

  items.forEach((item, idx) => {
    if (!item || typeof item !== 'object') {
      skipped++;
      return;
    }
    const obj = item as Record<string, unknown>;
    const qText = typeof obj.question === 'string' ? obj.question : typeof obj.text === 'string' ? obj.text : '';
    const rawOpts = Array.isArray(obj.options) ? obj.options : Array.isArray(obj.variants) ? obj.variants : [];

    if (!qText || rawOpts.length < 2) {
      skipped++;
      return;
    }

    let formattedOpts: { text: string; is_correct: boolean }[] = [];

    if (typeof rawOpts[0] === 'object' && rawOpts[0] !== null && 'text' in rawOpts[0]) {
      formattedOpts = (rawOpts as Array<{ text?: unknown; is_correct?: unknown; isCorrect?: unknown; correct?: unknown }>).map(
        (o) => ({
          text: String(o.text ?? '').trim(),
          is_correct: Boolean(o.is_correct ?? o.isCorrect ?? o.correct),
        })
      );
    } else {
      const strOpts = rawOpts.map((o) => String(o ?? '').trim());
      let correctIdx = -1;
      if (typeof obj.correctIndex === 'number') correctIdx = obj.correctIndex;
      else if (typeof obj.correct_index === 'number') correctIdx = obj.correct_index;
      else if (typeof obj.answerIndex === 'number') correctIdx = obj.answerIndex;
      else if (typeof obj.answer === 'string') {
        const letterMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, E: 4 };
        const upper = obj.answer.trim().toUpperCase();
        if (upper in letterMap) {
          correctIdx = letterMap[upper];
        } else {
          correctIdx = strOpts.findIndex((s) => s.toLowerCase() === obj.answer!.toString().trim().toLowerCase());
        }
      } else if (typeof obj.correct === 'string') {
        const letterMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, E: 4 };
        const upper = obj.correct.trim().toUpperCase();
        if (upper in letterMap) {
          correctIdx = letterMap[upper];
        } else {
          correctIdx = strOpts.findIndex((s) => s.toLowerCase() === obj.correct!.toString().trim().toLowerCase());
        }
      }

      formattedOpts = strOpts.map((text, i) => ({
        text,
        is_correct: i === correctIdx,
      }));
    }

    const normalized = normalizeQuestion(
      {
        id: (obj.id as number | string) ?? `json-${Date.now()}-${idx}`,
        msg_id: typeof obj.msg_id === 'number' ? obj.msg_id : undefined,
        question: qText,
        options: formattedOpts,
        category: typeof obj.category === 'string' ? obj.category : undefined,
        grade: typeof obj.grade === 'string' ? obj.grade : undefined,
        posted_at: typeof obj.posted_at === 'string' ? obj.posted_at : undefined,
      },
      `json-${Date.now()}-${idx}`
    );

    if (normalized) {
      questions.push(normalized);
    } else {
      skipped++;
    }
  });

  return { questions, skipped };
}

/**
 * Parses plain text extracted from Word (.docx) documents.
 * Supports:
 *   1. Question text...
 *   A) Option 1
 *   *B) Option 2  (or B) Option 2* or +B) Option 2)
 *   C) Option 3
 *   D) Option 4
 *   Javob: B
 * Also supports `#` / `+` / `====` Quiz formats popular in Uzbekistan.
 */
export function parseQuestionsFromText(rawText: string): { questions: Question[]; skipped: number } {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\u200b/g, '').trim())
    .filter((l) => l.length > 0);

  const questions: Question[] = [];
  let skipped = 0;

  // Format A: Moodle / QuizMaker "++++" or "====" delimited blocks
  if (rawText.includes('====') && (rawText.includes('++++') || /\n\s*#/.test(rawText))) {
    const blocks = rawText.split(/\+{4,}/).map((b) => b.trim()).filter(Boolean);
    blocks.forEach((block, idx) => {
      const parts = block.split(/={4,}/).map((p) => p.trim()).filter(Boolean);
      if (parts.length < 3) {
        skipped++;
        return;
      }
      const qText = parts[0];
      const opts = parts.slice(1).map((opt) => {
        const isCorrect = opt.startsWith('#') || opt.startsWith('*') || opt.startsWith('+');
        return {
          text: opt.replace(/^[#*+]\s*/, '').trim(),
          is_correct: isCorrect,
        };
      });
      const norm = normalizeQuestion({ id: `docx-${Date.now()}-${idx}`, question: qText, options: opts }, `docx-${Date.now()}-${idx}`);
      if (norm) questions.push(norm);
      else skipped++;
    });
    if (questions.length > 0) return { questions, skipped };
  }

  // Format B: Standard numbered questions + A)/B)/C)/D) options
  const qStartRe = /^(?:savol\s*\d*[:.)-]|\d{1,4}\s*[.)])\s+(.+)/i;
  const optRe = /^([*+]?)\s*([A-Ea-e])\s*[).:-]\s+(.+)/;
  const answerRe = /^(?:javob|to['ʻ’]?g['ʻ’]?ri\s+javob|answer|kalit)\s*[:=-]\s*([A-Ea-e])/i;

  let curQ: string[] = [];
  let curOpts: { letter: string; text: string; is_correct: boolean }[] = [];
  let curAnswerLetter: string | null = null;

  const flush = (idx: number) => {
    if (curQ.length === 0) return;
    if (curOpts.length < 2) {
      skipped++;
      curQ = [];
      curOpts = [];
      curAnswerLetter = null;
      return;
    }

    let opts = curOpts.map((o) => ({
      text: o.text.replace(/\s*\*\s*$/, '').trim(),
      is_correct: o.is_correct || (curAnswerLetter ? o.letter.toUpperCase() === curAnswerLetter.toUpperCase() : false),
    }));

    // Handle trailing * marker inside original text
    if (!opts.some((o) => o.is_correct)) {
      opts = curOpts.map((o) => ({
        text: o.text.replace(/\s*\*\s*$/, '').trim(),
        is_correct: /\*\s*$/.test(o.text),
      }));
    }

    const norm = normalizeQuestion(
      {
        id: `docx-${Date.now()}-${idx}`,
        question: curQ.join('\n').trim(),
        options: opts,
      },
      `docx-${Date.now()}-${idx}`
    );
    if (norm) questions.push(norm);
    else skipped++;

    curQ = [];
    curOpts = [];
    curAnswerLetter = null;
  };

  let counter = 0;
  for (const line of lines) {
    const ansMatch = line.match(answerRe);
    if (ansMatch && curOpts.length >= 2) {
      curAnswerLetter = ansMatch[1].toUpperCase();
      continue;
    }

    const optMatch = line.match(optRe);
    if (optMatch && curQ.length > 0) {
      const marker = optMatch[1];
      const letter = optMatch[2].toUpperCase();
      const text = optMatch[3].trim();
      curOpts.push({
        letter,
        text,
        is_correct: marker === '*' || marker === '+',
      });
      continue;
    }

    const qMatch = line.match(qStartRe);
    if (qMatch) {
      if (curQ.length > 0) {
        flush(counter++);
      }
      curQ.push(qMatch[1].trim());
      continue;
    }

    // Continuation line
    if (curOpts.length === 0 && curQ.length > 0) {
      curQ.push(line);
    } else if (curOpts.length > 0) {
      curOpts[curOpts.length - 1].text += ' ' + line;
    } else {
      curQ.push(line);
    }
  }
  flush(counter++);

  return { questions, skipped };
}
