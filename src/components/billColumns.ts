import { useLayoutEffect, type RefObject } from 'react'

// The wide items table shares its column positions with the wide tax, tip,
// and fees table below it, so fee names line up with item descriptions, fee
// amounts with item prices, and the remove buttons with each other.
//
// The items table keeps the browser's automatic layout, which sizes its
// columns from their content and the number of people. Rather than copy that
// layout, it publishes the widths it ends up with as CSS custom properties on
// the page, and the fees table (a fixed layout) uses them for its columns.

/** The custom properties, each holding a width in px. */
export const BILL_COLUMN_VAR = {
  table: '--bill-table-width',
  handle: '--bill-col-handle',
  name: '--bill-col-name',
  price: '--bill-col-price',
  remove: '--bill-col-remove',
} as const

/** A CSS width that follows a published column, with a fallback until it's set. */
export function billColumnWidth(name: keyof typeof BILL_COLUMN_VAR, fallback: string): string {
  return `var(${BILL_COLUMN_VAR[name]}, ${fallback})`
}

/**
 * Publishes the widths of the items table's handle, name, price, and remove
 * columns, and of the table itself, whenever any of them changes. `deps`
 * should change whenever the table's columns might move without resizing the
 * table, such as when people are added or removed.
 */
export function usePublishBillColumns(tableRef: RefObject<HTMLTableElement | null>, deps: unknown[]): void {
  useLayoutEffect(() => {
    const table = tableRef.current
    const cells = table?.tHead?.rows[0]?.cells
    if (!table || !cells || cells.length < 4) return
    const handle = cells[0]
    const name = cells[1]
    const price = cells[2]
    const remove = cells[cells.length - 1]
    const style = document.documentElement.style
    const px = (el: Element) => `${el.getBoundingClientRect().width}px`

    function publish() {
      style.setProperty(BILL_COLUMN_VAR.table, px(table!))
      style.setProperty(BILL_COLUMN_VAR.handle, px(handle))
      style.setProperty(BILL_COLUMN_VAR.name, px(name))
      style.setProperty(BILL_COLUMN_VAR.price, px(price))
      style.setProperty(BILL_COLUMN_VAR.remove, px(remove))
    }

    publish()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish)
    for (const el of [table, handle, name, price, remove]) observer?.observe(el)
    return () => {
      observer?.disconnect()
      for (const v of Object.values(BILL_COLUMN_VAR)) style.removeProperty(v)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller lists what moves the columns
  }, deps)
}
