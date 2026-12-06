import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Send,
  Phone,
  Video,
  Mic,
  Square,
  Paperclip,
  Smile,
  Pin,
  Archive,
  VolumeX,
  Check,
  CheckCheck,
  Edit3,
  Trash2,
  Reply,
  Forward,
  Clock,
  Plus,
  Users,
  FileText,
  PhoneIncoming,
  PhoneOutgoing,
  ArrowLeft,
} from 'lucide-react';
import { CallRecord, Conversation, Message, MiniUser } from '../types';
import { api, readFileAsDataUrl, timeAgo, uploadMediaDataUrl } from '../lib/api';
import { useApp } from '../context/AppContext';
import { Avatar } from './Avatar';

const STICKERS = ['❤️', '🔥', '😂', '👏', '✨', '🎉', '🙌', '🤩'];

export function MessagesView() {
  const {
    user,
    requireUser,
    selectedConversationId,
    setSelectedConversationId,
    setUnreadMessages,
    subscribeWs,
    sendWs,
    startCall,
    notify,
  } = useApp();

  const [subTab, setSubTab] = useState<'chats' | 'requests' | 'archived' | 'calls'>('chats');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [searchChat, setSearchChat] = useState('');
  const [msgSearch, setMsgSearch] = useState('');
  const [showMsgSearch, setShowMsgSearch] = useState(false);

  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [forwardingMsg, setForwardingMsg] = useState<Message | null>(null);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [showStickers, setShowStickers] = useState(false);

  // Voice note recording
  const [recordingVoice, setRecordingVoice] = useState(false);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);

  // New chat / group modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [allUsers, setAllUsers] = useState<MiniUser[]>([]);
  const [selectedPeers, setSelectedPeers] = useState<string[]>([]);
  const [groupTitle, setGroupTitle] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<any>(null);

  const loadConversations = async () => {
    if (!user) return;
    try {
      const res = await api<{ conversations: Conversation[] }>('/api/conversations');
      setConversations(res.conversations);
      setUnreadMessages(res.conversations.reduce((s, c) => s + c.unreadCount, 0));
    } catch { /* ignore */ }
  };

  const loadMessages = async (convId: string, q = '') => {
    try {
      const res = await api<{ messages: Message[] }>(
        `/api/conversations/${convId}/messages${q ? `?q=${encodeURIComponent(q)}` : ''}`
      );
      setMessages(res.messages);
      setConversations(prev => prev.map(c => c.id === convId ? { ...c, unreadCount: 0 } : c));
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch { /* ignore */ }
  };

  useEffect(() => {
    if (!user) return;
    loadConversations();
    api<{ calls: CallRecord[] }>('/api/calls').then(d => setCalls(d.calls)).catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    if (selectedConversationId && user) {
      loadMessages(selectedConversationId, msgSearch);
    }
  }, [selectedConversationId, msgSearch, user?.id]);

  useEffect(() => {
    return subscribeWs((ev) => {
      if (ev.type === 'chat:message' && ev.message) {
        if (ev.message.conversationId === selectedConversationId) {
          setMessages(prev => prev.some(m => m.id === ev.message.id) ? prev : [...prev, ev.message]);
          setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
        }
        loadConversations();
      } else if (ev.type === 'chat:read' && ev.conversationId === selectedConversationId) {
        setMessages(prev => prev.map(m => ({ ...m, status: 'read' })));
      } else if (ev.type === 'chat:reaction' && ev.conversationId === selectedConversationId) {
        setMessages(prev => prev.map(m => m.id === ev.messageId ? { ...m, reactions: ev.reactions } : m));
      } else if (ev.type === 'chat:edit' && ev.conversationId === selectedConversationId) {
        setMessages(prev => prev.map(m => m.id === ev.messageId ? { ...m, content: ev.content, isEdited: true } : m));
      } else if (ev.type === 'chat:delete' && ev.conversationId === selectedConversationId) {
        setMessages(prev => prev.map(m => m.id === ev.messageId ? { ...m, isDeleted: true, content: 'Message deleted', mediaUrl: '' } : m));
      } else if (ev.type === 'chat:typing' && ev.conversationId === selectedConversationId) {
        setTypingUser(ev.isTyping ? ev.username : null);
      } else if (ev.type === 'presence:update') {
        setConversations(prev => prev.map(c => ({
          ...c,
          peerOnline: !c.isGroup && c.members.some(m => m.id === ev.userId) ? ev.online : c.peerOnline,
        })));
      }
    });
  }, [subscribeWs, selectedConversationId]);

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-16 text-center space-y-4">
        <h2 className="text-xl font-bold">Messages & Calls</h2>
        <p className="text-sm text-zinc-500">Sign in to chat in real time, send voice notes, and start voice or video calls.</p>
        <button
          type="button"
          onClick={() => requireUser(() => {})}
          className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold"
        >
          Sign In to Continue
        </button>
      </div>
    );
  }

  const activeConv = conversations.find(c => c.id === selectedConversationId) || null;
  const activePeer = activeConv && !activeConv.isGroup ? activeConv.members.find(m => m.id !== user.id) : null;

  const filteredConvs = conversations.filter(c => {
    const matchesSearch = !searchChat || c.title.toLowerCase().includes(searchChat.toLowerCase());
    if (!matchesSearch) return false;
    if (subTab === 'requests') return c.isRequest;
    if (subTab === 'archived') return c.isArchived && !c.isRequest;
    if (subTab === 'chats') return !c.isArchived && !c.isRequest;
    return false;
  });

  const handleTyping = (val: string) => {
    setText(val);
    if (!selectedConversationId) return;
    sendWs({ type: 'chat:typing', conversationId: selectedConversationId, isTyping: val.length > 0 });
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      sendWs({ type: 'chat:typing', conversationId: selectedConversationId, isTyping: false });
    }, 1500);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConversationId || !text.trim()) return;
    const payloadText = text.trim();
    setText('');
    sendWs({ type: 'chat:typing', conversationId: selectedConversationId, isTyping: false });

    if (editingMsg) {
      await api(`/api/messages/${editingMsg.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ content: payloadText }),
      });
      setEditingMsg(null);
      return;
    }

    await api(`/api/conversations/${selectedConversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        content: payloadText,
        msgType: 'text',
        replyToId: replyTo?.id,
      }),
    });
    setReplyTo(null);
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedConversationId) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const up = await uploadMediaDataUrl(dataUrl, file.name);
      const msgType = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : 'document';
      await api(`/api/conversations/${selectedConversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: msgType === 'document' ? up.originalName : '',
          msgType,
          mediaUrl: up.url,
          fileName: up.originalName,
        }),
      });
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const toggleVoiceNote = async () => {
    if (recordingVoice) {
      voiceRecorderRef.current?.stop();
      setRecordingVoice(false);
      return;
    }
    if (!selectedConversationId) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: BlobPart[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = async () => {
          const up = await uploadMediaDataUrl(String(reader.result), 'voice_note.webm');
          await api(`/api/conversations/${selectedConversationId}/messages`, {
            method: 'POST',
            body: JSON.stringify({ content: 'Voice message', msgType: 'voice', mediaUrl: up.url }),
          });
        };
        reader.readAsDataURL(blob);
      };
      voiceRecorderRef.current = rec;
      rec.start();
      setRecordingVoice(true);
    } catch {
      notify('Microphone permission required for voice messages', 'error');
    }
  };

  const sendSticker = async (emoji: string) => {
    if (!selectedConversationId) return;
    setShowStickers(false);
    await api(`/api/conversations/${selectedConversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content: emoji, msgType: 'gif' }),
    });
  };

  const toggleReaction = async (msgId: string, emoji: string) => {
    await api(`/api/messages/${msgId}`, {
      method: 'PATCH',
      body: JSON.stringify({ reaction: emoji }),
    });
  };

  const deleteMessage = async (msgId: string) => {
    await api(`/api/messages/${msgId}`, {
      method: 'PATCH',
      body: JSON.stringify({ deleteForAll: true }),
    });
  };

  const forwardToConv = async (targetConvId: string) => {
    if (!forwardingMsg) return;
    await api(`/api/conversations/${targetConvId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        content: forwardingMsg.content,
        msgType: forwardingMsg.msgType,
        mediaUrl: forwardingMsg.mediaUrl,
        fileName: forwardingMsg.fileName,
        forwardedFromId: forwardingMsg.id,
      }),
    });
    setForwardingMsg(null);
    notify('Message forwarded', 'success');
  };

  const updateConvFlag = async (convId: string, body: any) => {
    await api(`/api/conversations/${convId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    loadConversations();
  };

  const openNewChatModal = async () => {
    setNewChatOpen(true);
    setSelectedPeers([]);
    setGroupTitle('');
    const d = await api<any>('/api/explore');
    setAllUsers(d.suggestedAccounts || []);
  };

  const createNewConversation = async () => {
    if (selectedPeers.length === 0) return;
    const isGroup = selectedPeers.length > 1 || Boolean(groupTitle.trim());
    const res = await api<{ conversationId: string }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({
        memberIds: selectedPeers,
        isGroup,
        title: groupTitle.trim() || 'Group Chat',
      }),
    });
    setNewChatOpen(false);
    await loadConversations();
    setSelectedConversationId(res.conversationId);
  };

  return (
    <div className="max-w-6xl mx-auto h-[calc(100vh-140px)] md:h-[calc(100vh-100px)] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
      {/* Left Sidebar: Chat & Call List */}
      <div className={`md:col-span-4 border-r border-zinc-200 dark:border-zinc-800 flex flex-col ${selectedConversationId ? 'hidden md:flex' : 'flex'}`}>
        <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Messages</h2>
            <button
              type="button"
              onClick={openNewChatModal}
              className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> New
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchChat}
              onChange={e => setSearchChat(e.target.value)}
              placeholder="Search conversations..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-950 text-xs focus:outline-none"
            />
          </div>

          <div className="flex gap-1 text-[11px] font-semibold">
            {(['chats', 'requests', 'archived', 'calls'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setSubTab(t)}
                className={`flex-1 py-1.5 rounded-lg capitalize ${
                  subTab === t ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900' : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
          {subTab === 'calls' ? (
            calls.length === 0 ? (
              <p className="p-6 text-center text-xs text-zinc-500">No call history yet.</p>
            ) : (
              calls.map(c => (
                <div key={c.id} className="p-3.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={c.peer.avatarUrl} name={c.peer.displayName} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{c.peer.displayName}</p>
                      <p className="text-[11px] text-zinc-500 flex items-center gap-1">
                        {c.isOutgoing ? <PhoneOutgoing className="w-3 h-3" /> : <PhoneIncoming className="w-3 h-3" />}
                        {c.callType} · {c.status} · <span className="font-mono-num">{timeAgo(c.createdAt)}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => startCall(c.peer, 'voice')}
                      className="w-8 h-8 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startCall(c.peer, 'video')}
                      className="w-8 h-8 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )
          ) : filteredConvs.length === 0 ? (
            <p className="p-6 text-center text-xs text-zinc-500">No conversations in this folder.</p>
          ) : (
            filteredConvs.map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedConversationId(c.id)}
                className={`w-full p-3.5 flex items-center gap-3 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors ${
                  c.id === selectedConversationId ? 'bg-rose-50/70 dark:bg-rose-950/20' : ''
                }`}
              >
                <Avatar src={c.avatarUrl} name={c.title} size="md" online={c.peerOnline} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-sm font-semibold truncate flex items-center gap-1">
                      {c.isPinned && <Pin className="w-3 h-3 text-rose-500 shrink-0" />}
                      {c.isGroup && <Users className="w-3 h-3 text-indigo-500 shrink-0" />}
                      {c.title}
                    </span>
                    <span className="text-[11px] text-zinc-400 font-mono-num shrink-0">
                      {c.lastMessage ? timeAgo(c.lastMessage.createdAt) : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span className="text-xs text-zinc-500 truncate">
                      {c.lastMessage?.content || 'Start chatting'}
                    </span>
                    {c.unreadCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono-num font-bold shrink-0">
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right Chat Thread */}
      <div className={`md:col-span-8 flex flex-col h-full ${!selectedConversationId ? 'hidden md:flex' : 'flex'}`}>
        {!activeConv ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <Users className="w-10 h-10 text-zinc-300 dark:text-zinc-700" />
            <h3 className="text-base font-semibold">Select a conversation</h3>
            <p className="text-xs text-zinc-500 max-w-xs">
              Send real-time messages, voice notes, documents, or launch an encrypted WebRTC voice or video call.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedConversationId(null)}
                  className="md:hidden w-8 h-8 rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <Avatar src={activeConv.avatarUrl} name={activeConv.title} size="sm" online={activeConv.peerOnline} />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold truncate">{activeConv.title}</h3>
                  <p className="text-[11px] text-zinc-500 truncate">
                    {typingUser
                      ? `${typingUser} is typing...`
                      : activeConv.peerOnline
                      ? 'Online now'
                      : activeConv.peerLastSeen
                      ? `Last seen ${timeAgo(activeConv.peerLastSeen)}`
                      : `${activeConv.members.length} members`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {activeConv.isRequest && (
                  <button
                    type="button"
                    onClick={() => updateConvFlag(activeConv.id, { acceptRequest: true })}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold mr-1"
                  >
                    Accept
                  </button>
                )}
                {activePeer && (
                  <>
                    <button
                      type="button"
                      onClick={() => startCall(activePeer, 'voice', activeConv.id)}
                      title="Voice Call"
                      className="w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => startCall(activePeer, 'video', activeConv.id)}
                      title="Video Call"
                      className="w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowMsgSearch(s => !s)}
                  title="Search messages"
                  className="w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                >
                  <Search className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => updateConvFlag(activeConv.id, { isPinned: !activeConv.isPinned })}
                  title="Pin chat"
                  className={`w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center ${activeConv.isPinned ? 'text-rose-600' : ''}`}
                >
                  <Pin className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => updateConvFlag(activeConv.id, { isMuted: !activeConv.isMuted })}
                  title="Mute notifications"
                  className={`w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center ${activeConv.isMuted ? 'text-amber-500' : ''}`}
                >
                  <VolumeX className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => updateConvFlag(activeConv.id, { isArchived: !activeConv.isArchived })}
                  title="Archive chat"
                  className="w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center"
                >
                  <Archive className="w-4 h-4" />
                </button>
                <select
                  value={activeConv.disappearingSeconds}
                  onChange={e => updateConvFlag(activeConv.id, { disappearingSeconds: Number(e.target.value) })}
                  title="Disappearing messages timer"
                  className="text-[11px] bg-zinc-100 dark:bg-zinc-800 rounded-lg px-2 py-1 ml-1"
                >
                  <option value={0}>Keep forever</option>
                  <option value={60}>Disappear 1m</option>
                  <option value={3600}>Disappear 1h</option>
                  <option value={86400}>Disappear 24h</option>
                </select>
              </div>
            </div>

            {showMsgSearch && (
              <div className="px-4 py-2 bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800">
                <input
                  type="text"
                  value={msgSearch}
                  onChange={e => setMsgSearch(e.target.value)}
                  placeholder="Search inside this conversation..."
                  className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs"
                />
              </div>
            )}

            {/* Messages Scroll Area */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAF9F7] dark:bg-zinc-950">
              {messages.map(m => {
                const mine = m.senderId === user.id;
                const replied = m.replyToId ? messages.find(x => x.id === m.replyToId) : null;
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'} group`}>
                    {activeConv.isGroup && !mine && (
                      <span className="text-[10px] text-zinc-500 ml-2 mb-0.5">@{m.sender.username}</span>
                    )}
                    <div className="flex items-end gap-1.5 max-w-[80%]">
                      <div
                        className={`rounded-2xl px-3.5 py-2.5 text-sm space-y-1.5 ${
                          m.isDeleted
                            ? 'bg-zinc-200/60 dark:bg-zinc-800/50 text-zinc-400 italic'
                            : mine
                            ? 'bg-rose-600 text-white'
                            : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {replied && !m.isDeleted && (
                          <div className={`text-[11px] px-2 py-1 rounded-lg ${mine ? 'bg-black/20' : 'bg-zinc-100 dark:bg-zinc-800'}`}>
                            Reply to: {replied.content.slice(0, 45)}
                          </div>
                        )}
                        {m.forwardedFromId && !m.isDeleted && (
                          <div className="text-[10px] opacity-75 italic">Forwarded</div>
                        )}
                        {m.msgType === 'image' && m.mediaUrl && (
                          <img src={m.mediaUrl} alt="Attachment" className="rounded-xl max-h-60 object-cover" />
                        )}
                        {m.msgType === 'video' && m.mediaUrl && (
                          <video src={m.mediaUrl} controls className="rounded-xl max-h-60" />
                        )}
                        {m.msgType === 'voice' && m.mediaUrl && (
                          <audio src={m.mediaUrl} controls className="h-8 max-w-[220px]" />
                        )}
                        {m.msgType === 'document' && m.mediaUrl && (
                          <a
                            href={m.mediaUrl}
                            download={m.fileName || 'document'}
                            className="flex items-center gap-2 underline text-xs"
                          >
                            <FileText className="w-4 h-4" /> {m.fileName || 'Download Document'}
                          </a>
                        )}
                        {m.msgType === 'gif' ? (
                          <div className="text-3xl leading-none py-1">{m.content}</div>
                        ) : (
                          m.content && <p className="whitespace-pre-wrap break-words">{m.content}</p>
                        )}

                        <div className={`flex items-center justify-end gap-1.5 text-[10px] ${mine ? 'text-white/75' : 'text-zinc-400'}`}>
                          {m.expiresAt && <Clock className="w-2.5 h-2.5" />}
                          {m.isEdited && <span>edited</span>}
                          <span className="font-mono-num">{timeAgo(m.createdAt)}</span>
                          {mine && (
                            m.status === 'read' ? <CheckCheck className="w-3.5 h-3.5 text-sky-200" /> : <Check className="w-3.5 h-3.5" />
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Reactions & Hover Actions */}
                    {Object.keys(m.reactions || {}).length > 0 && (
                      <div className="flex gap-1 mt-1 px-1">
                        {Object.entries(m.reactions).map(([em, uids]) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => toggleReaction(m.id, em)}
                            className="px-1.5 py-0.5 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px]"
                          >
                            {em} {uids.length}
                          </button>
                        ))}
                      </div>
                    )}

                    {!m.isDeleted && (
                      <div className="hidden group-hover:flex items-center gap-1 mt-1 text-zinc-400">
                        <button type="button" onClick={() => toggleReaction(m.id, '❤️')} className="text-xs px-1 hover:text-rose-500">❤️</button>
                        <button type="button" onClick={() => toggleReaction(m.id, '😂')} className="text-xs px-1">😂</button>
                        <button type="button" onClick={() => setReplyTo(m)} title="Reply" className="p-1 hover:text-zinc-700"><Reply className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => setForwardingMsg(m)} title="Forward" className="p-1 hover:text-zinc-700"><Forward className="w-3.5 h-3.5" /></button>
                        {mine && (
                          <>
                            <button type="button" onClick={() => { setEditingMsg(m); setText(m.content); }} title="Edit" className="p-1 hover:text-zinc-700"><Edit3 className="w-3.5 h-3.5" /></button>
                            <button type="button" onClick={() => deleteMessage(m.id)} title="Delete" className="p-1 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2 relative">
              {(replyTo || editingMsg) && (
                <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs">
                  <span className="truncate">
                    {editingMsg ? `Editing: ${editingMsg.content}` : `Replying to @${replyTo?.sender.username}: ${replyTo?.content}`}
                  </span>
                  <button type="button" onClick={() => { setReplyTo(null); setEditingMsg(null); setText(''); }} className="underline ml-2">Cancel</button>
                </div>
              )}

              {showStickers && (
                <div className="absolute bottom-16 left-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-2 shadow-lg flex gap-1.5">
                  {STICKERS.map(st => (
                    <button key={st} type="button" onClick={() => sendSticker(st)} className="w-9 h-9 text-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl">
                      {st}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleSend} className="flex items-center gap-2">
                <label className="w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center cursor-pointer text-zinc-500 shrink-0" title="Attach photo, video, or document">
                  <Paperclip className="w-4 h-4" />
                  <input type="file" accept="image/*,video/*,.pdf,.txt" onChange={handleAttachFile} className="hidden" />
                </label>

                <button
                  type="button"
                  onClick={() => setShowStickers(s => !s)}
                  className="w-9 h-9 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center text-zinc-500 shrink-0"
                  title="Stickers"
                >
                  <Smile className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={toggleVoiceNote}
                  className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                    recordingVoice ? 'bg-rose-600 text-white animate-pulse' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500'
                  }`}
                  title="Record voice note"
                >
                  {recordingVoice ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-4 h-4" />}
                </button>

                <input
                  type="text"
                  value={text}
                  onChange={e => handleTyping(e.target.value)}
                  placeholder="Write a message..."
                  className="flex-1 px-4 py-2 rounded-full bg-zinc-100 dark:bg-zinc-950 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                />

                <button
                  type="submit"
                  className="w-10 h-10 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      {/* New Chat / Group Modal */}
      {newChatOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
            <h3 className="font-semibold text-base">New Conversation or Group</h3>
            {selectedPeers.length > 1 && (
              <input
                type="text"
                value={groupTitle}
                onChange={e => setGroupTitle(e.target.value)}
                placeholder="Group name..."
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
              />
            )}
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {allUsers.map(u => {
                const picked = selectedPeers.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedPeers(prev => picked ? prev.filter(i => i !== u.id) : [...prev, u.id])}
                    className={`w-full p-2.5 rounded-xl flex items-center justify-between border text-left ${
                      picked ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/30' : 'border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar src={u.avatarUrl} name={u.displayName} size="sm" />
                      <div>
                        <p className="text-sm font-medium">{u.displayName}</p>
                        <p className="text-xs text-zinc-500">@{u.username}</p>
                      </div>
                    </div>
                    {picked && <Check className="w-4 h-4 text-rose-600" />}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setNewChatOpen(false)} className="flex-1 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-sm">Cancel</button>
              <button type="button" onClick={createNewConversation} className="flex-1 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold">Start Chat</button>
            </div>
          </div>
        </div>
      )}

      {/* Forward Message Modal */}
      {forwardingMsg && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
            <h3 className="font-semibold text-base">Forward Message</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {conversations.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => forwardToConv(c.id)}
                  className="w-full p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-between text-left"
                >
                  <span className="text-sm font-medium">{c.title}</span>
                  <span className="text-xs font-semibold text-rose-600">Forward</span>
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setForwardingMsg(null)} className="w-full py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-sm">Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
