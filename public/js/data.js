// ==========================================
// DEVILCOMIC — STATE, STORAGE & REALTIME SYNC
// ==========================================
const ADMIN_PASSCODE = 'DEVIL2026';
const COMMUNITY_API_URL = '/api/community';
const savedAuth = JSON.parse(localStorage.getItem('dc_auth_session') || 'null');

const state = {
  activeTab: 'home',
  komunitasSubTab: 'chat',
  activeChannel: null,
  selectedCategory: 'ALL',
  selectedGenre: 'ALL',
  selectedStatus: 'ALL',
  selectedLetter: 'ALL',
  sortBy: 'default',
  searchQuery: '',
  page: 1,
  hasNext: false,
  loadingList: false,
  listError: null,
  comicsList: [],
  currentSeries: null,
  currentChapterId: null,
  loadingSeries: false,
  readerPages: [],
  readerTitle: '',
  loadingReader: false,
  readerMode: 'strip', // 'strip' | 'page'
  readerPageIdx: 0,
  readerFitWidth: true,
  readerGap: false,
  autoScrollSpeed: 0,
  lightboxSrc: null,
  dimTheme: localStorage.getItem('dc_dim_theme') === '1',
  maintenanceMode: localStorage.getItem('dc_maintenance_mode') === '1',
  syncStatus: 'connecting',
  syncSource: '',
  bookmarks: JSON.parse(localStorage.getItem('dc_bookmarks') || '[]'),
  history: JSON.parse(localStorage.getItem('dc_history') || '[]'),
  readChapters: JSON.parse(localStorage.getItem('dc_read_chapters') || '[]'),
  userRatings: JSON.parse(localStorage.getItem('dc_user_ratings') || '{}'),
  chapterReports: JSON.parse(localStorage.getItem('dc_chapter_reports') || '[]'),
  contactMessages: JSON.parse(localStorage.getItem('dc_contact_messages') || '[]'),
  commentsMap: JSON.parse(localStorage.getItem('dc_comments') || '{}'),
  seriesReactionsMap: JSON.parse(localStorage.getItem('dc_series_reactions') || '{}'),
  stickerTarget: 'chat',
  reactTargetPostId: null,
  pendingForumSticker: null,
  bannerUrl: localStorage.getItem('dc_home_banner') || '',
  auth: savedAuth || {
    isLoggedIn: true,
    provider: 'local',
    role: 'admin',
    email: 'admin@devilcomic.local'
  },
  user: {
    name: (savedAuth && savedAuth.name) || 'Devil Cry',
    username: (savedAuth && savedAuth.username) || '@blood.demon.cry',
    bio: (savedAuth && savedAuth.bio) || 'Pembaca setia Manhwa, Manhua & Manga di DEVILCOMIC.',
    avatar:
      (savedAuth && savedAuth.avatar) ||
      'https://api.dicebear.com/9.x/adventurer/svg?seed=DevilCry&backgroundColor=1e1b2e',
    banner:
      localStorage.getItem('dc_user_banner') ||
      'linear-gradient(135deg, #2a0814 0%, #3b0764 55%, #0b0b0f 100%)',
    exp: Number(localStorage.getItem('dc_user_exp') || 0)
  }
};

if (state.dimTheme && document.body) {
  document.body.classList.add('theme-dim');
}

function isAdmin() {
  return Boolean(state.auth && state.auth.isLoggedIn && state.auth.role === 'admin');
}

function loginGoogle(mockProfile) {
  const prof = mockProfile || {};
  const name = prof.name || 'Google Reader';
  const email = prof.email || 'reader.devilcomic@gmail.com';
  const handle = prof.username || '@' + email.split('@')[0].replace(/[^a-zA-Z0-9._]/g, '').toLowerCase();
  const avatar =
    prof.avatar ||
    'https://api.dicebear.com/9.x/adventurer/svg?seed=' + encodeURIComponent(name) + '&backgroundColor=1e3a8a';

  state.auth = {
    isLoggedIn: true,
    provider: 'google',
    role: state.auth && state.auth.role === 'admin' ? 'admin' : 'member',
    email: email
  };
  state.user.name = name;
  state.user.username = handle;
  state.user.avatar = avatar;

  saveAuthSession();
  syncLeaderboardWithUser(true);
  updateHeaderExpBadge();

  const hdr = document.getElementById('headerAvatarImg');
  if (hdr) hdr.src = state.user.avatar;

  showToast('✓ Masuk dengan Google (' + email + ')');
  render();
}

function logoutSession() {
  state.auth = {
    isLoggedIn: false,
    provider: 'guest',
    role: 'member',
    email: ''
  };
  saveAuthSession();
  updateHeaderExpBadge();
  showToast('Keluar dari akun');
  render();
}

function saveAuthSession() {
  localStorage.setItem(
    'dc_auth_session',
    JSON.stringify({
      isLoggedIn: state.auth.isLoggedIn,
      provider: state.auth.provider,
      role: state.auth.role || 'member',
      email: state.auth.email,
      name: state.user.name,
      username: state.user.username,
      bio: state.user.bio,
      avatar: state.user.avatar
    })
  );
}

async function pushRealtimeSync(action, payload) {
  try {
    const res = await fetch(COMMUNITY_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: action, payload: payload })
    });
    if (res.ok) {
      const json = await res.json();
      state.syncStatus = 'online';
      state.syncSource = json.source || 'cloud';
    }
  } catch (_) {
    state.syncStatus = 'offline';
  }
}

async function pullRealtimeSync(shouldRender) {
  try {
    const res = await fetch(COMMUNITY_API_URL);
    if (!res.ok) throw new Error('Sync HTTP error');
    const json = await res.json();
    if (json.status !== 'ok') throw new Error('Invalid payload');

    state.syncStatus = 'online';
    state.syncSource = json.source || 'cloud';

    if (Array.isArray(json.chat)) {
      umumMessages.length = 0;
      json.chat.forEach(function (item) { umumMessages.push(item); });
      saveChatMessages();
    }
    if (Array.isArray(json.forum)) {
      forumPosts.length = 0;
      json.forum.forEach(function (item) { forumPosts.push(item); });
      saveForumPosts();
    }
    if (Array.isArray(json.leaderboard)) {
      leaderboardUsers.length = 0;
      json.leaderboard.forEach(function (item) { leaderboardUsers.push(item); });
      localStorage.setItem('dc_leaderboard', JSON.stringify(leaderboardUsers));
    }
    if (Array.isArray(json.pengumumanReactions)) {
      pengumumanReactions.length = 0;
      json.pengumumanReactions.forEach(function (item) { pengumumanReactions.push(item); });
      savePengumumanReactions();
    }
    if (shouldRender && (state.activeTab === 'komunitas' || state.activeTab === 'leaderboard')) {
      render();
    }
  } catch (_) {
    state.syncStatus = 'offline';
  }
}

function syncLeaderboardWithUser(pushRemote) {
  if (!state.auth || !state.auth.isLoggedIn) return;
  const idx = leaderboardUsers.findIndex(function (u) {
    return u.username === state.user.username;
  });
  const entry = {
    name: state.user.name,
    username: state.user.username,
    exp: Number(state.user.exp || 0),
    level: getExpLevelInfo(state.user.exp).level,
    role: state.auth.role || 'member',
    avatar: state.user.avatar
  };
  if (idx === -1) leaderboardUsers.push(entry);
  else leaderboardUsers[idx] = entry;
  leaderboardUsers.sort(function (a, b) { return b.exp - a.exp; });
  localStorage.setItem('dc_leaderboard', JSON.stringify(leaderboardUsers));
  if (pushRemote) pushRealtimeSync('leaderboard_upsert', entry);
}

function getExpLevelInfo(exp) {
  const safeExp = Math.max(0, Number(exp) || 0);
  const level = Math.floor(safeExp / 500) + 1;
  const currentLevelExp = safeExp % 500;
  const nextLevelExp = 500;
  const percent = Math.min(100, Math.round((currentLevelExp / nextLevelExp) * 100));
  const title =
    level >= 50 ? 'Demon Sovereign'
    : level >= 25 ? 'Archduke'
    : level >= 10 ? 'Abyss Knight'
    : 'Initiate';
  return { level, currentLevelExp, nextLevelExp, percent, title };
}

function addUserExp(amount, reason) {
  state.user.exp = Math.max(0, Number(state.user.exp || 0) + amount);
  localStorage.setItem('dc_user_exp', String(state.user.exp));
  syncLeaderboardWithUser(true);
  updateHeaderExpBadge();
  if (reason) showToast('+' + amount + ' EXP (' + reason + ')');
}

function updateHeaderExpBadge() {
  const info = getExpLevelInfo(state.user.exp);
  const nameEl = document.getElementById('dropdownUserName');
  const expEl = document.getElementById('dropdownUserExp');
  const isLogged = Boolean(state.auth && state.auth.isLoggedIn);
  const roleTag = isAdmin() ? ' [ADMIN]' : '';
  if (nameEl) nameEl.textContent = isLogged ? state.user.name + roleTag : 'Mode Tamu';
  if (expEl) {
    expEl.textContent = isLogged
      ? '⚡ ' + state.user.exp.toLocaleString('id-ID') + ' EXP • Lv. ' + info.level
      : 'Belum masuk akun';
  }
}

function saveBookmarks() { localStorage.setItem('dc_bookmarks', JSON.stringify(state.bookmarks)); }
function saveHistory(entry) {
  state.history = [entry, ...state.history.filter(function (h) { return h.id !== entry.id; })].slice(0, 30);
  localStorage.setItem('dc_history', JSON.stringify(state.history));
}
function markChapterRead(chapterId) {
  if (!chapterId) return;
  const key = String(chapterId);
  if (!state.readChapters.includes(key)) {
    state.readChapters.push(key);
    if (state.readChapters.length > 500) state.readChapters.shift();
    localStorage.setItem('dc_read_chapters', JSON.stringify(state.readChapters));
  }
}
function saveUserRatings() { localStorage.setItem('dc_user_ratings', JSON.stringify(state.userRatings)); }
function saveChapterReports() { localStorage.setItem('dc_chapter_reports', JSON.stringify(state.chapterReports)); }
function saveContactMessages() { localStorage.setItem('dc_contact_messages', JSON.stringify(state.contactMessages)); }
function saveChatMessages() { localStorage.setItem('dc_chat_messages', JSON.stringify(umumMessages)); }
function saveForumPosts() { localStorage.setItem('dc_forum_posts', JSON.stringify(forumPosts)); }
function savePengumumanReactions() { localStorage.setItem('dc_pengumuman_reactions', JSON.stringify(pengumumanReactions)); }
function saveCommentsMap() { localStorage.setItem('dc_comments', JSON.stringify(state.commentsMap)); }
function saveSeriesReactionsMap() { localStorage.setItem('dc_series_reactions', JSON.stringify(state.seriesReactionsMap)); }

const stickerLibrary = JSON.parse(localStorage.getItem('dc_custom_stickers') || 'null') || [
  { id: 'stk1', label: 'Chibi Kaget', img: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=ShockedChibi&backgroundColor=262626' },
  { id: 'stk2', label: 'Smug Hehe', img: 'https://api.dicebear.com/9.x/adventurer/svg?seed=SmugAnime&backgroundColor=1e293b' },
  { id: 'stk3', label: 'Nangis Pojokan', img: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=CryMeme&backgroundColor=312e81' },
  { id: 'stk4', label: 'Gas Baca!', img: 'https://api.dicebear.com/9.x/adventurer/svg?seed=HypeHunter&backgroundColor=881337' },
  { id: 'stk5', label: 'Waduh Stress', img: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=StressEmoji&backgroundColor=3f3f46' },
  { id: 'stk6', label: 'Kucing Gelud', img: 'https://api.dicebear.com/9.x/thumbs/svg?seed=CatFight&backgroundColor=1f2937' }
];

const reactionPresets = [
  { key: 'like', label: 'Mantap' },
  { key: 'love', label: 'Suka' },
  { key: 'haha', label: 'Ngakak' },
  { key: 'wow', label: 'Kaget' },
  { key: 'sad', label: 'Sedih' }
];

const genrePresets = ['ALL', 'Action', 'Fantasy', 'Romance', 'Murim', 'Isekai', 'System', 'Drama', 'Comedy'];

const pengumumanReactions = JSON.parse(localStorage.getItem('dc_pengumuman_reactions') || '[]');
const leaderboardUsers = JSON.parse(localStorage.getItem('dc_leaderboard') || '[]');
const forumPosts = JSON.parse(localStorage.getItem('dc_forum_posts') || '[]');
const umumMessages = JSON.parse(localStorage.getItem('dc_chat_messages') || '[]');
