import React, { useEffect, useRef, useState } from 'react';
import {
  Heart,
  MessageCircle,
  Bookmark,
  Share2,
  ChevronUp,
  ChevronDown,
  Music,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Send,
  Plus,
} from 'lucide-react';
import { CommentItem, Post } from '../types';
import { api, FILTER_CSS, formatCompactNumber } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';

export function ShortsView() {
  const { openProfile, requireUser, setActiveTab, notify } = useApp();
  const [shorts, setShorts] = useState<Post[]>([]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentText, setCommentText] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    api<{ posts: Post[] }>('/api/posts?mode=shorts&limit=20&offset=0')
      .then(d => setShorts(d.posts))
      .catch(() => {});
  }, []);

  const current = shorts[idx];

  useEffect(() => {
    if (!current) return;
    api(`/api/posts/${current.id}/view`, { method: 'POST' }).catch(() => {});
    setSpeed(current.playbackSpeed || 1);
    setCommentsOpen(false);
    setComments([]);
  }, [current?.id]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
      if (playing) videoRef.current.play().catch(() => {});
      else videoRef.current.pause();
    }
  }, [playing, speed, idx]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') setIdx(i => Math.min(shorts.length - 1, i + 1));
      if (e.key === 'ArrowUp') setIdx(i => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shorts.length]);

  const handleLike = () => {
    if (!current) return;
    requireUser(async () => {
      const res = await api<{ isLiked: boolean; likesCount: number }>(`/api/posts/${current.id}/like`, { method: 'POST' });
      setShorts(prev => prev.map(s => s.id === current.id ? { ...s, isLiked: res.isLiked, likesCount: res.likesCount } : s));
    });
  };

  const handleBookmark = () => {
    if (!current) return;
    requireUser(async () => {
      const res = await api<{ isBookmarked: boolean }>(`/api/posts/${current.id}/bookmark`, { method: 'POST' });
      setShorts(prev => prev.map(s => s.id === current.id ? { ...s, isBookmarked: res.isBookmarked } : s));
      notify(res.isBookmarked ? 'Saved short' : 'Removed from saved');
    });
  };

  const handleFollow = () => {
    if (!current?.author) return;
    requireUser(async () => {
      const res = await api<{ status: string }>(`/api/users/${current.author!.id}/follow`, { method: 'POST' });
      setShorts(prev => prev.map(s => s.id === current.id ? { ...s, isFollowingAuthor: res.status === 'accepted' } : s));
    });
  };

  const loadComments = async () => {
    if (!current) return;
    setCommentsOpen(true);
    const res = await api<{ comments: CommentItem[] }>(`/api/posts/${current.id}/comments`);
    setComments(res.comments);
  };

  const submitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!current || !commentText.trim()) return;
    requireUser(async () => {
      const res = await api<{ comment: CommentItem }>(`/api/posts/${current.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: commentText }),
      });
      setComments(prev => [...prev, res.comment]);
      setCommentText('');
      setShorts(prev => prev.map(s => s.id === current.id ? { ...s, commentsCount: s.commentsCount + 1 } : s));
    });
  };

  if (!current) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4">
        <p className="text-sm text-zinc-500">No short videos yet. Record or upload the first Short!</p>
        <button
          type="button"
          onClick={() => requireUser(() => setActiveTab('create'))}
          className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold"
        >
          Create Short
        </button>
      </div>
    );
  }

  const media = current.media[0];
  const isRealVideo = media?.type === 'video';

  return (
    <div className="flex items-center justify-center gap-6 py-2">
      {/* Vertical 9:16 Player Frame */}
      <div className="relative w-full max-w-[400px] h-[78vh] min-h-[540px] max-h-[760px] rounded-3xl overflow-hidden bg-zinc-950 border border-zinc-800 shadow-2xl">
        {isRealVideo ? (
          <video
            ref={videoRef}
            src={media.url}
            loop
            autoPlay
            muted={muted}
            playsInline
            onClick={() => setPlaying(p => !p)}
            style={{ filter: FILTER_CSS[media.filter || 'none'] }}
            className="w-full h-full object-cover cursor-pointer"
          />
        ) : (
          <div
            onClick={() => setPlaying(p => !p)}
            className="w-full h-full relative overflow-hidden cursor-pointer"
          >
            <img
              src={media?.url}
              alt={current.caption}
              style={{
                filter: FILTER_CSS[media?.filter || 'none'],
                transform: playing ? 'scale(1.08)' : 'scale(1)',
                transition: `transform ${8 / speed}s ease-in-out`,
              }}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        {/* Measured Gradient Scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/40 pointer-events-none" />

        {/* Top Player Controls */}
        <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-20">
          <button
            type="button"
            onClick={() => setPlaying(p => !p)}
            className="px-3 py-1.5 rounded-full bg-black/50 backdrop-blur-md text-white text-xs font-medium flex items-center gap-1.5"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {playing ? 'Playing' : 'Paused'}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSpeed(s => (s === 1 ? 1.5 : s === 1.5 ? 2 : s === 2 ? 0.5 : 1))}
              className="px-2.5 py-1.5 rounded-full bg-black/50 backdrop-blur-md text-white text-xs font-mono-num"
            >
              {speed}x
            </button>
            <button
              type="button"
              onClick={() => setMuted(m => !m)}
              aria-label="Toggle mute"
              className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => requireUser(() => setActiveTab('create'))}
              aria-label="Create new short"
              className="w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Action Rail */}
        <div className="absolute right-3 bottom-24 z-20 flex flex-col items-center gap-4 text-white">
          <button type="button" onClick={handleLike} className="flex flex-col items-center gap-1">
            <div className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md ${current.isLiked ? 'bg-rose-600' : 'bg-black/50'}`}>
              <Heart className={`w-5 h-5 ${current.isLiked ? 'fill-current' : ''}`} />
            </div>
            <span className="text-[11px] font-mono-num">{formatCompactNumber(current.likesCount)}</span>
          </button>

          <button type="button" onClick={loadComments} className="flex flex-col items-center gap-1">
            <div className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center">
              <MessageCircle className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-mono-num">{formatCompactNumber(current.commentsCount)}</span>
          </button>

          <button type="button" onClick={handleBookmark} className="flex flex-col items-center gap-1">
            <div className={`w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center ${current.isBookmarked ? 'bg-amber-500' : 'bg-black/50'}`}>
              <Bookmark className={`w-5 h-5 ${current.isBookmarked ? 'fill-current' : ''}`} />
            </div>
            <span className="text-[11px]">Save</span>
          </button>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href);
              notify('Short link copied', 'success');
            }}
            className="flex flex-col items-center gap-1"
          >
            <div className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center">
              <Share2 className="w-5 h-5" />
            </div>
            <span className="text-[11px]">Share</span>
          </button>
        </div>

        {/* Bottom Metadata Overlay */}
        <div className="absolute bottom-5 left-4 right-16 z-20 text-white space-y-2.5">
          <div className="flex items-center gap-2.5">
            <Avatar
              src={current.author?.avatarUrl}
              name={current.author?.displayName || 'Creator'}
              size="sm"
              onClick={() => current.author && openProfile(current.author.username)}
            />
            <button
              type="button"
              onClick={() => current.author && openProfile(current.author.username)}
              className="text-sm font-semibold hover:underline"
            >
              @{current.author?.username}
            </button>
            {!current.isFollowingAuthor && (
              <button
                type="button"
                onClick={handleFollow}
                className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold"
              >
                Follow
              </button>
            )}
          </div>
          <p className="text-sm leading-snug line-clamp-3">{current.caption}</p>
          <div className="flex items-center gap-3 text-xs text-white/80">
            {current.soundName && (
              <span className="inline-flex items-center gap-1 truncate">
                <Music className="w-3.5 h-3.5 shrink-0" />
                {current.soundName} — {current.soundArtist}
              </span>
            )}
            <span className="font-mono-num shrink-0">{formatCompactNumber(current.viewsCount)} views</span>
          </div>
        </div>

        {/* Slide-up Comments Drawer */}
        {commentsOpen && (
          <div className="absolute inset-x-0 bottom-0 h-2/3 bg-white dark:bg-zinc-900 rounded-t-3xl z-30 p-4 flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <h4 className="font-semibold text-sm">Comments ({comments.length})</h4>
              <button type="button" onClick={() => setCommentsOpen(false)} className="text-xs text-zinc-500">Close</button>
            </div>
            <div className="flex-1 overflow-y-auto py-3 space-y-3">
              {comments.map(c => (
                <div key={c.id} className="flex gap-2.5">
                  <Avatar src={c.author.avatarUrl} name={c.author.displayName} size="xs" />
                  <div className="text-xs">
                    <span className="font-semibold mr-1.5">@{c.author.username}</span>
                    <span className="text-zinc-700 dark:text-zinc-300">{c.content}</span>
                  </div>
                </div>
              ))}
            </div>
            <form onSubmit={submitComment} className="flex gap-2 pt-2">
              <input
                type="text"
                value={commentText}
                onChange={e => setCommentText(e.target.value)}
                placeholder="Add a comment..."
                className="flex-1 px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs"
              />
              <button type="submit" className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center">
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Vertical Navigation Controls */}
      <div className="hidden sm:flex flex-col gap-3">
        <button
          type="button"
          disabled={idx === 0}
          onClick={() => setIdx(i => Math.max(0, i - 1))}
          aria-label="Previous short"
          className="w-11 h-11 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <ChevronUp className="w-5 h-5" />
        </button>
        <span className="text-center text-xs font-mono-num text-zinc-500">
          {idx + 1}/{shorts.length}
        </span>
        <button
          type="button"
          disabled={idx >= shorts.length - 1}
          onClick={() => setIdx(i => Math.min(shorts.length - 1, i + 1))}
          aria-label="Next short"
          className="w-11 h-11 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
