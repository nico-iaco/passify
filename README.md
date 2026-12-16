# Passify

Un'app web per studiare e simulare esami a partire da file JSON di domande. Carica il tuo file, configura il quiz e inizia a studiare — nessun backend, nessun account.

---

## Funzionalità

- **Caricamento JSON** via drag & drop o file picker, oppure scegli uno degli esami di esempio inclusi
- **Modalità Pratica** — feedback immediato dopo ogni risposta con evidenziazione corretto/sbagliato e link alla discussione originale
- **Modalità Esame** — simulazione reale: nessun feedback durante il quiz, punteggio e revisione degli errori alla fine
- **Domande multi-risposta** — quando la risposta corretta ha più opzioni vengono mostrate come checkbox con hint sul numero da selezionare
- **Configurazione flessibile** — scegli quante domande fare, filtra per topic e attiva il rimescolamento casuale di domande e opzioni
- **Ripasso intelligente** — ripetizione spaziata (sistema Leitner) calcolata dallo storico: ogni domanda viene riproposta a intervalli crescenti (1, 3, 7, 14, 30 giorni) se risposta correttamente, e torna subito in coda se sbagliata. In configurazione compaiono le domande da ripassare oggi, le più deboli per prime
- **Domande segnate** — segna con la stella le domande dubbie (tasto `F`) e rifai solo quelle; i segni sono inclusi nell'export/import dello storico
- **Panoramica domande** — griglia con tutte le domande (risposte, senza risposta, segnate) per saltare a qualsiasi domanda; in modalità Esame la consegna passa dalla panoramica, come negli esami veri
- **Scorciatoie da tastiera** — `A`–`E` o `1`–`5` seleziona, `Invio` conferma/avanti, `←`/`→` naviga, `F` segna, `G` apre la panoramica
- **Revisione errori** — schermata finale con tutte le domande sbagliate, la tua risposta, la risposta corretta e il link alla discussione
- **Spiegazioni AI** — bottone "Spiega con AI" disponibile dopo ogni risposta (modalità Pratica) e nella revisione errori; utilizza la tua chiave API personale di Google AI Studio, salvata solo in localStorage
- **Materiale di studio** — guide e riassunti in Markdown collegati all'esame, da leggere prima di iniziare; funziona con qualsiasi esame che dichiari il campo `studyMaterials`
- **Salvataggio sessione** — il progresso viene salvato in localStorage; se esci e riapri l'app puoi riprendere da dove eri rimasto
- **Tema chiaro / scuro** — rilevato automaticamente dalle preferenze di sistema, modificabile con il toggle in alto a destra
- **Interfaccia IT / EN** — switcher di lingua nella topbar; la scelta viene ricordata

---

## Spiegazioni AI

Passify può generare spiegazioni contestuali per ogni domanda tramite le API di Google AI Studio (Gemini).

**Come configurarlo:**

1. Ottieni una chiave API gratuita su [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
2. Clicca sull'icona ⚙ in alto a destra nell'app
3. Incolla la chiave nel campo apposito e clicca **Salva**

La chiave viene salvata esclusivamente nel `localStorage` del browser — non viene mai trasmessa a server diversi da `generativelanguage.googleapis.com`.

**Modello di default:** `gemma-4-31b-it` (modificabile dalla modale Impostazioni). Alternative comuni: `gemini-2.5-flash`, `gemma-3-27b-it`.

---

## Esami inclusi

| Esame | Domande | Materiale di studio |
| --- | --- | --- |
| Professional Cloud Developer | 288 | — |
| Professional Cloud DevOps Engineer | 203 | — |
| Associate Cloud Engineer | 354 | Guida ai temi, cheat sheet |
| Generative AI Leader | 99 | Guida ai temi, cheat sheet |

---

## Formato JSON supportato

L'app accetta qualsiasi file JSON che rispetti questa struttura:

```json
{
  "exam": "Nome dell'esame",
  "questions": [
    {
      "id": 1,
      "topic": 1,
      "question": "Testo della domanda",
      "options": {
        "A": "Prima opzione",
        "B": "Seconda opzione",
        "C": "Terza opzione",
        "D": "Quarta opzione"
      },
      "answer": "B",
      "timestamp": "2024-01-01",
      "url": "https://link-alla-discussione.com"
    }
  ]
}
```

| Campo | Tipo | Note |
| --- | --- | --- |
| `exam` | `string` | Nome visualizzato nell'app |
| `studyMaterials` | `array` | Materiale di studio (opzionale, vedi sotto) |
| `questions` | `array` | Array non vuoto di domande |
| `id` | `number` | Identificativo univoco |
| `topic` | `number` | Usato per il filtro per topic |
| `question` | `string` | Testo della domanda |
| `options` | `object` | Da 3 a 5 opzioni con chiavi `A`–`E` |
| `answer` | `string` | Una o più lettere (es. `"B"` o `"BE"` per multi-risposta) |
| `timestamp` | `string` | Qualsiasi formato testuale |
| `url` | `string` | Link alla discussione (opzionale ma consigliato) |
| `image_urls` | `string[]` | Lista di URL immagini da mostrare nella domanda (opzionale) |

### Materiale di studio

Ogni esame può includere uno o più documenti Markdown, che compaiono nella schermata di configurazione:

```json
{
  "exam": "Nome dell'esame",
  "studyMaterials": [
    { "title": "Riassunto", "lang": "it", "content": "# Capitolo 1\n\nTesto in Markdown…" },
    { "title": "Guida", "url": "https://esempio.com/guida.md" }
  ],
  "questions": []
}
```

| Campo | Tipo | Note |
| --- | --- | --- |
| `title` | `string` | Nome mostrato sul pulsante |
| `lang` | `string` | Codice lingua (opzionale); indicato sul pulsante se diverso dalla lingua dell'app |
| `content` | `string` | Testo Markdown incluso nel file: funziona anche offline |
| `url` | `string` | File Markdown da scaricare, usato se manca `content` |

Con un file caricato a mano l'`url` deve essere assoluto e il server deve consentire richieste da altri siti (CORS). Per gli esami inclusi in `public/samples/` può essere relativo al file JSON, per esempio `../study/nome-esame/guida.md`. Le voci non valide vengono ignorate. L'HTML generato viene sempre sanificato.

---

## Stack tecnico

- **React 19** + **TypeScript**n
- **Vite** come bundler e dev server
- **CSS Modules** con custom properties — nessuna libreria UI esterna
- **marked** per il rendering in Markdown di spiegazioni AI e materiale di studio, **DOMPurify** per sanificare quest'ultimo
- Stato gestito con `useReducer` locale — nessun Redux o Zustand
- i18n implementato con dizionari statici e un Context — nessuna dipendenza esterna
- Persistenza tramite `localStorage` — nessun backend
- Chiamate AI dirette all'endpoint REST di Google (`generativelanguage.googleapis.com`) — nessun proxy

---

## Avvio in locale

```bash
npm install
npm run dev
```

L'app sarà disponibile su [http://localhost:5173](http://localhost:5173).

```bash
npm run build    # build di produzione in dist/
npm run preview  # anteprima della build di produzione
```

### Test end-to-end

Un test con Playwright avvia il server di sviluppo e prova nel browser i flussi principali: scorciatoie da tastiera, domande segnate, panoramica, consegna in modalità Esame e ripasso intelligente.

```bash
npx playwright install chromium  # solo la prima volta
npm run test:e2e
```

In caso di errore viene salvato uno screenshot in `test-results/`.
