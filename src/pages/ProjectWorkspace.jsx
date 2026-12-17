function formatDeadline(deadline) {
  if (!deadline) return 'No deadline set';

  return new Date(`${deadline}T00:00:00`).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function ProjectWorkspace({ project, onBack }) {
  return (
    <div className="project-workspace-page">
      <button className="project-back-button" onClick={onBack} type="button">
        <span aria-hidden="true">←</span> All projects
      </button>

      <div className="page-heading project-workspace-heading">
        <div>
          <span className="eyebrow">Project overview</span>
          <h1>{project.name}</h1>
          <p>{project.description || 'No description added.'}</p>
        </div>
        <span className="project-role project-workspace-role">{project.role}</span>
      </div>

      <section className="project-overview-card">
        <div className="project-overview-top">
          <div>
            <span className="eyebrow">Progress</span>
            <h2>{project.progress}% complete</h2>
          </div>
          <span className="project-deadline-value">{formatDeadline(project.deadline)}</span>
        </div>
        <div
          aria-label={`Project progress: ${project.progress}%`}
          className="progress-track progress-track-large"
          role="img"
        >
          <span style={{ width: `${project.progress}%` }} />
        </div>
        <p className="project-task-count">
          {project.taskCount
            ? `${project.completedTaskCount} of ${project.taskCount} tasks completed`
            : 'No tasks have been added to this project yet.'}
        </p>
      </section>
    </div>
  );
}
