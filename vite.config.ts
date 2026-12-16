import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// On GitHub Actions, GITHUB_REPOSITORY is "owner/repo-name".
// We extract the repo name to set the correct base path for GitHub Pages.
// Locally it stays '/' so the dev server works without changes.
const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1]

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // The quiz session is persisted in localStorage, so a silent update is safe:
      // the new service worker activates and the next load uses the new assets.
      registerType: 'autoUpdate',
      injectRegister: 'script',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Passify',
        short_name: 'Passify',
        description: 'Exam practice quizzes that work offline',
        theme_color: '#0d1117',
        background_color: '#0d1117',
        display: 'standalone',
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        // Precache the app shell, self-hosted fonts, the sample exams and their study materials.
        globPatterns: ['**/*.{js,css,html,svg,json,md,woff2}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Images referenced by questions (often cross-origin): cached once seen online.
            urlPattern: ({ request }) => request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'question-images',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
        ],
      },
    }),
  ],
  base: repoName ? `/${repoName}/` : '/',
})
