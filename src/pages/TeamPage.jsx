import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

function getInitials(name) {
  return (name || 'TM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

export default function TeamPage({ user, onOpenProject }) {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTeam = useCallback(async () => {
    if (!supabase) {
      setError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const { data: ownMemberships, error: ownMembershipsError } = await supabase
        .from('project_members')
        .select('project_id, role')
        .eq('user_id', user.id);

      if (ownMembershipsError) throw ownMembershipsError;

      const projectIds = (ownMemberships || []).map((membership) => membership.project_id);
      if (!projectIds.length) {
        setProjects([]);
        return;
      }

      const [projectsResult, membershipsResult] = await Promise.all([
        supabase
          .from('projects')
          .select('id, name, description, deadline, created_by, created_at')
          .in('id', projectIds)
          .order('name', { ascending: true }),
        supabase
          .from('project_members')
          .select('project_id, user_id, role')
          .in('project_id', projectIds),
      ]);

      if (projectsResult.error) throw projectsResult.error;
      if (membershipsResult.error) throw membershipsResult.error;

      const memberIds = [...new Set((membershipsResult.data || []).map((member) => member.user_id))];
      let profiles = [];
      if (memberIds.length) {
        const { data, error: profilesError } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', memberIds);

        if (profilesError) throw profilesError;
        profiles = data || [];
      }

      const profileNames = new Map(profiles.map((profile) => [profile.id, profile.full_name]));
      const roleByProject = new Map(ownMemberships.map((membership) => [
        membership.project_id,
        membership.role,
      ]));
      const membersByProject = new Map(projectIds.map((id) => [id, []]));

      for (const membership of membershipsResult.data || []) {
        membersByProject.get(membership.project_id)?.push({
          id: membership.user_id,
          role: membership.role,
          name: profileNames.get(membership.user_id)
            || (membership.user_id === user.id
              ? user.user_metadata?.full_name || 'You'
              : 'Name not set'),
        });
      }

      setProjects(
        (projectsResult.data || []).map((project) => ({
          ...project,
          role: roleByProject.get(project.id),
          members: membersByProject.get(project.id) || [],
          taskCount: 0,
          completedTaskCount: 0,
          progress: 0,
        })),
      );
    } catch (loadError) {
      setError(loadError.message || 'We could not load your project teams.');
    } finally {
      setLoading(false);
    }
  }, [user.email, user.id, user.user_metadata?.full_name]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  return (
    <div className="collaboration-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">People you work with</span>
          <h1>Team</h1>
          <p>A quick overview of members across your projects.</p>
        </div>
      </div>

      {error && <div className="notice notice-error" role="alert">{error}</div>}

      {loading ? (
        <div className="collaboration-state" role="status">Loading your teams…</div>
      ) : error ? null : projects.length === 0 ? (
        <div className="collaboration-state">
          <h2>No project teams yet</h2>
          <p>Join a project to see its members here.</p>
        </div>
      ) : (
        <div className="global-team-list">
          {projects.map((project) => (
            <section className="global-team-card" key={project.id}>
              <div className="global-team-project-heading">
                <div>
                  <span className="eyebrow">Project · {project.role}</span>
                  <h2>{project.name}</h2>
                </div>
                <button
                  className="button button-secondary"
                  onClick={() => onOpenProject(project, 'team')}
                  type="button"
                >
                  Open team <span aria-hidden="true">→</span>
                </button>
              </div>
              <ul className="global-team-members">
                {project.members.map((member) => (
                  <li key={member.id}>
                    <span className="avatar global-team-avatar">{getInitials(member.name)}</span>
                    <span className="global-team-member-name">
                      {member.name}{member.id === user.id && member.name !== 'You' ? ' (you)' : ''}
                    </span>
                    <span className={`project-role team-role-${member.role}`}>{member.role}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
