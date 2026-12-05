import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Checks the theme colors in theme.css without a browser: it resolves each
// token to its Tailwind palette color, converts that to sRGB, and measures
// contrast the way WCAG 2 does.

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

type Oklch = [l: number, c: number, h: number]

const palette = new Map<string, Oklch>([
  ['white', [1, 0, 0]],
  ['black', [0, 0, 0]],
])
for (const m of read('../node_modules/tailwindcss/theme.css').matchAll(
  /--color-([a-z]+-\d+): oklch\(([\d.]+)% ([\d.]+) ([\d.]+|none)\)/g,
)) {
  // A hue of none (a pure gray) counts as 0, which the zero chroma ignores.
  palette.set(m[1], [Number(m[2]) / 100, Number(m[3]), m[4] === 'none' ? 0 : Number(m[4])])
}

function tokens(block: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const m of block.matchAll(/--color-([a-z-]+):\s*var\(--color-([a-z]+(?:-\d+)?)\);/g)) {
    map.set(m[1], m[2])
  }
  return map
}

const themeCss = read('./theme.css')
const lightBlock = /@theme\s*\{([\s\S]*?)\n\}/.exec(themeCss)?.[1] ?? ''
const darkBlock = /@media \(prefers-color-scheme: dark\)\s*\{([\s\S]*?)\n\}/.exec(themeCss)?.[1] ?? ''
const themes = { light: tokens(lightBlock), dark: tokens(darkBlock) }
type ThemeName = keyof typeof themes

/** Linear sRGB channels, clamped to the sRGB gamut. */
function linearRgb([l, c, h]: Oklch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180)
  const b = c * Math.sin((h * Math.PI) / 180)
  const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb: [number, number, number] = [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ]
  return rgb.map((x) => Math.min(1, Math.max(0, x))) as [number, number, number]
}

function color(theme: ThemeName, token: string): Oklch {
  const name = themes[theme].get(token)
  const value = name && palette.get(name)
  if (!value) throw new Error(`${theme} theme has no palette color for ${token}`)
  return value
}

function luminance(c: Oklch): number {
  const [r, g, b] = linearRgb(c)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(theme: ThemeName, fg: string, bg: string): number {
  const [x, y] = [luminance(color(theme, fg)), luminance(color(theme, bg))]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

function hex(c: Oklch): string {
  const encode = (x: number) => {
    const v = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
    return Math.round(v * 255).toString(16).padStart(2, '0')
  }
  return `#${linearRgb(c).map(encode).join('')}`
}

/** WCAG 2 AA minimum for normal-size text. */
const TEXT_CONTRAST = 4.5

// Text colors and the backgrounds the components put them on. Add a pair here
// when a component puts text on a new background.
const textPairs: [fg: string, bg: string[]][] = [
  ['ink-strong', ['page', 'surface', 'surface-hover']],
  ['ink', ['page', 'surface', 'surface-hover', 'accent-soft']],
  ['ink-soft', ['surface', 'surface-hover', 'accent-soft']],
  ['ink-mid', ['surface', 'surface-hover', 'accent-soft']],
  ['ink-muted', ['page', 'surface', 'surface-hover', 'accent-soft']],
  ['accent-ink', ['surface', 'surface-hover', 'accent-soft']],
  ['accent-ink-strong', ['surface', 'accent-soft', 'accent-soft-hover']],
  ['on-accent', ['accent', 'accent-hover']],
  ['on-danger', ['danger', 'danger-hover']],
  ['danger-ink', ['surface', 'surface-hover', 'danger-soft']],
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
