import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const taskStatuses = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
];
const taskPriorities = ['low', 'medium', 'high'];
const priorityRank = { low: 1, medium: 2, high: 3 };

function formatDueDate(dueDate) {
  if (!dueDate) return 'No due date';

  return new Date(`${dueDate}T00:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function MyTasksPage({ user, onOpenProject }) {
  const [tasks, setTasks] = useState([]);
  const [projectsById, setProjectsById] = useState({});
  const [rolesByProject, setRolesByProject] = useState({});
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [taskSearch, setTaskSearch] = useState('');
  const [taskSort, setTaskSort] = useState('due_earliest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [workingTaskId, setWorkingTaskId] = useState('');

  const loadTasks = useCallback(async () => {
    if (!supabase) {
      setError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const { data: taskRows, error: tasksError } = await supabase
        .from('tasks')
        .select('id, title, description, project_id, assigned_to, priority, status, due_date')
        .eq('assigned_to', user.id)
        .order('due_date', { ascending: true, nullsFirst: false });

      if (tasksError) throw tasksError;

      const projectIds = [...new Set((taskRows || []).map((task) => task.project_id))];
      if (!projectIds.length) {
        setTasks([]);
        setProjectsById({});
        setRolesByProject({});
        return;
      }

      const [projectsResult, membershipsResult] = await Promise.all([
        supabase
          .from('projects')
          .select('id, name, description, deadline, created_by, created_at')
          .in('id', projectIds),
        supabase
          .from('project_members')
          .select('project_id, role')
          .eq('user_id', user.id)
          .in('project_id', projectIds),
      ]);

      if (projectsResult.error) throw projectsResult.error;
      if (membershipsResult.error) throw membershipsResult.error;

      setTasks(taskRows || []);
      setProjectsById(
        Object.fromEntries((projectsResult.data || []).map((project) => [
          project.id,
          { ...project, taskCount: 0, completedTaskCount: 0, progress: 0 },
        ])),
      );
      setRolesByProject(
        Object.fromEntries((membershipsResult.data || []).map((membership) => [
          membership.project_id,
          membership.role,
        ])),
      );
    } catch (loadError) {
      setError(loadError.message || 'We could not load your tasks.');
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const visibleTasks = useMemo(() => {
    const query = taskSearch.trim().toLowerCase();
    const filtered = tasks.filter((task) => (
      (!query || task.title.toLowerCase().includes(query))
      && (statusFilter === 'all' || task.status === statusFilter)
      && (priorityFilter === 'all' || task.priority === priorityFilter)
    ));

    return filtered.sort((left, right) => {
      if (taskSort === 'due_earliest' || taskSort === 'due_latest') {
        if (!left.due_date && !right.due_date) {
          return left.title.localeCompare(right.title, undefined, { sensitivity: 'base' });
        }
        if (!left.due_date) return 1;
        if (!right.due_date) return -1;

        return taskSort === 'due_earliest'
          ? left.due_date.localeCompare(right.due_date)
          : right.due_date.localeCompare(left.due_date);
      }

      if (taskSort === 'priority_high') {
        return priorityRank[right.priority] - priorityRank[left.priority]
          || left.title.localeCompare(right.title, undefined, { sensitivity: 'base' });
      }
      if (taskSort === 'priority_low') {
        return priorityRank[left.priority] - priorityRank[right.priority]
          || left.title.localeCompare(right.title, undefined, { sensitivity: 'base' });
      }

      return left.title.localeCompare(right.title, undefined, { sensitivity: 'base' });
    });
  }, [priorityFilter, statusFilter, taskSearch, taskSort, tasks]);

  async function updateStatus(task, status) {
    if (status === task.status || !taskStatuses.some((item) => item.value === status)) return;

    setActionError('');
    setSuccessMessage('');
    setWorkingTaskId(task.id);

    try {
      const { error: updateError } = await supabase
        .from('tasks')
        .update({ status })
        .eq('id', task.id)
        .eq('assigned_to', user.id)
        .select('id')
        .single();

      if (updateError) throw updateError;

      await loadTasks();
      setSuccessMessage('Task status updated.');
    } catch (updateError) {
      setActionError(updateError.message || 'We could not update this task.');
    } finally {
      setWorkingTaskId('');
    }
  }

  return (
    <div className="my-tasks-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your focus</span>
          <h1>My Tasks</h1>
          <p>Tasks assigned to you across your projects.</p>
        </div>
      </div>

      <div className="task-search-control">
        <label htmlFor="my-task-search">Search tasks</label>
        <div className="task-search-input-wrap">
          <input
            autoComplete="off"
            id="my-task-search"
            onChange={(event) => setTaskSearch(event.target.value)}
            placeholder="Search by task title"
            type="text"
            value={taskSearch}
          />
          {taskSearch && (
            <button
              aria-label="Clear task search"
              className="search-clear-button"
              onClick={() => setTaskSearch('')}
              type="button"
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="task-filters">
        <label className="field-label">
          Status
          <select onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}>
            <option value="all">All statuses</option>
            {taskStatuses.map((status) => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Priority
          <select onChange={(event) => setPriorityFilter(event.target.value)} value={priorityFilter}>
            <option value="all">All priorities</option>
            {taskPriorities.map((priority) => (
              <option key={priority} value={priority}>
                {priority[0].toUpperCase() + priority.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Sort by
          <select onChange={(event) => setTaskSort(event.target.value)} value={taskSort}>
            <option value="due_earliest">Due date: Earliest first</option>
            <option value="due_latest">Due date: Latest first</option>
            <option value="priority_high">Priority: High to Low</option>
            <option value="priority_low">Priority: Low to High</option>
            <option value="title_asc">Task title: A–Z</option>
          </select>
        </label>
      </div>

      {actionError && <div className="notice notice-error" role="alert">{actionError}</div>}
      {successMessage && <div className="notice notice-success" role="status">{successMessage}</div>}
      {error && <div className="notice notice-error" role="alert">{error}</div>}

      {loading ? (
        <div className="collaboration-state" role="status">Loading your tasks…</div>
      ) : error ? null : tasks.length === 0 ? (
        <div className="collaboration-state">
          <h2>No tasks assigned yet</h2>
          <p>When a project task is assigned to you, it will show up here.</p>
        </div>
      ) : visibleTasks.length === 0 ? (
        <div className="collaboration-state">
          <h2>No tasks match your search and filters</h2>
          <p>Try a different title, status, or priority.</p>
        </div>
      ) : (
        <div className="my-task-list">
          {visibleTasks.map((task) => {
            const project = projectsById[task.project_id];
            const projectRole = rolesByProject[task.project_id];
            const canChangeStatus = projectRole === 'admin'
              || projectRole === 'manager'
              || (projectRole === 'member' && task.assigned_to === user.id);

            return (
              <article className="my-task-card" key={task.id}>
                <div className="my-task-main">
                  <span className={`task-priority task-priority-${task.priority}`}>
                    <span aria-hidden="true" />
                    {task.priority}
                  </span>
                  <h2>{task.title}</h2>
                  {task.description && <p>{task.description}</p>}
                  {project ? (
                    <button
                      className="my-task-project-link"
                      onClick={() => onOpenProject({ ...project, role: projectRole })}
                      type="button"
                    >
                      {project.name} <span aria-hidden="true">↗</span>
                    </button>
                  ) : (
                    <span className="my-task-project-link">Project unavailable</span>
                  )}
                </div>
                <div className="my-task-meta">
                  <div>
                    <span className="task-detail-label">Due date</span>
                    <strong>{formatDueDate(task.due_date)}</strong>
                  </div>
                  <label>
                    <span className="task-detail-label">Status</span>
                    <select
                      disabled={!canChangeStatus || workingTaskId === task.id}
                      onChange={(event) => updateStatus(task, event.target.value)}
                      value={task.status}
                    >
                      {taskStatuses.map((status) => (
                        <option key={status.value} value={status.value}>{status.label}</option>
                      ))}
                    </select>
                  </label>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
