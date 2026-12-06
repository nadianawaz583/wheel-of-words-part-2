import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'wheelofwords.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      cover_url TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      is_private INTEGER NOT NULL DEFAULT 0,
      is_verified INTEGER NOT NULL DEFAULT 0,
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      online_status INTEGER NOT NULL DEFAULT 0,
      show_last_seen INTEGER NOT NULL DEFAULT 1,
      show_online_status INTEGER NOT NULL DEFAULT 1,
      last_seen_at TEXT NOT NULL,
      two_factor_enabled INTEGER NOT NULL DEFAULT 0,
      two_factor_secret TEXT NOT NULL DEFAULT '',
      message_privacy TEXT NOT NULL DEFAULT 'everyone',
      safety_mode INTEGER NOT NULL DEFAULT 0,
      birthday TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_info TEXT NOT NULL DEFAULT 'Web Browser',
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS follows (
      follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'accepted',
      created_at TEXT NOT NULL,
      PRIMARY KEY (follower_id, following_id)
    );

    CREATE TABLE IF NOT EXISTS user_safety (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      relation_type TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, target_id, relation_type)
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      caption TEXT NOT NULL DEFAULT '',
      media_json TEXT NOT NULL DEFAULT '[]',
      hashtags_json TEXT NOT NULL DEFAULT '[]',
      mentions_json TEXT NOT NULL DEFAULT '[]',
      location TEXT NOT NULL DEFAULT '',
      is_short INTEGER NOT NULL DEFAULT 0,
      sound_name TEXT NOT NULL DEFAULT '',
      sound_artist TEXT NOT NULL DEFAULT '',
      playback_speed REAL NOT NULL DEFAULT 1.0,
      views_count INTEGER NOT NULL DEFAULT 0,
      repost_of_id TEXT REFERENCES posts(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS post_likes (
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS post_bookmarks (
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS post_comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_id TEXT REFERENCES post_comments(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stories (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      media_url TEXT NOT NULL,
      media_type TEXT NOT NULL DEFAULT 'image',
      caption TEXT NOT NULL DEFAULT '',
      overlays_json TEXT NOT NULL DEFAULT '{}',
      audience TEXT NOT NULL DEFAULT 'public',
      selected_ids_json TEXT NOT NULL DEFAULT '[]',
      is_highlight INTEGER NOT NULL DEFAULT 0,
      highlight_title TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS story_views (
      story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reaction TEXT NOT NULL DEFAULT '',
      poll_choice TEXT NOT NULL DEFAULT '',
      question_answer TEXT NOT NULL DEFAULT '',
      viewed_at TEXT NOT NULL,
      PRIMARY KEY (story_id, viewer_id)
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      is_group INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      disappearing_seconds INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      is_muted INTEGER NOT NULL DEFAULT 0,
      is_request INTEGER NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL DEFAULT '',
      msg_type TEXT NOT NULL DEFAULT 'text',
      media_url TEXT NOT NULL DEFAULT '',
      file_name TEXT NOT NULL DEFAULT '',
      reply_to_id TEXT,
      forwarded_from_id TEXT,
      reactions_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'sent',
      is_edited INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      caller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      callee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      conversation_id TEXT,
      call_type TEXT NOT NULL DEFAULT 'voice',
      status TEXT NOT NULL DEFAULT 'ended',
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS live_streams (
      id TEXT PRIMARY KEY,
      host_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      status TEXT NOT NULL DEFAULT 'live',
      viewer_count INTEGER NOT NULL DEFAULT 1,
      saved_post_id TEXT,
      guest_ids_json TEXT NOT NULL DEFAULT '[]',
      started_at TEXT NOT NULL,
      ended_at TEXT
    );

    CREATE TABLE IF NOT EXISTS live_comments (
      id TEXT PRIMARY KEY,
      stream_id TEXT NOT NULL REFERENCES live_streams(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL DEFAULT '',
      reaction TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      actor_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_prefs (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      likes INTEGER NOT NULL DEFAULT 1,
      comments INTEGER NOT NULL DEFAULT 1,
      follows INTEGER NOT NULL DEFAULT 1,
      mentions INTEGER NOT NULL DEFAULT 1,
      messages INTEGER NOT NULL DEFAULT 1,
      calls INTEGER NOT NULL DEFAULT 1,
      live INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_id);
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_stories_expires ON stories(expires_at DESC);
  `);

  seedInitialData();
}

function seedInitialData() {
  const userCount = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
  if (userCount > 0) return;

  const now = new Date();
  const iso = (offsetMinutes = 0) => new Date(now.getTime() + offsetMinutes * 60000).toISOString();
  const demoPassHash = bcrypt.hashSync('CreatorPass!2026', 10);

  const insertUser = db.prepare(`
    INSERT INTO users (
      id, username, display_name, email, phone, password_hash, avatar_url, cover_url,
      bio, location, website, is_private, is_verified, role, status, online_status,
      show_last_seen, show_online_status, last_seen_at, message_privacy, birthday, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertUser.run(
    'usr_maya', 'mayalin', 'Maya Lin', 'maya@wheelofwords.app', '+15550101', demoPassHash,
    '/src/assets/images/avatar_maya_lin_1796381433266.jpg',
    '/src/assets/images/post_tokyo_rain_1796381434297.jpg',
    'Street photographer & visual essayist. Capturing rain-soaked alleys and quiet human stories on 35mm.',
    'Tokyo · San Francisco', 'https://mayalin.studio', 0, 1, 'user', 'active', 1, 1, 1, iso(-2), 'everyone', '1997-04-12', iso(-10000)
  );

  insertUser.run(
    'usr_marcus', 'marcusvance', 'Marcus Vance', 'marcus@wheelofwords.app', '+15550102', demoPassHash,
    '/src/assets/images/avatar_marcus_vance_1796381433749.jpg',
    '/src/assets/images/story_alpine_sunrise_1796381434780.jpg',
    'Sound designer, modular synth builder, and late-night audio storyteller.',
    'Brooklyn, NY', 'https://vanceaudio.fm', 0, 1, 'user', 'active', 1, 1, 1, iso(-5), 'everyone', '1994-12-04', iso(-9500)
  );

  insertUser.run(
    'usr_elena', 'elenarostova', 'Elena Rostova', 'elena@wheelofwords.app', '+15550103', demoPassHash,
    '/src/assets/images/avatar_elena_rostova_1796381433677.jpg',
    '/src/assets/images/post_ceramic_studio_1796381433218.jpg',
    'Wheel-thrown stoneware, kiln logs, and tactile craft notes from Copenhagen.',
    'Copenhagen, DK', 'https://rostovaceramics.dk', 0, 1, 'user', 'active', 0, 1, 1, iso(-42), 'everyone', '1995-08-22', iso(-9000)
  );

  // Notification prefs for seeded users
  const insertPrefs = db.prepare(`INSERT OR IGNORE INTO notification_prefs (user_id) VALUES (?)`);
  insertPrefs.run('usr_maya');
  insertPrefs.run('usr_marcus');
  insertPrefs.run('usr_elena');

  // Follows
  const insertFollow = db.prepare(`INSERT INTO follows (follower_id, following_id, status, created_at) VALUES (?, ?, 'accepted', ?)`);
  insertFollow.run('usr_maya', 'usr_marcus', iso(-8000));
  insertFollow.run('usr_maya', 'usr_elena', iso(-7500));
  insertFollow.run('usr_marcus', 'usr_maya', iso(-7000));
  insertFollow.run('usr_elena', 'usr_maya', iso(-6500));
  insertFollow.run('usr_elena', 'usr_marcus', iso(-6000));

  // Posts (including carousel & shorts)
  const insertPost = db.prepare(`
    INSERT INTO posts (
      id, author_id, caption, media_json, hashtags_json, mentions_json,
      location, is_short, sound_name, sound_artist, playback_speed, views_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertPost.run(
    'pst_tokyo', 'usr_maya',
    'Midnight rain in Shinjuku always turns asphalt into liquid amber. Shot handheld at 1/30s with @marcusvance scoring the ambient field tape.',
    JSON.stringify([
      { url: '/src/assets/images/post_tokyo_rain_1796381434297.jpg', type: 'image', filter: 'cinematic' },
      { url: '/src/assets/images/story_alpine_sunrise_1796381434780.jpg', type: 'image', filter: 'warm' }
    ]),
    JSON.stringify(['streetphotography', 'tokyo', '35mm', 'nightwalk']),
    JSON.stringify(['marcusvance']),
    'Shinjuku, Tokyo', 0, '', '', 1.0, 1420, iso(-180)
  );

  insertPost.run(
    'pst_ceramics', 'usr_elena',
    'Fresh out of the reduction kiln: five speckled ironstone bowls ready for morning light tests. Swipe for glaze notes and wheel speed breakdown.',
    JSON.stringify([
      { url: '/src/assets/images/post_ceramic_studio_1796381433218.jpg', type: 'image', filter: 'none' }
    ]),
    JSON.stringify(['ceramics', 'stoneware', 'craft', 'studio']),
    JSON.stringify([]),
    'Copenhagen Studio', 0, '', '', 1.0, 890, iso(-120)
  );

  // Seeded Shorts (Kinetic editorial reels powered by high-FPS interactive reel player)
  insertPost.run(
    'sht_alpine', 'usr_marcus',
    '60-second dawn field recording above the cloud line. Put on headphones for the sub-bass wind chime textures.',
    JSON.stringify([
      { url: '/src/assets/images/story_alpine_sunrise_1796381434780.jpg', type: 'reel_motion', filter: 'cinematic' }
    ]),
    JSON.stringify(['fieldrecording', 'alpine', 'ambient', 'sounddesign']),
    JSON.stringify(['mayalin']),
    'Dolomites Ridge', 1, 'Cloudline Tape 04', 'Marcus Vance', 1.0, 12840, iso(-90)
  );

  insertPost.run(
    'sht_lanterns', 'usr_maya',
    'Walking through Omoide Yokocho right after the typhoon cleared. Every reflection lasted ten seconds before the next train.',
    JSON.stringify([
      { url: '/src/assets/images/post_tokyo_rain_1796381434297.jpg', type: 'reel_motion', filter: 'vintage' }
    ]),
    JSON.stringify(['tokyo', 'rainwalk', 'cinematography', 'shorts']),
    JSON.stringify([]),
    'Tokyo, Japan', 1, 'Rain on Tin Roof', 'Maya Lin & Marcus', 1.0, 9450, iso(-60)
  );

  insertPost.run(
    'sht_wheel', 'usr_elena',
    'Centering 2kg of raw stoneware clay in one continuous pull. Steady breath, slow wheel.',
    JSON.stringify([
      { url: '/src/assets/images/post_ceramic_studio_1796381433218.jpg', type: 'reel_motion', filter: 'warm' }
    ]),
    JSON.stringify(['pottery', 'satisfying', 'ceramicist', 'slowcraft']),
    JSON.stringify([]),
    'Copenhagen, DK', 1, 'Kiln Hum Lo-Fi', 'Studio Acoustics', 1.0, 7320, iso(-30)
  );

  // Likes & comments
  db.prepare(`INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)`).run('pst_tokyo', 'usr_marcus', iso(-170));
  db.prepare(`INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)`).run('pst_tokyo', 'usr_elena', iso(-165));
  db.prepare(`INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)`).run('pst_ceramics', 'usr_maya', iso(-110));
  db.prepare(`INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)`).run('sht_alpine', 'usr_maya', iso(-80));

  db.prepare(`INSERT INTO post_comments (id, post_id, user_id, parent_id, content, created_at) VALUES (?, ?, ?, NULL, ?, ?)`).run(
    'cmt_1', 'pst_tokyo', 'usr_marcus', 'The wet cobblestone reflections match the tape hiss so cleanly. Sending the mastered loop tonight!', iso(-160)
  );
  db.prepare(`INSERT INTO post_comments (id, post_id, user_id, parent_id, content, created_at) VALUES (?, ?, ?, 'cmt_1', ?, ?)`).run(
    'cmt_2', 'pst_tokyo', 'usr_maya', 'Cannot wait to pair it with the second reel!', iso(-155)
  );

  // Stories (24h active + highlight)
  const insertStory = db.prepare(`
    INSERT INTO stories (
      id, author_id, media_url, media_type, caption, overlays_json,
      audience, is_highlight, highlight_title, expires_at, created_at
    ) VALUES (?, ?, ?, 'image', ?, ?, ?, ?, ?, ?, ?)
  `);

  insertStory.run(
    'str_1', 'usr_maya', '/src/assets/images/story_alpine_sunrise_1796381434780.jpg',
    'Sunrise hike before the mist lifted over the valley.',
    JSON.stringify({
      text: '5:42 AM Above the Clouds',
      location: 'Swiss Alps',
      music: 'Morning Horizon · Marcus Vance',
      mentions: ['marcusvance'],
      poll: {
        question: 'Color grade preference?',
        options: [
          { id: 'a', text: 'Warm Kodachrome', votes: ['usr_marcus'] },
          { id: 'b', text: 'Crisp Monochrome', votes: ['usr_elena'] }
        ]
      }
    }),
    'public', 1, 'Alpine Diary', iso(24 * 60), iso(-120)
  );

  insertStory.run(
    'str_2', 'usr_elena', '/src/assets/images/post_ceramic_studio_1796381433218.jpg',
    'Ask me anything about natural ash glazes!',
    JSON.stringify({
      text: 'Studio Q&A Open',
      location: 'Copenhagen',
      music: 'Linen & Clay · Acoustic',
      questionBox: { prompt: 'What should I throw on live tonight?', answers: [{ username: 'mayalin', text: 'A tall matcha chawan!' }] }
    }),
    'public', 1, 'Kiln Notes', iso(24 * 60), iso(-90)
  );

  insertStory.run(
    'str_3', 'usr_marcus', '/src/assets/images/post_tokyo_rain_1796381434297.jpg',
    'Close friends sneak peek of the Shinjuku soundtrack.',
    JSON.stringify({
      text: 'Tape Master v2',
      location: 'Brooklyn Studio',
      music: 'Rain Lanterns · Unreleased'
    }),
    'public', 0, '', iso(24 * 60), iso(-45)
  );

  // Platform settings
  const insertSetting = db.prepare(`INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)`);
  insertSetting.run('maintenance_mode', 'false');
  insertSetting.run('allow_registrations', 'true');
  insertSetting.run('max_upload_mb', '50');
  insertSetting.run('spam_filter_strict', 'true');
  insertSetting.run('community_guidelines', 'Respect creators, credit original work, no harassment or spam.');
}
