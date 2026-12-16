// End-to-end smoke test: starts the Vite dev server, drives the app in headless
// Chromium and checks the main quiz flows (keyboard shortcuts, flags, question
// overview, exam submission, smart review).
//
// Run:  npm run test:e2e
// First time only:  npx playwright install chromium

import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const artifactsDir = fileURLToPath(new URL('../test-results', import.meta.url))

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ` (${extra})` : ''}`)
}

const server = await createServer({ root, logLevel: 'error', server: { port: 0, strictPort: false } })
await server.listen()
const URL_BASE = server.resolvedUrls.local[0]

const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })

let crashed = false
try {
  await page.goto(URL_BASE)
  await page.evaluate(() => {
    localStorage.clear()
    localStorage.setItem('qf_lang', 'it')
    localStorage.setItem('qf_theme', 'light')
  })
  await page.reload()

  const qNum = async () => (await page.locator('text=/^Domanda \\d+ di \\d+$/').first().textContent()).trim()
  const startFromSample = async () => {
    await page.locator('button[class*="sampleCard"]').first().click()
    await page.getByRole('button', { name: /^Inizia/ }).waitFor()
  }

  // ─── 1. Practice mode: keyboard A → Enter → Enter ──────────────────────────
  await startFromSample()
  await page.getByRole('button', { name: /^Inizia/ }).click()
  check('practice: starts on question 1', (await qNum()).startsWith('Domanda 1 di'), await qNum())

  await page.keyboard.press('a')
  check('A selects an option', await page.locator('input[type=radio]:checked, input[type=checkbox]:checked').count() === 1)
  await page.keyboard.press('Enter')
  const fb = page.locator('text=/^(Corretto!|Sbagliato)$/')
  check('Enter confirms (feedback shown)', await fb.count() > 0)
  await page.keyboard.press('Enter')
  check('Enter goes to next question', (await qNum()).startsWith('Domanda 2 di'), await qNum())

  // ─── 2. Mouse click, then keyboard ──────────────────────────────────────────
  await page.keyboard.press('1')
  await page.getByRole('button', { name: 'Conferma' }).click()
  await page.getByRole('button', { name: /^Avanti/ }).click()
  check('mouse Avanti → question 3', (await qNum()).startsWith('Domanda 3 di'), await qNum())
  await page.keyboard.press('2')
  await page.keyboard.press('Enter')
  check('after mouse click, Enter still confirms', await fb.count() > 0)
  await page.keyboard.press('Enter')
  check('…and Enter advances to question 4', (await qNum()).startsWith('Domanda 4 di'), await qNum())
  await page.keyboard.press('ArrowRight')
  check('ArrowRight blocked before confirming (practice)', (await qNum()).startsWith('Domanda 4 di'))
  await page.keyboard.press('ArrowLeft')
  check('ArrowLeft → question 3', (await qNum()).startsWith('Domanda 3 di'), await qNum())

  // ─── 3. Flag + overview ─────────────────────────────────────────────────────
  await page.keyboard.press('f')
  check('F flags the question', await page.getByRole('button', { name: /Segnata/ }).count() === 1)
  await page.keyboard.press('g')
  const dialog = page.getByRole('dialog', { name: 'Panoramica domande' })
  check('G opens the overview', await dialog.isVisible())
  check('overview has 20 cells', await dialog.locator('button[class*="cell"]').count() === 20)
  check('overview shows flag mark', await dialog.locator('text=★').count() >= 1)
  await page.keyboard.press('Escape')
  check('Escape closes the overview', await dialog.count() === 0)
  await page.keyboard.press('g')
  await dialog.getByRole('button', { name: 'Domanda 10', exact: true }).click()
  check('click cell 10 → question 10', (await qNum()).startsWith('Domanda 10 di'), await qNum())

  // finish practice from the overview so a session is recorded in history
  await page.keyboard.press('g')
  await dialog.getByRole('button', { name: 'Termina' }).click()
  await page.locator('text=/^(Superato!|Non superato)$/').first().waitFor()
  check('practice finished from overview → results', true)

  // ─── 4. Reload: flags persist, new sources visible in setup ─────────────────
  await page.reload()
  await startFromSample()
  check('setup shows "Segnate (1)"', await page.getByRole('button', { name: /Segnate \(1\)/ }).count() === 1)
  check('setup shows "Ripasso intelligente"', await page.getByRole('button', { name: /Ripasso intelligente \(\d+\)/ }).count() === 1)
  check('setup shows mastery summary', await page.locator('text=/da ripassare/').count() > 0)

  // flagged-only session
  await page.getByRole('button', { name: /Segnate \(1\)/ }).click()
  await page.getByRole('button', { name: /^Inizia/ }).click()
  check('flagged session has 1 question', (await qNum()) === 'Domanda 1 di 1', await qNum())
  check('flagged question shown as flagged', await page.getByRole('button', { name: /Segnata/ }).count() === 1)
  await page.getByRole('button', { name: /Esci/ }).click()
  await page.locator('[class*="dialog"]').getByRole('button', { name: 'Esci' }).click()

  // ─── 5. Exam mode: last question → overview → Consegna ──────────────────────
  await startFromSample()
  await page.getByRole('button', { name: /^Esame/ }).click()
  await page.locator('#q-count').focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight') // 3 questions
  await page.getByRole('button', { name: /^Inizia/ }).click()
  check('exam starts with 3 questions', (await qNum()) === 'Domanda 1 di 3', await qNum())
  await page.keyboard.press('a')
  await page.keyboard.press('Enter')
  check('exam: Enter → next', (await qNum()) === 'Domanda 2 di 3', await qNum())
  await page.keyboard.press('ArrowRight')
  check('exam: ArrowRight skips unanswered', (await qNum()) === 'Domanda 3 di 3', await qNum())
  await page.keyboard.press('b')
  await page.getByRole('button', { name: /^Termina/ }).click()
  check('exam: Termina on last opens overview', await dialog.isVisible())
  check('overview warns about unanswered', await dialog.locator('text=/senza risposta: verranno/').count() === 1)
  await dialog.getByRole('button', { name: 'Consegna' }).click()
  await page.locator('text=/^(Superato!|Non superato)$/').first().waitFor()
  check('Consegna → results', true)

  // ─── 6. Study materials ─────────────────────────────────────────────────────
  const studyLabel = page.getByText('Materiale di studio', { exact: true })
  const uploadExam = async (name, studyMaterials) => {
    await page.goto(URL_BASE)
    const exam = {
      exam: name,
      studyMaterials,
      questions: [{ id: 1, topic: 1, question: 'Q?', options: { A: 'a', B: 'b', C: 'c' }, answer: 'A', timestamp: '', url: '' }],
    }
    await page.locator('input[type=file]').setInputFiles({
      name: 'exam.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exam)),
    })
    await page.getByRole('button', { name: /^Inizia/ }).waitFor()
  }

  // every material declared by a bundled exam must load
  await page.goto(URL_BASE)
  const sampleCount = await page.locator('button[class*="sampleCard"]').count()
  for (let i = 0; i < sampleCount; i++) {
    await page.goto(URL_BASE)
    const sample = page.waitForResponse(r => r.url().includes('/samples/'))
    await page.locator('button[class*="sampleCard"]').nth(i).click()
    const { exam, studyMaterials = [] } = await (await sample).json()
    await page.getByRole('button', { name: /^Inizia/ }).waitFor()
    check(`${exam}: study section only if declared`, await studyLabel.count() === (studyMaterials.length > 0 ? 1 : 0))
    for (const { title } of studyMaterials) {
      await page.getByRole('button', { name: title }).click()
      const doc = page.getByRole('dialog', { name: title })
      await doc.locator('h1, [role=alert]').first().waitFor()
      check(`${exam}: "${title}" loads`, await doc.locator('[role=alert]').count() === 0)
      await page.keyboard.press('Escape')
      check(`${exam}: Escape closes "${title}"`, await doc.count() === 0)
    }
  }

  // uploaded exam: inline content, hostile Markdown, invalid entries, missing file
  await uploadExam('Storia romana', [
    { title: 'Appunti', lang: 'en', content: '# Roma\n\n<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>\n\n[bad](javascript:window.__xss=1) [ok](https://example.com)' },
    { title: 'Relativo', url: 'guida.md' },
    { content: 'senza titolo' },
    null,
    { title: 'Mancante', url: `${URL_BASE}study/missing.md` },
  ])
  check('uploaded: invalid entries are skipped', await page.locator('section[class*="study"] button').count() === 2)
  check('uploaded: other language is shown', await page.getByRole('button', { name: 'Appunti (EN)' }).count() === 1)
  await page.getByRole('button', { name: /^Appunti/ }).click()
  const notes = page.getByRole('dialog', { name: 'Appunti' })
  await notes.locator('h1').waitFor()
  await page.waitForTimeout(200)
  check('uploaded: hostile Markdown does not run', await page.evaluate(() => window.__xss === undefined))
  check('uploaded: unsafe markup is removed', await notes.locator('script, [onerror], a[href^="javascript"]').count() === 0)
  check('uploaded: links open in a new tab', await notes.locator('a[href="https://example.com"][target=_blank][rel~=noopener]').count() === 1)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Mancante' }).click()
  await page.getByRole('dialog', { name: 'Mancante' }).getByRole('alert').waitFor()
  check('uploaded: missing file shows an error', true)
  await page.keyboard.press('Escape')

  await uploadExam('Senza materiale', 'not an array')
  check('malformed studyMaterials does not block the exam', await studyLabel.count() === 0)

  // ─── 7. AI explanation: the prompt is about the current exam ────────────────
  const prompts = []
  await page.route('https://generativelanguage.googleapis.com/**', route => {
    prompts.push(route.request().postDataJSON().contents[0].parts[0].text)
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: 'Spiegazione di prova' }] } }] } })
  })
  await page.evaluate(() => localStorage.setItem('qf_api_key', 'test'))
  const checkPrompt = async where => {
    const before = prompts.length
    await page.getByRole('button', { name: 'Spiega con AI' }).first().click()
    await page.getByText('Spiegazione di prova').first().waitFor()
    const prompt = prompts[before] ?? ''
    check(`AI prompt names the exam (${where})`, prompt.includes('"Storia romana"') && !/google|cloud/i.test(prompt))
  }
  await uploadExam('Storia romana', [])
  await page.getByRole('button', { name: /^Inizia/ }).click()
  await page.getByText('b', { exact: true }).click() // wrong answer, so it is listed in results and history
  await page.keyboard.press('Enter')
  await checkPrompt('quiz')
  await page.getByRole('button', { name: /^Termina/ }).click()
  const overviewEnd = dialog.getByRole('button', { name: 'Termina' })
  if (await overviewEnd.count() > 0) await overviewEnd.click()
  await page.locator('text=/^(Superato!|Non superato)$/').first().waitFor()
  await checkPrompt('results')
  await page.getByRole('button', { name: 'Storico', exact: true }).click()
  await page.getByText('Domande che sbagli più spesso').waitFor()
  await checkPrompt('history')

  check('no console/page errors', errors.length === 0, errors.join(' | '))
} catch (err) {
  crashed = true
  console.error('\nTest aborted:', err.message)
} finally {
  const failed = crashed || results.some(r => !r.ok)
  if (failed) {
    mkdirSync(artifactsDir, { recursive: true })
    await page.screenshot({ path: `${artifactsDir}/e2e-failure.png`, fullPage: true }).catch(() => {})
    console.log(`Screenshot saved to test-results/e2e-failure.png`)
  }
  await browser.close()
  await server.close()
  const passed = results.filter(r => r.ok).length
  console.log(`\n${passed}/${results.length} checks passed${crashed ? ' (aborted)' : ''}`)
  process.exit(failed ? 1 : 0)
}
