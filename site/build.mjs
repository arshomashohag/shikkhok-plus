// Builds the public site (site/src) into site/dist.
//
// Zero dependencies, on purpose: the site is five pages of HTML and one
// stylesheet, and a static-site generator would be the largest thing in
// it. Everything a generator would have bought is here in a page of code:
//
//   * **Content-hashed assets.** Every file under src/assets is emitted as
//     assets/<name>.<hash>.<ext>, and every reference to it -- in the pages
//     and inside the stylesheet -- is rewritten. That is what lets the
//     deploy mark assets `immutable` for a year: a changed file is a new
//     URL, so no cache anywhere can serve a stale one.
//   * **One layout, two languages.** Pages are plain HTML fragments with a
//     small JSON front matter; the layout, header and footer are partials.
//     English lives at /, Bangla at /bn/, and a page without its
//     counterpart fails the build rather than shipping a broken language
//     switch.
//   * **Environment URLs at build time.** SITE_URL (canonical and hreflang
//     links, the sitemap), WEB_APP_URL and API_URL differ per environment,
//     so they are substituted here rather than hard-coded.
//
//   * **The public hub's stylesheet, which is also the site's base.** The
//     hub's pages are rendered by the API (app/hub/public), but served on
//     this site's host, so their one stylesheet must be here:
//     app/hub/public/static/hub.css is copied to
//     hub-assets/hub.<first 12 hex of its SHA-256>.css, the name the API
//     computes from the same file and links (render.STYLESHEET_PATH). The
//     site's pages link the same file before their own site.css, so the hub
//     and the site share one set of tokens, one header and one set of
//     components (redesign v2). Its self-hosted fonts are copied beside it,
//     to hub-assets/fonts/<name>.<8 hex of SHA-256>.<ext>, the names
//     hub.css spells; a url() in it that names no such file is a build
//     error.
//
// An unknown {{variable}} or a reference to an asset that does not exist is
// a build error, never a silently broken page.

import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const SRC = join(HERE, 'src')
export const DIST = join(HERE, 'dist')

export const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.shikkhokplus.app'
// The one public contact address, already published in docs/legal/PRIVACY.md.
export const CONTACT_EMAIL = 'shohagsiraj.ru@gmail.com'

// Eight hex characters of SHA-256: a name, not a security property.
export const HASH_LENGTH = 8

// The public hub's stylesheet: one source, in the API package, named by
// twelve hex characters exactly as app/hub/public/render.py names it.
export const HUB_CSS = join(HERE, '..', 'app', 'hub', 'public', 'static', 'hub.css')
export const HUB_HASH_LENGTH = 12

/** The URL path the API links the hub stylesheet at, from its content. */
export function hubStylesheetPath(content) {
  const hash = createHash('sha256').update(content).digest('hex').slice(0, HUB_HASH_LENGTH)
  return `/hub-assets/hub.${hash}.css`
}

// The fonts hub.css names, beside it: Inter and the Noto Bengali the app
// ships, with their licences.
export const HUB_FONTS = join(HERE, '..', 'app', 'hub', 'public', 'static', 'fonts')
export const HUB_FONT_EXTENSIONS = ['.woff2', '.ttf']

// The public hub's one script [0051], named the same way: render.SCRIPT_PATH.
export const HUB_JS = join(HERE, '..', 'app', 'hub', 'public', 'static', 'hub.js')

/** The URL path the API links the hub script at, from its content. */
export function hubScriptPath(content) {
  const hash = createHash('sha256').update(content).digest('hex').slice(0, HUB_HASH_LENGTH)
  return `/hub-assets/hub.${hash}.js`
}

// The search page's map libraries [0051]. They are the web app's own npm
// dependencies -- pinned exactly in web/package.json, installed from its
// lockfile, and audited with it -- so nothing here fetches anything: the
// build copies the files the web install already holds, under a versioned
// directory the API names (render.MAPLIBRE_DIR and PMTILES_SCRIPT).
export const WEB = join(HERE, '..', 'web')
export const HUB_VENDOR = {
  'maplibre-gl': ['dist/maplibre-gl.mjs', 'dist/maplibre-gl-worker.mjs', 'dist/maplibre-gl.css', 'LICENSE.txt'],
  pmtiles: ['dist/pmtiles.js'],
}

/** The exact version web/package.json pins a dependency at. */
export async function webPinned(name) {
  const manifest = JSON.parse(await readFile(join(WEB, 'package.json'), 'utf8'))
  const version = manifest.dependencies?.[name]
  if (!version || !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) {
    throw new Error(`web/package.json must pin ${name} to an exact version (got ${version})`)
  }
  return version
}

// Every extension the build may emit under assets/. The deploy workflow
// sets each one's Content-Type explicitly and refuses a file it has no
// type for, so adding one here means adding it there too.
export const ASSET_EXTENSIONS = ['.css', '.svg', '.png', '.webp', '.ttf']

// Local-preview defaults: `make up` serves the API on :8000 and
// `make web-dev` the web app on :5173. The deploy always sets all three.
export const DEFAULTS = {
  SITE_URL: 'http://localhost:8080',
  WEB_APP_URL: 'http://localhost:5173/',
  API_URL: 'http://localhost:8000',
}

const LANGS = {
  en: {
    site_name: 'ShikkhokPlus',
    og_locale: 'en_US',
    skip_label: 'Skip to content',
    og_image_alt: 'ShikkhokPlus: attendance, marks and fees for tutors and coaching centres.',
  },
  bn: {
    site_name: 'শিক্ষকপ্লাস',
    og_locale: 'bn_BD',
    skip_label: 'মূল লেখায় যান',
    og_image_alt: 'শিক্ষকপ্লাস: শিক্ষক ও কোচিং সেন্টারের জন্য হাজিরা, নম্বর ও ফি।',
  },
}

/**
 * Reads and validates the three environment URLs.
 *
 * SITE_URL must be an origin (the site is served at the root of its
 * host), and loses any trailing slash so `${SITE_URL}/faq/` is exact.
 */
export function resolveConfig(env = process.env) {
  const pick = (name) => (env[name] && env[name].trim()) || DEFAULTS[name]
  const url = (name) => {
    const value = pick(name)
    let parsed
    try {
      parsed = new URL(value)
    } catch {
      throw new Error(`${name} is not a URL: ${JSON.stringify(value)}`)
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(`${name} must be http(s): ${value}`)
    }
    return { value, parsed }
  }

  const site = url('SITE_URL')
  if (site.parsed.pathname !== '/' || site.parsed.search || site.parsed.hash) {
    throw new Error(`SITE_URL must be an origin with no path: ${site.value}`)
  }
  const api = url('API_URL')
  return {
    siteUrl: site.parsed.origin,
    webAppUrl: url('WEB_APP_URL').value,
    apiUrl: api.value.replace(/\/+$/, ''),
  }
}

const escapeHtml = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

/**
 * `{{name}}` is HTML-escaped, `{{{name}}}` is inserted as is. One pass, so
 * inserted text is never itself scanned for placeholders.
 */
export function render(template, vars, where) {
  return template.replace(/\{\{\{\s*([\w]+)\s*\}\}\}|\{\{\s*([\w]+)\s*\}\}/g, (_, raw, esc) => {
    const key = raw ?? esc
    if (!(key in vars)) throw new Error(`${where}: unknown variable {{${key}}}`)
    return raw ? String(vars[key]) : escapeHtml(String(vars[key]))
  })
}

async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else out.push(full)
  }
  return out.sort()
}

const toPosix = (p) => p.split(sep).join('/')
const hashOf = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, HASH_LENGTH)

// A reference to a source asset, wherever it appears: an attribute, a
// CSS url(), or the tail of an absolute og:image URL.
const ASSET_REF = /\/assets\/[A-Za-z0-9_\-./]+/g

function rewriteAssets(text, assetMap, where) {
  return text.replace(ASSET_REF, (ref) => {
    const out = assetMap.get(ref)
    if (!out) throw new Error(`${where}: ${ref} is not a file under src/assets`)
    return out
  })
}

/** `<!--meta {json} -->` at the top of a page, then the body. */
function parsePage(source, where) {
  const match = source.match(/^<!--meta\s*([\s\S]*?)-->\s*/)
  if (!match) throw new Error(`${where}: missing <!--meta {...} --> front matter`)
  let meta
  try {
    meta = JSON.parse(match[1])
  } catch (e) {
    throw new Error(`${where}: front matter is not JSON (${e.message})`)
  }
  for (const key of ['title', 'description']) {
    if (typeof meta[key] !== 'string' || !meta[key].trim()) {
      throw new Error(`${where}: front matter needs a non-empty "${key}"`)
    }
  }
  return { meta, body: source.slice(match[0].length) }
}

/** pages/faq/index.html -> /faq/, pages/404.html -> /404.html */
function urlPathOf(rel) {
  const p = '/' + rel
  return p.endsWith('/index.html') ? p.slice(0, -'index.html'.length) : p
}

const langOf = (path) => (path === '/bn/' || path.startsWith('/bn/') ? 'bn' : 'en')
const alternateOf = (path) => (langOf(path) === 'bn' ? path.slice(3) : '/bn' + path)

/**
 * Builds the site. Returns what it wrote, for the tests and the log.
 */
export async function build({ outDir = DIST, env = process.env } = {}) {
  const config = resolveConfig(env)
  await rm(outDir, { recursive: true, force: true })
  await mkdir(join(outDir, 'assets'), { recursive: true })

  // 1. Assets. Everything but CSS first, so the stylesheet can be
  //    rewritten to the hashed names before it is hashed itself.
  const assetMap = new Map()
  const emitted = new Set()
  const assetFiles = await walk(join(SRC, 'assets'))
  const emit = async (file, content) => {
    const ext = extname(file)
    if (!ASSET_EXTENSIONS.includes(ext)) {
      throw new Error(`${file}: ${ext} is not in ASSET_EXTENSIONS (and the deploy has no Content-Type for it)`)
    }
    const stem = file.split(sep).pop().slice(0, -ext.length)
    const name = `${stem}.${hashOf(content)}${ext}`
    if (emitted.has(name)) throw new Error(`two assets would both be emitted as ${name}`)
    emitted.add(name)
    await writeFile(join(outDir, 'assets', name), content)
    assetMap.set('/assets/' + toPosix(relative(join(SRC, 'assets'), file)), `/assets/${name}`)
  }
  for (const file of assetFiles.filter((f) => extname(f) !== '.css')) {
    await emit(file, await readFile(file))
  }
  for (const file of assetFiles.filter((f) => extname(f) === '.css')) {
    const css = rewriteAssets(await readFile(file, 'utf8'), assetMap, file)
    await emit(file, Buffer.from(css))
  }

  // 2. Pages, which link the hub's stylesheet as their base.
  const hubCss = await readFile(HUB_CSS)
  const hubStylesheet = hubStylesheetPath(hubCss)
  const partial = (name) => readFile(join(SRC, 'partials', `${name}.html`), 'utf8')
  const layout = await partial('layout')
  const pageFiles = (await walk(join(SRC, 'pages'))).filter((f) => f.endsWith('.html'))
  const pages = []
  for (const file of pageFiles) {
    const rel = toPosix(relative(join(SRC, 'pages'), file))
    const { meta, body } = parsePage(await readFile(file, 'utf8'), rel)
    const path = urlPathOf(rel)
    const standalone = meta.standalone === true
    pages.push({ file, rel, path, meta, body, standalone, lang: standalone ? 'en' : langOf(path) })
  }
  const paths = new Set(pages.map((p) => p.path))
  for (const page of pages) {
    if (!page.standalone && !paths.has(alternateOf(page.path))) {
      throw new Error(`${page.rel}: no ${langOf(alternateOf(page.path))} counterpart at ${alternateOf(page.path)}`)
    }
  }

  for (const page of pages) {
    const { path, lang, standalone, meta } = page
    const canonical = config.siteUrl + path
    let headLinks
    if (standalone) {
      headLinks = '<meta name="robots" content="noindex">'
    } else {
      const en = config.siteUrl + (lang === 'en' ? path : alternateOf(path))
      const bn = config.siteUrl + (lang === 'bn' ? path : alternateOf(path))
      headLinks = [
        `<link rel="canonical" href="${escapeHtml(canonical)}">`,
        `<link rel="alternate" hreflang="en" href="${escapeHtml(en)}">`,
        `<link rel="alternate" hreflang="bn" href="${escapeHtml(bn)}">`,
        `<link rel="alternate" hreflang="x-default" href="${escapeHtml(en)}">`,
        `<meta property="og:locale:alternate" content="${LANGS[lang === 'en' ? 'bn' : 'en'].og_locale}">`,
      ].join('\n')
    }
    const vars = {
      ...LANGS[lang],
      lang,
      title: meta.title,
      description: meta.description,
      url: canonical,
      alternate_path: standalone ? '/' : alternateOf(path),
      faq_current: path.endsWith('/faq/') ? ' aria-current="page"' : '',
      home_current: path === '/' || path === '/bn/' ? ' aria-current="page"' : '',
      head_links: headLinks,
      SITE_URL: config.siteUrl,
      WEB_APP_URL: config.webAppUrl,
      API_URL: config.apiUrl,
      ACCOUNT_DELETION_URL: `${config.apiUrl}/account-deletion`,
      HUB_STYLESHEET: hubStylesheet,
      PLAY_URL,
      CONTACT_EMAIL,
    }
    const chrome = standalone ? '404' : lang
    vars.header = render(await partial(`header.${chrome}`), vars, `header.${chrome}`)
    vars.footer = render(await partial(`footer.${chrome}`), vars, `footer.${chrome}`)
    vars.content = render(page.body, vars, page.rel)
    const html = rewriteAssets(render(layout, vars, 'layout'), assetMap, page.rel)

    const out = join(outDir, ...page.rel.split('/'))
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, html)
  }

  // 3. The public hub's stylesheet, under the API's name for it, and the
  //    fonts it names, each under its content hash; the licences as they are.
  await mkdir(join(outDir, 'hub-assets', 'fonts'), { recursive: true })
  await writeFile(join(outDir, ...hubStylesheet.slice(1).split('/')), hubCss)
  const hubFonts = []
  for (const file of await walk(HUB_FONTS)) {
    const ext = extname(file)
    const base = file.split(sep).pop()
    let name = base
    if (HUB_FONT_EXTENSIONS.includes(ext)) {
      name = `${base.slice(0, -ext.length)}.${hashOf(await readFile(file))}${ext}`
    } else if (ext !== '.txt') {
      throw new Error(`${file}: ${ext} is neither a font nor a licence`)
    }
    await copyFile(file, join(outDir, 'hub-assets', 'fonts', name))
    hubFonts.push(`fonts/${name}`)
  }
  for (const m of hubCss.toString('utf8').matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) {
    if (!hubFonts.includes(m[1])) {
      throw new Error(`hub.css names ${m[1]}, which is not a file under app/hub/public/static/fonts by that hash`)
    }
  }

  // 3b. The hub's script, and the map libraries from the web install.
  const hubJs = await readFile(HUB_JS)
  const hubScript = hubScriptPath(hubJs)
  await writeFile(join(outDir, ...hubScript.slice(1).split('/')), hubJs)
  const hubVendor = []
  for (const [name, files] of Object.entries(HUB_VENDOR)) {
    const version = await webPinned(name)
    const installed = join(WEB, 'node_modules', name)
    let manifest
    try {
      manifest = JSON.parse(await readFile(join(installed, 'package.json'), 'utf8'))
    } catch {
      throw new Error(`${name} is not installed in web/: run \`npm ci\` there before building the site`)
    }
    if (manifest.version !== version) {
      throw new Error(`web/node_modules/${name} is ${manifest.version}, not the pinned ${version}: run \`npm ci\` in web/`)
    }
    const dir = join(outDir, 'hub-assets', 'vendor', `${name}-${version}`)
    await mkdir(dir, { recursive: true })
    for (const file of files) {
      const target = join(dir, file.split('/').pop())
      await copyFile(join(installed, ...file.split('/')), target)
      hubVendor.push(relative(outDir, target).split(sep).join('/'))
    }
  }

  // 4. Unhashed files at fixed URLs (favicon.ico, the font licence).
  for (const file of await walk(join(SRC, 'static'))) {
    const rel = relative(join(SRC, 'static'), file)
    await mkdir(dirname(join(outDir, rel)), { recursive: true })
    await copyFile(file, join(outDir, rel))
  }

  // 5. robots.txt and the sitemap, which need SITE_URL.
  const indexable = pages.filter((p) => !p.standalone)
  await writeFile(
    join(outDir, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${config.siteUrl}/sitemap.xml\nSitemap: ${config.siteUrl}/hub/sitemap.xml\n`,
  )
  const urls = indexable
    .map((p) => {
      const en = config.siteUrl + (p.lang === 'en' ? p.path : alternateOf(p.path))
      const bn = config.siteUrl + (p.lang === 'bn' ? p.path : alternateOf(p.path))
      return [
        '  <url>',
        `    <loc>${escapeHtml(config.siteUrl + p.path)}</loc>`,
        `    <xhtml:link rel="alternate" hreflang="en" href="${escapeHtml(en)}"/>`,
        `    <xhtml:link rel="alternate" hreflang="bn" href="${escapeHtml(bn)}"/>`,
        `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeHtml(en)}"/>`,
        '  </url>',
      ].join('\n')
    })
    .join('\n')
  await writeFile(
    join(outDir, 'sitemap.xml'),
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
      urls +
      '\n</urlset>\n',
  )

  return {
    outDir,
    config,
    assets: assetMap,
    hubStylesheet,
    hubFonts,
    hubScript,
    hubVendor,
    pages: pages.map(({ rel, path, lang, standalone }) => ({ rel, path, lang, standalone })),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await build()
  const { siteUrl, webAppUrl, apiUrl } = result.config
  console.log(`Built ${result.pages.length} pages and ${result.assets.size} assets into ${result.outDir}`)
  console.log(`  SITE_URL    ${siteUrl}`)
  console.log(`  WEB_APP_URL ${webAppUrl}`)
  console.log(`  API_URL     ${apiUrl}`)
}
