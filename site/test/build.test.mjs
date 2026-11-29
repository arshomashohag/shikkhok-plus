// The built site, checked as a visitor and a crawler would meet it.
//
// Every test reads a fresh build into a temporary directory, made with
// distinctive URLs so a value that leaked from the defaults, or a
// placeholder that was never substituted, shows up as a failure.

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { after, before, describe, it } from 'node:test'

import {
  ASSET_EXTENSIONS,
  CONTACT_EMAIL,
  HASH_LENGTH,
  HUB_CSS,
  HUB_JS,
  HUB_VENDOR,
  PLAY_URL,
  WEB,
  build,
  resolveConfig,
} from '../build.mjs'

const ENV = {
  SITE_URL: 'https://site.example.test/',
  WEB_APP_URL: 'https://app.example.test/ui/',
  API_URL: 'https://api.example.test/',
}
const SITE = 'https://site.example.test'
// The two hub entry points the home pages link to (served by the API).
const HUB_PAGES = new Set(['/hub/en', '/hub/bn'])

let out
let result
const files = []

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  )
const rel = (f) => relative(out, f).split(sep).join('/')
const read = (p) => readFileSync(join(out, ...p.split('/')), 'utf8')
const htmlFiles = () => files.filter((f) => f.endsWith('.html'))
const fileForPath = (path) => (path.endsWith('/') ? path + 'index.html' : path).replace(/^\//, '')

before(async () => {
  out = mkdtempSync(join(tmpdir(), 'site-build-'))
  result = await build({ outDir: out, env: ENV })
  files.push(...walk(out))
})

after(() => rmSync(out, { recursive: true, force: true }))

describe('build', () => {
  it('builds every page under src/pages', () => {
    const paths = result.pages.map((p) => p.path).sort()
    assert.deepEqual(paths, ['/', '/404.html', '/bn/', '/bn/faq/', '/faq/'])
    for (const page of result.pages) assert.ok(existsSync(join(out, page.rel)), `${page.rel} missing`)
  })

  it('substitutes every placeholder', () => {
    for (const f of files.filter((f) => /\.(html|css|xml|txt)$/.test(f))) {
      const text = readFileSync(f, 'utf8')
      assert.ok(!/\{\{/.test(text), `${rel(f)} still contains a {{placeholder}}`)
      assert.ok(!text.includes('localhost'), `${rel(f)} carries a local-preview default`)
    }
  })

  it('uses the environment URLs it was given', () => {
    for (const p of ['index.html', 'bn/index.html']) {
      const html = read(p)
      assert.ok(html.includes(`href="${ENV.WEB_APP_URL}"`), `${p}: web app link`)
      assert.ok(html.includes(`href="${PLAY_URL}"`), `${p}: Play Store link`)
      assert.ok(html.includes('href="https://api.example.test/account-deletion"'), `${p}: deletion page`)
      assert.ok(html.includes(`mailto:${CONTACT_EMAIL}`), `${p}: contact email`)
      assert.ok(html.includes('id="contact"'), `${p}: contact section`)
      assert.ok(html.includes('id="centres"') && html.includes('id="tutors"'), `${p}: centre and tutor sections`)
    }
  })
})

describe('the public hub', () => {
  const section = (html, id) => html.split(`<section id="${id}"`)[1].split('</section>')[0]
  const twins = [
    {
      page: 'index.html',
      href: '/hub/en',
      label: 'Find a tutor',
      optIn: /\bopt-in\b/,
      reviewed: /reviewed before/,
      // [H4] who writes reviews, that they are checked first, and that no name shows
      reviews: [/only from verified guardians/, /checked before they appear/, /never show a name/],
    },
    {
      page: 'bn/index.html',
      href: '/hub/bn',
      label: 'শিক্ষক খুঁজুন',
      optIn: /ঐচ্ছিক/,
      reviewed: /দেখে নেওয়া হয়/,
      reviews: [/কেবল যাচাইকৃত অভিভাবকেরা/, /প্রকাশের আগে যাচাই করা হয়/, /কোনো নাম দেখানো হয় না/],
    },
  ]

  for (const { page, href, label, optIn, reviewed, reviews } of twins) {
    it(`${page} links to the hub in its own language`, () => {
      const families = section(read(page), 'families')
      assert.ok(families.includes(`href="${href}">${label}</a>`), `${page}: no "${label}" link to ${href}`)
      for (const other of HUB_PAGES) {
        if (other !== href) assert.ok(!read(page).includes(`href="${other}"`), `${page} links to ${other}`)
      }
    })

    it(`${page} says a public listing is opt-in`, () => {
      const privacy = section(read(page), 'privacy')
      assert.match(privacy, optIn, `${page}: the privacy section does not say listings are opt-in`)
      assert.ok(privacy.includes(`href="${href}"`), `${page}: the privacy section does not name the hub`)
    })

    it(`${page} says photos are reviewed before they appear`, () => {
      const privacy = section(read(page), 'privacy')
      assert.match(privacy, reviewed, `${page}: the privacy section does not say photos are reviewed first`)
    })

    it(`${page} says reviews come from verified guardians, are checked first and show no name`, () => {
      const privacy = section(read(page), 'privacy')
      for (const claim of reviews) {
        assert.match(privacy, claim, `${page}: the privacy section does not say ${claim}`)
      }
    })
  }
})

describe('links and assets', () => {
  it('resolves every internal link and asset reference', () => {
    const refs = []
    for (const f of htmlFiles()) {
      const html = readFileSync(f, 'utf8')
      for (const m of html.matchAll(/\s(?:href|src|content)="([^"]*)"/g)) refs.push([rel(f), m[1]])
    }
    for (const f of files.filter((f) => f.endsWith('.css'))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) refs.push([rel(f), m[1]])
    }
    let checked = 0
    for (const [from, raw] of refs) {
      let ref = raw
      if (ref.startsWith(SITE + '/')) ref = ref.slice(SITE.length)
      if (!ref.startsWith('/') || ref.startsWith('//')) continue
      // The hub's pages are rendered by the API behind this host's /hub/*
      // behaviour, so no file in the build answers them; deploy/smoke.py
      // --hub checks they answer once both have shipped.
      if (HUB_PAGES.has(ref)) continue
      ref = ref.replace(/[#?].*$/, '')
      const target = fileForPath(ref)
      assert.ok(existsSync(join(out, ...target.split('/'))), `${from} -> ${raw} does not resolve (${target})`)
      checked++
    }
    assert.ok(checked > 40, `only ${checked} internal references checked`)
  })

  it('resolves every in-page fragment link', () => {
    for (const f of htmlFiles()) {
      const html = readFileSync(f, 'utf8')
      for (const m of html.matchAll(/href="([^"]*)#([\w-]+)"/g)) {
        const [, path, id] = m
        const target = path === '' ? rel(f) : fileForPath(path.replace(SITE, ''))
        if (path.startsWith('http') && !path.startsWith(SITE)) continue
        assert.ok(read(target).includes(`id="${id}"`), `${rel(f)}: #${id} not found in ${target}`)
      }
    }
  })

  it('names every asset by the hash of its content', () => {
    const assets = files.filter((f) => rel(f).startsWith('assets/'))
    assert.ok(assets.length >= 8)
    for (const f of assets) {
      const name = rel(f).slice('assets/'.length)
      const m = name.match(new RegExp(`^([\\w-]+)\\.([0-9a-f]{${HASH_LENGTH}})(\\.[a-z0-9]+)$`))
      assert.ok(m, `${name} is not <name>.<hash>.<ext>`)
      assert.ok(ASSET_EXTENSIONS.includes(m[3]), `${name}: ${m[3]} is not an allowed asset type`)
      const actual = createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, HASH_LENGTH)
      assert.equal(m[2], actual, `${name} does not match its content`)
    }
  })

  it('emits only files the deploy knows how to serve', () => {
    for (const f of files) {
      const name = rel(f)
      if (name.startsWith('assets/')) continue
      if (name.startsWith('hub-assets/')) {
        // The hub's stylesheet and script by content hash, and the map
        // libraries under their pinned versions [0051].
        assert.match(
          name,
          /^hub-assets\/(hub\.[0-9a-f]{12}\.(css|js)|fonts\/(\w+\.[0-9a-f]{8}\.(woff2|ttf)|OFL(-Inter)?\.txt)|vendor\/(maplibre-gl|pmtiles)-[0-9]+\.[0-9]+\.[0-9]+\/[a-z-]+\.(mjs|js|css|txt))$/i,
          `${name} is unexpected`,
        )
        continue
      }
      assert.match(name, /(\.html|^robots\.txt|^sitemap\.xml|^favicon\.ico|^OFL(-Inter)?\.txt)$/, `${name} is unexpected`)
    }
  })

  it('references every asset it ships, so nothing dead adds weight', () => {
    const text = files
      .filter((f) => /\.(html|css)$/.test(f))
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n')
    for (const f of files.filter((f) => rel(f).startsWith('assets/'))) {
      assert.ok(text.includes('/' + rel(f)), `${rel(f)} is never referenced`)
    }
  })

  it('stays small', () => {
    // The site's own pages and assets. hub-assets/ holds the hub's map
    // libraries, which load only on a hub search page that draws a map.
    let total = 0
    for (const f of files.filter((f) => !rel(f).startsWith('hub-assets/vendor/'))) {
      const size = statSync(f).size
      total += size
      if (/\.(webp|png)$/.test(f)) assert.ok(size < 150_000, `${rel(f)} is ${size} bytes`)
    }
    assert.ok(total < 900_000, `the whole site is ${total} bytes`)
  })
})

describe('the public hub stylesheet', () => {
  // The API links /hub-assets/hub.<first 12 hex of SHA-256>.css, computed
  // from app/hub/public/static/hub.css at import (render.STYLESHEET_PATH);
  // tests/hub/test_public_routes.py pins that formula on the Python side.
  const source = readFileSync(HUB_CSS)
  const digest = createHash('sha256').update(source).digest('hex')
  const expected = `/hub-assets/hub.${digest.slice(0, 12)}.css`

  it('is copied under the name the API links, byte for byte', () => {
    assert.equal(result.hubStylesheet, expected)
    const shipped = files.filter((f) => /^hub-assets\/hub\.[0-9a-f]+\.css$/.test(rel(f))).map(rel)
    assert.deepEqual(shipped, [expected.slice(1)])
    assert.ok(readFileSync(join(out, ...expected.slice(1).split('/'))).equals(source))
  })

  it('is named by the same rule the API uses', () => {
    const api = readFileSync(join(HUB_CSS, '..', '..', 'render.py'), 'utf8')
    assert.ok(api.includes('_HERE / "static" / "hub.css"'), 'render.py reads a different file')
    assert.ok(api.includes('"/hub-assets/hub."'), 'render.py uses a different prefix')
    assert.ok(api.includes('hexdigest()[:12]'), 'render.py uses a different hash length')
  })
})

describe('no script, no inline style', () => {
  // The CSP is `default-src 'none'; style-src 'self'; ...` with no
  // script-src at all: an inline script, handler or style would be blocked
  // in the browser, so it is refused here first.
  for (const name of ['index.html', 'faq/index.html', 'bn/index.html', 'bn/faq/index.html', '404.html']) {
    it(name, () => {
      const html = read(name)
      assert.ok(!/<script\b/i.test(html), 'contains <script>')
      assert.ok(!/<style\b/i.test(html), 'contains <style>')
      assert.ok(!/\sstyle=/i.test(html), 'contains a style attribute')
      assert.ok(!/\son[a-z]+=/i.test(html), 'contains an inline event handler')
      assert.ok(!/javascript:/i.test(html), 'contains a javascript: URL')
      assert.ok(!/<iframe\b|<object\b|<embed\b/i.test(html), 'embeds third-party content')
    })
  }
})

describe('every page', () => {
  const head = (html, pattern) => (html.match(pattern) || [])[1]

  it('has a language, a title and a description', () => {
    for (const page of result.pages) {
      const html = read(page.rel)
      assert.equal(head(html, /<html lang="([^"]+)"/), page.lang, `${page.rel}: lang`)
      assert.ok(head(html, /<title>([^<]+)<\/title>/)?.trim(), `${page.rel}: title`)
      assert.ok(head(html, /<meta name="description" content="([^"]+)"/)?.trim(), `${page.rel}: description`)
      assert.ok(html.includes('<meta name="viewport"'), `${page.rel}: viewport`)
      assert.ok(html.includes('<main id="main">'), `${page.rel}: main landmark`)
    }
  })

  it('has a canonical URL and hreflang alternates for both languages', () => {
    for (const page of result.pages.filter((p) => !p.standalone)) {
      const html = read(page.rel)
      const enPath = page.lang === 'en' ? page.path : page.path.slice(3)
      const bnPath = page.lang === 'bn' ? page.path : '/bn' + page.path
      assert.ok(html.includes(`<link rel="canonical" href="${SITE}${page.path}">`), `${page.rel}: canonical`)
      assert.ok(html.includes(`hreflang="en" href="${SITE}${enPath}"`), `${page.rel}: hreflang en`)
      assert.ok(html.includes(`hreflang="bn" href="${SITE}${bnPath}"`), `${page.rel}: hreflang bn`)
      assert.ok(html.includes(`hreflang="x-default" href="${SITE}${enPath}"`), `${page.rel}: x-default`)
      assert.ok(html.includes(`property="og:url" content="${SITE}${page.path}"`), `${page.rel}: og:url`)
      const other = page.lang === 'en' ? bnPath : enPath
      assert.ok(html.includes(`class="lang-switch" href="${other}"`), `${page.rel}: language switch`)
    }
  })

  it('keeps the 404 page out of the index', () => {
    const html = read('404.html')
    assert.ok(html.includes('<meta name="robots" content="noindex">'))
    assert.ok(!html.includes('rel="canonical"'))
    assert.ok(html.includes('lang="bn"'), 'the 404 page also speaks Bangla')
  })
})

describe('the two languages mirror each other', () => {
  it('has a Bangla page for every English page and the reverse', () => {
    const indexable = result.pages.filter((p) => !p.standalone)
    const en = indexable.filter((p) => p.lang === 'en').map((p) => p.path).sort()
    const bn = indexable.filter((p) => p.lang === 'bn').map((p) => p.path.slice(3)).sort()
    assert.deepEqual(bn, en)
  })

  it('has the same sections on both home pages', () => {
    const ids = (p) => [...read(p).matchAll(/<section id="([\w-]+)"/g)].map((m) => m[1])
    assert.deepEqual(ids('bn/index.html'), ids('index.html'))
  })

  // 20 since redesign v2, which groups the answers by audience and adds the
  // five hub questions the approved FAQ boards draw (S-FAQ-D, S-FAQ-BN-M).
  it('answers the same FAQ questions, in the same order, 12 to 20 of them', () => {
    const entries = (p) => [...read(p).matchAll(/<details id="([\w-]+)">\s*<summary>([^<]+)<\/summary>/g)]
    const en = entries('faq/index.html')
    const bn = entries('bn/faq/index.html')
    assert.ok(en.length >= 12 && en.length <= 20, `${en.length} English questions`)
    assert.equal(bn.length, en.length)
    assert.deepEqual(
      bn.map((m) => m[1]),
      en.map((m) => m[1]),
    )
    // Inside <main>: the shared header's phone menu is a <details> too.
    const inMain = (p) => read(p).split('<main id="main">')[1].split('</main>')[0]
    assert.equal((inMain('faq/index.html').match(/<details\b/g) || []).length, en.length)
    assert.equal((inMain('bn/faq/index.html').match(/<details\b/g) || []).length, bn.length)
  })

  it('writes the Bangla pages in Bangla', () => {
    for (const p of ['bn/index.html', 'bn/faq/index.html']) {
      const body = read(p).split('<main id="main">')[1]
      const bengali = (body.match(/[ঀ-৿]/g) || []).length
      const latin = (body.replace(/<[^>]+>/g, '').match(/[A-Za-z]/g) || []).length
      assert.ok(bengali > latin * 3, `${p}: ${bengali} Bengali letters against ${latin} Latin`)
    }
  })
})

describe('robots.txt and the sitemap', () => {
  it('points robots at the sitemap and the hub sitemap', () => {
    assert.equal(
      read('robots.txt'),
      `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\nSitemap: ${SITE}/hub/sitemap.xml\n`,
    )
  })

  it('lists every indexable page, with alternates, and nothing else', () => {
    const xml = read('sitemap.xml')
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort()
    const expected = result.pages
      .filter((p) => !p.standalone)
      .map((p) => SITE + p.path)
      .sort()
    assert.deepEqual(locs, expected)
    assert.equal((xml.match(/hreflang="bn"/g) || []).length, expected.length)
  })
})

describe('configuration', () => {
  it('falls back to local-preview defaults', () => {
    const c = resolveConfig({})
    assert.equal(c.siteUrl, 'http://localhost:8080')
    assert.equal(c.apiUrl, 'http://localhost:8000')
  })

  it('normalises trailing slashes on SITE_URL and API_URL only', () => {
    const c = resolveConfig(ENV)
    assert.equal(c.siteUrl, SITE)
    assert.equal(c.apiUrl, 'https://api.example.test')
    assert.equal(c.webAppUrl, ENV.WEB_APP_URL)
  })

  it('refuses a SITE_URL with a path, and anything that is not http(s)', () => {
    assert.throws(() => resolveConfig({ SITE_URL: 'https://x.test/site' }), /origin/)
    assert.throws(() => resolveConfig({ WEB_APP_URL: 'ftp://x.test/' }), /http/)
    assert.throws(() => resolveConfig({ API_URL: 'not a url' }), /not a URL/)
  })
})

describe('the public hub script and map libraries [0051]', () => {
  // The API links /hub-assets/hub.<12 hex>.js (render.SCRIPT_PATH) and the
  // map libraries under hub-assets/vendor/<name>-<version>/, the versions
  // web/package.json pins (render.MAPLIBRE_DIR, render.PMTILES_SCRIPT).
  const source = readFileSync(HUB_JS)
  const expected = `/hub-assets/hub.${createHash('sha256').update(source).digest('hex').slice(0, 12)}.js`
  const web = JSON.parse(readFileSync(join(WEB, 'package.json'), 'utf8'))

  it('copies hub.js under the name the API links, byte for byte', () => {
    assert.equal(result.hubScript, expected)
    assert.ok(readFileSync(join(out, ...expected.slice(1).split('/'))).equals(source))
    const api = readFileSync(join(HUB_JS, '..', '..', 'render.py'), 'utf8')
    assert.ok(api.includes('_HERE / "static" / "hub.js"'), 'render.py reads a different file')
  })

  it('copies each map library from the web install at its pinned version', () => {
    for (const [name, wanted] of Object.entries(HUB_VENDOR)) {
      const version = web.dependencies[name]
      assert.match(version, /^[0-9]+\.[0-9]+\.[0-9]+$/, `${name} is not pinned exactly`)
      for (const file of wanted) {
        const shipped = `hub-assets/vendor/${name}-${version}/${file.split('/').pop()}`
        assert.ok(result.hubVendor.includes(shipped), `${shipped} is missing`)
        const original = readFileSync(join(WEB, 'node_modules', name, ...file.split('/')))
        assert.ok(readFileSync(join(out, ...shipped.split('/'))).equals(original), shipped)
      }
    }
  })
})

describe('redesign v2: one header, one stylesheet, honest copy', () => {
  const pages = ['index.html', 'faq/index.html', 'bn/index.html', 'bn/faq/index.html', '404.html']
  const OFFLINE =
    "On Android, attendance and class topics are kept on your phone if the connection drops, and send when you're back online. Fees and everything else need a connection."

  it('links the shared hub stylesheet before the site stylesheet on every page', () => {
    for (const p of pages) {
      const links = [...read(p).matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1])
      assert.equal(links.length, 2, `${p}: ${links}`)
      assert.equal(links[0], result.hubStylesheet, `${p}: the hub stylesheet is not first`)
      assert.match(links[1], /^\/assets\/site\.[0-9a-f]{8}\.css$/, `${p}: site.css`)
    }
  })

  it('ships the fonts the shared stylesheet names, same-origin', () => {
    const css = read(result.hubStylesheet.slice(1))
    const named = [...css.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1])
    assert.equal(named.length, 3)
    for (const ref of named) {
      assert.match(ref, /^fonts\/\w+\.[0-9a-f]{8}\.(woff2|ttf)$/)
      assert.ok(existsSync(join(out, 'hub-assets', ...ref.split('/'))), `${ref} is not shipped`)
    }
    for (const licence of ['OFL.txt', 'OFL-Inter.txt']) {
      assert.ok(existsSync(join(out, 'hub-assets', 'fonts', licence)), `hub-assets/fonts/${licence}`)
      assert.ok(existsSync(join(out, licence)), licence)
    }
  })

  it('carries the one header on every page, the 404 included, linking to the hub', () => {
    for (const p of pages) {
      const html = read(p)
      const header = html.split('<header class="top">')[1]?.split('</header>')[0]
      assert.ok(header, `${p}: no shared header`)
      const hub = p.startsWith('bn/') ? '/hub/bn' : '/hub/en'
      const nav = header.split('<nav class="top-nav"')[1].split('</nav>')[0]
      assert.ok(nav.includes(`href="${hub}"`), `${p}: the header does not link to ${hub}`)
      assert.ok(header.includes(`href="${ENV.WEB_APP_URL}"`), `${p}: no Sign in`)
      assert.ok(header.includes('<details class="menu">'), `${p}: no phone menu`)
      assert.ok(html.includes('class="foot"'), `${p}: no shared footer`)
    }
  })

  it('keeps every account-deletion link on the API route', () => {
    const label = /<a href="([^"]*)">(Delete your account|অ্যাকাউন্ট মুছুন|account deletion page|অ্যাকাউন্ট মোছার পাতায়)<\/a>/g
    let seen = 0
    for (const p of pages) {
      for (const m of read(p).matchAll(label)) {
        assert.equal(m[1], 'https://api.example.test/account-deletion', `${p}: ${m[0]}`)
        seen++
      }
    }
    assert.ok(seen >= pages.length, `only ${seen} deletion links`)
  })

  it('says exactly what works offline, on the home page and in the FAQ', () => {
    assert.ok(read('index.html').includes(OFFLINE), 'home page')
    const faq = read('faq/index.html').split('<details id="offline">')[1].split('</details>')[0]
    assert.ok(faq.includes(`<p>${OFFLINE}</p>`), 'FAQ')
  })

  it('shows no English-interface screenshot on a Bangla page', () => {
    for (const p of ['bn/index.html', 'bn/faq/index.html']) {
      assert.ok(!/<img\b/.test(read(p).split('<main id="main">')[1]), `${p} carries a screenshot`)
    }
  })

  it('writes numbers in Latin digits on the Bangla pages', () => {
    for (const p of ['bn/index.html', 'bn/faq/index.html']) {
      assert.ok(!/[০-৯]/.test(read(p)), `${p} has a Bangla digit`)
    }
  })

  it('groups the FAQ by audience, the hub questions included', () => {
    for (const p of ['faq/index.html', 'bn/faq/index.html']) {
      const html = read(p)
      const groups = [...html.matchAll(/<section id="(g-[a-z]+)" class="faq-group"/g)].map((m) => m[1])
      assert.deepEqual(groups, ['g-start', 'g-teach', 'g-fam', 'g-hub', 'g-priv'], p)
      const jump = html.split('<nav class="jump"')[1].split('</nav>')[0]
      for (const g of groups) assert.ok(jump.includes(`href="#${g}"`), `${p}: no jump to ${g}`)
      const hub = html.split('<section id="g-hub"')[1].split('</section>')[0]
      for (const id of ['ask-to-join', 'interest', 'list-batches', 'reviews', 'near-me']) {
        assert.ok(hub.includes(`<details id="${id}">`), `${p}: ${id} is not in the hub group`)
      }
    }
  })
})
