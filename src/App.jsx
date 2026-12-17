import { useState } from 'react';
import AppLayout from './components/AppLayout.jsx';
import { useAuth } from './context/AuthContext.jsx';
import AuthPage from './pages/AuthPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ProjectWorkspace from './pages/ProjectWorkspace.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import WorkspacePlaceholder from './pages/WorkspacePlaceholder.jsx';
import MessagesPage from './pages/MessagesPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import MyTasksPage from './pages/MyTasksPage.jsx';
import TeamPage from './pages/TeamPage.jsx';
import { supabaseConfigured } from './lib/supabase.js';

function LoadingScreen() {
  return (
    <main className="loading-screen" aria-live="polite">
      <div className="brand-mark loading-mark" aria-hidden="true">
        <span />
        <span />
      </div>
      <p>Getting your workspace ready…</p>
    </main>
  );
}

export default function App() {
  const { user, loading, authError, signIn, signUp, signOut, updateProfile } = useAuth();
  const [activePage, setActivePage] = useState('Dashboard');
  const [selectedProject, setSelectedProject] = useState(null);
  const [workspaceReturnPage, setWorkspaceReturnPage] = useState('Projects');
  const [workspaceFocus, setWorkspaceFocus] = useState(null);
  const [signOutError, setSignOutError] = useState('');

  function openProjectWorkspace(project, focusSection = null) {
    setSelectedProject(project);
    setWorkspaceReturnPage(activePage);
    setWorkspaceFocus(focusSection);
    setActivePage('Project workspace');
  }

  async function handleSignOut() {
    setSignOutError('');

    try {
      await signOut();
    } catch (error) {
      setSignOutError(error.message || 'We could not sign you out. Please try again.');
    }
  }

  if (loading) return <LoadingScreen />;

  if (!user) {
    return (
      <AuthPage
        authError={authError}
        configured={supabaseConfigured}
        onSignIn={signIn}
        onSignUp={signUp}
      />
    );
  }

  return (
    <AppLayout
      activePage={activePage}
      onNavigate={setActivePage}
      onSignOut={handleSignOut}
      signOutError={signOutError}
      user={user}
    >
      {activePage === 'Dashboard' && <DashboardPage onNavigate={setActivePage} user={user} />}
      {activePage === 'Projects' && (
        <ProjectsPage
          onOpenProject={openProjectWorkspace}
          user={user}
        />
      )}
      {activePage === 'Project workspace' && selectedProject && (
        <ProjectWorkspace
          focusSection={workspaceFocus}
          onBack={() => setActivePage(workspaceReturnPage)}
          project={selectedProject}
          user={user}
        />
      )}
      {activePage === 'Messages' && <MessagesPage user={user} />}
      {activePage === 'Notifications' && <NotificationsPage user={user} />}
      {activePage === 'My Tasks' && (
        <MyTasksPage onOpenProject={openProjectWorkspace} user={user} />
      )}
      {activePage === 'Team' && (
        <TeamPage onOpenProject={openProjectWorkspace} user={user} />
      )}
      {activePage === 'Profile & settings' && (
        <ProfilePage onSaveProfile={updateProfile} user={user} />
      )}
      {![
        'Dashboard',
        'Projects',
        'Project workspace',
        'Messages',
        'Notifications',
        'My Tasks',
        'Team',
        'Profile & settings',
      ].includes(activePage) && (
        <WorkspacePlaceholder page={activePage} />
      )}
    </AppLayout>
  );
}
