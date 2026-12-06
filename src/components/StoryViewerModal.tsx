import React, { useEffect, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Eye, Star, Send, MapPin, Music } from 'lucide-react';
import { Story } from '../types';
import { api, timeAgo } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';

interface StoryViewerModalProps {
  stories: Story[];
  initialIndex: number;
  onClose: () => void;
  onRefresh: () => void;
}

export function StoryViewerModal({ stories, initialIndex, onClose, onRefresh }: StoryViewerModalProps) {
  const { user, requireUser, notify, openProfile } = useApp();
  const [index, setIndex] = useState(initialIndex);
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [questionInput, setQuestionInput] = useState('');
  const [showViewers, setShowViewers] = useState(false);

  const story = stories[index];

  useEffect(() => {
    if (!story || !user) return;
    api(`/api/stories/${story.id}/interact`, {
      method: 'POST',
      body: JSON.stringify({}),
    }).catch(() => {});
  }, [story?.id, user]);

  useEffect(() => {
    if (paused || showViewers) return;
    const timer = setTimeout(() => {
      if (index < stories.length - 1) {
        setIndex(i => i + 1);
      } else {
        onClose();
      }
    }, 6000);
    return () => clearTimeout(timer);
  }, [index, paused, showViewers, stories.length, onClose]);

  if (!story) return null;

  const isMine = user?.id === story.authorId;

  const handleReact = (emoji: string) => {
    requireUser(async () => {
      await api(`/api/stories/${story.id}/interact`, {
        method: 'POST',
        body: JSON.stringify({ reaction: emoji }),
      });
      notify(`Reacted ${emoji}`, 'success');
    });
  };

  const handleVotePoll = (optionId: string) => {
    requireUser(async () => {
      await api(`/api/stories/${story.id}/interact`, {
        method: 'POST',
        body: JSON.stringify({ pollChoiceId: optionId }),
      });
      onRefresh();
    });
  };

  const handleQuestionAnswer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionInput.trim()) return;
    requireUser(async () => {
      await api(`/api/stories/${story.id}/interact`, {
        method: 'POST',
        body: JSON.stringify({ questionAnswer: questionInput }),
      });
      setQuestionInput('');
      notify('Response sent to story creator', 'success');
      onRefresh();
    });
  };

  const handleDirectReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyText.trim()) return;
    requireUser(async () => {
      try {
        const { conversationId } = await api<{ conversationId: string }>('/api/conversations', {
          method: 'POST',
          body: JSON.stringify({ memberIds: [story.authorId], isGroup: false }),
        });
        await api(`/api/conversations/${conversationId}/messages`, {
          method: 'POST',
          body: JSON.stringify({
            content: `Replied to your story: "${replyText}"`,
            msgType: 'story_reply',
            mediaUrl: story.mediaUrl,
          }),
        });
        setReplyText('');
        notify(`Reply sent to @${story.author.username}`, 'success');
      } catch (err: any) {
        notify(err.message, 'error');
      }
    });
  };

  const handleToggleHighlight = async () => {
    try {
      const res = await api<{ isHighlight: boolean }>(`/api/stories/${story.id}/interact`, {
        method: 'POST',
        body: JSON.stringify({ toggleHighlight: true, highlightTitle: story.highlightTitle || 'Featured' }),
      });
      notify(res.isHighlight ? 'Added to Profile Highlights' : 'Removed from Highlights', 'success');
      onRefresh();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const poll = story.overlays?.poll;
  const totalVotes = poll ? poll.options.reduce((s, o) => s + (o.votes?.length || 0), 0) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-0 sm:p-4">
      <div className="relative w-full max-w-[420px] h-full sm:h-[88vh] sm:rounded-3xl overflow-hidden bg-zinc-950 border border-zinc-800 flex flex-col">
        {/* Progress bars */}
        <div className="absolute top-3 left-3 right-3 z-20 flex gap-1">
          {stories.map((s, i) => (
            <div key={s.id} className="h-1 flex-1 bg-white/25 rounded-full overflow-hidden">
              <div
                className={`h-full bg-white transition-all ${
                  i < index ? 'w-full' : i === index ? 'w-full duration-[6000ms] ease-linear' : 'w-0'
                }`}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="absolute top-7 left-3 right-3 z-20 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Avatar
              src={story.author.avatarUrl}
              name={story.author.displayName}
              size="sm"
              onClick={() => {
                onClose();
                openProfile(story.author.username);
              }}
            />
            <div className="text-white drop-shadow">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <span>@{story.author.username}</span>
                <span className="text-white/70 font-normal">{timeAgo(story.createdAt)}</span>
                {story.audience === 'close_friends' && (
                  <span className="text-emerald-400 font-medium">· Close Friends</span>
                )}
              </div>
              {(story.overlays?.location || story.overlays?.music) && (
                <div className="text-[11px] text-white/80 flex items-center gap-2">
                  {story.overlays.location && (
                    <span className="inline-flex items-center gap-0.5"><MapPin className="w-3 h-3" />{story.overlays.location}</span>
                  )}
                  {story.overlays.music && (
                    <span className="inline-flex items-center gap-0.5"><Music className="w-3 h-3" />{story.overlays.music}</span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaused(p => !p)}
              className="px-2.5 py-1 rounded-lg bg-black/50 text-white text-xs font-medium"
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close story"
              className="w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Media background */}
        <div className="relative flex-1 bg-black">
          {story.mediaType === 'video' ? (
            <video src={story.mediaUrl} autoPlay loop playsInline className="w-full h-full object-cover" />
          ) : (
            <img src={story.mediaUrl} alt={story.caption} className="w-full h-full object-cover" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/80 pointer-events-none" />

          {/* Prev/Next Controls */}
          {index > 0 && (
            <button
              type="button"
              onClick={() => setIndex(i => i - 1)}
              aria-label="Previous story"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 text-white flex items-center justify-center"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          {index < stories.length - 1 && (
            <button
              type="button"
              onClick={() => setIndex(i => i + 1)}
              aria-label="Next story"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/40 text-white flex items-center justify-center"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}

          {/* Overlays: Text, Stickers, Poll, Question Box */}
          <div className="absolute inset-x-4 bottom-24 z-20 space-y-3">
            {story.overlays?.text && (
              <div className="text-center">
                <span className="inline-block px-3.5 py-1.5 rounded-xl bg-black/60 backdrop-blur-md text-white font-semibold text-base">
                  {story.overlays.text}
                </span>
              </div>
            )}

            {poll && (
              <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-zinc-900/95 text-zinc-900 dark:text-zinc-100 shadow-lg space-y-2">
                <p className="text-xs font-bold">{poll.question}</p>
                {poll.options.map(opt => {
                  const pct = totalVotes > 0 ? Math.round(((opt.votes?.length || 0) / totalVotes) * 100) : 0;
                  const voted = user && opt.votes?.includes(user.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleVotePoll(opt.id)}
                      className={`w-full relative overflow-hidden px-3 py-2 rounded-xl border text-left text-xs font-semibold flex justify-between ${
                        voted ? 'border-rose-500 text-rose-600' : 'border-zinc-200 dark:border-zinc-700'
                      }`}
                    >
                      <span
                        className="absolute inset-y-0 left-0 bg-rose-500/15 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                      <span className="relative z-10">{opt.text}</span>
                      <span className="relative z-10 font-mono-num">{pct}%</span>
                    </button>
                  );
                })}
              </div>
            )}

            {story.overlays?.questionBox && (
              <div className="p-3.5 rounded-2xl bg-white/95 dark:bg-zinc-900/95 text-zinc-900 dark:text-zinc-100 shadow-lg space-y-2">
                <p className="text-xs font-bold">{story.overlays.questionBox.prompt}</p>
                <form onSubmit={handleQuestionAnswer} className="flex gap-1.5">
                  <input
                    type="text"
                    value={questionInput}
                    onChange={e => setQuestionInput(e.target.value)}
                    placeholder="Type an answer..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs"
                  />
                  <button type="submit" className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold">
                    Send
                  </button>
                </form>
              </div>
            )}

            {story.caption && (
              <p className="text-sm text-white/95 text-center drop-shadow">{story.caption}</p>
            )}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="p-3 bg-zinc-950 border-t border-zinc-800 flex items-center gap-2">
          {isMine ? (
            <div className="w-full flex items-center justify-between text-white text-xs">
              <button
                type="button"
                onClick={() => setShowViewers(v => !v)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800"
              >
                <Eye className="w-4 h-4" />
                <span className="font-mono-num">{story.viewersCount} viewers</span>
              </button>
              <button
                type="button"
                onClick={handleToggleHighlight}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl ${
                  story.isHighlight ? 'bg-amber-500/20 text-amber-300' : 'bg-zinc-900 text-white'
                }`}
              >
                <Star className={`w-4 h-4 ${story.isHighlight ? 'fill-current' : ''}`} />
                {story.isHighlight ? 'Highlighted' : 'Add Highlight'}
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleDirectReply} className="flex-1 flex items-center gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={e => setReplyText(e.target.value)}
                  placeholder="Reply privately..."
                  className="flex-1 px-3.5 py-2 rounded-full bg-zinc-900 border border-zinc-800 text-white text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <button
                  type="submit"
                  aria-label="Send story reply"
                  className="w-9 h-9 rounded-full bg-rose-600 text-white flex items-center justify-center shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
              <div className="flex items-center gap-1">
                {['❤️', '🔥', '👏'].map(em => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => handleReact(em)}
                    className="w-8 h-8 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center text-sm"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Viewers drawer for story owner */}
        {showViewers && isMine && (
          <div className="absolute inset-x-0 bottom-0 h-1/2 bg-zinc-900 border-t border-zinc-800 rounded-t-2xl p-4 z-30 overflow-y-auto text-white">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold">Story Viewers ({story.viewers.length})</h4>
              <button type="button" onClick={() => setShowViewers(false)} className="text-xs text-zinc-400">Close</button>
            </div>
            {story.viewers.length === 0 ? (
              <p className="text-xs text-zinc-400">No views yet.</p>
            ) : (
              <div className="space-y-2.5">
                {story.viewers.map(v => (
                  <div key={v.userId} className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Avatar src={v.avatarUrl} name={v.displayName} size="xs" />
                      <span className="text-xs font-medium">@{v.username}</span>
                    </div>
                    <span className="text-sm">{v.reaction}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
