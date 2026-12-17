import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const taskStatuses = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
];
const taskPriorities = ['low', 'medium', 'high'];

function formatDueDate(dueDate) {
  if (!dueDate) return 'No due date';

  return new Date(`${dueDate}T00:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function TaskFormDialog({ task, members, onClose, onSave }) {
  const [title, setTitle] = useState(task?.title || '');
  const [description, setDescription] = useState(task?.description || '');
  const [assignedTo, setAssignedTo] = useState(task?.assigned_to || '');
  const [priority, setPriority] = useState(task?.priority || 'medium');
  const [status, setStatus] = useState(task?.status || 'todo');
  const [dueDate, setDueDate] = useState(task?.due_date || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();

    if (!trimmedTitle || trimmedTitle.length > 160) {
      setError('Task title must be between 1 and 160 characters.');
      return;
    }

    if (trimmedDescription.length > 4000) {
      setError('Description must be 4,000 characters or fewer.');
      return;
    }

    if (!taskPriorities.includes(priority)) {
      setError('Choose a valid task priority.');
      return;
    }

    if (!taskStatuses.some((item) => item.value === status)) {
      setError('Choose a valid task status.');
      return;
    }

    if (assignedTo && !members.some((member) => member.user_id === assignedTo)) {
      setError('Choose a member of this project.');
      return;
    }

    setSaving(true);

    try {
      await onSave({
        title: trimmedTitle,
        description: trimmedDescription,
        assigned_to: assignedTo || null,
        priority,
        status,
        due_date: dueDate || null,
      });
      onClose();
    } catch (saveError) {
      setError(saveError.message || 'We could not save this task.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="project-dialog-backdrop">
      <section
        aria-labelledby="task-dialog-title"
        aria-modal="true"
        className="project-dialog task-dialog"
        role="dialog"
      >
        <div className="project-dialog-heading">
          <div>
            <span className="eyebrow">{task ? 'Task details' : 'Project work'}</span>
            <h2 id="task-dialog-title">{task ? 'Edit task' : 'Create a task'}</h2>
          </div>
          <button
            aria-label="Close task form"
            className="project-dialog-close"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        {error && <div className="notice notice-error" role="alert">{error}</div>}

        <form className="task-form" onSubmit={handleSubmit}>
          <label className="field-label">
            Task title
            <input
              autoFocus
              maxLength={160}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="What needs to get done?"
              required
              type="text"
              value={title}
            />
          </label>
          <label className="field-label">
            Description <span className="optional-label">Optional</span>
            <textarea
              maxLength={4000}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Add a few helpful details"
              rows={3}
              value={description}
            />
          </label>
          <div className="task-form-grid">
            <label className="field-label">
              Assign to
              <select
                onChange={(event) => setAssignedTo(event.target.value)}
                value={assignedTo}
              >
                <option value="">Unassigned</option>
                {members.map((member) => (
                  <option key={member.user_id} value={member.user_id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Priority
              <select
                onChange={(event) => setPriority(event.target.value)}
                value={priority}
              >
                {taskPriorities.map((item) => (
                  <option key={item} value={item}>
                    {item[0].toUpperCase() + item.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Status
              <select
                onChange={(event) => setStatus(event.target.value)}
                value={status}
              >
                {taskStatuses.map((item) => (
                  <option key={item.value} value={item.value}>{item.label}</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Due date <span className="optional-label">Optional</span>
              <input
                onChange={(event) => setDueDate(event.target.value)}
                type="date"
                value={dueDate}
              />
            </label>
          </div>
          <div className="project-form-actions">
            <button
              className="button button-secondary"
              disabled={saving}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button className="button button-primary" disabled={saving} type="submit">
              {saving ? 'Saving…' : task ? 'Save changes' : 'Create task'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function TaskCard({ task, canManage, canUpdateStatus, assigneeName, onEdit, onDelete, onStatusChange, working }) {
  return (
    <article className="task-card">
      <div className="task-card-topline">
        <span className={`task-priority task-priority-${task.priority}`}>
          <span aria-hidden="true" />
          {task.priority}
        </span>
        {canManage && (
          <div className="task-card-actions">
            <button
              aria-label={`Edit ${task.title}`}
              className="task-card-action"
              disabled={working}
              onClick={onEdit}
              type="button"
            >
              Edit
            </button>
            <button
              aria-label={`Delete ${task.title}`}
              className="task-card-action task-card-delete"
              disabled={working}
              onClick={onDelete}
              type="button"
            >
              Delete
            </button>
          </div>
        )}
      </div>
      <h3>{task.title}</h3>
      {task.description && <p className="task-card-description">{task.description}</p>}
      <div className="task-card-details">
        <span className="task-assignee">
          <span className="task-detail-label">Assigned to</span>
          <strong>{assigneeName}</strong>
        </span>
        <span className="task-due-date">
          <span className="task-detail-label">Due</span>
          <strong>{formatDueDate(task.due_date)}</strong>
        </span>
      </div>
      {canUpdateStatus && (
        <label className="task-status-control">
          <span className="task-detail-label">Move to</span>
          <select
            disabled={working}
            onChange={(event) => onStatusChange(event.target.value)}
            value={task.status}
          >
            {taskStatuses.map((status) => (
              <option key={status.value} value={status.value}>{status.label}</option>
            ))}
          </select>
        </label>
      )}
    </article>
  );
}

export default function ProjectTaskBoard({ projectId, user, viewerRole, onProgressChange }) {
  const [tasks, setTasks] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [editingTask, setEditingTask] = useState(null);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [workingTaskId, setWorkingTaskId] = useState('');

  const canManageTasks = viewerRole === 'admin' || viewerRole === 'manager';

  const loadBoard = useCallback(async () => {
    if (!supabase) {
      setLoadError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError('');

    try {
      const [membersResult, tasksResult] = await Promise.all([
        supabase
          .from('project_members')
          .select('user_id')
          .eq('project_id', projectId)
          .order('created_at', { ascending: true }),
        supabase
          .from('tasks')
          .select('id, project_id, title, description, assigned_to, created_by, priority, status, due_date, created_at')
          .eq('project_id', projectId)
          .order('created_at', { ascending: true }),
      ]);

      if (membersResult.error) throw membersResult.error;
      if (tasksResult.error) throw tasksResult.error;

      const memberRows = membersResult.data || [];
      const memberIds = memberRows.map((member) => member.user_id);
      let profiles = [];

      if (memberIds.length) {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', memberIds);

        if (error) throw error;
        profiles = data || [];
      }

      const profileNames = new Map(
        profiles.map((profile) => [profile.id, profile.full_name]),
      );
      const loadedMembers = memberRows.map((member) => ({
        ...member,
        name: profileNames.get(member.user_id)
          || (member.user_id === user.id
            ? user.user_metadata?.full_name || user.email || 'You'
            : 'Project member'),
      }));
      const loadedTasks = tasksResult.data || [];

      setMembers(loadedMembers);
      setTasks(loadedTasks);
      onProgressChange({
        total: loadedTasks.length,
        completed: loadedTasks.filter((task) => task.status === 'completed').length,
      });
    } catch (error) {
      setLoadError(error.message || 'We could not load this project’s tasks.');
    } finally {
      setLoading(false);
    }
  }, [onProgressChange, projectId, user.email, user.id, user.user_metadata?.full_name]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  async function saveTask(values) {
    if (!supabase) throw new Error('Supabase is not configured.');

    setActionError('');
    setSuccessMessage('');

    if (editingTask) {
      const { error } = await supabase
        .from('tasks')
        .update(values)
        .eq('project_id', projectId)
        .eq('id', editingTask.id)
        .select('id')
        .single();

      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('tasks')
        .insert({
          ...values,
          project_id: projectId,
          created_by: user.id,
        })
        .select('id')
        .single();

      if (error) throw error;
    }

    await loadBoard();
    setSuccessMessage(editingTask ? 'Task updated.' : 'Task created.');
  }

  async function updateTaskStatus(task, nextStatus) {
    if (nextStatus === task.status) return;

    const memberCanChangeTask = viewerRole === 'member' && task.assigned_to === user.id;
    if (!canManageTasks && !memberCanChangeTask) return;

    setActionError('');
    setSuccessMessage('');
    setWorkingTaskId(task.id);

    try {
      const { error } = await supabase
        .from('tasks')
        .update({ status: nextStatus })
        .eq('project_id', projectId)
        .eq('id', task.id)
        .select('id')
        .single();

      if (error) throw error;

      await loadBoard();
      setSuccessMessage(`“${task.title}” moved to ${taskStatuses.find((status) => status.value === nextStatus)?.label || nextStatus}.`);
    } catch (error) {
      setActionError(error.message || 'We could not update this task’s status.');
    } finally {
      setWorkingTaskId('');
    }
  }

  async function deleteTask(task) {
    if (!window.confirm(`Delete “${task.title}”? This action cannot be undone.`)) return;

    setActionError('');
    setSuccessMessage('');
    setWorkingTaskId(task.id);

    try {
      const { error } = await supabase
        .from('tasks')
        .delete()
        .eq('project_id', projectId)
        .eq('id', task.id)
        .select('id')
        .single();

      if (error) throw error;

      await loadBoard();
      setSuccessMessage('Task deleted.');
    } catch (error) {
      setActionError(error.message || 'We could not delete this task.');
    } finally {
      setWorkingTaskId('');
    }
  }

  function openCreateForm() {
    setActionError('');
    setSuccessMessage('');
    setEditingTask(null);
    setShowTaskForm(true);
  }

  function openEditForm(task) {
    setActionError('');
    setSuccessMessage('');
    setEditingTask(task);
    setShowTaskForm(true);
  }

  function closeForm() {
    setShowTaskForm(false);
    setEditingTask(null);
  }

  return (
    <section aria-labelledby="project-task-board-title" className="project-task-section">
      <div className="task-board-heading">
        <div>
          <span className="eyebrow">Plan the work</span>
          <h2 id="project-task-board-title">Tasks &amp; board</h2>
          <p>Move work forward, one clear step at a time.</p>
        </div>
        {canManageTasks && (
          <button className="button button-primary" onClick={openCreateForm} type="button">
            <span aria-hidden="true">+</span> New task
          </button>
        )}
      </div>

      {actionError && <div className="notice notice-error" role="alert">{actionError}</div>}
      {successMessage && <div className="notice notice-success" role="status">{successMessage}</div>}

      {loading ? (
        <div className="task-board-state" role="status">Loading project tasks…</div>
      ) : loadError ? (
        <div className="notice notice-error" role="alert">{loadError}</div>
      ) : (
        <div className="kanban-board">
          {taskStatuses.map((status) => {
            const columnTasks = tasks.filter((task) => task.status === status.value);

            return (
              <section className={`kanban-column kanban-${status.value}`} key={status.value}>
                <div className="kanban-column-heading">
                  <h3>{status.label}</h3>
                  <span>{columnTasks.length}</span>
                </div>
                {columnTasks.length ? (
                  <div className="kanban-task-list">
                    {columnTasks.map((task) => {
                      const assignee = members.find((member) => member.user_id === task.assigned_to);
                      const memberCanChangeTask = viewerRole === 'member'
                        && task.assigned_to === user.id;

                      return (
                        <TaskCard
                          assigneeName={assignee?.name || 'Unassigned'}
                          canManage={canManageTasks}
                          canUpdateStatus={canManageTasks || memberCanChangeTask}
                          key={task.id}
                          onDelete={() => deleteTask(task)}
                          onEdit={() => openEditForm(task)}
                          onStatusChange={(nextStatus) => updateTaskStatus(task, nextStatus)}
                          task={task}
                          working={workingTaskId === task.id}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <p className="kanban-empty">No tasks in this column.</p>
                )}
              </section>
            );
          })}
        </div>
      )}

      {!canManageTasks && !loading && !loadError && (
        <p className="task-permission-note">
          You can update the status of tasks assigned to you. Ask a project Admin or Manager to create or edit tasks.
        </p>
      )}

      {showTaskForm && (
        <TaskFormDialog
          members={members}
          onClose={closeForm}
          onSave={saveTask}
          task={editingTask}
        />
      )}
    </section>
  );
}
