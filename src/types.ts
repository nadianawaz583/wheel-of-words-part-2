export type AppTab =
  | 'home'
  | 'explore'
  | 'create'
  | 'shorts'
  | 'messages'
  | 'profile'
  | 'notifications'
  | 'live'
  | 'admin';

export interface User {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string;
  coverUrl: string;
  bio: string;
  location: string;
  website: string;
  isPrivate: boolean;
  isVerified: boolean;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  onlineStatus: boolean;
  showLastSeen: boolean;
  showOnlineStatus: boolean;
  lastSeenAt: string;
  twoFactorEnabled: boolean;
  messagePrivacy: 'everyone' | 'followers' | 'nobody';
  safetyMode: boolean;
  birthday: string;
  createdAt: string;
}

export interface MiniUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  isVerified?: boolean;
  onlineStatus?: boolean;
  bio?: string;
}

export interface MediaItem {
  url: string;
  type: 'image' | 'video' | 'reel_motion';
  filter?: string;
}

export interface Post {
  id: string;
  authorId: string;
  author: MiniUser | null;
  caption: string;
  media: MediaItem[];
  hashtags: string[];
  mentions: string[];
  location: string;
  isShort: boolean;
  soundName: string;
  soundArtist: string;
  playbackSpeed: number;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  isLiked: boolean;
  isBookmarked: boolean;
  isFollowingAuthor: boolean;
  repostOf?: {
    id: string;
    caption: string;
    media: MediaItem[];
    createdAt: string;
    author: MiniUser | null;
  } | null;
  createdAt: string;
}

export interface CommentItem {
  id: string;
  postId: string;
  parentId: string | null;
  content: string;
  createdAt: string;
  author: MiniUser;
}

export interface StoryOverlayData {
  text?: string;
  textColor?: string;
  location?: string;
  music?: string;
  mentions?: string[];
  sticker?: string;
  poll?: {
    question: string;
    options: { id: string; text: string; votes: string[] }[];
  };
  questionBox?: {
    prompt: string;
    answers: { username: string; text: string }[];
  };
}

export interface Story {
  id: string;
  authorId: string;
  author: MiniUser;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  overlays: StoryOverlayData;
  audience: 'public' | 'close_friends' | 'selected';
  isHighlight: boolean;
  highlightTitle: string;
  expiresAt: string;
  createdAt: string;
  viewedByMe: boolean;
  viewersCount: number;
  viewers: {
    userId: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    reaction: string;
    viewedAt: string;
  }[];
}

export interface Conversation {
  id: string;
  isGroup: boolean;
  title: string;
  avatarUrl: string;
  disappearingSeconds: number;
  isPinned: boolean;
  isArchived: boolean;
  isMuted: boolean;
  isRequest: boolean;
  unreadCount: number;
  peerOnline: boolean;
  peerLastSeen: string;
  members: (MiniUser & { role: string })[];
  lastMessage: {
    id: string;
    content: string;
    msgType: string;
    senderId: string;
    status: string;
    createdAt: string;
  } | null;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  sender: MiniUser;
  content: string;
  msgType: 'text' | 'image' | 'video' | 'voice' | 'document' | 'gif' | 'post_share' | 'story_reply';
  mediaUrl: string;
  fileName: string;
  replyToId: string | null;
  forwardedFromId: string | null;
  reactions: Record<string, string[]>;
  status: 'sent' | 'delivered' | 'read';
  isEdited: boolean;
  isDeleted: boolean;
  expiresAt: string | null;
  createdAt: string;
}

export interface CallRecord {
  id: string;
  callType: 'voice' | 'video' | 'group';
  status: string;
  durationSeconds: number;
  createdAt: string;
  isOutgoing: boolean;
  peer: MiniUser;
}

export interface LiveStream {
  id: string;
  title: string;
  category: string;
  viewerCount: number;
  guestIds: string[];
  startedAt: string;
  host: MiniUser;
}

export interface NotificationItem {
  id: string;
  type: string;
  entityId: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
  actor: MiniUser | null;
}
