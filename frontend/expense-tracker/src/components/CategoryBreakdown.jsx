import { currency } from '../data/finance.js'

const colors = ['#1e3a8a', '#10b981', '#f59e0b', '#93a4c4', '#0d9488', '#f97316']

function CategoryBreakdown({
  categoryTotals,
  expenses,
  limit,
  emptyMessage = 'Add an expense to see your spending breakdown.',
}) {
  const displayedCategories = limit ? categoryTotals.slice(0, limit) : categoryTotals

  return (
    <div className="category-list">
      {displayedCategories.length ? displayedCategories.map(([category, total], index) => {
        const share = expenses ? (total / expenses) * 100 : 0
        const color = colors[index % colors.length]
        return (
          <div className="category-item" key={category}>
            <div className="category-item-top">
              <span className="category-name">
                <i style={{ backgroundColor: color }} />
                {category}
              </span>
              <strong>{currency.format(total)}</strong>
            </div>
            <div className="category-track">
              <span style={{ width: `${share}%`, backgroundColor: color }} />
            </div>
          </div>
        )
      }) : <p className="list-message">{emptyMessage}</p>}
    </div>
  )
}

export default CategoryBreakdown
