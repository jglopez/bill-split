import { RuleTester } from 'eslint'
import { afterAll, describe, it } from 'vitest'
import rule from './no-palette-colors.js'

RuleTester.afterAll = afterAll
RuleTester.describe = describe
RuleTester.it = it
RuleTester.itOnly = it.only

const tester = new RuleTester({
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
})

const error = (found) => ({ messageId: 'palette', data: { found } })

tester.run('no-palette-colors', rule, {
  valid: [
    `const c = 'bg-surface text-ink-muted border-line ring-ring'`,
    `const c = 'hover:bg-accent-hover focus:ring-offset-surface'`,
    'const c = `text-sm ${x ? "bg-accent" : "bg-surface"}`',
    `const c = 'text-whitespace-test'`,
    `const msg = 'Pick a gray shirt'`,
  ],
  invalid: [
    { code: `const c = 'bg-white'`, errors: [error('bg-white')] },
    { code: `const c = 'p-2 hover:text-gray-500'`, errors: [error('text-gray-500')] },
    { code: 'const c = `p-2 ${x} focus:ring-teal-500/50`', errors: [error('ring-teal-500')] },
    { code: `const c = 'border-t-red-400'`, errors: [error('border-t-red-400')] },
    { code: `const c = 'bg-[#ffffff]'`, errors: [error('bg-[#ffffff]')] },
    { code: `const e = <div className="text-black" />`, errors: [error('text-black')] },
  ],
})
