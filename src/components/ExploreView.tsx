import { useEffect, useState } from 'react';
import { Search, Hash, Music, Users, Play, Heart } from 'lucide-react';
import { MiniUser, Post } from '../types';
import { api, formatCompactNumber } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';

interface ExploreViewProps {
  initialQuery?: string;
}

export function ExploreView({ initialQuery = '' }: ExploreViewProps) {
  const { openProfile, requireUser, setActiveTab } = useApp();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState('all');
  const [data, setData] = useState<{
    trendingPosts: Post[];
    popularShorts: Post[];
    suggestedAccounts: (MiniUser & { followersCount: number; isFollowing: boolean })[];
    trendingHashtags: { tag: string; count: number }[];
    trendingSounds: { name: string; artist: string; count: number }[];
    communities: { id: string; name: string; members: number; tag: string }[];
  }>({
    trendingPosts: [],
    popularShorts: [],
    suggestedAccounts: [],
    trendingHashtags: [],
    trendingSounds: [],
    communities: [],
  });
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/api/explore?q=${encodeURIComponent(query)}&category=${encodeURIComponent(category)}`)
        .then(setData)
        .catch(() => {});
    }, 150);
    return () => clearTimeout(t);
  }, [query, category]);

  const handleFollow = (targetId: string) => {
    requireUser(async () => {
      const res = await api<{ status: string }>(`/api/users/${targetId}/follow`, { method: 'POST' });
      setData(prev => ({
        ...prev,
        suggestedAccounts: prev.suggestedAccounts.map(a => a.id === targetId ? { ...a, isFollowing: res.status === 'accepted' } : a),
      }));
    });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Smart Search Bar with Autocomplete */}
      <div className="relative">
        <Search className="w-5 h-5 text-zinc-400 absolute left-4 top-3.5" />
        <input
          type="text"
          value={query}
          onFocus={() => setShowSuggestions(true)}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search creators, #hashtags, posts, or sounds..."
          className="w-full pl-12 pr-4 py-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
        />

        {showSuggestions && query.trim().length > 0 && (
          <div className="absolute left-0 right-0 top-14 z-30 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-xl p-3 space-y-2 max-h-72 overflow-y-auto">
            {data.suggestedAccounts.slice(0, 3).map(u => (
              <button
                key={u.id}
                type="button"
                onClick={() => openProfile(u.username)}
                className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 text-left"
              >
                <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                <div>
                  <p className="text-sm font-semibold">{u.displayName}</p>
                  <p className="text-xs text-zinc-500">@{u.username}</p>
                </div>
              </button>
            ))}
            {data.trendingHashtags.slice(0, 3).map(h => (
              <button
                key={h.tag}
                type="button"
                onClick={() => setQuery(h.tag)}
                className="w-full flex items-center justify-between p-2 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 text-left text-xs"
              >
                <span className="font-semibold flex items-center gap-1.5"><Hash className="w-3.5 h-3.5 text-rose-500" /> {h.tag}</span>
                <span className="text-zinc-400 font-mono-num">{h.count} posts</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {['all', 'photos', 'shorts', 'streetphotography', 'ceramics', 'sounddesign', 'alpine'].map(cat => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold capitalize shrink-0 border transition-colors ${
              category === cat
                ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 border-transparent'
                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {cat === 'all' ? 'All Discover' : cat}
          </button>
        ))}
      </div>

      {/* People & Communities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {/* Trending Posts Grid */}
          <section className="space-y-3">
            <h2 className="text-base font-bold">Trending Posts</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {data.trendingPosts.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPost(p)}
                  className="group relative aspect-square rounded-2xl overflow-hidden bg-zinc-200 dark:bg-zinc-800 text-left"
                >
                  {p.media[0] ? (
                    <img src={p.media[0].url} alt={p.caption} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                  ) : (
                    <div className="p-4 text-xs">{p.caption}</div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity p-3 flex items-end justify-between text-white text-xs">
                    <span className="truncate font-semibold">@{p.author?.username}</span>
                    <span className="inline-flex items-center gap-1 font-mono-num shrink-0">
                      <Heart className="w-3.5 h-3.5 fill-current" /> {p.likesCount}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Popular Shorts */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Popular Shorts</h2>
              <button type="button" onClick={() => setActiveTab('shorts')} className="text-xs font-semibold text-rose-600">Watch All</button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {data.popularShorts.map(s => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveTab('shorts')}
                  className="relative aspect-[9/14] rounded-2xl overflow-hidden bg-zinc-900 text-left group"
                >
                  {s.media[0] && (
                    <img src={s.media[0].url} alt={s.caption} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent p-3 flex flex-col justify-between text-white">
                    <Play className="w-5 h-5 self-end" />
                    <div>
                      <p className="text-xs font-semibold line-clamp-2">{s.caption}</p>
                      <p className="text-[11px] text-white/75 font-mono-num mt-1">{formatCompactNumber(s.viewsCount)} views</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Sidebar: Creators, Communities, Sounds */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3.5">
            <h3 className="text-sm font-bold">Creators to Follow</h3>
            {data.suggestedAccounts.map(u => (
              <div key={u.id} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar src={u.avatarUrl} name={u.displayName} size="sm" verified={u.isVerified} onClick={() => openProfile(u.username)} />
                  <div className="min-w-0">
                    <button type="button" onClick={() => openProfile(u.username)} className="text-xs font-semibold block truncate hover:underline">
                      {u.displayName}
                    </button>
                    <p className="text-[11px] text-zinc-500 truncate">@{u.username}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleFollow(u.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    u.isFollowing ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300' : 'bg-rose-600 text-white'
                  }`}
                >
                  {u.isFollowing ? 'Following' : 'Follow'}
                </button>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Users className="w-4 h-4 text-rose-500" /> Communities
            </h3>
            {data.communities.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.tag)}
                className="w-full p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-between text-left"
              >
                <span className="text-xs font-semibold">{c.name}</span>
                <span className="text-[11px] text-zinc-500 font-mono-num">{c.members}</span>
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-2.5">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Music className="w-4 h-4 text-rose-500" /> Audio & Sounds
            </h3>
            {data.trendingSounds.map(s => (
              <div key={s.name} className="flex items-center justify-between text-xs py-1">
                <span className="font-medium truncate">{s.name}</span>
                <span className="text-zinc-400 shrink-0">{s.artist}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Selected Post Lightbox */}
      {selectedPost && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl">
            <PostCard
              post={selectedPost}
              onUpdated={u => setSelectedPost(u)}
              onDeleted={() => setSelectedPost(null)}
            />
            <button
              type="button"
              onClick={() => setSelectedPost(null)}
              className="mt-3 w-full py-2.5 rounded-xl bg-white dark:bg-zinc-900 text-sm font-semibold"
            >
              Close Preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
