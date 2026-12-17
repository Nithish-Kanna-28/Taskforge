import { useCallback, useEffect, useState } from 'react';
import ProjectFiles from '../components/ProjectFiles.jsx';
import ProjectTeam from '../components/ProjectTeam.jsx';
import ProjectTaskBoard from '../components/ProjectTaskBoard.jsx';

function formatDeadline(deadline) {
  if (!deadline) return 'No deadline set';

  return new Date(`${deadline}T00:00:00`).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function ProjectWorkspace({ project, user, onBack, focusSection }) {
  const [taskSummary, setTaskSummary] = useState({
    total: project.taskCount || 0,
    completed: project.completedTaskCount || 0,
  });

  const updateTaskSummary = useCallback((summary) => {
    setTaskSummary(summary);
  }, []);

  const progress = taskSummary.total
    ? Math.round((taskSummary.completed / taskSummary.total) * 100)
    : 0;

  useEffect(() => {
    if (focusSection === 'team') {
      document.getElementById('project-team')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }, [focusSection, project.id]);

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
            <h2>{progress}% complete</h2>
          </div>
          <span className="project-deadline-value">{formatDeadline(project.deadline)}</span>
        </div>
        <div
          aria-label={`Project progress: ${progress}%`}
          className="progress-track progress-track-large"
          role="img"
        >
          <span style={{ width: `${progress}%` }} />
        </div>
        <p className="project-task-count">
          {taskSummary.total
            ? `${taskSummary.completed} of ${taskSummary.total} tasks completed`
            : 'No tasks have been added to this project yet.'}
        </p>
      </section>

      <ProjectTaskBoard
        onProgressChange={updateTaskSummary}
        projectId={project.id}
        user={user}
        viewerRole={project.role}
      />

      <ProjectFiles
        projectId={project.id}
        user={user}
        viewerRole={project.role}
      />

      <ProjectTeam
        id="project-team"
        projectId={project.id}
        user={user}
        viewerRole={project.role}
      />
    </div>
  );
}
