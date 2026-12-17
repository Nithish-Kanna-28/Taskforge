import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';

function formatMessageTime(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getInitials(name) {
  return (name || 'TM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

function ProjectConversation({ project, user }) {
  const [messages, setMessages] = useState([]);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sendError, setSendError] = useState('');
  const [liveError, setLiveError] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const loadMessages = useCallback(async (showLoading = true) => {
    if (!supabase) {
      setLoadError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return;
    }

    if (showLoading) setLoading(true);
    setLoadError('');

    try {
      const { data: rows, error } = await supabase
        .from('project_messages')
        .select('id, project_id, author_id, body, created_at')
        .eq('project_id', project.id)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const authorIds = [...new Set((rows || []).map((message) => message.author_id))];
      let profiles = [];

      if (authorIds.length) {
        const { data, error: profileError } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', authorIds);

        if (profileError) throw profileError;
        profiles = data || [];
      }

      const names = new Map(profiles.map((profile) => [profile.id, profile.full_name]));
      setMessages((rows || []).map((message) => ({
        ...message,
        authorName: names.get(message.author_id)
          || (message.author_id === user.id
            ? user.user_metadata?.full_name || user.email || 'You'
            : 'Project member'),
      })));
    } catch (error) {
      setLoadError(error.message || 'We could not load this conversation.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [project.id, user.email, user.id, user.user_metadata?.full_name]);

  useEffect(() => {
    if (!supabase) return undefined;

    const channel = supabase
      .channel(`project-messages-${project.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'project_messages',
          filter: `project_id=eq.${project.id}`,
        },
        () => loadMessages(false),
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setLiveError('Live updates are unavailable. You can still send and reload messages.');
        } else if (status === 'SUBSCRIBED') {
          setLiveError('');
        }
      });

    loadMessages();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadMessages, project.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  async function sendMessage(event) {
    event.preventDefault();
    const trimmedBody = body.trim();

    if (!trimmedBody || trimmedBody.length > 5000) {
      setSendError('Message must be between 1 and 5,000 characters.');
      return;
    }

    if (!supabase) {
      setSendError('Supabase is not configured.');
      return;
    }

    setSending(true);
    setSendError('');

    try {
      const { error } = await supabase.from('project_messages').insert({
        project_id: project.id,
        author_id: user.id,
        body: trimmedBody,
      });

      if (error) throw error;

      setBody('');
      await loadMessages(false);
    } catch (error) {
      setSendError(error.message || 'We could not send your message.');
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-label={`${project.name} conversation`} className="conversation-panel">
      <header className="conversation-header">
        <div>
          <span className="eyebrow">Project conversation</span>
          <h2>{project.name}</h2>
        </div>
        <span className={`live-indicator${liveError ? ' live-indicator-offline' : ''}`}>
          <span />
          {liveError ? 'Offline' : 'Live'}
        </span>
      </header>

      {liveError && <p className="message-live-warning" role="status">{liveError}</p>}
      {loadError && <div className="notice notice-error" role="alert">{loadError}</div>}

      <div aria-live="polite" className="message-list">
        {loading ? (
          <p className="conversation-state" role="status">Loading messages…</p>
        ) : loadError ? null : messages.length === 0 ? (
          <div className="conversation-state">
            <h3>Start the conversation</h3>
            <p>Share a question, update, or useful bit of context with your project team.</p>
          </div>
        ) : (
          messages.map((message) => {
            const isOwnMessage = message.author_id === user.id;

            return (
              <article
                className={`message-row${isOwnMessage ? ' message-row-own' : ''}`}
                key={message.id}
              >
                {!isOwnMessage && (
                  <span className="avatar message-avatar">{getInitials(message.authorName)}</span>
                )}
                <div className="message-content">
                  <div className="message-meta">
                    <strong>{isOwnMessage ? 'You' : message.authorName}</strong>
                    <time dateTime={message.created_at}>{formatMessageTime(message.created_at)}</time>
                  </div>
                  <p>{message.body}</p>
                </div>
              </article>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <form className="message-compose" onSubmit={sendMessage}>
        {sendError && <div className="notice notice-error" role="alert">{sendError}</div>}
        <label className="visually-hidden" htmlFor={`message-${project.id}`}>Write a message</label>
        <textarea
          id={`message-${project.id}`}
          maxLength={5000}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Write a message to your project team…"
          required
          rows={2}
          value={body}
        />
        <div className="message-compose-footer">
          <span>Messages are visible to project members.</span>
          <button className="button button-primary" disabled={sending || !body.trim()} type="submit">
            {sending ? 'Sending…' : 'Send message'}
          </button>
        </div>
      </form>
    </section>
  );
}

export default function MessagesPage({ user }) {
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadProjects = useCallback(async () => {
    if (!supabase) {
      setError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    try {
      const { data: memberships, error: membershipError } = await supabase
        .from('project_members')
        .select('project_id, role')
        .eq('user_id', user.id);

      if (membershipError) throw membershipError;

      const projectIds = (memberships || []).map((membership) => membership.project_id);
      if (!projectIds.length) {
        setProjects([]);
        setSelectedProjectId(null);
        return;
      }

      const { data, error: projectsError } = await supabase
        .from('projects')
        .select('id, name, description, deadline, created_by, created_at')
        .in('id', projectIds)
        .order('name', { ascending: true });

      if (projectsError) throw projectsError;

      const roles = new Map(memberships.map((membership) => [membership.project_id, membership.role]));
      const loadedProjects = (data || []).map((project) => ({
        ...project,
        role: roles.get(project.id),
      }));

      setProjects(loadedProjects);
      setSelectedProjectId((current) =>
        loadedProjects.some((project) => project.id === current)
          ? current
          : loadedProjects[0]?.id || null,
      );
    } catch (loadError) {
      setError(loadError.message || 'We could not load your project conversations.');
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const selectedProject = projects.find((project) => project.id === selectedProjectId);

  return (
    <div className="collaboration-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Work better together</span>
          <h1>Messages</h1>
          <p>Project conversations, kept close to the work.</p>
        </div>
      </div>

      {error && <div className="notice notice-error" role="alert">{error}</div>}

      {loading ? (
        <div className="collaboration-state" role="status">Loading your projects…</div>
      ) : projects.length === 0 ? (
        <div className="collaboration-state">
          <h2>No project conversations yet</h2>
          <p>Join a project to start a conversation with its members.</p>
        </div>
      ) : (
        <div className="messages-layout">
          <aside aria-label="Project conversations" className="conversation-project-list">
            <h2>Your projects</h2>
            {projects.map((project) => (
              <button
                aria-current={project.id === selectedProjectId ? 'true' : undefined}
                className={`conversation-project-button${project.id === selectedProjectId ? ' conversation-project-active' : ''}`}
                key={project.id}
                onClick={() => setSelectedProjectId(project.id)}
                type="button"
              >
                <span className="conversation-project-mark" aria-hidden="true">#</span>
                <span>{project.name}</span>
              </button>
            ))}
          </aside>
          {selectedProject && <ProjectConversation project={selectedProject} user={user} />}
        </div>
      )}
    </div>
  );
}
