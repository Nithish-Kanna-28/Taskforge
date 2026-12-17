import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';

function formatNotificationTime(timestamp) {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function splitNotificationMessage(message) {
  const separator = message.indexOf(':');
  if (separator === -1) return { title: 'Project update', description: message };

  return {
    title: message.slice(0, separator).trim(),
    description: message.slice(separator + 1).trim(),
  };
}

export default function NotificationsPage({ user }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [liveError, setLiveError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [workingId, setWorkingId] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const unreadCount = notifications.filter((notification) => !notification.is_read).length;

  const loadNotifications = useCallback(async (showLoading = true) => {
    if (!supabase) {
      setError('Supabase is not configured. Add the project URL and anon key to your .env file.');
      setLoading(false);
      return;
    }

    if (showLoading) setLoading(true);
    setError('');

    try {
      const { data, error: queryError } = await supabase
        .from('notifications')
        .select('id, user_id, project_id, task_id, message, is_read, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (queryError) throw queryError;

      const projectIds = [...new Set((data || []).map((item) => item.project_id))];
      let projects = [];
      if (projectIds.length) {
        const { data: projectRows, error: projectsError } = await supabase
          .from('projects')
          .select('id, name')
          .in('id', projectIds);

        if (projectsError) throw projectsError;
        projects = projectRows || [];
      }

      const projectNames = new Map(projects.map((project) => [project.id, project.name]));
      setNotifications((data || []).map((notification) => ({
        ...notification,
        projectName: projectNames.get(notification.project_id) || 'Project',
        ...splitNotificationMessage(notification.message),
      })));
    } catch (loadError) {
      setError(loadError.message || 'We could not load your notifications.');
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    if (!supabase) {
      loadNotifications();
      return undefined;
    }

    const channel = supabase
      .channel(`user-notifications-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        () => loadNotifications(false),
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setLiveError('Live updates are unavailable. Reload the page to check for new notifications.');
        } else if (status === 'SUBSCRIBED') {
          setLiveError('');
        }
      });

    loadNotifications();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadNotifications, user.id]);

  async function markAsRead(notification) {
    setActionError('');
    setSuccessMessage('');
    setWorkingId(notification.id);

    try {
      const { error: updateError } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notification.id)
        .eq('user_id', user.id);

      if (updateError) throw updateError;

      await loadNotifications(false);
      setSuccessMessage('Notification marked as read.');
    } catch (updateError) {
      setActionError(updateError.message || 'We could not update this notification.');
    } finally {
      setWorkingId('');
    }
  }

  async function markAllAsRead() {
    setActionError('');
    setSuccessMessage('');
    setMarkingAll(true);

    try {
      const { error: updateError } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', user.id)
        .eq('is_read', false);

      if (updateError) throw updateError;

      await loadNotifications(false);
      setSuccessMessage('All notifications marked as read.');
    } catch (updateError) {
      setActionError(updateError.message || 'We could not mark notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="collaboration-page">
      <div className="page-heading notification-page-heading">
        <div>
          <span className="eyebrow">Stay in the loop</span>
          <h1>Notifications</h1>
          <p>Assignments and project updates relevant to you.</p>
        </div>
        {!loading && unreadCount > 0 && (
          <button
            className="button button-secondary"
            disabled={markingAll}
            onClick={markAllAsRead}
            type="button"
          >
            {markingAll ? 'Updating…' : 'Mark all as read'}
          </button>
        )}
      </div>

      {actionError && <div className="notice notice-error" role="alert">{actionError}</div>}
      {successMessage && <div className="notice notice-success" role="status">{successMessage}</div>}
      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {liveError && <div className="notice notice-warning" role="status">{liveError}</div>}

      {loading ? (
        <div className="collaboration-state" role="status">Loading notifications…</div>
      ) : error ? null : notifications.length === 0 ? (
        <div className="collaboration-state">
          <h2>You’re all caught up</h2>
          <p>New task assignments and project updates will appear here.</p>
        </div>
      ) : (
        <div className="notification-list">
          {notifications.map((notification) => (
            <article
              className={`notification-card${notification.is_read ? '' : ' notification-unread'}`}
              key={notification.id}
            >
              <span className="notification-indicator" aria-hidden="true" />
              <div className="notification-content">
                <div className="notification-title-row">
                  <h2>{notification.title}</h2>
                  <span className={`notification-status${notification.is_read ? '' : ' notification-status-unread'}`}>
                    {notification.is_read ? 'Read' : 'Unread'}
                  </span>
                </div>
                <p>{notification.description}</p>
                <div className="notification-meta">
                  <span>{notification.projectName}</span>
                  <time dateTime={notification.created_at}>
                    {formatNotificationTime(notification.created_at)}
                  </time>
                </div>
              </div>
              {!notification.is_read && (
                <button
                  className="notification-read-button"
                  disabled={workingId === notification.id}
                  onClick={() => markAsRead(notification)}
                  type="button"
                >
                  {workingId === notification.id ? 'Saving…' : 'Mark read'}
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
