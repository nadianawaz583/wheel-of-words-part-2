import { useState } from 'react';
import {
  Home,
  Compass,
  PlusSquare,
  Film,
  MessageCircle,
  User as UserIcon,
  Bell,
  Radio,
  ShieldCheck,
  Sun,
  Moon,
} from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { Avatar } from './components/Avatar';
import { AuthModal } from './components/AuthModal';
import { FeedView } from './components/FeedView';
import { ExploreView } from './components/ExploreView';
import { CreateStudioView } from './components/CreateStudioView';
import { ShortsView } from './components/ShortsView';
import { MessagesView } from './components/MessagesView';
import { ProfileView } from './components/ProfileView';
import { NotificationsView } from './components/NotificationsView';
import { LiveStreamView } from './components/LiveStreamView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { CallOverlay } from './components/CallOverlay';
import { AppTab } from './types';

function Shell() {
  const {
    user,
    theme,
    toggleTheme,
    activeTab,
    setActiveTab,
    openProfile,
    setShowAuthModal,
    unreadNotifications,
    unreadMessages,
  } = useApp();

  const [exploreQuery, setExploreQuery] = useState('');

  const handleHashtagClick = (tag: string) => {
    setExploreQuery(tag);
    setActiveTab('explore');
  };

  const navItems: { id: AppTab; label: string; icon: any; badge?: number }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'explore', label: 'Explore', icon: Compass },
    { id: 'create', label: 'Create', icon: PlusSquare },
    { id: 'shorts', label: 'Shorts', icon: Film },
    { id: 'messages', label: 'Messages', icon: MessageCircle, badge: unreadMessages },
    { id: 'live', label: 'Live', icon: Radio },
    { id: 'notifications', label: 'Alerts', icon: Bell, badge: unreadNotifications },
    { id: 'profile', label: 'Profile', icon: UserIcon },
    { id: 'admin', label: 'Admin', icon: ShieldCheck },
  ];

  const mobileTabs: { id: AppTab; label: string; icon: any; badge?: number }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'explore', label: 'Explore', icon: Compass },
    { id: 'create', label: 'Create', icon: PlusSquare },
    { id: 'shorts', label: 'Shorts', icon: Film },
    { id: 'messages', label: 'Messages', icon: MessageCircle, badge: unreadMessages },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  const navigateTab = (id: AppTab) => {
    if (id === 'profile' && user) {
      openProfile(user.username);
    } else {
      setActiveTab(id);
    }
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Desktop Adaptive Left Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-4 py-6 justify-between z-30">
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="px-3 text-left block w-full"
          >
            <span className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap">
              Wheel of Words
            </span>
          </button>

          <nav className="space-y-1">
            {navItems.map(item => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-semibold'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-5 h-5 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-mono-num font-bold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-zinc-900">
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => openProfile(user.username)}
              className="w-full p-2.5 rounded-xl flex items-center gap-3 hover:bg-zinc-100 dark:hover:bg-zinc-900 text-left"
            >
              <Avatar src={user.avatarUrl} name={user.displayName} size="sm" online={user.onlineStatus} />
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{user.displayName}</p>
                <p className="text-[11px] text-zinc-500 truncate">@{user.username}</p>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors"
            >
              Sign In / Join
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Compact Top Bar (height 52px) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] px-4 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0"
        >
          Wheel of Words
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('live')}
            aria-label="Live streams"
            className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300"
          >
            <Radio className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            aria-label="Notifications"
            className="relative w-10 h-10 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300"
          >
            <Bell className="w-5 h-5" />
            {unreadNotifications > 0 && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-rose-600" />
            )}
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-300"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          {!user && (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold whitespace-nowrap"
            >
              Sign In
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 md:pl-64 pb-20 md:pb-8">
        <div className="px-3 sm:px-6 lg:px-8 py-5 sm:py-6">
          {activeTab === 'home' && <FeedView onSelectHashtag={handleHashtagClick} />}
          {activeTab === 'explore' && <ExploreView initialQuery={exploreQuery} />}
          {activeTab === 'create' && <CreateStudioView />}
          {activeTab === 'shorts' && <ShortsView />}
          {activeTab === 'messages' && <MessagesView />}
          {activeTab === 'profile' && <ProfileView />}
          {activeTab === 'notifications' && <NotificationsView />}
          {activeTab === 'live' && <LiveStreamView />}
          {activeTab === 'admin' && <AdminDashboardView />}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (height 56px, <=15% total sticky mobile height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-6 items-center">
        {mobileTabs.map(item => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTab(item.id)}
              className={`relative h-full flex flex-col items-center justify-center gap-0.5 ${
                active ? 'text-rose-600 dark:text-rose-400' : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium leading-none">{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-rose-600" />
              ) : null}
            </button>
          );
        })}
      </nav>

      <AuthModal />
      <CallOverlay />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
