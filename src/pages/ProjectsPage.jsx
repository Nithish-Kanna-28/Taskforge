import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';

function formatDeadline(deadline) {
  if (!deadline) return 'No deadline set';

  return new Date(`${deadline}T00:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function ProjectFormDialog({ project, onClose, onSave }) {
  const [name, setName] = useState(project?.name || '');
  const [description, setDescription] = useState(project?.description || '');
  const [deadline, setDeadline] = useState(project?.deadline || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const trimmedName = name.trim();
    const trimmedDescription = description.trim();

    if (!trimmedName || trimmedName.length > 120) {
      setError('Project name must be between 1 and 120 characters.');
      return;
    }

    if (trimmedDescription.length > 2000) {
      setError('Description must be 2,000 characters or fewer.');
      return;
    }

    setSaving(true);

    try {
      await onSave({
        name: trimmedName,
        description: trimmedDescription,
        deadline: deadline || null,
      });
      onClose();
    } catch (saveError) {
      setError(saveError.message || 'We could not save this project.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="project-dialog-backdrop">
      <section
        aria-labelledby="project-dialog-title"
        aria-modal="true"
        className="project-dialog"
        role="dialog"
      >
        <div className="project-dialog-heading">
          <div>
            <span className="eyebrow">{project ? 'Project details' : 'Get started'}</span>
            <h2 id="project-dialog-title">{project ? 'Edit project' : 'Create a project'}</h2>
          </div>
          <button
            aria-label="Close project form"
            className="project-dialog-close"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>

        {error && <div className="notice notice-error" role="alert">{error}</div>}

        <form className="project-form" onSubmit={handleSubmit}>
          <label className="field-label">
            Project name
            <input
              autoFocus
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              placeholder="For example, Website redesign"
              required
              type="text"
              value={name}
            />
          </label>
          <label className="field-label">
            Description <span className="optional-label">Optional</span>
            <textarea
              maxLength={2000}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What are you hoping to accomplish?"
              rows={4}
              value={description}
            />
          </label>
          <label className="field-label">
            Deadline <span className="optional-label">Optional</span>
            <input
              onChange={(event) => setDeadline(event.target.value)}
              type="date"
              value={deadline}
            />
          </label>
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
              {saving ? 'Saving…' : project ? 'Save changes' : 'Create project'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function ProjectCard({ project, onOpen, onEdit, onDelete, deleting }) {
  const canManage = project.role === 'admin' || project.created_by === project.currentUserId;
  const hasTasks = project.taskCount > 0;

  return (
    <article className="project-card">
      <div className="project-card-topline">
        <span className="project-card-mark" aria-hidden="true">
          <span />
          <span />
        </span>
        <span className="project-role">{project.role}</span>
      </div>

      <h2 className="project-card-title">{project.name}</h2>
      <p className="project-card-description">
        {project.description || 'No description added.'}
      </p>

      <div className="project-deadline">
        <span className="project-detail-label">Deadline</span>
        <span>{formatDeadline(project.deadline)}</span>
      </div>

      <div className="project-progress">
        <div className="project-progress-label">
          <span className="project-detail-label">Progress</span>
          <strong>{project.progress}%</strong>
        </div>
        <div
          aria-label={`Project progress: ${project.progress}%`}
          className="progress-track"
          role="img"
        >
          <span style={{ width: `${project.progress}%` }} />
        </div>
        <span className="project-task-count">
          {hasTasks
            ? `${project.completedTaskCount} of ${project.taskCount} tasks completed`
            : 'No tasks yet'}
        </span>
      </div>

      <div className="project-card-footer">
        <button className="project-open-button" onClick={onOpen} type="button">
          Open project <span aria-hidden="true">→</span>
        </button>
        {canManage && (
          <div className="project-manage-actions">
            <button
              aria-label={`Edit ${project.name}`}
              className="project-action-button"
              onClick={onEdit}
              type="button"
            >
              Edit
            </button>
            <button
              aria-label={`Delete ${project.name}`}
              className="project-action-button project-delete-button"
              disabled={deleting}
              onClick={onDelete}
              type="button"
            >
              {deleting ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export default function ProjectsPage({ user, onOpenProject }) {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [editingProject, setEditingProject] = useState(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [deletingProjectId, setDeletingProjectId] = useState('');
  const [searchText, setSearchText] = useState('');
  const [deadlineFilter, setDeadlineFilter] = useState('all');
  const [projectSort, setProjectSort] = useState('newest');

  const loadProjects = useCallback(async () => {
    if (!supabase) {
      setLoadError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError('');

    try {
      const { data: memberships, error: membershipsError } = await supabase
        .from('project_members')
        .select('project_id, role')
        .eq('user_id', user.id);

      if (membershipsError) throw membershipsError;

      if (!memberships?.length) {
        setProjects([]);
        return;
      }

      const membershipByProject = new Map(
        memberships.map((membership) => [membership.project_id, membership.role]),
      );
      const projectIds = memberships.map((membership) => membership.project_id);
      const [projectsResult, tasksResult] = await Promise.all([
        supabase
          .from('projects')
          .select('id, name, description, deadline, created_by, created_at')
          .in('id', projectIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('tasks')
          .select('project_id, status')
          .in('project_id', projectIds),
      ]);

      if (projectsResult.error) throw projectsResult.error;
      if (tasksResult.error) throw tasksResult.error;

      const taskCounts = new Map(
        projectIds.map((projectId) => [projectId, { total: 0, completed: 0 }]),
      );

      for (const task of tasksResult.data || []) {
        const counts = taskCounts.get(task.project_id);
        if (!counts) continue;

        counts.total += 1;
        if (task.status === 'completed') counts.completed += 1;
      }

      setProjects(
        (projectsResult.data || []).map((project) => {
          const counts = taskCounts.get(project.id) || { total: 0, completed: 0 };

          return {
            ...project,
            role: membershipByProject.get(project.id),
            currentUserId: user.id,
            taskCount: counts.total,
            completedTaskCount: counts.completed,
            progress: counts.total
              ? Math.round((counts.completed / counts.total) * 100)
              : 0,
          };
        }),
      );
    } catch (error) {
      setLoadError(error.message || 'We could not load your projects.');
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const visibleProjects = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    const filtered = projects.filter((project) => {
      const matchesName = !query || project.name.toLowerCase().includes(query);
      const matchesDeadline = deadlineFilter === 'all'
        || (deadlineFilter === 'has_deadline' && Boolean(project.deadline))
        || (deadlineFilter === 'no_deadline' && !project.deadline);

      return matchesName && matchesDeadline;
    });

    return filtered.sort((left, right) => {
      if (projectSort === 'name_asc') {
        return left.name.localeCompare(right.name, undefined, { sensitivity: 'base' });
      }
      if (projectSort === 'name_desc') {
        return right.name.localeCompare(left.name, undefined, { sensitivity: 'base' });
      }

      const leftCreatedAt = new Date(left.created_at).getTime();
      const rightCreatedAt = new Date(right.created_at).getTime();
      return projectSort === 'oldest'
        ? leftCreatedAt - rightCreatedAt
        : rightCreatedAt - leftCreatedAt;
    });
  }, [deadlineFilter, projectSort, projects, searchText]);

  async function saveProject(values) {
    if (!supabase) throw new Error('Supabase is not configured.');

    setActionError('');

    if (editingProject) {
      const { error } = await supabase
        .from('projects')
        .update(values)
        .eq('id', editingProject.id)
        .select('id')
        .single();

      if (error) throw error;
    } else {
      const { data: projectId, error } = await supabase.rpc('create_project', {
        p_name: values.name,
        p_description: values.description,
        p_deadline: values.deadline,
      });

      if (error) throw error;
      if (!projectId) {
        throw new Error('Project creation did not return a project ID.');
      }
    }

    await loadProjects();
  }


  async function deleteProject(project) {
    if (!window.confirm(`Delete "${project.name}"? This action cannot be undone.`)) {
      return;
    }

    if (!supabase) {
      setActionError('Supabase is not configured.');
      return;
    }

    setActionError('');
    setDeletingProjectId(project.id);

    try {
      const { error } = await supabase
        .from('projects')
        .delete()
        .eq('id', project.id)
        .select('id')
        .single();

      if (error) throw error;
      await loadProjects();
    } catch (error) {
      setActionError(error.message || 'We could not delete this project.');
    } finally {
      setDeletingProjectId('');
    }
  }

  function openCreateForm() {
    setActionError('');
    setEditingProject(null);
    setShowCreateForm(true);
  }

  function openEditForm(project) {
    setActionError('');
    setEditingProject(project);
    setShowCreateForm(true);
  }

  function closeForm() {
    setShowCreateForm(false);
    setEditingProject(null);
  }

  return (
    <div className="projects-page">
      <div className="page-heading project-page-heading">
        <div>
          <span className="eyebrow">Plan together</span>
          <h1>Projects</h1>
          <p>Keep shared goals and the work behind them in one place.</p>
        </div>
        <button className="button button-primary" onClick={openCreateForm} type="button">
          <span aria-hidden="true">+</span> New project
        </button>
      </div>

      {actionError && <div className="notice notice-error" role="alert">{actionError}</div>}

      {!loading && !loadError && projects.length > 0 && (
        <section aria-label="Search, filter, and sort projects" className="project-controls">
          <div className="project-search-control">
            <label htmlFor="project-search">Search projects</label>
            <div className="project-search-input-wrap">
              <input
                autoComplete="off"
                id="project-search"
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Search by project name"
                type="text"
                value={searchText}
              />
              {searchText && (
                <button
                  aria-label="Clear project search"
                  className="search-clear-button"
                  onClick={() => setSearchText('')}
                  type="button"
                >
                  ×
                </button>
              )}
            </div>
          </div>
          <label className="project-select-control">
            Deadline
            <select onChange={(event) => setDeadlineFilter(event.target.value)} value={deadlineFilter}>
              <option value="all">All projects</option>
              <option value="has_deadline">Has deadline</option>
              <option value="no_deadline">No deadline</option>
            </select>
          </label>
          <label className="project-select-control">
            Sort by
            <select onChange={(event) => setProjectSort(event.target.value)} value={projectSort}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name_asc">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
            </select>
          </label>
        </section>
      )}

      {loading ? (
        <div className="projects-loading" role="status">Loading your projects…</div>
      ) : loadError ? (
        <div className="notice notice-error" role="alert">{loadError}</div>
      ) : projects.length ? (
        visibleProjects.length ? (
          <div className="project-grid">
            {visibleProjects.map((project) => (
            <ProjectCard
              deleting={deletingProjectId === project.id}
              key={project.id}
              onDelete={() => deleteProject(project)}
              onEdit={() => openEditForm(project)}
              onOpen={() => onOpenProject(project)}
              project={project}
            />
            ))}
          </div>
        ) : (
          <section className="project-filter-empty">
            <h2>No projects match these controls</h2>
            <p>Try a different search or deadline filter.</p>
          </section>
        )
      ) : (
        <section className="projects-empty-state">
          <span className="project-empty-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <h2>Your first project starts here.</h2>
          <p>Create a project to give your team’s next goal a clear home.</p>
          <button className="button button-primary" onClick={openCreateForm} type="button">
            Create a project
          </button>
        </section>
      )}

      {showCreateForm && (
        <ProjectFormDialog
          onClose={closeForm}
          onSave={saveProject}
          project={editingProject}
        />
      )}
    </div>
  );
}
