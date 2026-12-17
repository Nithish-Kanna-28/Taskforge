export default function DashboardPage({ user, onNavigate }) {
  const firstName = user.user_metadata?.full_name?.trim().split(/\s+/)[0] || 'there';

  return (
    <div className="dashboard-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your workspace</span>
          <h1>Good to see you, {firstName}.</h1>
          <p>Your place to bring plans, people, and progress together.</p>
        </div>
        <span className="today-label">
          <span className="status-dot" />
          Workspace ready
        </span>
      </div>

      <section className="welcome-card">
        <div className="welcome-copy">
          <span className="welcome-kicker">A thoughtful start</span>
          <h2>Make room for the work that matters.</h2>
          <p>
            Your account is set up. As you build out your workspace, projects and team
            activity will have a home here.
          </p>
          <button className="button button-secondary" onClick={() => onNavigate('Profile & settings')} type="button">
            Set up your profile
            <span aria-hidden="true">→</span>
          </button>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="art-sun" />
          <div className="art-hill art-hill-back" />
          <div className="art-hill art-hill-front" />
          <div className="art-stem" />
          <div className="art-leaf art-leaf-left" />
          <div className="art-leaf art-leaf-right" />
        </div>
      </section>

      <section className="dashboard-lower">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Your next steps</span>
            <h2>Build your workspace</h2>
          </div>
          <span className="section-note">The essentials, one step at a time</span>
        </div>

        <div className="setup-grid">
          <button className="setup-card" onClick={() => onNavigate('Projects')} type="button">
            <span className="setup-number">01</span>
            <span className="setup-card-title">Bring a project into focus</span>
            <span className="setup-card-copy">Organize work around a shared goal.</span>
            <span className="setup-arrow" aria-hidden="true">↗</span>
          </button>
          <button className="setup-card" onClick={() => onNavigate('Team')} type="button">
            <span className="setup-number">02</span>
            <span className="setup-card-title">Make it a team effort</span>
            <span className="setup-card-copy">Give everyone a clear place to contribute.</span>
            <span className="setup-arrow" aria-hidden="true">↗</span>
          </button>
          <button className="setup-card" onClick={() => onNavigate('My Tasks')} type="button">
            <span className="setup-number">03</span>
            <span className="setup-card-title">Turn plans into progress</span>
            <span className="setup-card-copy">Keep the next useful step in view.</span>
            <span className="setup-arrow" aria-hidden="true">↗</span>
          </button>
        </div>
      </section>
    </div>
  );
}
