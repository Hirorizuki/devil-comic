const GOOGLE_CLIENT_ID = ''; // Isi dengan Google OAuth Client ID jika ingin tombol GIS resmi Google aktif

const savedAuth = JSON.parse(localStorage.getItem('dc_auth_session') || 'null');

const state = {
  activeTab: 'home',
  komunitasSubTab: 'chat',
  activeChannel: null,
  selectedCategory: 'ALL',
  searchQuery: '',
  page: 1,
  hasNext: false,
  loadingList: false,
  listError: null,
  comicsList: [],
  currentSeries: null,
  loadingSeries: false,
  readerPages: [],
  readerTitle: '',
  loadingReader: false,
  bookmarks: JSON.parse(localStorage.getItem('dc_bookmarks') || '[]'),
  history: JSON.parse(localStorage.getItem('dc_history') || '[]'),
  stickerTarget: 'chat',
  reactTargetPostId: null,
  pendingForumSticker: null,
  auth: savedAuth || {
    isLoggedIn: true,
    provider: 'local',
    email: 'devilcry@devilcomic.local'
  },
  user: {
    name: (savedAuth && savedAuth.name) || 'Devil Cry',
    username: (savedAuth && savedAuth.username) || '@blood.demon.cry',
    avatar: (savedAuth && savedAuth.avatar) || 'https://api.dicebear.com/9.x/adventurer/svg?seed=DevilCry&backgroundColor=1e1b2e',
    banner: 'linear-gradient(135deg, #2a0814 0%, #3b0764 55%, #0b0b0f 100%)',
    exp: Number(localStorage.getItem('dc_user_exp') || 1250)
  }
};

function saveAuthSession() {
  localStorage.setItem(
    'dc_auth_session',
    JSON.stringify({
      isLoggedIn: state.auth.isLoggedIn,
      provider: state.auth.provider,
      email: state.auth.email,
      name: state.user.name,
      username: state.user.username,
      avatar: state.user.avatar
    })
  );
}

function getExpLevelInfo(exp) {
  const level = Math.floor(exp / 500) + 1;
  const currentLevelExp = exp % 500;
  const nextLevelExp = 500;
  const percent = Math.min(100, Math.round((currentLevelExp / nextLevelExp) * 100));
  const title =
    level >= 50
      ? 'Demon Sovereign'
      : level >= 25
      ? 'Archduke'
      : level >= 10
      ? 'Abyss Knight'
      : 'Initiate';
  return { level, currentLevelExp, nextLevelExp, percent, title };
}

function addUserExp(amount, reason) {
  state.user.exp += amount;
  localStorage.setItem('dc_user_exp', String(state.user.exp));
  updateHeaderExpBadge();
  if (reason) {
    showToast('+' + amount + ' EXP (' + reason + ')');
  }
}

function updateHeaderExpBadge() {
  const info = getExpLevelInfo(state.user.exp);
  const nameEl = document.getElementById('dropdownUserName');
  const expEl = document.getElementById('dropdownUserExp');
  const isLogged = Boolean(state.auth && state.auth.isLoggedIn);

  if (nameEl) {
    nameEl.textContent = isLogged ? state.user.name : 'Mode Tamu';
  }
  if (expEl) {
    const tag = state.auth && state.auth.provider === 'google' ? ' • Google' : '';
    expEl.textContent = isLogged
      ? '⚡ ' + state.user.exp.toLocaleString('id-ID') + ' EXP • Lv. ' + info.level + tag
      : 'Belum masuk akun';
  }
}

function saveBookmarks() {
  localStorage.setItem('dc_bookmarks', JSON.stringify(state.bookmarks));
}

function saveHistory(entry) {
  state.history = [entry, ...state.history.filter(function (h) { return h.id !== entry.id; })].slice(0, 30);
  localStorage.setItem('dc_history', JSON.stringify(state.history));
}

const stickerLibrary = [
  { id: 'stk1', label: 'Chibi Kaget', img: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=ShockedChibi&backgroundColor=262626' },
  { id: 'stk2', label: 'Smug Hehe', img: 'https://api.dicebear.com/9.x/adventurer/svg?seed=SmugAnime&backgroundColor=1e293b' },
  { id: 'stk3', label: 'Nangis Pojokan', img: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=CryMeme&backgroundColor=312e81' },
  { id: 'stk4', label: 'Gas Baca!', img: 'https://api.dicebear.com/9.x/adventurer/svg?seed=HypeHunter&backgroundColor=881337' },
  { id: 'stk5', label: 'Waduh Stress', img: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=StressEmoji&backgroundColor=3f3f46' },
  { id: 'stk6', label: 'Kucing Gelud', img: 'https://api.dicebear.com/9.x/thumbs/svg?seed=CatFight&backgroundColor=1f2937' }
];

const pengumumanReactions = [
  { id: 'r1', img: 'https://api.dicebear.com/9.x/adventurer/svg?seed=BlueGirl&backgroundColor=1e3a8a', count: 1051, active: true },
  { id: 'r2', img: 'https://api.dicebear.com/9.x/adventurer/svg?seed=SilverHero&backgroundColor=27272a', count: 320, active: false },
  { id: 'r3', img: 'https://api.dicebear.com/9.x/bottts/svg?seed=KingMeme&backgroundColor=0c4a6e', count: 233, active: false },
  { id: 'r4', img: 'https://api.dicebear.com/9.x/thumbs/svg?seed=PepeGreen&backgroundColor=14532d', count: 131, active: false }
];

const leaderboardUsers = [
  { name: 'Yhrul x Sect', exp: 200435, level: 401, avatar: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Yhrul&backgroundColor=1e1b4b' },
  { name: 'Aoki', exp: 166705, level: 334, avatar: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Aoki&backgroundColor=4c1d95' },
  { name: 'NyongTef ★', exp: 151351, level: 303, avatar: 'https://api.dicebear.com/9.x/adventurer/svg?seed=NyongTef&backgroundColor=1f2937' }
];

const forumPosts = [
  {
    id: 'fp1',
    author: 'Yhrul x Sect Leader',
    badge: 'VIP',
    avatar: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Yhrul&backgroundColor=1e1b4b',
    category: 'Teori & Spoiler',
    time: '25 menit lalu',
    title: 'Twist chapter terbaru beneran di luar dugaan!',
    body: 'Ternyata skill pasif yang selama ini dikira ampas malah jadi kunci utama.',
    sticker: 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=ShockedChibi&backgroundColor=262626',
    commentsCount: 34,
    reactions: [
      { id: 'fr1', img: 'https://api.dicebear.com/9.x/adventurer/svg?seed=BlueGirl&backgroundColor=1e3a8a', count: 48, active: true }
    ]
  }
];

const umumMessages = [
  {
    id: 'm1',
    user: 'Ryan',
    badge: 'LV.18',
    avatar: 'https://api.dicebear.com/9.x/adventurer/svg?seed=Ryan&backgroundColor=1d4ed8',
    time: '17.45',
    text: 'gaskeun baca update terbaru!',
    sticker: null
  }
];
