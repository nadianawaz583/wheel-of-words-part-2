import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Settings, Cake, UserCheck, UserX } from 'lucide-react';
import { NotificationItem } from '../types';
import { api, timeAgo } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';

export function NotificationsView() {
  const { user, requireUser, setUnreadNotifications, openProfile, setActiveTab, subscribeWs, notify } = useApp();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [birthdays, setBirthdays] = useState<{ id: string; username: string; displayName: string; avatarUrl: string }[]>([]);
  const [followRequests, setFollowRequests] = useState<any[]>([]);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefs, setPrefs] = useState({
    likes: 1, comments: 1, follows: 1, mentions: 1, messages: 1, calls: 1, live: 1,
  });

  const load = async () => {
    if (!user) return;
    const [ntfRes, reqRes] = await Promise.all([
      api<any>('/api/notifications'),
      api<any>('/api/follow-requests'),
    ]);
    setItems(ntfRes.notifications || []);
    setBirthdays(ntfRes.birthdays || []);
    if (ntfRes.preferences) setPrefs(ntfRes.preferences);
    setUnreadNotifications(ntfRes.unreadCount || 0);
    setFollowRequests(reqRes.requests || []);
  };

  useEffect(() => {
    load().catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    return subscribeWs(ev => {
      if (ev.type === 'notification:new' && ev.notification) {
        setItems(prev => [ev.notification, ...prev]);
      }
    });
  }, [subscribeWs]);

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4">
        <Bell className="w-8 h-8 text-rose-500 mx-auto" />
        <h2 className="text-xl font-bold">Notifications Center</h2>
        <p className="text-sm text-zinc-500">Sign in to view likes, comments, mentions, follow requests, and live alerts.</p>
        <button type="button" onClick={() => requireUser(() => {})} className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold">
          Sign In
        </button>
      </div>
    );
  }

  const markAllRead = async () => {
    await api('/api/notifications/read', { method: 'POST', body: JSON.stringify({}) });
    setItems(prev => prev.map(i => ({ ...i, isRead: true })));
    setUnreadNotifications(0);
    notify('All notifications marked read');
  };

  const handleFollowRequest = async (followerId: string, accept: boolean) => {
    await api(`/api/follow-requests/${followerId}`, {
      method: 'POST',
      body: JSON.stringify({ accept }),
    });
    setFollowRequests(prev => prev.filter(r => r.id !== followerId));
    notify(accept ? 'Follow request accepted' : 'Follow request declined');
  };

  const togglePref = async (key: keyof typeof prefs) => {
    const next = prefs[key] ? 0 : 1;
    setPrefs(p => ({ ...p, [key]: next }));
    await api('/api/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ [key]: Boolean(next) }),
    });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="text-sm text-zinc-500">Activity, mentions, messages, and creator alerts.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={markAllRead}
            className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <CheckCheck className="w-4 h-4" /> Mark All Read
          </button>
          <button
            type="button"
            onClick={() => setPrefsOpen(o => !o)}
            className="w-9 h-9 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800"
            title="Notification Preferences"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>

      {prefsOpen && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-bold">Notification Preferences</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(Object.keys(prefs) as (keyof typeof prefs)[]).map(k => (
              <button
                key={k}
                type="button"
                onClick={() => togglePref(k)}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold capitalize flex items-center justify-between ${
                  prefs[k] ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300' : 'border-zinc-200 dark:border-zinc-800 text-zinc-400'
                }`}
              >
                <span>{k}</span>
                <span>{prefs[k] ? 'On' : 'Off'}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Birthday Reminders */}
      {birthdays.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950 text-amber-600 flex items-center justify-center">
              <Cake className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">Birthday Today</p>
              <p className="text-xs text-zinc-500">
                Wish {birthdays.map(b => `@${b.username}`).join(', ')} a happy birthday!
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className="px-3 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-semibold"
          >
            Send Note
          </button>
        </div>
      )}

      {/* Pending Follow Requests */}
      {followRequests.length > 0 && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 space-y-3">
          <h3 className="text-sm font-bold">Follow Requests ({followRequests.length})</h3>
          {followRequests.map(r => (
            <div key={r.id} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar src={r.avatarUrl} name={r.displayName} size="sm" onClick={() => openProfile(r.username)} />
                <div>
                  <p className="text-sm font-semibold">{r.displayName}</p>
                  <p className="text-xs text-zinc-500">@{r.username}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleFollowRequest(r.id, true)}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <UserCheck className="w-3.5 h-3.5" /> Accept
                </button>
                <button
                  type="button"
                  onClick={() => handleFollowRequest(r.id, false)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold flex items-center gap-1"
                >
                  <UserX className="w-3.5 h-3.5" /> Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Notifications List */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl divide-y divide-zinc-100 dark:divide-zinc-800 overflow-hidden">
        {items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Bell className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto" />
            <p className="text-sm font-semibold">You are all caught up</p>
            <p className="text-xs text-zinc-500">Likes, comments, mentions, and new followers will appear here in real time.</p>
          </div>
        ) : (
          items.map(n => (
            <div
              key={n.id}
              onClick={() => {
                if (n.type === 'message') setActiveTab('messages');
                else if (n.type === 'live') setActiveTab('live');
                else if (n.actor) openProfile(n.actor.username);
              }}
              className={`p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors ${
                !n.isRead ? 'bg-rose-50/40 dark:bg-rose-950/10' : ''
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar src={n.actor?.avatarUrl} name={n.actor?.displayName || n.title} size="md" verified={n.actor?.isVerified} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{n.title}</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">{n.body}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-zinc-400 font-mono-num">{timeAgo(n.createdAt)}</span>
                {!n.isRead && <span className="w-2 h-2 rounded-full bg-rose-600" />}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
