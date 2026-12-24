import type { Question } from '../types';
import rawQuestions from './defaultQuestions.json';

// Complete curated bank exported from the user's JSON (918 total, 913 active text-ready questions).
export const DEFAULT_QUESTIONS: Question[] = rawQuestions as Question[];
