import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const emptyDashboard = {
  projects: [],
  totalTasks: 0,
  completedTasks: 0,
  inProgressTasks: 0,
  pendingTasks: 0,
  completionRate: 0,
  recentActivity: [],
  upcomingTasks: [],
};

const taskStatusLabels = {
  todo: 'To Do',
  in_progress: 'In Progress',
  completed: 'Completed',
};
const PAGE_SIZE = 500;

async function loadAllRows(buildPage) {
  const rows = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await buildPage(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;

    const page = data || [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

function getLocalDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDate(date) {
  if (!date) return 'No date';
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimestamp(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function createActivity(projects, tasks, messages, files) {
  const projectNames = new Map(projects.map((project) => [project.id, project.name]));
  const activity = [];

  for (const project of projects) {
    const updated = new Date(project.updated_at) > new Date(project.created_at);
    activity.push({
      id: `project-${project.id}`,
      type: 'project',
      title: updated ? 'Project updated' : 'Project created',
      detail: project.name,
      timestamp: updated ? project.updated_at : project.created_at,
    });
  }

  for (const task of tasks) {
    const updated = new Date(task.updated_at) > new Date(task.created_at);
    activity.push({
      id: `task-${task.id}`,
      type: 'task',
      title: updated ? 'Task updated' : 'Task added',
      detail: `${task.title} · ${projectNames.get(task.project_id) || 'Project'} · ${taskStatusLabels[task.status] || task.status}`,
      timestamp: updated ? task.updated_at : task.created_at,
    });
  }

  for (const message of messages) {
    activity.push({
      id: `message-${message.id}`,
      type: 'message',
      title: 'Message posted',
      detail: projectNames.get(message.project_id) || 'Project conversation',
      timestamp: message.created_at,
    });
  }

  for (const file of files) {
    activity.push({
      id: `file-${file.id}`,
      type: 'file',
      title: 'File shared',
      detail: `${file.file_name} · ${projectNames.get(file.project_id) || 'Project'}`,
      timestamp: file.created_at,
    });
  }

  return activity
    .sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp))
    .slice(0, 7);
}

function getUpcomingTasks(tasks, projects) {
  const today = getLocalDateKey(new Date());
  const projectNames = new Map(projects.map((project) => [project.id, project.name]));

  return tasks
    .filter((task) => task.status !== 'completed' && task.due_date && task.due_date >= today)
    .sort((left, right) => (
      left.due_date.localeCompare(right.due_date)
      || left.title.localeCompare(right.title)
    ))
    .slice(0, 5)
    .map((task) => ({
      ...task,
      projectName: projectNames.get(task.project_id) || 'Project',
    }));
}

function LoadingState() {
  return (
    <div className="dashboard-state" role="status">
      <span className="dashboard-state-mark" aria-hidden="true" />
      <p>Loading your project overview…</p>
    </div>
  );
}

export default function DashboardPage({ user, onNavigate }) {
  const firstName = user.user_metadata?.full_name?.trim().split(/\s+/)[0] || 'there';
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!supabase) {
      setDashboard(null);
      setError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const projects = await loadAllRows((from, to) => supabase
        .from('projects')
        .select('id, name, created_at, updated_at')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to));

      if (!projects.length) {
        setDashboard(emptyDashboard);
        return;
      }

      const [tasks, messagesResult, filesResult] = await Promise.all([
        loadAllRows((from, to) => supabase
          .from('tasks')
          .select('id, project_id, title, status, due_date, created_at, updated_at')
          .order('id', { ascending: true })
          .range(from, to)),
        supabase
          .from('project_messages')
          .select('id, project_id, created_at')
          .order('created_at', { ascending: false })
          .limit(10),
        supabase
          .from('project_files')
          .select('id, project_id, file_name, created_at')
          .order('created_at', { ascending: false })
          .limit(10),
      ]);

      if (messagesResult.error) throw messagesResult.error;
      if (filesResult.error) throw filesResult.error;

      const completedTasks = tasks.filter((task) => task.status === 'completed').length;
      const inProgressTasks = tasks.filter((task) => task.status === 'in_progress').length;
      const pendingTasks = tasks.filter((task) => task.status === 'todo').length;

      setDashboard({
        projects,
        totalTasks: tasks.length,
        completedTasks,
        inProgressTasks,
        pendingTasks,
        completionRate: tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0,
        recentActivity: createActivity(
          projects,
          tasks,
          messagesResult.data || [],
          filesResult.data || [],
        ),
        upcomingTasks: getUpcomingTasks(tasks, projects),
      });
    } catch (loadError) {
      setDashboard(null);
      setError(loadError.message || 'We could not load your dashboard.');
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const metrics = dashboard
    ? [
      { label: 'Projects', value: dashboard.projects.length, tone: 'projects' },
      { label: 'Total tasks', value: dashboard.totalTasks, tone: 'tasks' },
      { label: 'Completed', value: dashboard.completedTasks, tone: 'completed' },
      { label: 'In progress', value: dashboard.inProgressTasks, tone: 'in-progress' },
      { label: 'Pending', value: dashboard.pendingTasks, tone: 'pending' },
    ]
    : [];

  return (
    <div className="dashboard-page">
      <div className="page-heading dashboard-page-heading">
        <div>
          <span className="eyebrow">Your workspace</span>
          <h1>Good to see you, {firstName}.</h1>
          <p>A clear view of shared projects, tasks, and what needs attention.</p>
        </div>
        <button
          className="button button-secondary dashboard-refresh"
          disabled={loading}
          onClick={loadDashboard}
          type="button"
        >
          {loading ? 'Updating…' : 'Refresh overview'}
        </button>
      </div>

      {error && (
        <div className="dashboard-error notice notice-error" role="alert">
          <span>{error}</span>
          <button className="text-button" disabled={loading} onClick={loadDashboard} type="button">
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <LoadingState />
      ) : dashboard && (
        <>
          <section className="welcome-card dashboard-welcome-card">
            <div className="welcome-copy">
              <span className="welcome-kicker">A thoughtful overview</span>
              <h2>Your projects, in focus.</h2>
              <p>
                Track progress across {dashboard.projects.length} project
                {dashboard.projects.length === 1 ? '' : 's'} and keep the next deadline in view.
              </p>
              <button
                className="button button-secondary"
                onClick={() => onNavigate('Projects')}
                type="button"
              >
                View projects <span aria-hidden="true">→</span>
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

          {dashboard.projects.length === 0 ? (
            <section className="dashboard-empty-banner">
              <div>
                <h2>No projects yet</h2>
                <p>Create a project or join a team to see its tasks and activity here.</p>
              </div>
              <button
                className="button button-primary"
                onClick={() => onNavigate('Projects')}
                type="button"
              >
                Go to projects
              </button>
            </section>
          ) : dashboard.totalTasks === 0 ? (
            <section className="dashboard-empty-banner">
              <div>
                <h2>Your projects are ready for tasks</h2>
                <p>There are no tasks in your accessible projects yet.</p>
              </div>
              <button
                className="button button-secondary"
                onClick={() => onNavigate('Projects')}
                type="button"
              >
                View projects
              </button>
            </section>
          ) : null}

          <section aria-label="Workspace statistics" className="dashboard-summary-grid">
            {metrics.map((metric) => (
              <article className={`dashboard-stat-card dashboard-stat-${metric.tone}`} key={metric.label}>
                <span className="dashboard-stat-label">{metric.label}</span>
                <strong>{metric.value}</strong>
              </article>
            ))}
          </section>

          <section aria-labelledby="dashboard-progress-title" className="dashboard-progress-card">
            <div className="dashboard-progress-heading">
              <div>
                <span className="eyebrow">Across your projects</span>
                <h2 id="dashboard-progress-title">Overall task completion</h2>
              </div>
              <strong>{dashboard.completionRate}%</strong>
            </div>
            <div
              aria-label={`Overall task completion: ${dashboard.completionRate}%`}
              className="progress-track dashboard-progress-track"
              role="img"
            >
              <span style={{ width: `${dashboard.completionRate}%` }} />
            </div>
            <p>
              {dashboard.totalTasks
                ? `${dashboard.completedTasks} of ${dashboard.totalTasks} tasks completed`
                : 'No tasks to calculate progress yet.'}
            </p>
          </section>

          <div className="dashboard-content-grid">
            <section aria-labelledby="dashboard-activity-title" className="dashboard-panel">
              <div className="dashboard-panel-heading">
                <div>
                  <span className="eyebrow">What’s moving</span>
                  <h2 id="dashboard-activity-title">Recent activity</h2>
                </div>
                <span className="dashboard-panel-note">Across your projects</span>
              </div>
              {dashboard.recentActivity.length === 0 ? (
                <p className="dashboard-panel-empty">Project activity will appear here as work gets underway.</p>
              ) : (
                <ul className="dashboard-activity-list">
                  {dashboard.recentActivity.map((activity) => (
                    <li className="dashboard-activity-item" key={activity.id}>
                      <span className={`dashboard-activity-mark activity-${activity.type}`} aria-hidden="true" />
                      <div className="dashboard-activity-copy">
                        <strong>{activity.title}</strong>
                        <span>{activity.detail}</span>
                      </div>
                      <time dateTime={activity.timestamp}>{formatTimestamp(activity.timestamp)}</time>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="dashboard-deadlines-title" className="dashboard-panel">
              <div className="dashboard-panel-heading">
                <div>
                  <span className="eyebrow">Plan ahead</span>
                  <h2 id="dashboard-deadlines-title">Upcoming deadlines</h2>
                </div>
                <button
                  className="dashboard-panel-link"
                  onClick={() => onNavigate('My Tasks')}
                  type="button"
                >
                  My tasks <span aria-hidden="true">→</span>
                </button>
              </div>
              {dashboard.upcomingTasks.length === 0 ? (
                <p className="dashboard-panel-empty">
                  {dashboard.totalTasks
                    ? 'No upcoming deadlines. Overdue and completed tasks are not shown here.'
                    : 'Task deadlines will appear here when tasks are added.'}
                </p>
              ) : (
                <ul className="dashboard-deadline-list">
                  {dashboard.upcomingTasks.map((task) => (
                    <li className="dashboard-deadline-item" key={task.id}>
                      <span className="dashboard-deadline-date">{formatDate(task.due_date)}</span>
                      <div>
                        <strong>{task.title}</strong>
                        <span>{task.projectName} · {taskStatusLabels[task.status] || task.status}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
