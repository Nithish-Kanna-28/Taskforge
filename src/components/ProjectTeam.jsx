import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const projectRoles = ['admin', 'manager', 'member'];

function getMemberName(member, profile, user) {
  if (profile?.full_name) return profile.full_name;
  if (member.user_id === user.id) {
    return user.user_metadata?.full_name || user.email || 'You';
  }
  return 'Name not set';
}

export default function ProjectTeam({ projectId, user, viewerRole, id }) {
  const [members, setMembers] = useState([]);
  const [roleDrafts, setRoleDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [workingMemberId, setWorkingMemberId] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  const isAdmin = viewerRole === 'admin';
  const isManager = viewerRole === 'manager';
  const canAddMembers = isAdmin || isManager;

  const loadMembers = useCallback(async () => {
    if (!supabase) {
      setLoadError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError('');

    try {
      const { data: membershipRows, error: membershipError } = await supabase
        .from('project_members')
        .select('user_id, role, created_at')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true });

      if (membershipError) throw membershipError;

      const memberIds = (membershipRows || []).map((member) => member.user_id);
      let profiles = [];

      if (memberIds.length) {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', memberIds);

        if (error) throw error;
        profiles = data || [];
      }

      const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));
      const loadedMembers = (membershipRows || []).map((member) => ({
        ...member,
        profile: profilesById.get(member.user_id) || null,
      }));

      setMembers(loadedMembers);
      setRoleDrafts(
        Object.fromEntries(loadedMembers.map((member) => [member.user_id, member.role])),
      );
    } catch (error) {
      setLoadError(error.message || 'We could not load this project’s team.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  async function addMember(event) {
    event.preventDefault();
    setActionError('');
    setSuccessMessage('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || trimmedEmail.length > 254) {
      setActionError('Enter a valid email address.');
      return;
    }

    if (!isAdmin && inviteRole === 'admin') {
      setActionError('Only an Admin can assign the Admin role.');
      return;
    }

    if (!projectRoles.includes(inviteRole)) {
      setActionError('Choose a valid project role.');
      return;
    }

    if (!supabase) {
      setActionError('Supabase is not configured.');
      return;
    }

    setAddingMember(true);

    try {
      const { error } = await supabase.rpc('add_project_member_by_email', {
        p_project_id: projectId,
        p_email: trimmedEmail,
        p_role: inviteRole,
      });

      if (error) throw error;

      setEmail('');
      setInviteRole('member');
      setSuccessMessage('Team member added to the project.');
      await loadMembers();
    } catch (error) {
      setActionError(error.message || 'We could not add this member.');
    } finally {
      setAddingMember(false);
    }
  }

  async function saveRole(member) {
    const nextRole = roleDrafts[member.user_id];
    if (nextRole === member.role) return;

    if (!projectRoles.includes(nextRole)) {
      setActionError('Choose a valid project role.');
      return;
    }

    if (member.user_id === user.id) {
      setActionError('You cannot change your own project role.');
      return;
    }

    if (!isAdmin && (member.role === 'admin' || nextRole === 'admin')) {
      setActionError('Only an Admin can change an Admin role.');
      return;
    }

    setActionError('');
    setSuccessMessage('');
    setWorkingMemberId(member.user_id);

    try {
      const { data, error } = await supabase
        .from('project_members')
        .update({ role: nextRole })
        .eq('project_id', projectId)
        .eq('user_id', member.user_id)
        .select('user_id')
        .single();

      if (error) throw error;
      if (!data) throw new Error('The member role was not changed.');

      setSuccessMessage(`${getMemberName(member, member.profile, user)}’s role was updated.`);
      await loadMembers();
    } catch (error) {
      setActionError(error.message || 'We could not update this member’s role.');
      setRoleDrafts((drafts) => ({ ...drafts, [member.user_id]: member.role }));
    } finally {
      setWorkingMemberId('');
    }
  }

  async function removeMember(member) {
    const memberName = getMemberName(member, member.profile, user);
    if (!window.confirm(`Remove ${memberName} from this project?`)) return;

    setActionError('');
    setSuccessMessage('');
    setWorkingMemberId(member.user_id);

    try {
      const { data, error } = await supabase
        .from('project_members')
        .delete()
        .eq('project_id', projectId)
        .eq('user_id', member.user_id)
        .select('user_id')
        .single();

      if (error) throw error;
      if (!data) throw new Error('This member was not removed.');

      setSuccessMessage(`${memberName} was removed from the project.`);
      await loadMembers();
    } catch (error) {
      setActionError(error.message || 'We could not remove this member.');
    } finally {
      setWorkingMemberId('');
    }
  }

  const adminCount = members.filter((member) => member.role === 'admin').length;

  return (
    <section aria-labelledby="project-team-title" className="project-team-section" id={id}>
      <div className="project-team-heading">
        <div>
          <span className="eyebrow">People &amp; access</span>
          <h2 id="project-team-title">Project team</h2>
        </div>
        {!loading && <span className="team-member-count">{members.length} members</span>}
      </div>

      {actionError && <div className="notice notice-error" role="alert">{actionError}</div>}
      {successMessage && <div className="notice notice-success" role="status">{successMessage}</div>}

      {canAddMembers && (
        <form className="team-invite-form" onSubmit={addMember}>
          <label className="field-label">
            Add an existing user by email
            <input
              autoComplete="email"
              maxLength={254}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="teammate@example.com"
              required
              type="email"
              value={email}
            />
          </label>
          <label className="field-label">
            Project role
            <select
              onChange={(event) => setInviteRole(event.target.value)}
              value={inviteRole}
            >
              {(isAdmin ? projectRoles : projectRoles.filter((role) => role !== 'admin')).map((role) => (
                <option key={role} value={role}>
                  {role[0].toUpperCase() + role.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <button className="button button-primary" disabled={addingMember} type="submit">
            {addingMember ? 'Adding…' : 'Add member'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="team-state" role="status">Loading project members…</div>
      ) : loadError ? (
        <div className="notice notice-error" role="alert">{loadError}</div>
      ) : members.length === 0 ? (
        <div className="team-state">
          <h3>No project members found</h3>
          <p>Team membership may have changed. Refresh the workspace or ask a project Admin for help.</p>
        </div>
      ) : (
        <div className="team-member-list">
          {members.map((member) => {
            const memberName = getMemberName(member, member.profile, user);
            const isSelf = member.user_id === user.id;
            const canEditThisRole = !isSelf && (isAdmin || (isManager && member.role !== 'admin'));
            const canRemoveThisMember = !isSelf
              && (isAdmin || (isManager && member.role !== 'admin'))
              && !(isAdmin && member.role === 'admin' && adminCount <= 1);
            const isWorking = workingMemberId === member.user_id;
            const draftRole = roleDrafts[member.user_id] || member.role;

            return (
              <article className="team-member-row" key={member.user_id}>
                <div className="avatar team-member-avatar">
                  {(memberName || '?')
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((part) => part[0].toUpperCase())
                    .join('')}
                </div>
                <div className="team-member-identity">
                  <strong>{memberName}{isSelf ? ' (you)' : ''}</strong>
                  <span>
                    {isSelf && user.email ? user.email : 'Email not available'}
                  </span>
                </div>
                <div className="team-member-role-control">
                  {canEditThisRole ? (
                    <>
                      <label className="visually-hidden" htmlFor={`role-${member.user_id}`}>
                        Role for {memberName}
                      </label>
                      <select
                        disabled={isWorking}
                        id={`role-${member.user_id}`}
                        onChange={(event) =>
                          setRoleDrafts((drafts) => ({
                            ...drafts,
                            [member.user_id]: event.target.value,
                          }))
                        }
                        value={draftRole}
                      >
                        {(isAdmin
                          ? projectRoles
                          : projectRoles.filter((role) => role !== 'admin')
                        ).map((role) => (
                          <option key={role} value={role}>
                            {role[0].toUpperCase() + role.slice(1)}
                          </option>
                        ))}
                      </select>
                      {draftRole !== member.role && (
                        <button
                          className="team-save-role"
                          disabled={isWorking}
                          onClick={() => saveRole(member)}
                          type="button"
                        >
                          Save
                        </button>
                      )}
                    </>
                  ) : (
                    <span className={`project-role team-role-${member.role}`}>{member.role}</span>
                  )}
                </div>
                {canRemoveThisMember && (
                  <button
                    className="team-remove-button"
                    disabled={isWorking}
                    onClick={() => removeMember(member)}
                    type="button"
                  >
                    {isWorking ? 'Working…' : 'Remove'}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {!canAddMembers && !loading && !loadError && (
        <p className="team-permission-note">Only project Admins and Managers can add members.</p>
      )}
    </section>
  );
}
