import { useState } from 'react';

export default function AuthPage({ onSignIn, onSignUp, authError, configured }) {
  const [mode, setMode] = useState('sign-in');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const isSignUp = mode === 'sign-up';

  async function handleSubmit(event) {
    event.preventDefault();
    setFeedback(null);
    setBusy(true);

    try {
      if (isSignUp) {
        const data = await onSignUp(email.trim(), password, fullName.trim());

        if (!data.session) {
          setFeedback({
            type: 'success',
            message: 'Your account is ready. Check your email to confirm it, then sign in.',
          });
        }
      } else {
        await onSignIn(email.trim(), password);
      }
    } catch (error) {
      setFeedback({ type: 'error', message: error.message || 'We could not complete that request.' });
    } finally {
      setBusy(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setFeedback(null);
  }

  return (
    <main className="auth-page">
      <section className="auth-story">
        <div className="auth-story-content">
          <div className="brand-lockup auth-brand">
            <div className="brand-mark" aria-hidden="true">
              <span />
              <span />
            </div>
            <div>
              <span className="brand-name">taskforge</span>
              <span className="brand-tagline">Make good work happen.</span>
            </div>
          </div>

          <div className="story-copy">
            <span className="eyebrow">A calmer way to work together</span>
            <h1>Good work starts with a clear plan.</h1>
            <p>
              Bring your projects and your people together. Make space for focused work,
              thoughtful collaboration, and progress you can see.
            </p>
          </div>

          <div className="story-note">
            <span className="story-note-mark" aria-hidden="true">“</span>
            <p>Plan. Collaborate. Get things done.</p>
          </div>
        </div>
        <div className="auth-story-decoration" aria-hidden="true">
          <div className="decoration-circle decoration-circle-one" />
          <div className="decoration-circle decoration-circle-two" />
          <div className="decoration-line" />
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <span className="eyebrow auth-eyebrow">{isSignUp ? 'Get started' : 'Welcome back'}</span>
          <h2>{isSignUp ? 'Create your account' : 'Sign in to Taskforge'}</h2>
          <p className="auth-intro">
            {isSignUp
              ? 'A little structure makes room for great work.'
              : 'Pick up where you and your team left off.'}
          </p>

          {!configured && (
            <div className="notice notice-warning" role="status">
              <strong>Connect your Supabase project to enable authentication.</strong>
              <span>
                Copy <code>.env.example</code> to <code>.env</code>, add your project URL and
                anon key, then restart the development server.
              </span>
            </div>
          )}
          {authError && <div className="notice notice-error" role="alert">{authError}</div>}
          {feedback && (
            <div
              className={`notice ${feedback.type === 'error' ? 'notice-error' : 'notice-success'}`}
              role={feedback.type === 'error' ? 'alert' : 'status'}
            >
              {feedback.message}
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignUp && (
              <label className="field-label">
                Full name
                <input
                  autoComplete="name"
                  maxLength={80}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Your name"
                  required
                  type="text"
                  value={fullName}
                />
              </label>
            )}
            <label className="field-label">
              Email address
              <input
                autoComplete="email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
                type="email"
                value={email}
              />
            </label>
            <label className="field-label">
              Password
              <input
                autoComplete={isSignUp ? 'new-password' : 'current-password'}
                minLength={8}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                required
                type="password"
                value={password}
              />
            </label>

            <button className="button button-primary auth-submit" disabled={busy || !configured} type="submit">
              {busy ? 'Please wait…' : isSignUp ? 'Create account' : 'Sign in'}
            </button>
          </form>

          <p className="auth-switch">
            {isSignUp ? 'Already have an account?' : 'New to Taskforge?'}{' '}
            <button
              className="text-button"
              onClick={() => switchMode(isSignUp ? 'sign-in' : 'sign-up')}
              type="button"
            >
              {isSignUp ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </div>
        <p className="auth-footer">A little more focus. A little less friction.</p>
      </section>
    </main>
  );
}
