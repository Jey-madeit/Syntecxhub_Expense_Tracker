import { ArrowRightFromLine, ShieldCheck } from 'lucide-react'
import { currency } from '../data/finance.js'
import './ProfilePage.css'

const currencyCode = currency.resolvedOptions().currency
const currencyNames = {
  GHS: 'Ghanaian Cedi',
  USD: 'US Dollar',
}

function ProfilePage({ user, onLogout }) {
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
  const roleName = user.role === 'admin' ? 'Administrator' : 'Personal'
  const profileDetails = [
    { label: 'Full name', value: user.name },
    { label: 'Email address', value: user.email },
    { label: 'Account type', value: roleName },
    {
      label: 'Preferred currency',
      value: `${currencyCode} — ${currencyNames[currencyCode] || currencyCode}`,
    },
  ]

  return (
    <div className="page-view profile-page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">YOUR ACCOUNT</p>
          <h1>Your profile.</h1>
          <p className="page-subtitle">Your personal details and account information.</p>
        </div>
      </section>

      <section className="profile-hero panel">
        <span className="profile-avatar-large" aria-hidden="true">{initials}</span>
        <div className="profile-hero-copy">
          <h2>{user.name}</h2>
          <p>{user.email}</p>
          <span className="profile-account-badge">{roleName}</span>
        </div>
        <button className="profile-signout" onClick={onLogout} type="button">
          <ArrowRightFromLine size={15} aria-hidden="true" /> Sign out
        </button>
      </section>

      <section className="profile-details-panel panel" aria-labelledby="profile-details-heading">
        <div className="panel-heading">
          <div>
            <h2 id="profile-details-heading">Personal information</h2>
            <p>Details associated with your Pennywise account.</p>
          </div>
        </div>
        <dl className="profile-details-grid">
          {profileDetails.map(({ label, value }) => (
            <div className="profile-detail" key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="profile-security panel">
        <span className="security-icon" aria-hidden="true"><ShieldCheck size={17} /></span>
        <div>
          <h2>Your account is looking good</h2>
          <p>Your profile is ready to help you keep track of your finances.</p>
        </div>
      </section>
    </div>
  )
}

export default ProfilePage
