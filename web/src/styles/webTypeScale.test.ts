import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Every font size in the app's CSS is a step of the type scale.
 *
 * Five steps, each about 1.25x the one below (tokens.css), as Android's
 * Type.kt. The app had grown 22 sizes, several a point apart, and a screen
 * measured six or seven in one view: too close to read as hierarchy, so
 * the screen read as one block of text. Android refuses a size off its
 * scale (NoOffScaleTextSizeTest); this is the same rule here, so a new
 * screen cannot add a sixth size by writing `font-size: 0.875rem`.
 *
 * The admin console has its own stylesheet and is not on this scale yet.
 * The brand wordmark is a logo lockup, drawn the way a logo is, not text
 * on the scale; Android exempts its wordmark the same way.
 */
const SRC = resolve(__dirname, '..')

const STEPS = {
  '--fs-meta': '0.8125rem',
  '--fs-body': '1rem',
  '--fs-section': '1.25rem',
  '--fs-title': '1.625rem',
  '--fs-money': '2rem',
} as const

/** Selectors drawing the brand wordmark, which keeps its own size. */
const WORDMARK = ['.auth2-mark', '.auth-brand']

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'admin' ? [] : cssFiles(path)
    return entry.name.endsWith('.css') ? [path] : []
  })
}

/** Each `font-size` with the selector of the rule it sits in. */
function fontSizes(css: string): { selector: string; value: string }[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const found: { selector: string; value: string }[] = []
  for (const rule of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = rule[1]!.trim().replace(/\s+/g, ' ')
    for (const size of rule[2]!.matchAll(/font-size:\s*([^;}]+)/g)) {
      found.push({ selector, value: size[1]!.trim().replace(/\s*!important$/, '') })
    }
  }
  return found
}

describe('the type scale', () => {
  it('defines the five steps once, in tokens.css', () => {
    const tokens = readFileSync(join(SRC, 'styles', 'tokens.css'), 'utf8')
    for (const [name, value] of Object.entries(STEPS)) {
      expect(tokens).toContain(`${name}: ${value};`)
    }
  })

  it('is the only source of a font size in the app’s CSS', () => {
    const files = cssFiles(SRC)
    expect(files.length).toBeGreaterThan(10)
    const off = files.flatMap((file) =>
      fontSizes(readFileSync(file, 'utf8'))
        .filter(({ selector, value }) => {
          if (/^var\(--fs-(meta|body|section|title|money)\)$/.test(value)) return false
          if (value === 'inherit') return false
          // The root size, which carries Settings' text size to every rem.
          if (value === 'calc(16px * var(--text-scale))') return false
          return !WORDMARK.some((mark) => selector.includes(mark))
        })
        .map(
          ({ selector, value }) => `${relative(SRC, file)}: ${selector} { font-size: ${value} }`,
        ),
    )
    expect(off).toEqual([])
  })
})
