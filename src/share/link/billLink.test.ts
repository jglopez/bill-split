import { describe, expect, it } from 'vitest'
import { deflateSync, strToU8 } from 'fflate'
import type { BillState } from '../../types'
import { CURRENT_BILL_VERSION } from '../../lib/migrations'
import {
  LATEST_LINK_FORMAT,
  MalformedLinkError,
  NewerLinkError,
  billLinkUrl,
  decodeBillHash,
  isSameBill,
  personLinkUrl,
  encodeBillHash,
  formats,
} from './billLink'
import * as v1 from './formats/v1'
import { BILL_HASH_PREFIX, PERSON_PARAM, withPerson } from './hash'
import { readIncomingLink } from './incoming'

// Swap ids for names so two bills compare by content. Ids are regenerated
// whenever a link is opened, so they never match.
function byName(bill: BillState) {
  const name = new Map(bill.participants.map(p => [p.id, p.name]))
  const names = (ids: string[]) => ids.map(id => name.get(id))
  return {
    name: bill.name,
    participants: bill.participants.map(p => p.name),
    items: bill.items
      .filter(i => i.name !== '' || i.price !== '')
      .map(({ name: n, price, assignedTo, taxable }) => ({
        name: n,
        price,
        assignedTo: assignedTo === null ? null : names(assignedTo),
        ...(taxable === false ? { taxable } : {}),
      })),
    tax: bill.tax,
    tip: bill.tip,
    tipBase: bill.tipBase,
    tipDiscountBase: bill.tipDiscountBase,
    tipFeeBase: bill.tipFeeBase,
    additionalFees: bill.additionalFees.map(({ name: n, amount, base }) => ({ name: n, amount, base })),
    payerMode: bill.payerMode,
    singlePayer: name.get(bill.singlePayerId) ?? '',
    amountPaid: Object.fromEntries(
      Object.entries(bill.amountPaid).filter(([, v]) => v !== '').map(([id, v]) => [name.get(id), v]),
    ),
  }
}

const people = ['Alice', 'Bob', 'Chris', 'Dana'].map((n, i) => ({ id: `p${i}`, name: n }))

// Roughly the bill the issue measured: 4 people, 15 items, plus fees and
// amounts paid. It encodes to about 400 characters of data.
const dinner: BillState = {
  name: 'Friday dinner',
  participants: people,
  items: [
    ...['Margherita', 'Pepperoni', 'Garlic bread', 'Caesar salad', 'Wings', 'Fries', 'Lemonade',
      'Iced tea', 'IPA', 'Lager', 'Tiramisu', 'Gelato', 'Espresso', 'Calamari', 'Bruschetta',
    ].map((n, i) => ({
      id: `i${i}`,
      name: n,
      price: `${(8 + i * 1.75).toFixed(2)}`,
      assignedTo: i % 3 === 0 ? null : [people[i % 4].id, people[(i + 1) % 4].id],
      ...(i === 6 ? { taxable: false } : {}),
    })),
    { id: 'blank', name: '', price: '', assignedTo: null },
  ],
  tax: '8.875%',
  tip: '20%',
  tipBase: 'post-tax',
  tipDiscountBase: 'post-discount',
  tipFeeBase: 'pre-fee',
  additionalFees: [
    { id: 'f1', name: 'Coupon', amount: '-10%', base: 'pre-tax' },
    { id: 'f2', name: 'Service', amount: '3.50', base: 'post-tax' },
  ],
  payerMode: 'multiple',
  singlePayerId: 'p1',
  amountPaid: { p0: '100', p2: '42.17' },
}

describe('bill links', () => {
  it('round-trips a bill', async () => {
    expect(byName(await decodeBillHash(encodeBillHash(dinner)))).toEqual(byName(dinner))
  })

  it('round-trips unicode, empty names and an unset payer', async () => {
    const bill: BillState = {
      ...dinner,
      name: 'Café 🍕 "night"',
      participants: [{ id: 'x', name: 'Zoë' }, { id: 'y', name: '' }],
      items: [{ id: 'i', name: 'Crème brûlée', price: '9', assignedTo: [] }],
      additionalFees: [],
      payerMode: 'single',
      singlePayerId: '',
      amountPaid: {},
    }
    expect(byName(await decodeBillHash(encodeBillHash(bill)))).toEqual(byName(bill))
  })

  it('keeps a reordered participant list in its new order', async () => {
    const participants = [...dinner.participants].reverse()
    const opened = await decodeBillHash(encodeBillHash({ ...dinner, participants }))
    expect(opened.participants.map(p => p.name)).toEqual(participants.map(p => p.name))
  })

  it('gives opened bills fresh ids and keeps assignments pointing at the right people', async () => {
    const opened = await decodeBillHash(encodeBillHash(dinner))
    expect(opened.participants.map(p => p.id)).not.toContain('p0')
    const ids = new Set(opened.participants.map(p => p.id))
    for (const item of opened.items) for (const id of item.assignedTo ?? []) expect(ids.has(id)).toBe(true)
  })

  it('drops references to people who are not on the bill', async () => {
    const bill: BillState = {
      ...dinner,
      items: [{ id: 'i', name: 'Ghost', price: '1', assignedTo: ['p0', 'gone'] }],
      singlePayerId: 'gone',
      amountPaid: { gone: '5' },
    }
    const opened = byName(await decodeBillHash(encodeBillHash(bill)))
    expect(opened.items[0].assignedTo).toEqual(['Alice'])
    expect(opened.singlePayer).toBe('')
    expect(opened.amountPaid).toEqual({})
  })

  it('leaves empty fee and item rows out of the link', async () => {
    const bill: BillState = {
      ...dinner,
      items: [
        { id: 'a', name: 'Soup', price: '6', assignedTo: null },
        { id: 'b', name: '  ', price: ' ', assignedTo: null },
        { id: 'c', name: '', price: '', assignedTo: null },
      ],
      additionalFees: [
        { id: 'f1', name: '', amount: '', base: 'pre-tax' },
        { id: 'f2', name: 'Coupon', amount: '-10%', base: 'pre-tax' },
        { id: 'f3', name: ' ', amount: '  ', base: 'post-tax' },
        { id: 'f4', name: 'Service', amount: '', base: 'post-tax' },
        { id: 'f5', name: '', amount: '2', base: 'post-tax' },
        { id: 'f6', name: '', amount: '-', base: 'pre-tax' },
        { id: 'f7', name: '', amount: ' -% ', base: 'pre-tax' },
      ],
    }
    const opened = byName(await decodeBillHash(encodeBillHash(bill)))
    expect(opened.items.map(i => i.name)).toEqual(['Soup'])
    expect(opened.additionalFees.map(f => [f.name, f.amount])).toEqual([
      ['Coupon', '-10%'],
      ['Service', ''],
      ['', '2'],
    ])
  })

  it('skips empty fee rows that an older link still carries', async () => {
    const bill: BillState = {
      ...dinner,
      additionalFees: [
        { id: 'f1', name: 'Coupon', amount: '-10%', base: 'pre-tax' },
        { id: 'f2', name: '', amount: '', base: 'pre-tax' },
        { id: 'f3', name: '', amount: '-', base: 'pre-tax' },
      ],
    }
    // Packed the way links were written before empty rows were left out.
    const packed = v1.pack({ ...bill, additionalFees: [] }) as unknown[]
    packed[6] = bill.additionalFees.map(f => [f.name, f.amount, 0])
    const data = deflateSync(strToU8(JSON.stringify(packed)), { level: 9 })
    const base64 = btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    const opened = await decodeBillHash(`${BILL_HASH_PREFIX}1.${base64}`)
    expect(opened.additionalFees.map(f => f.name)).toEqual(['Coupon'])
  })

  it('treats bills that differ only by empty rows as the same bill', () => {
    const withEmptyFee: BillState = {
      ...dinner,
      additionalFees: [...dinner.additionalFees, { id: 'f9', name: '', amount: '', base: 'pre-tax' }],
    }
    expect(isSameBill(withEmptyFee, dinner)).toBe(true)
    expect(isSameBill(dinner, withEmptyFee)).toBe(true)
  })

  it('keeps a typical bill short enough for a text message', () => {
    const data = encodeBillHash(dinner).slice(BILL_HASH_PREFIX.length)
    expect(data.length).toBeLessThan(450)
  })

  it('uses only characters that survive in a URL fragment unescaped', () => {
    expect(encodeBillHash(dinner)).toMatch(/^#b=\d+\.[A-Za-z0-9_-]+$/)
  })

  it('builds a full link from the app address', () => {
    const hash = encodeBillHash(dinner)
    expect(billLinkUrl(dinner, 'https://example.test/split/')).toBe(`https://example.test/split/${hash}`)
    expect(billLinkUrl(dinner, 'https://example.test/#old')).toBe(`https://example.test/${hash}`)
  })

  describe('links to one person', () => {
    const base = 'https://example.test/'
    const personFrom = (url: string) => url.slice(base.length)

    it('builds a bill link with the person marker after the bill', () => {
      expect(personLinkUrl(dinner, 'p2', base)).toBe(`${base}${encodeBillHash(dinner)}${PERSON_PARAM}2`)
    })

    it('opens the same bill as a plain link', async () => {
      const opened = await decodeBillHash(personFrom(personLinkUrl(dinner, 'p2', base)))
      expect(byName(opened)).toEqual(byName(dinner))
    })

    it('points at the same person in the opened bill, by their fresh id', async () => {
      for (const person of dinner.participants) {
        const link = await readIncomingLink(personFrom(personLinkUrl(dinner, person.id, base)))
        if (link?.kind !== 'bill') throw new Error('expected a bill')
        const opened = link.bill.participants.find(p => p.id === link.personId)
        expect(opened?.name).toBe(person.name)
      }
    })

    it('tells apart people with the same name', async () => {
      const twins: BillState = { ...dinner, participants: [{ id: 'a', name: 'Sam' }, { id: 'b', name: 'Sam' }] }
      const link = await readIncomingLink(personFrom(personLinkUrl(twins, 'b', base)))
      if (link?.kind !== 'bill') throw new Error('expected a bill')
      expect(link.bill.participants.findIndex(p => p.id === link.personId)).toBe(1)
    })

    it('still points at the right person after the sender reorders people', async () => {
      const reordered = { ...dinner, participants: [...dinner.participants].reverse() }
      const link = await readIncomingLink(personFrom(personLinkUrl(reordered, 'p0', base)))
      if (link?.kind !== 'bill') throw new Error('expected a bill')
      expect(link.bill.participants.find(p => p.id === link.personId)?.name).toBe('Alice')
    })

    it('opens the bill without a person when the position is past the end', async () => {
      const link = await readIncomingLink(withPerson(encodeBillHash(dinner), dinner.participants.length))
      expect(link).toMatchObject({ kind: 'bill', personId: null })
    })

    it('opens the bill without a person when the marker is garbled', async () => {
      const link = await readIncomingLink(`${encodeBillHash(dinner)}${PERSON_PARAM}two`)
      expect(link).toMatchObject({ kind: 'bill', personId: null })
    })

    it('reports a plain link as pointing at no one', async () => {
      expect(await readIncomingLink(encodeBillHash(dinner))).toMatchObject({ kind: 'bill', personId: null })
    })

    it('refuses a person who is not on the bill', () => {
      expect(() => personLinkUrl(dinner, 'nobody', base)).toThrow(RangeError)
    })
  })

  describe('telling whether a link holds the bill already open', () => {
    it('matches a bill opened from its own link, despite fresh ids', async () => {
      const opened = await decodeBillHash(encodeBillHash(dinner))
      expect(opened.participants[0].id).not.toBe(dinner.participants[0].id)
      expect(isSameBill(opened, dinner)).toBe(true)
    })

    it('ignores the blank item row', () => {
      const withoutBlank = { ...dinner, items: dinner.items.filter(i => i.id !== 'blank') }
      expect(isSameBill(withoutBlank, dinner)).toBe(true)
    })

    it.each<[string, (bill: BillState) => BillState]>([
      ['the bill name', b => ({ ...b, name: `${b.name} 2` })],
      ['a person name', b => ({ ...b, participants: b.participants.map((p, i) => (i === 0 ? { ...p, name: 'Alicia' } : p)) })],
      ['the order of people', b => ({ ...b, participants: [...b.participants].reverse() })],
      ['an item price', b => ({ ...b, items: b.items.map((it, i) => (i === 0 ? { ...it, price: '9.99' } : it)) })],
      ['who shares an item', b => ({ ...b, items: b.items.map((it, i) => (i === 0 ? { ...it, assignedTo: ['p0'] } : it)) })],
      ['whether an item is taxed', b => ({ ...b, items: b.items.map((it, i) => (i === 0 ? { ...it, taxable: false } : it)) })],
      ['the tax', b => ({ ...b, tax: '9%' })],
      ['the tip', b => ({ ...b, tip: '18%' })],
      ['a tip option', b => ({ ...b, tipBase: 'pre-tax' })],
      ['a fee', b => ({ ...b, additionalFees: b.additionalFees.slice(1) })],
      ['the payer mode', b => ({ ...b, payerMode: 'single' })],
      ['an amount paid', b => ({ ...b, amountPaid: { ...b.amountPaid, p1: '5' } })],
    ])('tells bills apart by %s', (_, change) => {
      expect(isSameBill(change(dinner), dinner)).toBe(false)
    })

    it('reports a link to the open bill as the same, with the person found in the open bill', async () => {
      const link = await readIncomingLink(withPerson(encodeBillHash(dinner), 2), () => dinner)
      expect(link).toEqual(expect.objectContaining({ kind: 'bill', sameAsCurrent: true, personId: 'p2' }))
    })

    it('reports a link to another bill as different, with the person found in the shared bill', async () => {
      const other = { ...dinner, tip: '15%' }
      const link = await readIncomingLink(withPerson(encodeBillHash(dinner), 2), () => other)
      expect(link).toMatchObject({ kind: 'bill', sameAsCurrent: false })
      if (link?.kind !== 'bill') throw new Error('expected a bill')
      expect(link.personId).toBe(link.bill.participants[2].id)
    })

    it('reports no link as the same when it is not given the open bill', async () => {
      expect(await readIncomingLink(encodeBillHash(dinner))).toMatchObject({ kind: 'bill', sameAsCurrent: false })
    })
  })

  describe('formats', () => {
    // Pinned links, one per format. Never edit these: they stand for links
    // already shared.
    const pinned = import.meta.glob<{ hash: string; bill: unknown }>('./fixtures/format*.json', {
      eager: true,
      import: 'default',
    })
    const formatNumbers = Object.keys(formats).map(Number)

    it('writes new links in the format for the current bill schema', () => {
      expect(
        formats[LATEST_LINK_FORMAT].SCHEMA_VERSION,
        'The bill schema changed: add a new link format in src/share/link/formats/ and make it the latest',
      ).toBe(CURRENT_BILL_VERSION)
      expect(Math.max(...formatNumbers)).toBe(LATEST_LINK_FORMAT)
    })

    it.each(formatNumbers)('format %i has a pinned link that still opens', async format => {
      const fixture = pinned[`./fixtures/format${format}.json`]
      expect(fixture, `Missing src/share/link/fixtures/format${format}.json`).toBeDefined()
      expect(fixture.hash.startsWith(`${BILL_HASH_PREFIX}${format}.`)).toBe(true)
      expect(byName(await decodeBillHash(fixture.hash))).toEqual(fixture.bill)
    })
  })

  describe('links it cannot open', () => {
    const good = encodeBillHash(dinner)

    it('asks for an update when the link is from a newer app', async () => {
      await expect(decodeBillHash(`${BILL_HASH_PREFIX}${LATEST_LINK_FORMAT + 1}.AAAA`)).rejects.toBeInstanceOf(NewerLinkError)
    })

    it.each([
      ['not a bill link', '#other'],
      ['no format number', `${BILL_HASH_PREFIX}abc`],
      ['format 0', `${BILL_HASH_PREFIX}0.${good.split('.')[1]}`],
      ['no data', `${BILL_HASH_PREFIX}1.`],
      ['bad characters', `${BILL_HASH_PREFIX}1.ab+c/`],
      ['random data', `${BILL_HASH_PREFIX}1.SGVsbG8gd29ybGQ`],
      ['truncated', good.slice(0, Math.floor(good.length * 0.6))],
      ['one character short', good.slice(0, -1)],
    ])('rejects %s as malformed', async (_, hash) => {
      await expect(decodeBillHash(hash)).rejects.toBeInstanceOf(MalformedLinkError)
    })
  })
})
