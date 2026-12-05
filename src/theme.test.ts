import { readFileSync } from 'node:fs'
import Color from 'colorjs.io'
import postcss, { type AtRule, type Container } from 'postcss'
import { describe, expect, it } from 'vitest'

// Checks the theme colors in theme.css without a browser: it resolves each
// token to its Tailwind palette color and measures contrast the way WCAG 2
// does. postcss reads the CSS, and Color.js does the color math.

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

/** The --color-* custom properties declared directly in a block, by name without the prefix. */
function colorVars(block: Container | undefined): Map<string, string> {
  const map = new Map<string, string>()
  block?.walkDecls(/^--color-/, (decl) => {
    map.set(decl.prop.slice('--color-'.length), decl.value)
  })
  return map
}

const atRule = (root: Container, name: string, params?: RegExp) => {
  let found: AtRule | undefined
  root.walkAtRules(name, (rule) => {
    if (!found && (!params || params.test(rule.params))) found = rule
  })
  return found
}

const tailwindTheme = postcss.parse(read('../node_modules/tailwindcss/theme.css'))
const palette = colorVars(atRule(tailwindTheme, 'theme'))

const themeCss = postcss.parse(read('./theme.css'))
const themes = {
  light: colorVars(atRule(themeCss, 'theme')),
  dark: colorVars(atRule(themeCss, 'media', /prefers-color-scheme:\s*dark/)),
}
type ThemeName = keyof typeof themes

function color(theme: ThemeName, token: string): Color {
  const ref = /^var\(--color-([a-z0-9-]+)\)$/.exec(themes[theme].get(token) ?? '')
  const value = ref && palette.get(ref[1])
  if (!value) throw new Error(`${theme} theme has no palette color for ${token}`)
  return new Color(value)
}

const contrast = (theme: ThemeName, fg: string, bg: string) =>
  color(theme, fg).contrast(color(theme, bg), 'WCAG21')

const hex = (c: Color) => c.to('srgb').toString({ format: 'hex', collapse: false })

/** WCAG 2 AA minimum for normal-size text. */
const TEXT_CONTRAST = 4.5

// Text colors and the backgrounds the components put them on. Add a pair here
// when a component puts text on a new background.
const textPairs: [fg: string, bg: string[]][] = [
  ['ink-strong', ['page', 'surface', 'surface-hover']],
  ['ink', ['page', 'surface', 'surface-hover', 'accent-soft']],
  ['ink-soft', ['surface', 'surface-hover', 'accent-soft']],
  ['ink-mid', ['page', 'surface', 'surface-hover', 'accent-soft']],
  ['ink-muted', ['page', 'surface', 'surface-hover', 'accent-soft']],
  ['accent-ink', ['surface', 'surface-hover', 'accent-soft']],
  ['accent-ink-strong', ['surface', 'accent-soft', 'accent-soft-hover']],
  ['on-accent', ['accent', 'accent-hover']],
  ['on-danger', ['danger', 'danger-hover']],
  ['danger-ink', ['page', 'surface', 'surface-hover', 'danger-soft']],
  ['warning-ink', ['surface', 'surface-hover', 'warning-soft']],
  ['warning-ink-strong', ['warning-soft', 'warning-badge']],
  ['success-ink', ['surface', 'surface-hover', 'success-soft']],
  ['on-inverse', ['inverse']],
  ['on-inverse-muted', ['inverse']],
]

describe('theme colors', () => {
  it('found the light and dark tokens and the palette', () => {
    expect(themes.light.size).toBeGreaterThan(0)
    expect(palette.size).toBeGreaterThan(2)
  })

  it('gives every light token a dark value, and the reverse', () => {
    expect([...themes.dark.keys()].sort()).toEqual([...themes.light.keys()].sort())
  })

  it.each(Object.keys(themes) as ThemeName[])('resolves every %s token to a palette color', (theme) => {
    for (const token of themes[theme].keys()) expect(() => color(theme, token)).not.toThrow()
  })

  describe.each(Object.keys(themes) as ThemeName[])('%s theme', (theme) => {
    it.each(textPairs.flatMap(([fg, bgs]) => bgs.map((bg) => [fg, bg])))(
      'text %s on %s meets the contrast target',
      (fg, bg) => {
        expect(contrast(theme, fg, bg)).toBeGreaterThanOrEqual(TEXT_CONTRAST)
      },
    )

    it('sets the browser theme color to the page color', () => {
      const meta = new RegExp(
        `<meta name="theme-color" media="\\(prefers-color-scheme: ${theme}\\)" content="(#[0-9a-f]{6})"`,
      ).exec(read('../index.html'))
      expect(meta?.[1]).toBe(hex(color(theme, 'page')))
    })
  })

  it('checks only tokens that exist', () => {
    for (const [fg, bgs] of textPairs) {
      for (const token of [fg, ...bgs]) expect(themes.light.has(token), token).toBe(true)
    }
  })
})
