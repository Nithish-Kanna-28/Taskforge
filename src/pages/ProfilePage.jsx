import { useEffect, useState } from 'react';

function getInitials(name, email) {
  return (name || email || 'TF')
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export default function ProfilePage({ user, onSaveProfile }) {
  const [fullName, setFullName] = useState(user.user_metadata?.full_name || '');
  const [jobTitle, setJobTitle] = useState(user.user_metadata?.job_title || '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    setFullName(user.user_metadata?.full_name || '');
    setJobTitle(user.user_metadata?.job_title || '');
  }, [user]);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);

    try {
      await onSaveProfile({
        full_name: fullName.trim(),
        job_title: jobTitle.trim(),
      });
      setFeedback({ type: 'success', message: 'Your profile has been updated.' });
    } catch (error) {
      setFeedback({ type: 'error', message: error.message || 'We could not save your profile.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="profile-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your account</span>
          <h1>Profile &amp; settings</h1>
          <p>Keep your account details up to date.</p>
        </div>
      </div>

      <section className="profile-card">
        <div className="profile-card-heading">
          <div className="avatar avatar-large">
            {getInitials(fullName, user.email)}
          </div>
          <div>
            <h2>{fullName || 'Your profile'}</h2>
            <p>{user.email}</p>
          </div>
        </div>

        {feedback && (
          <div
            className={`notice ${feedback.type === 'error' ? 'notice-error' : 'notice-success'}`}
            role={feedback.type === 'error' ? 'alert' : 'status'}
          >
            {feedback.message}
          </div>
        )}

        <form className="profile-form" onSubmit={handleSubmit}>
          <label className="field-label">
            Full name
            <input
              autoComplete="name"
              maxLength={80}
              onChange={(event) => setFullName(event.target.value)}
              required
              type="text"
              value={fullName}
            />
          </label>
          <label className="field-label">
            Email address
            <input autoComplete="email" disabled type="email" value={user.email || ''} />
            <span className="field-help">Your sign-in email is managed by Supabase Authentication.</span>
          </label>
          <label className="field-label">
            Job title <span className="optional-label">Optional</span>
            <input
              autoComplete="organization-title"
              maxLength={80}
              onChange={(event) => setJobTitle(event.target.value)}
              placeholder="For example, Product designer"
              type="text"
              value={jobTitle}
            />
          </label>
          <div className="profile-form-footer">
            <span className="field-help">Profile details are stored with your authenticated account.</span>
            <button className="button button-primary" disabled={busy} type="submit">
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
