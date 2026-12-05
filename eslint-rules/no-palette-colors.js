// Rejects Tailwind palette colors (bg-white, text-gray-500, ring-teal-500 and
// so on) and arbitrary color values in source strings. Components use the
// theme colors in src/theme.css instead, which have a light and a dark value,
// so a new component can't forget dark mode.

// Every color family in Tailwind's default palette, plus white and black.
const FAMILIES = [
  'white', 'black', 'slate', 'gray', 'zinc', 'neutral', 'stone', 'mauve', 'olive', 'mist', 'taupe',
  'red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal', 'cyan', 'sky',
  'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose',
]

// Utilities that take a color.
const UTILITIES = [
  'bg', 'text', 'border', 'border-[xytrblse]', 'divide', 'ring', 'ring-offset', 'inset-ring',
  'outline', 'placeholder', 'accent', 'caret', 'fill', 'stroke', 'decoration', 'shadow',
  'inset-shadow', 'drop-shadow', 'text-shadow', 'from', 'via', 'to',
]

const utility = `(?:${UTILITIES.join('|')})`
const PALETTE = new RegExp(`(?:^|[\\s:!])(${utility}-(?:${FAMILIES.join('|')})(?:-\\d+)?)(?![\\w-])`)
const ARBITRARY = new RegExp(`(?:^|[\\s:!])(${utility}-\\[(?:#|rgb|hsl|oklch|oklab|lab|lch|color)[^\\]]*\\])`)

function check(context, node, text) {
  const match = PALETTE.exec(text) ?? ARBITRARY.exec(text)
  if (match) {
    context.report({ node, messageId: 'palette', data: { found: match[1] } })
  }
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Use theme colors from src/theme.css instead of Tailwind palette colors' },
    messages: {
      palette:
        '"{{found}}" has no dark mode value. Use a theme color from src/theme.css, such as bg-surface or text-ink-muted, or add one there.',
    },
    schema: [],
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(context, node, node.value)
      },
      TemplateElement(node) {
        check(context, node, node.value.cooked ?? node.value.raw)
      },
      JSXText(node) {
        check(context, node, node.value)
      },
    }
  },
}
