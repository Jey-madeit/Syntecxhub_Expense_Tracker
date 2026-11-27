import { useState } from 'react'
import { CircleDollarSign } from 'lucide-react'
import { signIn, signUp } from '../data/api.js'
import './LoginPage.css'

function LoginPage({ onAuthenticated, serviceError }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)
    try {
      const user = mode === 'login'
        ? await signIn({ email, password })
        : await signUp({ name, email, password })
      onAuthenticated(user)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card">
        <a className="auth-brand" href="/" aria-label="Pennywise">
          <span className="brand-mark"><CircleDollarSign size={20} strokeWidth={2.2} /></span>
          <span>Pennywise</span>
        </a>
        <p className="eyebrow">YOUR MONEY, MADE CLEAR</p>
        <h1>{mode === 'login' ? 'Welcome back.' : 'Create your account.'}</h1>
        <p className="auth-intro">
          {mode === 'login'
            ? 'Sign in to pick up where you left off.'
            : 'Create a personal account to start tracking your finances.'}
        </p>

        {(serviceError || error) && (
          <p className="auth-error" role="alert">{error || serviceError}</p>
        )}

        <form className="auth-form" onSubmit={submit}>
          {mode === 'register' && (
            <label>
              Full name
              <input
                autoComplete="name"
                maxLength="80"
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </label>
          )}
          <label>
            Email address
            <input
              autoComplete="email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label>
            Password
            <input
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength="12"
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
            {mode === 'register' && (
              <small>Use at least 12 characters. New accounts are regular users.</small>
            )}
          </label>
          <button className="auth-submit" disabled={isSubmitting} type="submit">
            {isSubmitting
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
          </button>
        </form>

        <p className="auth-switch">
          {mode === 'login' ? 'New to Pennywise?' : 'Already have an account?'}
          <button
            onClick={() => {
              setMode((current) => current === 'login' ? 'register' : 'login')
              setError('')
            }}
            type="button"
          >
            {mode === 'login' ? 'Create account' : 'Sign in'}
          </button>
        </p>
        <p className="auth-admin-note">
          Admin access is provisioned by your administrator. Registration always creates a user account.
        </p>
      </section>
    </main>
  )
}

export default LoginPage
