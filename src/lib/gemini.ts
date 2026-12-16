import type { NormalizedQuestion } from '../types'
import type { Lang } from './storage'

// ─── Default model ────────────────────────────────────────────────────────────
// Change this constant (or override at runtime via SettingsModal) if the model
// ID is not available on your API key. Common alternatives:
//   gemini-2.5-flash  |  gemma-3-27b-it  |  gemma-3-12b-it
export const DEFAULT_MODEL = 'gemma-4-31b-it'

// ─── Error types ──────────────────────────────────────────────────────────────

export type GeminiErrorCode = 'no_key' | 'auth' | 'rate_limit' | 'model' | 'network' | 'server' | 'empty' | 'unknown'

export class GeminiError extends Error {
  constructor(
    public readonly code: GeminiErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'GeminiError'
  }
}

// ─── API call ─────────────────────────────────────────────────────────────────

interface ExplainParams {
  examName: string
  question: NormalizedQuestion
  lang: Lang
  apiKey: string
  model: string
}

function buildPrompt(examName: string, question: NormalizedQuestion, lang: Lang): string {
  const optionsText = question.optionKeys
    .map(k => `  ${k}) ${question.options[k]}`)
    .join('\n')
  const correctText = question.answers
    .map(k => `${k}) ${question.options[k] ?? k}`)
    .join(', ')

  if (lang === 'it') {
    return `Sei un tutor esperto che prepara gli studenti all'esame "${examName}".
Spiega in italiano, in modo chiaro e conciso (max 200 parole), perché la risposta corretta è quella indicata.
Focalizzati sul "perché", non limitarti a ripetere la domanda.

Domanda:
${question.question}

Opzioni:
${optionsText}

Risposta corretta: ${correctText}

Fornisci una spiegazione che aiuti lo studente a capire il concetto sottostante e a ricordarlo in futuro.`
  }

  return `You are an expert tutor preparing students for the "${examName}" exam.
Explain in English, clearly and concisely (max 200 words), why the correct answer is the one indicated.
Focus on the "why", not just restating the question.

Question:
${question.question}

Options:
${optionsText}

Correct answer: ${correctText}

Provide an explanation that helps the student understand the underlying concept and remember it in the future.`
}

const MAX_ATTEMPTS = 3
const REQUEST_TIMEOUT_MS = 45_000

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function readApiMessage(response: Response): Promise<string> {
  try {
    const body = await response.json()
    return body?.error?.message ?? ''
  } catch {
    return ''
  }
}

async function requestOnce(
  url: string,
  prompt: string,
  model: string,
): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      signal: controller.signal,
    })
  } catch {
    throw new GeminiError('network', 'Network error or timeout')
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    const status = response.status
    const detail = await readApiMessage(response)
    const suffix = detail ? `: ${detail}` : ''
    if (status === 400) throw new GeminiError('model', `Model "${model}" may be unavailable or invalid (400)${suffix}`)
    if (status === 403 || status === 401) throw new GeminiError('auth', `Invalid API key (${status})${suffix}`)
    if (status === 429) throw new GeminiError('rate_limit', `Rate limit exceeded (429)${suffix}`)
    if (status >= 500) throw new GeminiError('server', `Server error (${status})${suffix}`)
    throw new GeminiError('unknown', `Unexpected error (${status})${suffix}`)
  }

  const data = await response.json()

  // Collect only non-thought parts (thinking models mark reasoning with thought: true)
  const candidate = data?.candidates?.[0]
  const parts: Array<{ text?: string; thought?: boolean }> = candidate?.content?.parts ?? []
  const text = parts
    .filter(p => !p.thought && typeof p.text === 'string')
    .map(p => p.text as string)
    .join('')
    // Strip any inline thinking tags the model may have emitted as plain text
    .replace(/<think(?:ing)?>[^]*?<\/think(?:ing)?>/gi, '')
    .trim()

  if (!text) {
    const reason = candidate?.finishReason ?? data?.promptFeedback?.blockReason ?? 'unknown'
    throw new GeminiError('empty', `Empty response from model (${reason})`)
  }
  return text
}

// Transient failures worth retrying: overload, rate limit, network, empty output.
const RETRYABLE: GeminiErrorCode[] = ['server', 'rate_limit', 'network', 'empty']

export async function explainQuestion({
  examName,
  question,
  lang,
  apiKey,
  model,
}: ExplainParams): Promise<string> {
  if (!apiKey) {
    throw new GeminiError('no_key', 'No API key provided')
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`
  const prompt = buildPrompt(examName, question, lang)

  let lastError: unknown
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await requestOnce(url, prompt, model)
    } catch (err) {
      lastError = err
      const retryable = err instanceof GeminiError && RETRYABLE.includes(err.code)
      if (!retryable || attempt === MAX_ATTEMPTS) break
      await sleep(1000 * 2 ** (attempt - 1)) // 1s, 2s
    }
  }
  throw lastError
}
