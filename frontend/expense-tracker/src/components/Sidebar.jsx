import {
  ArrowRightFromLine,
  CircleDollarSign,
  LayoutDashboard,
  Lightbulb,
  PiggyBank,
  ReceiptText,
  UserRound,
} from 'lucide-react'

const navigation = [
  { path: '/', label: 'Overview', icon: LayoutDashboard },
  { path: '/transactions', label: 'Transactions', icon: ReceiptText },
  { path: '/budgets', label: 'Budgets', icon: PiggyBank },
  { path: '/profile', label: 'Profile', icon: UserRound },
]

function Sidebar({ activePage, onNavigate, currentUser, onLogout }) {
  const initials = currentUser?.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'U'

  return (
    <aside className="sidebar">
      <a
        className="brand"
        href="/"
        aria-label="Pennywise home"
        onClick={(event) => onNavigate(event, '/')}
      >
        <span className="brand-mark"><CircleDollarSign size={20} strokeWidth={2.2} /></span>
        <span>Pennywise</span>
      </a>

      <p className="nav-label">WORKSPACE</p>
      <nav className="main-nav" aria-label="Main navigation">
        {navigation.map(({ path, label, icon: Icon }) => (
          <a
            className={activePage === path ? 'nav-link active' : 'nav-link'}
            href={path}
            key={path}
            onClick={(event) => onNavigate(event, path)}
            aria-current={activePage === path ? 'page' : undefined}
            aria-label={label}
          >
            <span className="nav-icon" aria-hidden="true"><Icon size={18} /></span>
            <span>{label}</span>
          </a>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-tip">
          <span className="tip-icon" aria-hidden="true"><Lightbulb size={15} /></span>
          <p className="tip-title">Small steps add up</p>
          <p className="tip-copy">You’re building great money habits. Keep it going!</p>
        </div>
        <a
          className="profile-button"
          href="/profile"
          aria-label="Your profile"
          aria-current={activePage === '/profile' ? 'page' : undefined}
          onClick={(event) => onNavigate(event, '/profile')}
        >
          <span className="avatar">{initials}</span>
          <span className="profile-details">
            <strong>{currentUser.name}</strong>
            <span>{currentUser.role === 'admin' ? 'Administrator' : 'Personal account'}</span>
          </span>
        </a>
        <button className="logout-button" type="button" onClick={onLogout}>
          <ArrowRightFromLine size={15} aria-hidden="true" /> Sign out
        </button>
      </div>
    </aside>
  )
}

export default Sidebar
