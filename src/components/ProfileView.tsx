import React, { useEffect, useState } from 'react';
import {
  Settings,
  Share2,
  Lock,
  Shield,
  MessageCircle,
  Grid3X3,
  Film,
  Bookmark,
  Tag,
  MapPin,
  Link as LinkIcon,
  LogOut,
  Trash2,
  Ban,
  VolumeX,
  Star,
  KeyRound,
  MonitorSmartphone,
} from 'lucide-react';
import { MiniUser, Post, User } from '../types';
import { api, formatCompactNumber, readFileAsDataUrl, timeAgo, uploadMediaDataUrl } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';

interface ProfileData extends User {
  followersCount: number;
  followingCount: number;
  postsCount: number;
  followStatus: 'none' | 'accepted' | 'pending';
  safetyFlags: { blocked: boolean; muted: boolean; restricted: boolean; closeFriend: boolean };
  canViewContent: boolean;
}

export function ProfileView() {
  const {
    user,
    setUser,
    profileUsername,
    openProfile,
    openChatWithUser,
    logout,
    requireUser,
    notify,
  } = useApp();

  const targetUsername = profileUsername || user?.username;
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [savedPosts, setSavedPosts] = useState<Post[]>([]);
  const [taggedPosts, setTaggedPosts] = useState<Post[]>([]);
  const [highlights, setHighlights] = useState<any[]>([]);
  const [tab, setTab] = useState<'posts' | 'shorts' | 'tagged' | 'saved'>('posts');
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);

  // Connections modal
  const [connModal, setConnModal] = useState<'followers' | 'following' | null>(null);
  const [connections, setConnections] = useState<{ followers: MiniUser[]; following: MiniUser[] }>({ followers: [], following: [] });

  // Edit profile & Privacy/Security modal
  const [editOpen, setEditOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sessions, setSessions] = useState<any[]>([]);
  const [deletePass, setDeletePass] = useState('');
  const [twoFaSecret, setTwoFaSecret] = useState<string | null>(null);

  // Form state for editing
  const [editDisplay, setEditDisplay] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editLoc, setEditLoc] = useState('');
  const [editWeb, setEditWeb] = useState('');
  const [editBirthday, setEditBirthday] = useState('');

  const loadProfile = async () => {
    if (!targetUsername) return;
    try {
      const res = await api<any>(`/api/users/${encodeURIComponent(targetUsername)}`);
      setProfile(res.profile);
      setPosts(res.posts || []);
      setSavedPosts(res.savedPosts || []);
      setTaggedPosts(res.taggedPosts || []);
      setHighlights(res.highlights || []);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => {
    loadProfile();
  }, [targetUsername, user?.id]);

  if (!targetUsername) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4">
        <h2 className="text-xl font-bold">Your Creator Profile</h2>
        <p className="text-sm text-zinc-500">Sign in to customize your profile, highlights, saved posts, and privacy controls.</p>
        <button type="button" onClick={() => requireUser(() => {})} className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold">
          Sign In
        </button>
      </div>
    );
  }

  if (!profile) {
    return <div className="max-w-4xl mx-auto h-64 rounded-2xl bg-zinc-200/60 dark:bg-zinc-900 animate-pulse" />;
  }

  const isMe = user?.id === profile.id;

  const handleFollow = () => {
    requireUser(async () => {
      const res = await api<{ status: string }>(`/api/users/${profile.id}/follow`, { method: 'POST' });
      loadProfile();
      notify(res.status === 'pending' ? 'Follow request sent' : res.status === 'accepted' ? 'Following' : 'Unfollowed');
    });
  };

  const toggleSafety = async (relationType: 'block' | 'mute' | 'restrict' | 'close_friend') => {
    requireUser(async () => {
      const res = await api<{ active: boolean }>(`/api/users/${profile.id}/safety`, {
        method: 'POST',
        body: JSON.stringify({ relationType }),
      });
      loadProfile();
      notify(`${relationType.replace('_', ' ')} ${res.active ? 'enabled' : 'removed'}`);
    });
  };

  const openConnections = async (kind: 'followers' | 'following') => {
    const res = await api<{ followers: MiniUser[]; following: MiniUser[] }>(`/api/users/${profile.username}/connections`);
    setConnections(res);
    setConnModal(kind);
  };

  const startEdit = () => {
    setEditDisplay(profile.displayName);
    setEditBio(profile.bio);
    setEditLoc(profile.location);
    setEditWeb(profile.website);
    setEditBirthday(profile.birthday || '');
    setEditOpen(true);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api<{ user: User }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        displayName: editDisplay,
        bio: editBio,
        location: editLoc,
        website: editWeb,
        birthday: editBirthday,
      }),
    });
    setUser(res.user);
    setEditOpen(false);
    loadProfile();
    notify('Profile updated', 'success');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>, field: 'avatarUrl' | 'coverUrl') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    const up = await uploadMediaDataUrl(dataUrl, file.name);
    const res = await api<{ user: User }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify({ [field]: up.url }),
    });
    setUser(res.user);
    loadProfile();
    notify('Photo updated', 'success');
  };

  const openSettingsModal = async () => {
    setSettingsOpen(true);
    const res = await api<{ sessions: any[] }>('/api/auth/sessions');
    setSessions(res.sessions);
  };

  const updatePrivacy = async (patch: Record<string, any>) => {
    const res = await api<{ user: User }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setUser(res.user);
    loadProfile();
  };

  const toggle2FA = async () => {
    const res = await api<{ twoFactorEnabled: boolean; securityCode: string | null }>('/api/auth/2fa', {
      method: 'POST',
      body: JSON.stringify({ enabled: !user?.twoFactorEnabled }),
    });
    setTwoFaSecret(res.securityCode);
    if (user) setUser({ ...user, twoFactorEnabled: res.twoFactorEnabled });
    notify(res.twoFactorEnabled ? '2FA Enabled' : '2FA Disabled');
  };

  const revokeSession = async (idPrefix: string) => {
    await api(`/api/auth/sessions/${idPrefix}`, { method: 'DELETE' });
    setSessions(prev => prev.filter(s => s.id !== idPrefix));
    notify('Session revoked');
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/auth/account', { method: 'DELETE', body: JSON.stringify({ password: deletePass }) });
      await logout();
      notify('Account permanently deleted');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const gridPosts =
    tab === 'posts'
      ? posts.filter(p => !p.isShort)
      : tab === 'shorts'
      ? posts.filter(p => p.isShort)
      : tab === 'tagged'
      ? taggedPosts
      : savedPosts;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Cover + Profile Header Card */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
        <div className="relative h-44 sm:h-56 bg-gradient-to-r from-rose-500/20 via-amber-500/15 to-indigo-500/20">
          {profile.coverUrl && (
            <img src={profile.coverUrl} alt="Cover" className="w-full h-full object-cover" />
          )}
          {isMe && (
            <label className="absolute bottom-3 right-3 px-3 py-1.5 rounded-xl bg-black/60 text-white text-xs font-semibold cursor-pointer hover:bg-black/80">
              Change Cover
              <input type="file" accept="image/*" onChange={e => handlePhotoUpload(e, 'coverUrl')} className="hidden" />
            </label>
          )}
        </div>

        <div className="px-5 sm:px-6 pb-6">
          <div className="flex flex-wrap items-end justify-between gap-4 -mt-12 mb-4">
            <div className="relative">
              <Avatar
                src={profile.avatarUrl}
                name={profile.displayName}
                size="xl"
                verified={profile.isVerified}
                online={profile.onlineStatus}
              />
              {isMe && (
                <label className="absolute bottom-0 right-0 px-2 py-1 rounded-lg bg-zinc-900 text-white text-[10px] font-semibold cursor-pointer border border-white/20">
                  Edit
                  <input type="file" accept="image/*" onChange={e => handlePhotoUpload(e, 'avatarUrl')} className="hidden" />
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              {isMe ? (
                <>
                  <button
                    type="button"
                    onClick={startEdit}
                    className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    Edit Profile
                  </button>
                  <button
                    type="button"
                    onClick={openSettingsModal}
                    className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    <Settings className="w-3.5 h-3.5" /> Privacy & Security
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleFollow}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold ${
                      profile.followStatus === 'accepted'
                        ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                        : 'bg-rose-600 text-white hover:bg-rose-700'
                    }`}
                  >
                    {profile.followStatus === 'accepted' ? 'Following' : profile.followStatus === 'pending' ? 'Requested' : 'Follow'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openChatWithUser(profile.id)}
                    className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> Message
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSafety('close_friend')}
                    title="Close Friend"
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1 ${
                      profile.safetyFlags.closeFriend ? 'border-emerald-500 text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30' : 'border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" /> Close Friend
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSafety('mute')}
                    title="Mute user"
                    className="w-9 h-9 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center"
                  >
                    <VolumeX className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleSafety('block')}
                    title="Block user"
                    className="w-9 h-9 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-rose-600"
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`${window.location.origin}/?u=${profile.username}`);
                  notify('Profile link copied', 'success');
                }}
                aria-label="Share profile link"
                className="w-9 h-9 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-center justify-center"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{profile.displayName}</h1>
              {profile.isPrivate && <Lock className="w-4 h-4 text-zinc-400" />}
            </div>
            <p className="text-xs text-zinc-500">
              @{profile.username}
              {profile.lastSeenAt && !profile.onlineStatus && ` · Last seen ${timeAgo(profile.lastSeenAt)}`}
            </p>
            {profile.bio && <p className="text-sm text-zinc-700 dark:text-zinc-300 max-w-2xl">{profile.bio}</p>}

            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-500 pt-1">
              {profile.location && (
                <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{profile.location}</span>
              )}
              {profile.website && (
                <a href={profile.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-rose-600 hover:underline">
                  <LinkIcon className="w-3.5 h-3.5" />{profile.website.replace(/^https?:\/\//, '')}
                </a>
              )}
            </div>

            {/* Stats Row */}
            <div className="flex items-center gap-6 pt-3 text-sm">
              <div>
                <span className="font-bold font-mono-num">{formatCompactNumber(profile.postsCount)}</span>{' '}
                <span className="text-zinc-500">posts</span>
              </div>
              <button type="button" onClick={() => openConnections('followers')} className="hover:underline">
                <span className="font-bold font-mono-num">{formatCompactNumber(profile.followersCount)}</span>{' '}
                <span className="text-zinc-500">followers</span>
              </button>
              <button type="button" onClick={() => openConnections('following')} className="hover:underline">
                <span className="font-bold font-mono-num">{formatCompactNumber(profile.followingCount)}</span>{' '}
                <span className="text-zinc-500">following</span>
              </button>
            </div>
          </div>

          {/* Story Highlights */}
          {highlights.length > 0 && (
            <div className="flex items-center gap-4 overflow-x-auto no-scrollbar pt-5 mt-5 border-t border-zinc-100 dark:border-zinc-800">
              {highlights.map(h => (
                <div key={h.id} className="flex flex-col items-center gap-1.5 shrink-0">
                  <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-zinc-300 dark:border-zinc-700">
                    <img src={h.mediaUrl} alt={h.highlightTitle} className="w-full h-full object-cover" />
                  </div>
                  <span className="text-[11px] font-medium max-w-[68px] truncate">{h.highlightTitle}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Content Tabs */}
      {!profile.canViewContent ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-2">
          <Lock className="w-8 h-8 text-zinc-400 mx-auto" />
          <h3 className="font-semibold">This Account is Private</h3>
          <p className="text-xs text-zinc-500">Follow @{profile.username} to see their posts, shorts, and highlights.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => setTab('posts')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${tab === 'posts' ? 'bg-white dark:bg-zinc-800 shadow-sm' : 'text-zinc-500'}`}
            >
              <Grid3X3 className="w-3.5 h-3.5" /> Posts
            </button>
            <button
              type="button"
              onClick={() => setTab('shorts')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${tab === 'shorts' ? 'bg-white dark:bg-zinc-800 shadow-sm' : 'text-zinc-500'}`}
            >
              <Film className="w-3.5 h-3.5" /> Shorts
            </button>
            <button
              type="button"
              onClick={() => setTab('tagged')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${tab === 'tagged' ? 'bg-white dark:bg-zinc-800 shadow-sm' : 'text-zinc-500'}`}
            >
              <Tag className="w-3.5 h-3.5" /> Tagged
            </button>
            {isMe && (
              <button
                type="button"
                onClick={() => setTab('saved')}
                className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${tab === 'saved' ? 'bg-white dark:bg-zinc-800 shadow-sm' : 'text-zinc-500'}`}
              >
                <Bookmark className="w-3.5 h-3.5" /> Saved
              </button>
            )}
          </div>

          {gridPosts.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center text-sm text-zinc-500">
              No items in this tab yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {gridPosts.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPost(p)}
                  className="aspect-square rounded-2xl overflow-hidden bg-zinc-200 dark:bg-zinc-800 relative group text-left"
                >
                  {p.media[0] ? (
                    <img src={p.media[0].url} alt={p.caption} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                  ) : (
                    <div className="p-4 text-xs">{p.caption}</div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Selected Post Lightbox */}
      {selectedPost && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl">
            <PostCard
              post={selectedPost}
              onUpdated={u => setSelectedPost(u)}
              onDeleted={() => { setSelectedPost(null); loadProfile(); }}
            />
            <button type="button" onClick={() => setSelectedPost(null)} className="mt-3 w-full py-2.5 rounded-xl bg-white dark:bg-zinc-900 text-sm font-semibold">
              Close
            </button>
          </div>
        </div>
      )}

      {/* Followers / Following Modal */}
      {connModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
            <h3 className="font-semibold capitalize">{connModal}</h3>
            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {(connModal === 'followers' ? connections.followers : connections.following).map(u => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => { setConnModal(null); openProfile(u.username); }}
                  className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left"
                >
                  <Avatar src={u.avatarUrl} name={u.displayName} size="sm" verified={u.isVerified} />
                  <div>
                    <p className="text-sm font-semibold">{u.displayName}</p>
                    <p className="text-xs text-zinc-500">@{u.username}</p>
                  </div>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setConnModal(null)} className="w-full py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-sm">
              Close
            </button>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-3.5">
            <h3 className="font-bold text-lg">Edit Profile</h3>
            <input value={editDisplay} onChange={e => setEditDisplay(e.target.value)} placeholder="Display Name" className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm" />
            <textarea rows={3} value={editBio} onChange={e => setEditBio(e.target.value)} placeholder="Bio" className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm" />
            <input value={editLoc} onChange={e => setEditLoc(e.target.value)} placeholder="Location" className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm" />
            <input value={editWeb} onChange={e => setEditWeb(e.target.value)} placeholder="Website URL" className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm" />
            <div>
              <label className="text-xs text-zinc-500 block mb-1">Birthday (optional)</label>
              <input type="date" value={editBirthday} onChange={e => setEditBirthday(e.target.value)} className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm" />
            </div>
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setEditOpen(false)} className="flex-1 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-sm">Cancel</button>
              <button type="submit" className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* Privacy, Safety & Security Modal */}
      {settingsOpen && user && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg flex items-center gap-2"><Shield className="w-5 h-5 text-rose-500" /> Privacy, Safety & Security</h3>
              <button type="button" onClick={() => setSettingsOpen(false)} className="text-xs text-zinc-500">Close</button>
            </div>

            <div className="space-y-3 text-sm">
              <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950">
                <span>Private Account (Approve followers)</span>
                <input type="checkbox" checked={user.isPrivate} onChange={e => updatePrivacy({ isPrivate: e.target.checked })} className="accent-rose-600 w-4 h-4" />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950">
                <span>Show Online Status</span>
                <input type="checkbox" checked={user.showOnlineStatus} onChange={e => updatePrivacy({ showOnlineStatus: e.target.checked })} className="accent-rose-600 w-4 h-4" />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950">
                <span>Show Last Seen Timestamp</span>
                <input type="checkbox" checked={user.showLastSeen} onChange={e => updatePrivacy({ showLastSeen: e.target.checked })} className="accent-rose-600 w-4 h-4" />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950">
                <span>Parental & Content Safety Filter</span>
                <input type="checkbox" checked={user.safetyMode} onChange={e => updatePrivacy({ safetyMode: e.target.checked })} className="accent-rose-600 w-4 h-4" />
              </label>

              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 flex items-center justify-between">
                <span>Who can message you</span>
                <select
                  value={user.messagePrivacy}
                  onChange={e => updatePrivacy({ messagePrivacy: e.target.value })}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                >
                  <option value="everyone">Everyone</option>
                  <option value="followers">Followers only</option>
                  <option value="nobody">Nobody</option>
                </select>
              </div>
            </div>

            {/* 2FA */}
            <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <KeyRound className="w-4 h-4 text-rose-500" /> Two-Factor Authentication
                </div>
                <button
                  type="button"
                  onClick={toggle2FA}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${user.twoFactorEnabled ? 'bg-emerald-600 text-white' : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'}`}
                >
                  {user.twoFactorEnabled ? 'Enabled' : 'Enable 2FA'}
                </button>
              </div>
              {twoFaSecret && (
                <p className="text-xs text-emerald-600 font-mono-num">Your 2FA verification code: {twoFaSecret}</p>
              )}
            </div>

            {/* Active Sessions */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                <MonitorSmartphone className="w-3.5 h-3.5" /> Active Sessions
              </h4>
              <div className="space-y-1.5">
                {sessions.map(s => (
                  <div key={s.id} className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 flex items-center justify-between text-xs">
                    <div className="truncate pr-2">
                      <p className="font-medium truncate">{s.deviceInfo}</p>
                      <p className="text-zinc-400 font-mono-num">{s.ipAddress} · {timeAgo(s.createdAt)} {s.isCurrent ? '(Current)' : ''}</p>
                    </div>
                    {!s.isCurrent && (
                      <button type="button" onClick={() => revokeSession(s.id)} className="text-rose-600 font-semibold shrink-0">
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Account Deletion */}
            <form onSubmit={handleDeleteAccount} className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 space-y-2.5">
              <h4 className="text-xs font-bold text-rose-600 flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5" /> Delete Account Permanently
              </h4>
              <div className="flex gap-2">
                <input
                  type="password"
                  required
                  value={deletePass}
                  onChange={e => setDeletePass(e.target.value)}
                  placeholder="Confirm password"
                  className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-rose-200 dark:border-rose-800 text-xs"
                />
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold">
                  Delete
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
