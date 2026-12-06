import { useEffect, useRef, useState, useCallback } from 'react';
import { Plus, Radio, Hash, Music, UserPlus, Sparkles } from 'lucide-react';
import { api, formatCompactNumber } from '../lib/api';
import { LiveStream, MiniUser, Post, Story } from '../types';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';
import { StoryViewerModal } from './StoryViewerModal';

interface FeedViewProps {
  onSelectHashtag: (tag: string) => void;
}

export function FeedView({ onSelectHashtag }: FeedViewProps) {
  const { user, setActiveTab, requireUser, openProfile, notify } = useApp();
  const [feedMode, setFeedMode] = useState<'feed' | 'following'>('feed');
  const [posts, setPosts] = useState<Post[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStream[]>([]);
  const [suggestions, setSuggestions] = useState<(MiniUser & { followersCount: number; isFollowing: boolean })[]>([]);
  const [trendingTags, setTrendingTags] = useState<{ tag: string; count: number }[]>([]);
  const [trendingSounds, setTrendingSounds] = useState<{ name: string; artist: string; count: number }[]>([]);

  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const loadStories = useCallback(async () => {
    try {
      const res = await api<{ stories: Story[] }>('/api/stories');
      setStories(res.stories);
    } catch { /* ignore */ }
  }, []);

  const loadPosts = useCallback(async (reset = false) => {
    const nextOffset = reset ? 0 : offset;
    try {
      const res = await api<{ posts: Post[]; hasMore: boolean }>(
        `/api/posts?mode=${feedMode}&limit=8&offset=${nextOffset}`
      );
      if (reset) {
        setPosts(res.posts);
        setOffset(res.posts.length);
      } else {
        setPosts(prev => {
          const seen = new Set(prev.map(p => p.id));
          return [...prev, ...res.posts.filter(p => !seen.has(p.id))];
        });
        setOffset(nextOffset + res.posts.length);
      }
      setHasMore(res.hasMore);
    } finally {
      setLoading(false);
    }
  }, [feedMode, offset]);

  useEffect(() => {
    setLoading(true);
    loadPosts(true);
    loadStories();
    api<{ streams: LiveStream[] }>('/api/live').then(d => setLiveStreams(d.streams)).catch(() => {});
    api<any>('/api/explore').then(d => {
      setSuggestions((d.suggestedAccounts || []).slice(0, 4));
      setTrendingTags((d.trendingHashtags || []).slice(0, 6));
      setTrendingSounds((d.trendingSounds || []).slice(0, 4));
    }).catch(() => {});
  }, [feedMode, user?.id]);

  // Infinite scroll observer
  useEffect(() => {
    if (!hasMore || loading) return;
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) {
        loadPosts(false);
      }
    }, { rootMargin: '200px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadPosts]);

  const handleFollowSuggestion = (targetId: string) => {
    requireUser(async () => {
      const res = await api<{ status: string }>(`/api/users/${targetId}/follow`, { method: 'POST' });
      setSuggestions(prev => prev.map(s => s.id === targetId ? { ...s, isFollowing: res.status === 'accepted' } : s));
      notify(res.status === 'accepted' ? 'Following creator' : 'Unfollowed');
    });
  };

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Main Feed Column */}
      <div className="lg:col-span-8 space-y-6">
        {/* Stories Strip */}
        <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center gap-4 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => requireUser(() => setActiveTab('create'))}
              className="flex flex-col items-center gap-1.5 shrink-0 group"
            >
              <div className="w-14 h-14 rounded-full border-2 border-dashed border-rose-400 dark:border-rose-500/70 flex items-center justify-center bg-rose-50/50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 group-hover:scale-105 transition-transform">
                <Plus className="w-6 h-6" />
              </div>
              <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 w-16 text-center truncate">
                Your Story
              </span>
            </button>

            {stories.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setViewerIndex(idx)}
                className="flex flex-col items-center gap-1.5 shrink-0 group"
              >
                <div className="group-hover:scale-105 transition-transform">
                  <Avatar
                    src={s.author.avatarUrl}
                    name={s.author.displayName}
                    size="lg"
                    ring={!s.viewedByMe}
                  />
                </div>
                <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 w-16 text-center truncate">
                  {s.author.username}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Live Streams Strip (if active) */}
        {liveStreams.length > 0 && (
          <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                <Radio className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {liveStreams[0].host.displayName} is live: {liveStreams[0].title}
                </p>
                <p className="text-xs text-zinc-500 font-mono-num">
                  {liveStreams[0].viewerCount} watching · {liveStreams[0].category}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Join Live
            </button>
          </section>
        )}

        {/* Feed Filter Switcher */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
            <button
              type="button"
              onClick={() => setFeedMode('feed')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                feedMode === 'feed' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-sm' : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              For You
            </button>
            <button
              type="button"
              onClick={() => requireUser(() => setFeedMode('following'))}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                feedMode === 'following' ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-sm' : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Following
            </button>
          </div>

          <button
            type="button"
            onClick={() => requireUser(() => setActiveTab('create'))}
            className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            New Post
          </button>
        </div>

        {/* Posts List */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2].map(i => (
              <div key={i} className="h-96 rounded-2xl bg-zinc-200/60 dark:bg-zinc-900 animate-pulse" />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-3">
            <Sparkles className="w-8 h-8 text-rose-500 mx-auto" />
            <h3 className="font-semibold text-base">Your feed is quiet</h3>
            <p className="text-sm text-zinc-500 max-w-sm mx-auto">
              Follow creators in Explore or publish your first photo, carousel, or story.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('explore')}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold"
            >
              Explore Creators
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {posts.map(post => (
              <PostCard
                key={post.id}
                post={post}
                onUpdated={updated => setPosts(prev => prev.map(p => (p.id === updated.id ? updated : p)))}
                onDeleted={id => setPosts(prev => prev.filter(p => p.id !== id))}
                onHashtagClick={onSelectHashtag}
              />
            ))}
            <div ref={sentinelRef} className="h-6" />
          </div>
        )}
      </div>

      {/* Right Discovery Sidebar (Desktop) */}
      <aside className="hidden lg:block lg:col-span-4 space-y-6">
        <div className="sticky top-6 space-y-6">
          {/* Suggested Creators */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Suggested Creators</h3>
              <button
                type="button"
                onClick={() => setActiveTab('explore')}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
              >
                See all
              </button>
            </div>
            <div className="space-y-3.5">
              {suggestions.map(s => (
                <div key={s.id} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={s.avatarUrl}
                      name={s.displayName}
                      size="sm"
                      verified={s.isVerified}
                      onClick={() => openProfile(s.username)}
                    />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openProfile(s.username)}
                        className="text-xs font-semibold block truncate hover:underline"
                      >
                        {s.displayName}
                      </button>
                      <span className="text-[11px] text-zinc-500 block truncate">
                        @{s.username} · {formatCompactNumber(s.followersCount)} followers
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleFollowSuggestion(s.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      s.isFollowing
                        ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                        : 'bg-rose-600 text-white hover:bg-rose-700'
                    }`}
                  >
                    {s.isFollowing ? 'Following' : (
                      <span className="inline-flex items-center gap-1"><UserPlus className="w-3 h-3" /> Follow</span>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Trending Hashtags */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold">Trending Topics</h3>
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {trendingTags.map(t => (
                <button
                  key={t.tag}
                  type="button"
                  onClick={() => onSelectHashtag(t.tag)}
                  className="w-full py-2.5 flex items-center justify-between text-left hover:opacity-80"
                >
                  <span className="text-xs font-semibold flex items-center gap-1.5">
                    <Hash className="w-3.5 h-3.5 text-rose-500" />
                    {t.tag}
                  </span>
                  <span className="text-xs text-zinc-400 font-mono-num">{t.count} posts</span>
                </button>
              ))}
            </div>
          </div>

          {/* Trending Sounds */}
          {trendingSounds.length > 0 && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold">Trending Sounds</h3>
              <div className="space-y-2.5">
                {trendingSounds.map(s => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setActiveTab('shorts')}
                    className="w-full flex items-center justify-between text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60 p-1.5 -mx-1.5 rounded-xl"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                        <Music className="w-4 h-4 text-rose-500" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{s.name}</p>
                        <p className="text-[11px] text-zinc-500 truncate">{s.artist}</p>
                      </div>
                    </div>
                    <span className="text-[11px] text-zinc-400 font-mono-num shrink-0">{s.count} reels</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>

      {viewerIndex !== null && (
        <StoryViewerModal
          stories={stories}
          initialIndex={viewerIndex}
          onClose={() => setViewerIndex(null)}
          onRefresh={loadStories}
        />
      )}
    </div>
  );
}
