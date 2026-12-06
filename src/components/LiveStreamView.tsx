import React, { useEffect, useRef, useState } from 'react';
import { Radio, Eye, Send, UserPlus, Power, Sparkles } from 'lucide-react';
import { LiveStream } from '../types';
import { api } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';

interface LiveComment {
  id: string;
  content: string;
  reaction: string;
  user: { username: string; displayName: string; avatarUrl: string };
}

export function LiveStreamView() {
  const { user, requireUser, subscribeWs, sendWs, notify } = useApp();
  const [streams, setStreams] = useState<LiveStream[]>([]);
  const [activeStream, setActiveStream] = useState<LiveStream | null>(null);
  const [comments, setComments] = useState<LiveComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [viewerCount, setViewerCount] = useState(1);
  const [floatingReactions, setFloatingReactions] = useState<{ id: string; emoji: string }[]>([]);

  // Broadcast state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Creative');
  const [guestUsername, setGuestUsername] = useState('');
  const [isHosting, setIsHosting] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const loadStreams = async () => {
    const res = await api<{ streams: LiveStream[] }>('/api/live');
    setStreams(res.streams);
  };

  useEffect(() => {
    loadStreams();
  }, []);

  useEffect(() => {
    if (!activeStream) return;
    sendWs({ type: 'live:join', streamId: activeStream.id });
    setViewerCount(activeStream.viewerCount);
    api<{ comments: LiveComment[] }>(`/api/live/${activeStream.id}/comments`).then(d => setComments(d.comments));

    const unsub = subscribeWs(ev => {
      if (ev.type === 'live:comment' && ev.comment?.streamId === activeStream.id) {
        if (ev.comment.reaction) {
          const rid = `${Date.now()}_${Math.random()}`;
          setFloatingReactions(prev => [...prev.slice(-8), { id: rid, emoji: ev.comment.reaction }]);
        }
        if (ev.comment.content) {
          setComments(prev => [...prev, ev.comment]);
        }
      } else if (ev.type === 'live:viewer_count' && ev.streamId === activeStream.id) {
        setViewerCount(ev.viewerCount);
      } else if (ev.type === 'live:ended' && ev.streamId === activeStream.id) {
        notify('Live session ended');
        setActiveStream(null);
        loadStreams();
      }
    });

    return () => {
      sendWs({ type: 'live:leave', streamId: activeStream.id });
      unsub();
    };
  }, [activeStream?.id]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  const startLiveBroadcast = () => {
    requireUser(async () => {
      try {
        try {
          const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          streamRef.current = media;
          if (videoRef.current) videoRef.current.srcObject = media;
        } catch {
          notify('Camera unavailable — starting audio/text live session', 'neutral');
        }
        const res = await api<{ id: string; title: string }>('/api/live', {
          method: 'POST',
          body: JSON.stringify({ title: title || `${user!.displayName}'s Live Studio`, category }),
        });
        setIsHosting(true);
        const created: LiveStream = {
          id: res.id,
          title: res.title,
          category,
          viewerCount: 1,
          guestIds: [],
          startedAt: new Date().toISOString(),
          host: { id: user!.id, username: user!.username, displayName: user!.displayName, avatarUrl: user!.avatarUrl, isVerified: user!.isVerified },
        };
        setActiveStream(created);
        loadStreams();
        notify('You are now LIVE!', 'success');
      } catch (err: any) {
        notify(err.message, 'error');
      }
    });
  };

  const endLiveBroadcast = async (saveReplay: boolean) => {
    if (!activeStream) return;
    await api(`/api/live/${activeStream.id}/end`, {
      method: 'POST',
      body: JSON.stringify({ saveReplay }),
    });
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    setIsHosting(false);
    setActiveStream(null);
    loadStreams();
    notify(saveReplay ? 'Live session saved to your feed' : 'Live broadcast ended', 'success');
  };

  const sendLiveComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStream || !commentText.trim()) return;
    requireUser(async () => {
      await api(`/api/live/${activeStream.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: commentText }),
      });
      setCommentText('');
    });
  };

  const sendReaction = (emoji: string) => {
    if (!activeStream) return;
    requireUser(async () => {
      await api(`/api/live/${activeStream.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: '', reaction: emoji }),
      });
    });
  };

  const inviteGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStream || !guestUsername.trim()) return;
    try {
      await api(`/api/live/${activeStream.id}/invite`, {
        method: 'POST',
        body: JSON.stringify({ guestUsername }),
      });
      setGuestUsername('');
      notify(`Invited @${guestUsername} to co-host`, 'success');
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  if (activeStream) {
    return (
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 relative rounded-3xl overflow-hidden bg-zinc-950 border border-zinc-800 aspect-video min-h-[380px] flex items-center justify-center text-white">
          {isHosting ? (
            <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
          ) : (
            <div className="text-center space-y-3 p-6">
              <Avatar src={activeStream.host.avatarUrl} name={activeStream.host.displayName} size="xl" />
              <p className="text-lg font-bold">{activeStream.title}</p>
              <p className="text-xs text-zinc-400">Live Broadcast by @{activeStream.host.username}</p>
            </div>
          )}

          {/* Top Bar */}
          <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-rose-600 text-xs font-bold flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5" /> LIVE
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-black/60 text-xs font-mono-num flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" /> {viewerCount}
              </span>
            </div>

            {isHosting ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => endLiveBroadcast(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold"
                >
                  End & Save Replay
                </button>
                <button
                  type="button"
                  onClick={() => endLiveBroadcast(false)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 text-xs font-semibold flex items-center gap-1"
                >
                  <Power className="w-3.5 h-3.5" /> End
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setActiveStream(null)}
                className="px-3 py-1.5 rounded-lg bg-black/60 text-xs font-semibold"
              >
                Leave
              </button>
            )}
          </div>

          {/* Floating Reactions */}
          <div className="absolute bottom-16 right-4 flex flex-col gap-1 pointer-events-none text-2xl">
            {floatingReactions.map(r => (
              <span key={r.id} className="animate-bounce">{r.emoji}</span>
            ))}
          </div>
        </div>

        {/* Live Chat & Guest Controls */}
        <div className="lg:col-span-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 flex flex-col h-[460px]">
          <h3 className="text-sm font-semibold pb-3 border-b border-zinc-200 dark:border-zinc-800">
            Live Chat
          </h3>

          {isHosting && (
            <form onSubmit={inviteGuest} className="flex gap-1.5 py-2.5 border-b border-zinc-100 dark:border-zinc-800">
              <input
                type="text"
                value={guestUsername}
                onChange={e => setGuestUsername(e.target.value)}
                placeholder="Invite guest @username"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs"
              />
              <button type="submit" className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1">
                <UserPlus className="w-3.5 h-3.5" /> Invite
              </button>
            </form>
          )}

          <div className="flex-1 overflow-y-auto py-3 space-y-2.5">
            {comments.map(c => (
              <div key={c.id} className="text-xs">
                <span className="font-semibold text-rose-600 dark:text-rose-400 mr-1.5">@{c.user.username}</span>
                <span className="text-zinc-700 dark:text-zinc-300">{c.content}</span>
              </div>
            ))}
          </div>

          <div className="flex gap-1.5 py-2">
            {['❤️', '🔥', '👏', '✨'].map(em => (
              <button
                key={em}
                type="button"
                onClick={() => sendReaction(em)}
                className="flex-1 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-sm hover:scale-105 transition-transform"
              >
                {em}
              </button>
            ))}
          </div>

          <form onSubmit={sendLiveComment} className="flex gap-2">
            <input
              type="text"
              value={commentText}
              onChange={e => setCommentText(e.target.value)}
              placeholder="Say something live..."
              className="flex-1 px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs"
            />
            <button type="submit" className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center">
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Live Studio</h1>
          <p className="text-sm text-zinc-500">Broadcast live video, invite co-hosts, and interact in real time.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Stream title..."
            className="px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
          />
          <select
            value={category}
            onChange={e => setCategory(e.target.value)}
            className="px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
          >
            <option>Creative</option>
            <option>Music</option>
            <option>Photography</option>
            <option>Q&A</option>
          </select>
          <button
            type="button"
            onClick={startLiveBroadcast}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
          >
            <Radio className="w-4 h-4" /> Go Live Now
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {streams.length === 0 ? (
          <div className="col-span-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-10 text-center space-y-2">
            <Sparkles className="w-8 h-8 text-rose-500 mx-auto" />
            <p className="font-semibold">No active broadcasts right now</p>
            <p className="text-xs text-zinc-500">Start your own live session above to notify your followers.</p>
          </div>
        ) : (
          streams.map(st => (
            <button
              key={st.id}
              type="button"
              onClick={() => setActiveStream(st)}
              className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 text-left hover:border-rose-500 transition-colors space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-bold">LIVE</span>
                <span className="text-xs text-zinc-500 font-mono-num">{st.viewerCount} watching</span>
              </div>
              <div className="flex items-center gap-3">
                <Avatar src={st.host.avatarUrl} name={st.host.displayName} size="md" verified={st.host.isVerified} />
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{st.title}</p>
                  <p className="text-xs text-zinc-500 truncate">@{st.host.username} · {st.category}</p>
                </div>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
