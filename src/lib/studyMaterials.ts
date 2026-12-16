import type { StudyMaterial } from '../types'

const isFilledString = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

/** Resolves a material URL against the exam file's URL; null if it can't be fetched. */
function resolveUrl(url: string, examUrl: string | null): string | null {
  try {
    const resolved = examUrl ? new URL(url, new URL(examUrl, document.baseURI)) : new URL(url)
    return resolved.protocol === 'https:' || resolved.protocol === 'http:' ? resolved.href : null
  } catch {
    return null // relative URL in an uploaded file: there is nothing to resolve it against
  }
}

/** Reads the optional `studyMaterials` field. Invalid entries are skipped, so they never block a quiz. */
export function parseStudyMaterials(raw: unknown, examUrl: string | null): StudyMaterial[] {
  if (!Array.isArray(raw)) return []

  const materials: StudyMaterial[] = []
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue
    const { title, lang, content, url } = entry as Record<string, unknown>
    if (!isFilledString(title)) continue

    const base = { title: title.trim(), lang: isFilledString(lang) ? lang.trim() : null }
    if (isFilledString(content)) {
      materials.push({ ...base, content, url: null })
    } else if (isFilledString(url)) {
      const resolved = resolveUrl(url.trim(), examUrl)
      if (resolved) materials.push({ ...base, content: null, url: resolved })
    }
  }
  return materials
}

/** Returns the Markdown source of a material, downloading it when it is not inline. */
export async function loadStudyMaterial(material: StudyMaterial, signal: AbortSignal): Promise<string> {
  if (material.content !== null) return material.content
  if (material.url === null) throw new Error('Study material has no content')

  const res = await fetch(material.url, { signal })
  if (!res.ok) throw new Error(`Failed to load study material (${res.status})`)
  // Single-page hosts answer a missing file with index.html and status 200.
  if (res.headers.get('content-type')?.includes('text/html')) {
    throw new Error('Study material is not a Markdown file')
  }
  return res.text()
}
