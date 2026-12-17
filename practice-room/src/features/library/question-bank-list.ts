export type BankSortMode =
  | 'default'
  | 'title-asc'
  | 'title-desc'
  | 'questions-desc'
  | 'questions-asc'

export type BankListEntry = {
  key: string
  bank: {
    title: string
    questions: readonly unknown[]
  }
  isPlatformBank: boolean
}

export type BankPage<T> = {
  entries: T[]
  page: number
  totalPages: number
  startIndex: number
}

export type BankPageItem = {
  key: string
  page: number | null
}

export const BANK_PAGE_SIZE = 12

const titleCollator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base'
})

function compareDefault<T extends BankListEntry>(
  left: T,
  right: T,
  activeBankKey: string | null,
  originalOrder: ReadonlyMap<string, number>
): number {
  const rank = (entry: T): number => {
    if (entry.key === activeBankKey) return 0
    return entry.isPlatformBank ? 2 : 1
  }
  return rank(left) - rank(right)
    || (originalOrder.get(left.key) ?? 0) - (originalOrder.get(right.key) ?? 0)
}

export function sortBankEntries<T extends BankListEntry>(
  entries: readonly T[],
  mode: BankSortMode,
  activeBankKey: string | null
): T[] {
  const originalOrder = new Map(entries.map((entry, index) => [entry.key, index]))
  return [...entries].sort((left, right) => {
    const defaultOrder = (): number =>
      compareDefault(left, right, activeBankKey, originalOrder)
    const titleOrder = titleCollator.compare(
      left.bank.title.trim(),
      right.bank.title.trim()
    )

    if (mode === 'default') return defaultOrder()
    if (mode === 'title-asc' || mode === 'title-desc') {
      const order = mode === 'title-desc' ? -titleOrder : titleOrder
      return order || defaultOrder()
    }

    const questionOrder = left.bank.questions.length - right.bank.questions.length
    const order = mode === 'questions-asc' ? questionOrder : -questionOrder
    return order || titleOrder || defaultOrder()
  })
}

function normalizedPageSize(pageSize: number): number {
  return Number.isInteger(pageSize) && pageSize > 0 ? pageSize : BANK_PAGE_SIZE
}

export function paginateBankEntries<T>(
  entries: readonly T[],
  requestedPage: number,
  pageSize = BANK_PAGE_SIZE
): BankPage<T> {
  const size = normalizedPageSize(pageSize)
  const totalPages = Math.max(1, Math.ceil(entries.length / size))
  const safeRequestedPage = Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 1
  const page = Math.min(Math.max(1, safeRequestedPage), totalPages)
  const startIndex = (page - 1) * size
  return {
    entries: entries.slice(startIndex, startIndex + size),
    page,
    totalPages,
    startIndex
  }
}

export function buildBankPageItems(currentPage: number, totalPages: number): BankPageItem[] {
  const total = Math.max(1, Math.trunc(totalPages))
  const current = Math.min(Math.max(1, Math.trunc(currentPage)), total)
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => ({
      key: `page-${index + 1}`,
      page: index + 1
    }))
  }

  const pages = [...new Set([
    1,
    total,
    current - 1,
    current,
    current + 1
  ])].filter((page) => page >= 1 && page <= total).sort((left, right) => left - right)
  const items: BankPageItem[] = []
  for (const page of pages) {
    const previousPage = items.at(-1)?.page
    if (previousPage && page - previousPage > 1) {
      items.push({ key: `ellipsis-${previousPage}`, page: null })
    }
    items.push({ key: `page-${page}`, page })
  }
  return items
}
