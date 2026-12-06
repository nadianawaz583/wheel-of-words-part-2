import React, { useEffect, useState } from 'react';
import { ShieldAlert, Users, FileText, Flag, Hash, Settings, BadgeCheck, Ban, Trash2, CheckCircle } from 'lucide-react';
import { api, timeAgo } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';

export function AdminDashboardView() {
  const { user, setUser, requireUser, notify } = useApp();
  const [status, setStatus] = useState<{ isAdmin: boolean; needsFirstRunSetup: boolean } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [overview, setOverview] = useState<any>(null);
  const [subTab, setSubTab] = useState<'users' | 'reports' | 'content' | 'settings'>('users');

  const checkStatus = async () => {
    if (!user) return;
    const s = await api<{ isAdmin: boolean; needsFirstRunSetup: boolean }>('/api/admin/status');
    setStatus(s);
    if (s.isAdmin) {
      const ov = await api('/api/admin/overview');
      setOverview(ov);
    }
  };

  useEffect(() => {
    checkStatus().catch(() => {});
  }, [user?.id, user?.role]);

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4">
        <ShieldAlert className="w-8 h-8 text-rose-500 mx-auto" />
        <h2 className="text-xl font-bold">Administrator Console</h2>
        <p className="text-sm text-zinc-500">Sign in to access platform moderation and analytics.</p>
        <button type="button" onClick={() => requireUser(() => {})} className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold">
          Sign In
        </button>
      </div>
    );
  }

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api<{ user: any }>('/api/admin/claim', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setUser(res.user);
      notify('Administrator access granted', 'success');
      checkStatus();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  if (!status?.isAdmin) {
    return (
      <div className="max-w-md mx-auto py-12">
        <form onSubmit={handleClaimAdmin} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-6 h-6 text-rose-600" />
            <h2 className="text-lg font-bold">
              {status?.needsFirstRunSetup ? 'First-Run Admin Setup' : 'Verify Administrator Access'}
            </h2>
          </div>
          <p className="text-sm text-zinc-500">
            {status?.needsFirstRunSetup
              ? 'No administrator passcode is configured yet. Choose an admin passcode to claim and lock console access.'
              : 'Enter the platform administrator passcode to unlock moderation and analytics.'}
          </p>
          <input
            type="password"
            required
            minLength={4}
            value={passcode}
            onChange={e => setPasscode(e.target.value)}
            placeholder="Administrator passcode (4+ chars)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
          />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold">
            {status?.needsFirstRunSetup ? 'Set Passcode & Claim Admin' : 'Unlock Admin Console'}
          </button>
        </form>
      </div>
    );
  }

  if (!overview) {
    return <div className="max-w-6xl mx-auto h-64 rounded-2xl bg-zinc-200/60 dark:bg-zinc-900 animate-pulse" />;
  }

  const m = overview.metrics;

  const toggleUserVerify = async (u: any) => {
    await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ isVerified: !u.isVerified }) });
    checkStatus();
  };

  const toggleUserSuspend = async (u: any) => {
    const next = u.status === 'suspended' ? 'active' : 'suspended';
    await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
    checkStatus();
  };

  const resolveReport = async (id: string, nextStatus: 'resolved' | 'dismissed') => {
    await api(`/api/admin/reports/${id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) });
    checkStatus();
  };

  const removePost = async (id: string) => {
    await api(`/api/posts/${id}`, { method: 'DELETE' });
    checkStatus();
    notify('Content removed by moderation');
  };

  const updateSetting = async (key: string, value: string) => {
    await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ [key]: value }) });
    checkStatus();
    notify('Platform setting saved', 'success');
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Admin & Moderation Console</h1>
          <p className="text-sm text-zinc-500">Platform growth analytics, user verification, reports, and safety controls.</p>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Users', value: m.totalUsers },
          { label: 'Active Users', value: m.activeUsers },
          { label: 'Feed Posts', value: m.totalPosts },
          { label: 'Short Videos', value: m.totalShorts },
          { label: 'Active Stories', value: m.totalStories },
          { label: 'Messages', value: m.totalMessages },
        ].map(k => (
          <div key={k.label} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4">
            <p className="text-xs text-zinc-500">{k.label}</p>
            <p className="text-2xl font-bold font-mono-num mt-1">{k.value}</p>
          </div>
        ))}
      </div>

      {/* Section Tabs */}
      <div className="flex gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl w-fit">
        {[
          { id: 'users', label: 'Users', icon: Users },
          { id: 'reports', label: `Reports (${overview.reports.filter((r: any) => r.status === 'pending').length})`, icon: Flag },
          { id: 'content', label: 'Content & Tags', icon: FileText },
          { id: 'settings', label: 'Platform Settings', icon: Settings },
        ].map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as any)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
              subTab === t.id ? 'bg-white dark:bg-zinc-800 shadow-sm' : 'text-zinc-500'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {subTab === 'users' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500">
              <tr>
                <th className="p-4">User</th>
                <th className="p-4">Role</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {overview.users.map((u: any) => (
                <tr key={u.id}>
                  <td className="p-4">
                    <div className="flex items-center gap-2.5">
                      <Avatar src={u.avatarUrl} name={u.displayName} size="sm" verified={u.isVerified} />
                      <div>
                        <p className="font-semibold">{u.displayName}</p>
                        <p className="text-xs text-zinc-500">@{u.username}</p>
                      </div>
                    </div>
                  </td>
                  <td className="p-4 text-xs capitalize">{u.role}</td>
                  <td className="p-4 text-xs">
                    <span className={u.status === 'suspended' ? 'text-rose-600 font-semibold' : 'text-emerald-600 font-semibold'}>
                      {u.status}
                    </span>
                  </td>
                  <td className="p-4 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => toggleUserVerify(u)}
                      className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <BadgeCheck className="w-3.5 h-3.5 text-indigo-500" /> {u.isVerified ? 'Unverify' : 'Verify'}
                    </button>
                    {u.id !== user.id && (
                      <button
                        type="button"
                        onClick={() => toggleUserSuspend(u)}
                        className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold inline-flex items-center gap-1 text-rose-600"
                      >
                        <Ban className="w-3.5 h-3.5" /> {u.status === 'suspended' ? 'Restore' : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'reports' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl divide-y divide-zinc-100 dark:divide-zinc-800">
          {overview.reports.length === 0 ? (
            <p className="p-8 text-center text-sm text-zinc-500">No user or content reports submitted.</p>
          ) : (
            overview.reports.map((r: any) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-semibold">
                    {r.target_type.toUpperCase()} ({r.target_id}) · <span className="text-rose-600">{r.reason}</span>
                  </p>
                  <p className="text-xs text-zinc-500">
                    Reported by @{r.reporter_username} · {timeAgo(r.created_at)} · Status: {r.status}
                  </p>
                </div>
                {r.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => resolveReport(r.id, 'resolved')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                    >
                      <CheckCircle className="w-3.5 h-3.5" /> Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveReport(r.id, 'dismissed')}
                      className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {subTab === 'content' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl divide-y divide-zinc-100 dark:divide-zinc-800">
            {overview.posts.map((p: any) => (
              <div key={p.id} className="p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold">@{p.username} · {p.isShort ? 'Short' : 'Post'} · <span className="font-mono-num">{p.viewsCount} views</span></p>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300 truncate">{p.caption}</p>
                </div>
                <button
                  type="button"
                  onClick={() => removePost(p.id)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-1 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              </div>
            ))}
          </div>

          <div className="lg:col-span-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold flex items-center gap-1.5"><Hash className="w-4 h-4 text-rose-500" /> Active Hashtags</h3>
            {overview.hashtags.map((h: any) => (
              <div key={h.tag} className="flex items-center justify-between text-xs py-1">
                <span className="font-semibold">#{h.tag}</span>
                <span className="text-zinc-500 font-mono-num">{h.count} uses</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'settings' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-4 max-w-2xl">
          <h3 className="font-bold text-base">Platform Configuration</h3>
          <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 text-sm">
            <span>Allow New User Registrations</span>
            <input
              type="checkbox"
              checked={overview.settings.allow_registrations !== 'false'}
              onChange={e => updateSetting('allow_registrations', String(e.target.checked))}
              className="accent-rose-600 w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 text-sm">
            <span>Strict Automated Spam Detection</span>
            <input
              type="checkbox"
              checked={overview.settings.spam_filter_strict === 'true'}
              onChange={e => updateSetting('spam_filter_strict', String(e.target.checked))}
              className="accent-rose-600 w-4 h-4"
            />
          </label>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-zinc-500">Community Guidelines Notice</label>
            <textarea
              rows={3}
              defaultValue={overview.settings.community_guidelines}
              onBlur={e => updateSetting('community_guidelines', e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
            />
          </div>
        </div>
      )}
    </div>
  );
}
