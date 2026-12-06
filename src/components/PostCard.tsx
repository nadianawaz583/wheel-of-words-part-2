import React, { useState } from 'react';
import {
  Heart,
  MessageCircle,
  Repeat2,
  Bookmark,
  Share2,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  Flag,
  Trash2,
  Send,
  VolumeX,
  Ban,
  MapPin,
} from 'lucide-react';
import { CommentItem, Conversation, Post } from '../types';
import { api, FILTER_CSS, formatCompactNumber, timeAgo } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';

interface PostCardProps {
  post: Post;
  onUpdated?: (updated: Post) => void;
  onDeleted?: (postId: string) => void;
  onHashtagClick?: (tag: string) => void;
}

export function PostCard({ post, onUpdated, onDeleted, onHashtagClick }: PostCardProps) {
  const { user, openProfile, requireUser, notify } = useApp();
  const [slideIdx, setSlideIdx] = useState(0);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Spam or misleading');

  const [imgError, setImgError] = useState<Record<number, boolean>>({});

  const handleLike = () => {
    requireUser(async () => {
      try {
        const res = await api<{ isLiked: boolean; likesCount: number }>(`/api/posts/${post.id}/like`, { method: 'POST' });
        onUpdated?.({ ...post, isLiked: res.isLiked, likesCount: res.likesCount });
      } catch (err: any) {
        notify(err.message, 'error');
      }
    });
  };

  const handleBookmark = () => {
    requireUser(async () => {
      try {
        const res = await api<{ isBookmarked: boolean }>(`/api/posts/${post.id}/bookmark`, { method: 'POST' });
        onUpdated?.({ ...post, isBookmarked: res.isBookmarked });
        notify(res.isBookmarked ? 'Saved to your collection' : 'Removed from saved');
      } catch (err: any) {
        notify(err.message, 'error');
      }
    });
  };

  const handleRepost = () => {
    requireUser(async () => {
      try {
        await api(`/api/posts/${post.id}/repost`, { method: 'POST', body: JSON.stringify({}) });
        onUpdated?.({ ...post, repostsCount: post.repostsCount + 1 });
        notify('Reposted to your feed', 'success');
      } catch (err: any) {
        notify(err.message, 'error');
      }
    });
  };

  const handleFollow = () => {
    if (!post.author) return;
    requireUser(async () => {
      try {
        const res = await api<{ status: string }>(`/api/users/${post.author!.id}/follow`, { method: 'POST' });
        onUpdated?.({ ...post, isFollowingAuthor: res.status === 'accepted' });
      } catch (err: any) {
        notify(err.message, 'error');
      }
    });
  };

  const toggleComments = async () => {
    const next = !showComments;
    setShowComments(next);
    if (next && comments.length === 0) {
      setLoadingComments(true);
      try {
        const res = await api<{ comments: CommentItem[] }>(`/api/posts/${post.id}/comments`);
        setComments(res.comments);
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const submitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    requireUser(async () => {
      try {
        const res = await api<{ comment: CommentItem }>(`/api/posts/${post.id}/comments`, {
          method: 'POST',
          body: JSON.stringify({ content: commentText, parentId: replyTo?.id }),
        });
        setComments(prev => [...prev, res.comment]);
        setCommentText('');
        setReplyTo(null);
        onUpdated?.({ ...post, commentsCount: post.commentsCount + 1 });
      } catch (err: any) {
        notify(err.message, 'error');
      }
    });
  };

  const openShareDrawer = () => {
    requireUser(async () => {
      setShareOpen(true);
      try {
        const res = await api<{ conversations: Conversation[] }>('/api/conversations');
        setConversations(res.conversations);
      } catch { /* ignore */ }
    });
  };

  const shareToConversation = async (convId: string) => {
    try {
      await api(`/api/conversations/${convId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: `Shared a post by @${post.author?.username}: "${post.caption.slice(0, 80)}"`,
          msgType: 'post_share',
          mediaUrl: post.media[0]?.url || '',
        }),
      });
      setShareOpen(false);
      notify('Sent to chat', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleDelete = async () => {
    try {
      await api(`/api/posts/${post.id}`, { method: 'DELETE' });
      onDeleted?.(post.id);
      notify('Post deleted');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleSafety = async (relationType: 'mute' | 'block') => {
    if (!post.author) return;
    try {
      await api(`/api/users/${post.author.id}/safety`, {
        method: 'POST',
        body: JSON.stringify({ relationType }),
      });
      setMenuOpen(false);
      onDeleted?.(post.id);
      notify(relationType === 'block' ? `Blocked @${post.author.username}` : `Muted @${post.author.username}`);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'post', targetId: post.id, reason: reportReason }),
      });
      setReportOpen(false);
      notify('Report submitted for moderation review', 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const renderCaption = (text: string) => {
    const parts = text.split(/(\s+)/);
    return parts.map((part, i) => {
      if (part.startsWith('#') && part.length > 1) {
        const tag = part.slice(1).replace(/[^a-zA-Z0-9_]/g, '');
        return (
          <button
            key={i}
            type="button"
            onClick={() => onHashtagClick?.(tag)}
            className="text-rose-600 dark:text-rose-400 font-medium hover:underline"
          >
            {part}
          </button>
        );
      }
      if (part.startsWith('@') && part.length > 1) {
        const uname = part.slice(1).replace(/[^a-zA-Z0-9_.]/g, '');
        return (
          <button
            key={i}
            type="button"
            onClick={() => openProfile(uname)}
            className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
          >
            {part}
          </button>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  const media = post.media || [];
  const currentMedia = media[slideIdx];
  const rootComments = comments.filter(c => !c.parentId);

  return (
    <article className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar
            src={post.author?.avatarUrl}
            name={post.author?.displayName || 'Creator'}
            size="md"
            verified={post.author?.isVerified}
            online={post.author?.onlineStatus}
            onClick={() => post.author && openProfile(post.author.username)}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => post.author && openProfile(post.author.username)}
                className="font-semibold text-zinc-900 dark:text-zinc-50 hover:underline truncate"
              >
                {post.author?.displayName || 'Creator'}
              </button>
              <span className="text-zinc-400">·</span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-num shrink-0">
                {timeAgo(post.createdAt)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 truncate">
              <span>@{post.author?.username}</span>
              {post.location && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />
                    {post.location}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 relative">
          {post.author && user?.id !== post.author.id && !post.isFollowingAuthor && (
            <button
              type="button"
              onClick={handleFollow}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap"
            >
              Follow
            </button>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen(o => !o)}
            aria-label="Post options"
            className="w-9 h-9 flex items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-10 z-20 w-48 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-lg py-1.5 text-sm">
              {user && (user.id === post.authorId || user.role === 'admin') && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-rose-600 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <Trash2 className="w-4 h-4" /> Delete post
                </button>
              )}
              {post.author && user?.id !== post.authorId && (
                <>
                  <button
                    type="button"
                    onClick={() => handleSafety('mute')}
                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    <VolumeX className="w-4 h-4" /> Mute @{post.author.username}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSafety('block')}
                    className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    <Ban className="w-4 h-4" /> Block @{post.author.username}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  requireUser(() => setReportOpen(true));
                }}
                className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
              >
                <Flag className="w-4 h-4" /> Report post
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Caption */}
      {post.caption && (
        <div className="px-4 pb-3 text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200">
          {renderCaption(post.caption)}
        </div>
      )}

      {/* Repost quoted block */}
      {post.repostOf && (
        <div className="mx-4 mb-3 p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs text-zinc-500 mb-1.5">
            <Repeat2 className="w-3.5 h-3.5" />
            <span className="font-semibold text-zinc-800 dark:text-zinc-200">
              @{post.repostOf.author?.username}
            </span>
            <span>·</span>
            <span>{timeAgo(post.repostOf.createdAt)}</span>
          </div>
          <p className="text-sm text-zinc-700 dark:text-zinc-300">{post.repostOf.caption}</p>
        </div>
      )}

      {/* Media Carousel */}
      {media.length > 0 && currentMedia && (
        <div className="relative bg-zinc-100 dark:bg-zinc-950 aspect-[4/3] max-h-[540px] w-full overflow-hidden">
          {currentMedia.type === 'video' ? (
            <video
              src={currentMedia.url}
              controls
              playsInline
              style={{ filter: FILTER_CSS[currentMedia.filter || 'none'] }}
              className="w-full h-full object-cover"
            />
          ) : !imgError[slideIdx] ? (
            <img
              src={currentMedia.url}
              alt={post.caption || `Post by ${post.author?.displayName}`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(prev => ({ ...prev, [slideIdx]: true }))}
              style={{ filter: FILTER_CSS[currentMedia.filter || 'none'] }}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-200 to-zinc-300 dark:from-zinc-800 dark:to-zinc-900 text-zinc-500 text-sm">
              Media preview unavailable
            </div>
          )}

          {media.length > 1 && (
            <>
              {slideIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx(i => i - 1)}
                  aria-label="Previous photo"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {slideIdx < media.length - 1 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx(i => i + 1)}
                  aria-label="Next photo"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                {media.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setSlideIdx(i)}
                    aria-label={`Slide ${i + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      i === slideIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/50'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Action Bar */}
      <div className="px-4 py-3 flex items-center justify-between border-t border-zinc-100 dark:border-zinc-800/80">
        <div className="flex items-center gap-1 sm:gap-3">
          <button
            type="button"
            onClick={handleLike}
            className={`min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-colors ${
              post.isLiked
                ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Heart className={`w-4 h-4 ${post.isLiked ? 'fill-current' : ''}`} />
            <span className="font-mono-num">{formatCompactNumber(post.likesCount)}</span>
          </button>

          <button
            type="button"
            onClick={toggleComments}
            className="min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span className="font-mono-num">{formatCompactNumber(post.commentsCount)}</span>
          </button>

          <button
            type="button"
            onClick={handleRepost}
            className="min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Repeat2 className="w-4 h-4" />
            <span className="font-mono-num">{formatCompactNumber(post.repostsCount)}</span>
          </button>

          <button
            type="button"
            onClick={openShareDrawer}
            aria-label="Share to chat"
            className="min-h-[40px] px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-400 font-mono-num hidden sm:inline">
            {formatCompactNumber(post.viewsCount)} views
          </span>
          <button
            type="button"
            onClick={handleBookmark}
            aria-label="Bookmark post"
            className={`min-h-[40px] px-2.5 rounded-xl flex items-center transition-colors ${
              post.isBookmarked
                ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${post.isBookmarked ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>

      {/* Expandable Comments & Replies */}
      {showComments && (
        <div className="px-4 pb-4 pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
          {loadingComments ? (
            <p className="text-xs text-zinc-400 py-2">Loading comments...</p>
          ) : rootComments.length === 0 ? (
            <p className="text-xs text-zinc-400 py-1">No comments yet. Start the conversation.</p>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {rootComments.map(c => {
                const replies = comments.filter(r => r.parentId === c.id);
                return (
                  <div key={c.id} className="space-y-2">
                    <div className="flex gap-2.5">
                      <Avatar
                        src={c.author.avatarUrl}
                        name={c.author.displayName}
                        size="xs"
                        onClick={() => openProfile(c.author.username)}
                      />
                      <div className="flex-1 text-sm">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100 mr-1.5">
                          @{c.author.username}
                        </span>
                        <span className="text-zinc-700 dark:text-zinc-300">{c.content}</span>
                        <div className="flex items-center gap-3 mt-1 text-[11px] text-zinc-400">
                          <span>{timeAgo(c.createdAt)}</span>
                          <button
                            type="button"
                            onClick={() => setReplyTo(c)}
                            className="font-medium hover:text-zinc-700 dark:hover:text-zinc-200"
                          >
                            Reply
                          </button>
                        </div>
                      </div>
                    </div>
                    {replies.map(r => (
                      <div key={r.id} className="ml-8 flex gap-2">
                        <Avatar src={r.author.avatarUrl} name={r.author.displayName} size="xs" />
                        <div className="text-xs">
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100 mr-1.5">
                            @{r.author.username}
                          </span>
                          <span className="text-zinc-700 dark:text-zinc-300">{r.content}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={submitComment} className="flex items-center gap-2 pt-1">
            <div className="flex-1 relative">
              {replyTo && (
                <div className="text-[11px] text-rose-600 dark:text-rose-400 mb-1 flex items-center justify-between">
                  <span>Replying to @{replyTo.author.username}</span>
                  <button type="button" onClick={() => setReplyTo(null)} className="underline">Cancel</button>
                </div>
              )}
              <input
                type="text"
                value={commentText}
                onChange={e => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="w-full px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <button
              type="submit"
              aria-label="Send comment"
              className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center hover:bg-rose-700 shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Share to Friend Modal */}
      {shareOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5">
            <h3 className="font-semibold text-base mb-3">Send Post to Chat</h3>
            {conversations.length === 0 ? (
              <p className="text-sm text-zinc-500 py-4">Start a conversation in Messages first to share posts directly.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {conversations.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => shareToConversation(c.id)}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-left"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar src={c.avatarUrl} name={c.title} size="sm" />
                      <span className="text-sm font-medium">{c.title}</span>
                    </div>
                    <span className="text-xs font-semibold text-rose-600">Send</span>
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setShareOpen(false)}
              className="mt-4 w-full py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-sm font-medium"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={submitReport} className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
            <h3 className="font-semibold text-base">Report Content</h3>
            <select
              value={reportReason}
              onChange={e => setReportReason(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
            >
              <option>Spam or misleading</option>
              <option>Harassment or hate speech</option>
              <option>Copyright or stolen work</option>
              <option>Inappropriate content</option>
            </select>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="flex-1 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-sm"
              >
                Cancel
              </button>
              <button type="submit" className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold">
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
}
