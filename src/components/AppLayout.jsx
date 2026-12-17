import { useState } from 'react';
import Icon from './Icon.jsx';

const navigation = [
  { label: 'Dashboard', icon: 'dashboard', group: 'Workspace' },
  { label: 'Projects', icon: 'projects', group: 'Workspace' },
  { label: 'My Tasks', icon: 'tasks', group: 'Workspace' },
  { label: 'Team', icon: 'team', group: 'Workspace' },
  { label: 'Messages', icon: 'messages', group: 'Collaboration' },
  { label: 'Notifications', icon: 'notifications', group: 'Collaboration' },
];

function getInitials(name, email) {
  const value = name || email || 'TF';
  return value
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export default function AppLayout({
  activePage,
  user,
  onNavigate,
  onSignOut,
  signOutError,
  children,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const fullName = user.user_metadata?.full_name || user.email;
  const initials = getInitials(user.user_metadata?.full_name, user.email);

  function navigateTo(page) {
    onNavigate(page);
    setMenuOpen(false);
  }

  return (
    <div className="app-shell">
      {menuOpen && (
        <button
          aria-label="Close navigation menu"
          className="sidebar-backdrop"
          onClick={() => setMenuOpen(false)}
          type="button"
        />
      )}

      <aside className={`sidebar${menuOpen ? ' sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <span />
            <span />
          </div>
          <div>
            <span className="brand-name">taskforge</span>
            <span className="brand-tagline">Make good work happen.</span>
          </div>
          <button
            aria-label="Close navigation menu"
            className="icon-button sidebar-close"
            onClick={() => setMenuOpen(false)}
            type="button"
          >
            <Icon name="close" />
          </button>
        </div>

        <nav aria-label="Main navigation" className="sidebar-navigation">
          {['Workspace', 'Collaboration'].map((group) => (
            <div className="nav-group" key={group}>
              <p className="nav-heading">{group}</p>
              {navigation
                .filter((item) => item.group === group)
                .map((item) => (
                  <button
                    aria-current={activePage === item.label ? 'page' : undefined}
                    className={`nav-link${activePage === item.label ? ' nav-link-active' : ''}`}
                    key={item.label}
                    onClick={() => navigateTo(item.label)}
                    type="button"
                  >
                    <Icon name={item.icon} />
                    <span>{item.label}</span>
                  </button>
                ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <p className="nav-heading">Your account</p>
          <button
            aria-current={activePage === 'Profile & settings' ? 'page' : undefined}
            className={`nav-link${activePage === 'Profile & settings' ? ' nav-link-active' : ''}`}
            onClick={() => navigateTo('Profile & settings')}
            type="button"
          >
            <Icon name="settings" />
            <span>Profile &amp; settings</span>
          </button>

          <div className="sidebar-user">
            <div className="avatar avatar-sidebar">{initials}</div>
            <div className="sidebar-user-info">
              <span className="sidebar-user-name">{fullName}</span>
              <span className="sidebar-user-email">{user.email}</span>
            </div>
            <button
              aria-label="Sign out"
              className="icon-button sign-out-button"
              onClick={onSignOut}
              title="Sign out"
              type="button"
            >
              <Icon name="logout" size={18} />
            </button>
          </div>
          {signOutError && <p className="sidebar-error" role="alert">{signOutError}</p>}
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <button
            aria-label="Open navigation menu"
            className="icon-button menu-button"
            onClick={() => setMenuOpen(true)}
            type="button"
          >
            <Icon name="menu" />
          </button>
          <div className="topbar-context">
            <span className="topbar-workspace">My workspace</span>
            <span className="topbar-divider">/</span>
            <span className="topbar-current">{activePage}</span>
          </div>
          <button
            aria-label="Open profile and settings"
            className="topbar-avatar avatar"
            onClick={() => navigateTo('Profile & settings')}
            type="button"
          >
            {initials}
          </button>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
