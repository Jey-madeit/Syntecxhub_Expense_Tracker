export const categories = [
  'Food & Dining',
  'Transport',
  'Shopping',
  'Bills & Utilities',
  'Health',
  'Entertainment',
  'Income',
  'Other',
]

export const categoryIcons = {
  'Food & Dining': '\u{1F374}',
  Transport: '\u{1F687}',
  Shopping: '\u{1F6CD}',
  'Bills & Utilities': '\u{1F4B8}',
  Health: '\u{1F980}',
  Entertainment: '\u{1F3AA}',
  Income: '\u{1F4B0}',
  Other: '\u{1F3A7}',
}

export const currency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'GHS',
})

export const dateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

export function getLocalDateString(date = new Date()) {
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function getLocalMonthString(date = new Date()) {
  return getLocalDateString(date).slice(0, 7)
}
