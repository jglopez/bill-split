// The column grid the wide items table and the wide tax, tip, and fees table
// share, so fee names line up with item descriptions and fee amounts with item
// prices. Both tables use a fixed layout: the columns named here keep their
// widths, and the columns between price and remove (taxable, people, and
// "all" for items; options for fees) take what's left. With the automatic
// layout, a browser hands spare width to every column, so the two tables
// would drift apart as the number of people changes.

export const BILL_COLUMN = {
  handle: 'w-6',
  name: 'w-[35%]',
  price: 'w-20',
  remove: 'w-8',
} as const

/**
 * The minimum width of both tables for a bill with this many people. It
 * leaves each person's column room for a checkbox and its share; a narrower
 * window scrolls the tables sideways instead of squeezing them. Both tables
 * use the same value, or they'd line up only while the window is wide enough.
 */
export function billTableMinWidth(participantCount: number): string {
  // Everything but the name column: handle, price, taxable, "all", remove
  // (1.5 + 5 + 3.5 + 3 + 2 rem), plus each person's column. The name column
  // takes 35%, so the rest is 65% of the table.
  return `max(500px, calc((15rem + ${participantCount} * 4.5rem) / 0.65))`
}
