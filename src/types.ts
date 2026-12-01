// ─── Raw JSON schema (as it comes from the file) ───────────────────────────

export interface RawQuestion {
  id: number
  topic: number
  question: string
  options: Record<string, string>
  answer: string
  timestamp: string
  url: string
  image_urls?: string[]
}

export interface RawExam {
  exam: string
  questions: RawQuestion[]
  examDuration?: number                 // suggested exam-mode timer, in minutes
}

// ─── Normalized types (used throughout the app) ─────────────────────────────

export interface NormalizedQuestion {
  id: number
  position: number                      // 1-based index in the source JSON
  topic: number
  question: string
  options: Record<string, string>       // e.g. { A: "...", B: "...", C: "..." }
  optionKeys: string[]                  // ordered array of option keys
  answers: string[]                     // e.g. ["B"] or ["B","E"]
  isMulti: boolean
  timestamp: string
  url: string
  imageUrls: string[]
}

export interface NormalizedExam {
  name: string
  questions: NormalizedQuestion[]
  topics: number[]                      // sorted unique topic numbers
  examDuration: number | null           // suggested exam-mode timer, in minutes
}

// ─── App screens state machine ───────────────────────────────────────────────

export type Screen = 'upload' | 'setup' | 'quiz' | 'results'

export type QuizMode = 'practice' | 'exam'

export interface QuestionRange {
  from: number                          // 1-based inclusive
  to: number                            // 1-based inclusive
}

// ─── Quiz session ────────────────────────────────────────────────────────────

export interface QuizConfig {
  mode: QuizMode
  questionRange: QuestionRange | null
  questionIds?: number[]                // restrict to these question ids (retry-wrong sessions)
  totalQuestions: number
  selectedTopics: number[]              // empty = all
  shuffleQuestions: boolean
  shuffleOptions: boolean
  timerMinutes: number | null           // exam mode only; null = no timer
}

export interface QuizSession {
  exam: NormalizedExam
  config: QuizConfig
  questions: NormalizedQuestion[]       // the active question list (subset + shuffled)
  currentIndex: number
  answers: Record<number, string[]>     // questionId → selected options
  confirmed: Record<number, boolean>    // practice mode: has been confirmed
  startedAt: number                     // epoch ms
  questionShownAt?: number              // epoch ms when the current question was shown
  durations?: Record<number, number>    // questionId → ms spent before confirming
  expiresAt: number | null              // epoch ms when the exam timer runs out; null = no timer
}

export interface QuizResults {
  session: QuizSession
  score: number                         // 0–1
  correct: number
  wrong: number
  total: number
}
