/// <reference types="vitest/config" />
/**
 * Build configuration for the ShikkhokPlus web client.
 *
 * Three decisions live here rather than in code, and each is deliberate:
 *
 * 1. **The service worker caches the app shell and nothing else.** Every
 *    `/v1/` response carries a child's name, marks or fees. Persisting
 *    those in the browser's Cache Storage would put children's data at
 *    rest, unencrypted, on a machine that may be shared — which the
 *    Android client avoids by encrypting its offline copies. So API
 *    traffic is never cached, never pre-cached, and never answered from
 *    the navigation fallback. Offline, the shell opens and says so.
 * 2. **The API origin is fixed at build time** (`VITE_API_BASE_URL`), and
 *    the Content-Security-Policy's `connect-src` is generated from it, so
 *    the page cannot be talked into sending a token anywhere else. The
 *    public site's origin (`VITE_SITE_URL`) is fixed the same way and is
 *    added to `style-src` and nothing else: the owner's hub preview is the
 *    server's HTML in a sandboxed `srcdoc` frame, which inherits this
 *    policy, and it links its stylesheet on the site because this host
 *    serves no `/hub-assets/` [R11]. The hub photo bucket's regional
 *    endpoint (`VITE_MEDIA_ORIGIN`) is fixed the same way and added to
 *    `connect-src` (the upload's presigned POST goes straight to it) and
 *    `img-src` (presigned previews of photos awaiting review, which the
 *    preview frame shows too); the site joins `img-src` because an
 *    approved photo's thumbnail is served from the site's `/m/` [R1].
 * 3. **Local development is same-origin** through Vite's proxy, so no
 *    CORS configuration is needed on a developer's machine.
 * 4. **The path it is served under is fixed at build time** (`WEB_BASE`,
 *    default `/`). The deploy builds with `/ui/`, the path CloudFront
 *    routes to the web bucket on the API's own distribution
 *    (infra/modules/cdn/web.tf). Assets, the manifest's scope and the
 *    service worker's scope all follow it, so the worker can never
 *    claim the API's paths.
 */
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

const VERSION = (
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
    version: string
  }
).version

/** The path the app is served under: `/` locally, `/ui/` when deployed. */
const BASE = process.env.WEB_BASE ?? '/'
if (!/^\/([a-z0-9-]+\/)*$/.test(BASE)) {
  throw new Error(`WEB_BASE must start and end with '/', got '${BASE}'`)
}

/** Where `npm run dev` forwards API calls. */
const DEV_API_TARGET = process.env.SHIKKHOKPLUS_API ?? 'http://127.0.0.1:8000'

/**
 * Paths the backend owns. The service worker must never answer these
 * with the cached `index.html`, and the dev server forwards them.
 */
const BACKEND_PATHS = ['/v1', '/health', '/account-deletion', '/report', '/staging']

/**
 * The hub photo bucket's regional S3 endpoint, exactly: a bare https origin
 * `<bucket>.s3.<region>.amazonaws.com`. The legacy global endpoint names
 * no region and is not what the API signs for, so it is refused too.
 * vite.admin.config.ts holds the same pattern.
 */
const MEDIA_ORIGIN = /^https:\/\/[a-z0-9][a-z0-9.-]*\.s3\.[a-z]{2}(-[a-z]+)+-[0-9]\.amazonaws\.com$/

/**
 * Write the Content-Security-Policy into `index.html`.
 *
 * @param apiBase The API origin the build talks to; empty for same-origin
 * @param siteBase The public site's origin; empty when the build names none
 * @param mediaOrigin The photo bucket's endpoint; empty when the build names none
 * @param dev Whether this is the dev server, which needs its HMR socket
 */
function contentSecurityPolicy(
  apiBase: string,
  siteBase: string,
  mediaOrigin: string,
  dev: boolean,
): Plugin {
  const connect = ["'self'"]
  if (apiBase) connect.push(new URL(apiBase).origin)
  if (mediaOrigin) connect.push(mediaOrigin)
  if (dev) connect.push('ws:')
  const style = ["'self'", "'unsafe-inline'"]
  if (siteBase) style.push(new URL(siteBase).origin)
  const img = ["'self'", 'data:']
  if (mediaOrigin) img.push(mediaOrigin)
  if (siteBase) img.push(new URL(siteBase).origin)
  const policy = [
    "default-src 'self'",
    `connect-src ${connect.join(' ')}`,
    // The React dev runtime injects an inline preamble; the production
    // build has no inline script at all.
    dev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
    `style-src ${style.join(' ')}`,
    `img-src ${img.join(' ')}`,
    "font-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
  return {
    name: 'shikkhok-csp',
    transformIndexHtml(html) {
      return html.replace('__CSP__', policy)
    },
  }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiBase = env.VITE_API_BASE_URL ?? ''
  if (apiBase && command === 'build' && !apiBase.startsWith('https://')) {
    // The same rule ApiClient.kt enforces on Android: tokens travel over
    // TLS or not at all.
    throw new Error(`VITE_API_BASE_URL must be https, got '${apiBase}'`)
  }
  const siteBase = env.VITE_SITE_URL ?? ''
  if (siteBase && command === 'build' && !/^https:\/\/[a-z0-9.-]+\/?$/.test(siteBase)) {
    // A bare https origin: it is written into the policy and into links.
    throw new Error(`VITE_SITE_URL must be a bare https origin, got '${siteBase}'`)
  }
  const mediaOrigin = env.VITE_MEDIA_ORIGIN ?? ''
  if (mediaOrigin && !MEDIA_ORIGIN.test(mediaOrigin)) {
    // Written into connect-src and img-src: a wrong value either blocks
    // every upload or admits a host nobody chose. Checked in dev too.
    throw new Error(
      `VITE_MEDIA_ORIGIN must be the bucket's regional S3 endpoint, got '${mediaOrigin}'`,
    )
  }

  return {
    base: BASE,
    define: { __APP_VERSION__: JSON.stringify(VERSION) },
    plugins: [
      react(),
      contentSecurityPolicy(apiBase, siteBase, mediaOrigin, command === 'serve'),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: [
          'fonts/*.ttf',
          'fonts/*.woff2',
          'icons/*.svg',
          'icons/apple-touch-icon.png',
        ],
        manifest: {
          id: BASE,
          name: 'ShikkhokPlus',
          short_name: 'ShikkhokPlus',
          description:
            'Classes, marks and fees for private tuition — for teachers, students and guardians.',
          lang: 'bn',
          dir: 'ltr',
          start_url: BASE,
          scope: BASE,
          display: 'standalone',
          display_override: ['window-controls-overlay', 'standalone'],
          orientation: 'any',
          theme_color: '#1D4F91',
          background_color: '#F4F6F9',
          categories: ['education', 'productivity'],
          icons: [
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            {
              src: 'icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            { name: 'Today', short_name: 'Today', url: `${BASE}today` },
            { name: 'Dues', short_name: 'Dues', url: `${BASE}dues` },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ttf,woff2}'],
          navigateFallback: `${BASE}index.html`,
          navigateFallbackDenylist: BACKEND_PATHS.map((p) => new RegExp(`^${p}(/|$)`)),
          // No runtimeCaching entry: API responses are never stored. See
          // the module comment, point 1.
          runtimeCaching: [],
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        },
        devOptions: { enabled: false },
      }),
    ],
    server: {
      port: 5173,
      proxy: Object.fromEntries(
        BACKEND_PATHS.map((p) => [p, { target: DEV_API_TARGET, changeOrigin: true }]),
      ),
    },
    build: {
      target: 'es2022',
      // Maps are built for local debugging and error triage but carry no
      // sourceMappingURL comment, and deploy.yml never uploads them, so the
      // published bundle does not point browsers at the source. [L-07]
      sourcemap: 'hidden',
      rollupOptions: {
        output: {
          // React and the router change far less often than the app, so
          // they get their own long-lived chunk: a deploy that changes a
          // screen leaves this one in every browser's cache.
          manualChunks(id) {
            if (/node_modules\/(react|react-dom|react-router|scheduler)\//.test(id)) return 'vendor'
            return undefined
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      restoreMocks: true,
    },
  }
})
