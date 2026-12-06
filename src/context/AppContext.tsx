import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { api, getMemoryToken, setMemoryToken } from '../lib/api';
import { AppTab, MiniUser, User } from '../types';

export interface ActiveCallState {
  callId: string;
  peer: MiniUser;
  callType: 'voice' | 'video' | 'group';
  status: 'dialing' | 'ringing' | 'connected';
  startedAt: number | null;
}

interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'error' | 'success';
}

interface AppContextValue {
  user: User | null;
  authChecked: boolean;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
  loginSuccess: (token: string, user: User) => void;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  profileUsername: string | null;
  openProfile: (username: string) => void;
  showAuthModal: boolean;
  setShowAuthModal: (open: boolean) => void;
  requireUser: (cb: () => void) => void;
  unreadNotifications: number;
  setUnreadNotifications: React.Dispatch<React.SetStateAction<number>>;
  unreadMessages: number;
  setUnreadMessages: React.Dispatch<React.SetStateAction<number>>;
  openChatWithUser: (userId: string) => Promise<void>;
  selectedConversationId: string | null;
  setSelectedConversationId: React.Dispatch<React.SetStateAction<string | null>>;
  subscribeWs: (listener: (event: any) => void) => () => void;
  sendWs: (payload: any) => void;
  activeCall: ActiveCallState | null;
  startCall: (peer: MiniUser, callType: 'voice' | 'video' | 'group', conversationId?: string) => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  rejectIncomingCall: () => Promise<void>;
  hangupCall: () => Promise<void>;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  notify: (text: string, tone?: 'neutral' | 'error' | 'success') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [profileUsername, setProfileUsername] = useState<string | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // WebRTC & Call state
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const wsListeners = useRef(new Set<(event: any) => void>());

  const notify = useCallback((text: string, tone: 'neutral' | 'error' | 'success' = 'neutral') => {
    const id = `${Date.now()}_${Math.random()}`;
    setToasts(prev => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const toggleTheme = () => setTheme(t => (t === 'light' ? 'dark' : 'light'));

  const refreshMe = useCallback(async () => {
    try {
      const data = await api<{ user: User; token?: string }>('/api/auth/me');
      if (data.token) setMemoryToken(data.token);
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const loginSuccess = useCallback((token: string, loggedInUser: User) => {
    setMemoryToken(token);
    setUser(loggedInUser);
    setShowAuthModal(false);
    notify(`Welcome back, ${loggedInUser.displayName}`, 'success');
  }, [notify]);

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during logout
    }
    setMemoryToken(null);
    setUser(null);
    setActiveTab('home');
    wsRef.current?.close();
    wsRef.current = null;
  }, []);

  const sendWs = useCallback((payload: any) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const cleanupCallMedia = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
    pendingOfferRef.current = null;
    setLocalStream(prev => {
      prev?.getTracks().forEach(t => t.stop());
      return null;
    });
    setRemoteStream(null);
  }, []);

  const createPeerConnection = useCallback((targetUserId: string, callId: string) => {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        sendWs({
          type: 'call:signal',
          targetUserId,
          callId,
          signalType: 'ice',
          payload: e.candidate,
        });
      }
    };
    pc.ontrack = (e) => {
      if (e.streams && e.streams[0]) {
        setRemoteStream(e.streams[0]);
      }
    };
    pcRef.current = pc;
    return pc;
  }, [sendWs]);

  // Connect WebSocket when user is authenticated
  useEffect(() => {
    if (!user) return;
    let closedByEffect = false;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getMemoryToken();
      const wsUrl = `${proto}//${window.location.host}/ws${token ? `?token=${encodeURIComponent(token)}` : ''}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = async (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'notification:new') {
            setUnreadNotifications(c => c + 1);
          }
          if (msg.type === 'chat:message' && msg.message?.senderId !== user.id) {
            setUnreadMessages(c => c + 1);
          }
          if (msg.type === 'call:incoming' && msg.call) {
            setActiveCall({
              callId: msg.call.id,
              peer: msg.call.caller,
              callType: msg.call.callType,
              status: 'ringing',
              startedAt: null,
            });
          }
          if (msg.type === 'call:signal') {
            if (msg.signalType === 'offer' && msg.payload) {
              pendingOfferRef.current = msg.payload;
            } else if (msg.signalType === 'answer' && msg.payload && pcRef.current) {
              await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.payload));
              setActiveCall(prev => prev ? { ...prev, status: 'connected', startedAt: Date.now() } : null);
            } else if (msg.signalType === 'ice' && msg.payload && pcRef.current) {
              try {
                await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.payload));
              } catch { /* ignore */ }
            } else if (msg.signalType === 'hangup' || msg.signalType === 'reject') {
              cleanupCallMedia();
              setActiveCall(null);
              notify(msg.signalType === 'reject' ? 'Call declined' : 'Call ended');
            }
          }
          wsListeners.current.forEach(fn => fn(msg));
        } catch {
          // Ignore invalid messages
        }
      };

      ws.onclose = () => {
        if (!closedByEffect) {
          setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closedByEffect = true;
      wsRef.current?.close();
    };
  }, [user, cleanupCallMedia, notify]);

  // Initial unread counts
  useEffect(() => {
    if (!user) {
      setUnreadNotifications(0);
      setUnreadMessages(0);
      return;
    }
    api<{ unreadCount: number }>('/api/notifications')
      .then(d => setUnreadNotifications(d.unreadCount || 0))
      .catch(() => {});
    api<{ conversations: { unreadCount: number }[] }>('/api/conversations')
      .then(d => setUnreadMessages(d.conversations.reduce((sum, c) => sum + c.unreadCount, 0)))
      .catch(() => {});
  }, [user]);

  const subscribeWs = useCallback((listener: (event: any) => void) => {
    wsListeners.current.add(listener);
    return () => {
      wsListeners.current.delete(listener);
    };
  }, []);

  const openProfile = useCallback((username: string) => {
    setProfileUsername(username);
    setActiveTab('profile');
  }, []);

  const requireUser = useCallback((cb: () => void) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    cb();
  }, [user]);

  const openChatWithUser = useCallback(async (userId: string) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    try {
      const data = await api<{ conversationId: string }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ memberIds: [userId], isGroup: false }),
      });
      setSelectedConversationId(data.conversationId);
      setActiveTab('messages');
    } catch (err: any) {
      notify(err.message || 'Cannot open chat', 'error');
    }
  }, [user, notify]);

  const startCall = useCallback(async (peer: MiniUser, callType: 'voice' | 'video' | 'group', conversationId?: string) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    try {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: callType !== 'voice',
        });
        setLocalStream(stream);
      } catch {
        notify('Camera/Mic unavailable — starting signaling session', 'neutral');
      }

      const { callId } = await api<{ callId: string }>('/api/calls', {
        method: 'POST',
        body: JSON.stringify({ calleeId: peer.id, callType, conversationId }),
      });

      setActiveCall({ callId, peer, callType, status: 'dialing', startedAt: null });

      const pc = createPeerConnection(peer.id, callId);
      if (stream) {
        stream.getTracks().forEach(track => pc.addTrack(track, stream!));
      }
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendWs({ type: 'call:signal', targetUserId: peer.id, callId, signalType: 'offer', payload: offer });
    } catch (err: any) {
      cleanupCallMedia();
      setActiveCall(null);
      notify(err.message || 'Call could not start', 'error');
    }
  }, [user, createPeerConnection, sendWs, cleanupCallMedia, notify]);

  const acceptIncomingCall = useCallback(async () => {
    if (!activeCall) return;
    try {
      let stream: MediaStream | null = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: activeCall.callType !== 'voice',
        });
        setLocalStream(stream);
      } catch {
        // Fallback audio/video unavailable
      }
      const pc = createPeerConnection(activeCall.peer.id, activeCall.callId);
      if (stream) {
        stream.getTracks().forEach(t => pc.addTrack(t, stream!));
      }
      if (pendingOfferRef.current) {
        await pc.setRemoteDescription(new RTCSessionDescription(pendingOfferRef.current));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendWs({
          type: 'call:signal',
          targetUserId: activeCall.peer.id,
          callId: activeCall.callId,
          signalType: 'answer',
          payload: answer,
        });
      }
      await api(`/api/calls/${activeCall.callId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'active' }),
      });
      setActiveCall(prev => prev ? { ...prev, status: 'connected', startedAt: Date.now() } : null);
    } catch {
      cleanupCallMedia();
      setActiveCall(null);
    }
  }, [activeCall, createPeerConnection, sendWs, cleanupCallMedia]);

  const rejectIncomingCall = useCallback(async () => {
    if (!activeCall) return;
    sendWs({ type: 'call:signal', targetUserId: activeCall.peer.id, callId: activeCall.callId, signalType: 'reject' });
    await api(`/api/calls/${activeCall.callId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'rejected' }),
    }).catch(() => {});
    cleanupCallMedia();
    setActiveCall(null);
  }, [activeCall, sendWs, cleanupCallMedia]);

  const hangupCall = useCallback(async () => {
    if (!activeCall) return;
    const duration = activeCall.startedAt ? Math.round((Date.now() - activeCall.startedAt) / 1000) : 0;
    sendWs({ type: 'call:signal', targetUserId: activeCall.peer.id, callId: activeCall.callId, signalType: 'hangup' });
    await api(`/api/calls/${activeCall.callId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'ended', durationSeconds: duration }),
    }).catch(() => {});
    cleanupCallMedia();
    setActiveCall(null);
  }, [activeCall, sendWs, cleanupCallMedia]);

  return (
    <AppContext.Provider
      value={{
        user,
        authChecked,
        setUser,
        loginSuccess,
        logout,
        refreshMe,
        theme,
        toggleTheme,
        activeTab,
        setActiveTab,
        profileUsername,
        openProfile,
        showAuthModal,
        setShowAuthModal,
        requireUser,
        unreadNotifications,
        setUnreadNotifications,
        unreadMessages,
        setUnreadMessages,
        openChatWithUser,
        selectedConversationId,
        setSelectedConversationId,
        subscribeWs,
        sendWs,
        activeCall,
        startCall,
        acceptIncomingCall,
        rejectIncomingCall,
        hangupCall,
        localStream,
        remoteStream,
        notify,
      }}
    >
      {children}

      {/* Non-blocking Toast Banner Stack */}
      <div className="fixed bottom-20 md:bottom-6 right-4 z-[90] flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => (
          <div
            key={t.id}
            className={`pointer-events-auto px-4 py-2.5 rounded-xl text-sm font-medium border shadow-sm transition-all ${
              t.tone === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/90 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800'
                : t.tone === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/90 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                : 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 border-zinc-200 dark:border-zinc-800'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
