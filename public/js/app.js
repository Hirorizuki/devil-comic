// --- API FETCHERS ---
async function loadComicsFromApi({ type = state.selectedCategory, q = state.searchQuery, page = 1 } = {}) {
  state.selectedCategory = type;
  state.searchQuery = q;
  state.page = page;
  state.loadingList = true;
  state.listError = null;
  render();

  try {
    const params = new URLSearchParams({
      action: 'list',
      type: type || 'ALL',
      page: String(page)
    });
    if (q && q.trim()) params.set('q', q.trim());

    const res = await fetch(`/api/comic?${params.toString()}`);
    const json = await res.json();
    if (!res.ok || json.status !== 'ok') {
      throw new Error(json.message || 'Gagal memuat daftar komik');
    }

    state.comicsList = Array.isArray(json.data) ? json.data : [];
    state.hasNext = Boolean(json.hasNext);
  } catch (err) {
    state.listError = err.message || 'Terjadi kesalahan saat memuat data';
    state.comicsList = [];
  } finally {
    state.loadingList = false;
    render();
  }
}

async function openSeries(id) {
  state.activeTab = 'series';
  state.loadingSeries = true;
  state.currentSeries = null;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });

  try {
    const res = await fetch(`/api/comic?action=detail&id=${encodeURIComponent(id)}`);
    const json = await res.json();
    if (!res.ok || json.status !== 'ok') {
      throw new Error(json.message || 'Gagal memuat detail komik');
    }
    state.currentSeries = json.data;
  } catch (err) {
    showToast(err.message || 'Detail komik gagal dimuat');
    switchTab('home');
  } finally {
    state.loadingSeries = false;
    render();
  }
}

async function openChapterReader(chapterId, chapterTitle = 'Membaca Chapter') {
  if (!chapterId) {
    showToast('Chapter belum tersedia');
    return;
  }
  state.activeTab = 'reader';
  state.loadingReader = true;
  state.readerTitle = chapterTitle;
  state.readerPages = [];
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (state.currentSeries) {
    saveHistory({
      id: state.currentSeries.id,
      title: state.currentSeries.title,
      cover: state.currentSeries.cover,
      lastChapter: chapterTitle
    });
  }

  try {
    const res = await fetch(`/api/comic?action=chapter&id=${encodeURIComponent(chapterId)}`);
    const json = await res.json();
    if (!res.ok || json.status !== 'ok') {
      throw new Error(json.message || 'Gagal memuat halaman chapter');
    }
    state.readerPages = Array.isArray(json.pages) ? json.pages : [];
    addUserExp(10, 'Baca Chapter');
  } catch (err) {
    showToast(err.message || 'Gagal membuka chapter');
  } finally {
    state.loadingReader = false;
    render();
  }
}

// --- NAVIGATION & RENDERING ---
function switchTab(tab) {
  state.activeTab = tab;
  state.activeChannel = null;
  updateBottomNav();
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateBottomNav() {
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const isMatch = btn.dataset.nav === state.activeTab;
    btn.classList.toggle('text-rose-400', isMatch);
    btn.classList.toggle('text-neutral-400', !isMatch);
    const dot = btn.querySelector('.nav-dot');
    if (dot) dot.classList.toggle('hidden', !isMatch);
  });
}

function render() {
  const root = document.getElementById('mainContent');
  if (state.activeTab === 'home') root.innerHTML = renderHome();
  else if (state.activeTab === 'komik') root.innerHTML = renderKomikList();
  else if (state.activeTab === 'pustaka') root.innerHTML = renderPustaka();
  else if (state.activeTab === 'komunitas') {
    if (state.activeChannel === 'pengumuman') root.innerHTML = renderPengumumanChannel();
    else if (state.activeChannel === 'info-komik') root.innerHTML = renderPengumumanChannel();
    else if (state.activeChannel === 'umum') root.innerHTML = renderUmumChatChannel();
    else root.innerHTML = renderKomunitasHub();
  } else if (state.activeTab === 'profil') root.innerHTML = renderProfil();
  else if (state.activeTab === 'pengaturan') root.innerHTML = renderPengaturan();
  else if (state.activeTab === 'leaderboard') root.innerHTML = renderLeaderboard();
  else if (state.activeTab === 'series') root.innerHTML = renderSeriesDetail();
  else if (state.activeTab === 'reader') root.innerHTML = renderChapterReader();
}

// 1. BERANDA (HOME)
function renderHome() {
  const cats = [
    { key: 'ALL', label: '🔥 Terbaru' },
    { key: 'Manhwa', label: '🇰🇷 Manhwa' },
    { key: 'Manhua', label: '🇨🇳 Manhua' },
    { key: 'Manga', label: '🇯🇵 Manga' }
  ];
  const topThree = state.comicsList.slice(0, 3);

  return `
    <div class="p-4 space-y-5">
      ${
        topThree.length === 3
          ? `
        <div class="grid grid-cols-3 gap-2.5 items-center">
          <div onclick="openSeries('${topThree[1].id}')" class="relative rounded-2xl overflow-hidden aspect-[3/4] opacity-80 scale-95 cursor-pointer bg-[#16161f]">
            <img src="${topThree[1].cover}" class="w-full h-full object-cover" loading="lazy" />
            <span class="absolute top-2 right-2 bg-black/80 text-rose-400 text-[10px] font-bold px-1.5 py-0.5 rounded">${topThree[1].type}</span>
          </div>
          <div onclick="openSeries('${topThree[0].id}')" class="relative rounded-2xl overflow-hidden aspect-[3/4] ring-2 ring-rose-500/80 shadow-xl shadow-rose-950/40 cursor-pointer bg-[#16161f]">
            <img src="${topThree[0].cover}" class="w-full h-full object-cover" loading="lazy" />
            <span class="absolute top-2 left-2 bg-rose-600 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full">HOT</span>
            <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent p-2.5">
              <p class="text-[11px] font-extrabold leading-tight line-clamp-2 text-white">${topThree[0].title}</p>
            </div>
          </div>
          <div onclick="openSeries('${topThree[2].id}')" class="relative rounded-2xl overflow-hidden aspect-[3/4] opacity-80 scale-95 cursor-pointer bg-[#16161f]">
            <img src="${topThree[2].cover}" class="w-full h-full object-cover" loading="lazy" />
            <span class="absolute top-2 right-2 bg-black/80 text-rose-400 text-[10px] font-bold px-1.5 py-0.5 rounded">${topThree[2].type}</span>
          </div>
        </div>
      `
          : ''
      }

      <!-- Category Filter Pills -->
      <div class="flex gap-2 overflow-x-auto no-scrollbar">
        ${cats
          .map(
            (c) => `
          <button onclick="loadComicsFromApi({ type: '${c.key}', q: '', page: 1 })" class="px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              state.selectedCategory === c.key
                ? 'bg-rose-600 text-white shadow-lg shadow-rose-950/50'
                : 'bg-[#16161f] text-neutral-300 border border-white/10'
            }">
            ${c.label}
          </button>
        `
          )
          .join('')}
      </div>

      ${renderComicGridBody()}
    </div>
  `;
}

function renderComicGridBody() {
  if (state.loadingList) {
    return `
      <div class="py-16 flex flex-col items-center justify-center gap-3">
        <div class="spinner w-8 h-8"></div>
        <p class="text-xs text-neutral-400">Memuat update komik terbaru...</p>
      </div>
    `;
  }

  if (state.listError) {
    return `
      <div class="py-12 text-center space-y-3 bg-[#14141c] border border-rose-500/30 rounded-2xl p-4">
        <p class="text-xs text-rose-400 font-semibold">${state.listError}</p>
        <button onclick="loadComicsFromApi()" class="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">Coba Lagi</button>
      </div>
    `;
  }

  if (!state.comicsList.length) {
    return `<div class="py-14 text-center text-xs text-neutral-500">Tidak ada komik ditemukan.</div>`;
  }

  return `
    <div class="grid grid-cols-2 gap-3.5">
      ${state.comicsList
        .map(
          (c) => `
        <div onclick="openSeries('${c.id}')" class="bg-[#14141c] border border-white/[0.07] rounded-2xl overflow-hidden cursor-pointer hover:border-rose-500/40 transition flex flex-col">
          <div class="relative aspect-[3/4] bg-[#1c1c26]">
            <img src="${c.cover}" class="w-full h-full object-cover" loading="lazy" />
            <span class="absolute top-2 left-2 bg-black/80 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded">${c.type}</span>
            ${
              c.rank
                ? `<span class="absolute top-2 right-2 bg-rose-600/90 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded">#${c.rank}</span>`
                : ''
            }
          </div>
          <div class="p-2.5 flex-1 flex flex-col justify-between space-y-2">
            <h3 class="text-xs font-bold text-white line-clamp-2 leading-snug">${c.title}</h3>
            <div class="flex items-center justify-between bg-[#1c1c26] px-2.5 py-1.5 rounded-lg text-[11px]">
              <span class="font-bold text-rose-400">${c.latestChapterLabel || 'Baca'}</span>
              <span class="text-neutral-500 text-[10px]">${c.timeAgo || ''}</span>
            </div>
          </div>
        </div>
      `
        )
        .join('')}
    </div>

    <div class="flex items-center justify-center gap-3 pt-2">
      <button onclick="loadComicsFromApi({ page: ${Math.max(1, state.page - 1)} })" ${
    state.page <= 1 ? 'disabled' : ''
  } class="px-4 py-2 rounded-xl bg-[#16161f] border border-white/10 text-xs font-bold disabled:opacity-40">← Prev</button>
      <span class="text-xs font-bold text-neutral-400">Halaman ${state.page}</span>
      <button onclick="loadComicsFromApi({ page: ${state.page + 1} })" ${
    !state.hasNext ? 'disabled' : ''
  } class="px-4 py-2 rounded-xl bg-[#16161f] border border-white/10 text-xs font-bold disabled:opacity-40">Next →</button>
    </div>
  `;
}

// 2. DETAIL SERI
function renderSeriesDetail() {
  if (state.loadingSeries || !state.currentSeries) {
    return `
      <div class="py-24 flex flex-col items-center justify-center gap-3">
        <div class="spinner w-8 h-8"></div>
        <p class="text-xs text-neutral-400">Mengambil detail komik...</p>
      </div>
    `;
  }

  const c = state.currentSeries;
  const isBookmarked = state.bookmarks.some((b) => b.id === c.id);
  const firstChap = c.chapters?.[c.chapters.length - 1];

  return `
    <div class="p-4 space-y-4">
      <div class="flex items-center justify-between">
        <button onclick="switchTab('home')" class="w-9 h-9 rounded-xl bg-[#16161f] border border-white/10 flex items-center justify-center text-rose-400">←</button>
        <span class="text-xs font-bold text-neutral-400">Detail Seri</span>
        <button onclick="showToast('Link seri disalin!')" class="w-9 h-9 rounded-xl bg-[#16161f] border border-white/10 flex items-center justify-center text-neutral-400">↗</button>
      </div>

      <div class="flex flex-col items-center text-center space-y-2.5 pt-1">
        <img src="${c.cover}" class="w-40 aspect-[3/4] rounded-2xl object-cover shadow-2xl border border-white/10" />
        <h1 class="text-lg font-extrabold text-white px-2 leading-snug">${c.title}</h1>
        <p class="text-xs font-bold text-rose-400">${c.type} • ${c.status} ${c.releaseYear ? `• ${c.releaseYear}` : ''}</p>
      </div>

      <!-- 4 Stats -->
      <div class="grid grid-cols-4 gap-2">
        <div class="bg-[#14141c] border border-white/[0.07] rounded-xl py-2.5 text-center">
          <div class="text-sm font-extrabold text-rose-400">${c.rating ?? '-'}</div>
          <div class="text-[10px] text-neutral-400">Rating</div>
        </div>
        <div class="bg-[#14141c] border border-white/[0.07] rounded-xl py-2.5 text-center">
          <div class="text-sm font-extrabold text-rose-400">${c.bookmarks ?? '-'}</div>
          <div class="text-[10px] text-neutral-400">Favorit</div>
        </div>
        <div class="bg-[#14141c] border border-white/[0.07] rounded-xl py-2.5 text-center">
          <div class="text-sm font-extrabold text-rose-400">${c.views ?? '-'}</div>
          <div class="text-[10px] text-neutral-400">Views</div>
        </div>
        <div class="bg-[#14141c] border border-white/[0.07] rounded-xl py-2.5 text-center">
          <div class="text-sm font-extrabold text-rose-400">${c.rank ? `#${c.rank}` : '-'}</div>
          <div class="text-[10px] text-neutral-400">Rank</div>
        </div>
      </div>

      ${
        c.genres?.length
          ? `<div class="flex flex-wrap gap-1.5">${c.genres
              .map((g) => `<span class="px-2.5 py-1 rounded-lg bg-[#16161f] border border-white/[0.07] text-[11px] text-neutral-300">${g}</span>`)
              .join('')}</div>`
          : ''
      }

      <p class="text-xs text-neutral-300 leading-relaxed bg-[#14141c] p-3 rounded-2xl border border-white/[0.06]">${c.synopsis}</p>

      <!-- Action Buttons -->
      <div class="grid grid-cols-2 gap-2.5">
        <button onclick="openChapterReader('${firstChap?.id || ''}', '${firstChap?.title || 'Chapter 1'}')" class="py-3 rounded-xl bg-rose-600 text-white font-extrabold text-xs">▶ Mulai Baca</button>
        <button onclick="toggleCurrentBookmark()" class="py-3 rounded-xl bg-[#16161f] border border-white/10 font-bold text-xs ${isBookmarked ? 'text-rose-400' : 'text-white'}">
          ${isBookmarked ? '★ Tersimpan' : '🔖 Bookmark'}
        </button>
      </div>

      <!-- Chapters -->
      <div class="space-y-2 pt-2">
        <h3 class="text-xs font-bold text-neutral-400 uppercase tracking-wider">Daftar Chapter (${c.chapters?.length || 0})</h3>
        ${(c.chapters || [])
          .map(
            (ch) => `
          <div onclick="openChapterReader('${ch.id}', '${ch.title.replace(/'/g, '')}')" class="flex items-center justify-between bg-[#14141c] border border-white/[0.07] p-3 rounded-xl cursor-pointer hover:bg-[#1c1c26]">
            <div>
              <span class="text-xs font-bold text-white">${ch.title}</span>
              <p class="text-[11px] text-neutral-500 mt-0.5">${ch.date || ''}</p>
            </div>
            <span class="text-xs font-bold text-rose-400">Baca →</span>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

function toggleCurrentBookmark() {
  const c = state.currentSeries;
  if (!c) return;
  const idx = state.bookmarks.findIndex((b) => b.id === c.id);
  if (idx === -1) {
    state.bookmarks.unshift({ id: c.id, title: c.title, cover: c.cover, type: c.type });
    showToast('Ditambahkan ke Pustaka!');
  } else {
    state.bookmarks.splice(idx, 1);
    showToast('Dihapus dari Pustaka');
  }
  saveBookmarks();
  render();
}

// READER CHAPTER
function renderChapterReader() {
  if (state.loadingReader) {
    return `
      <div class="py-24 flex flex-col items-center justify-center gap-3">
        <div class="spinner w-8 h-8"></div>
        <p class="text-xs text-neutral-400">Memuat halaman chapter...</p>
      </div>
    `;
  }

  return `
    <div class="space-y-3 pb-6">
      <div class="sticky top-14 z-20 bg-[#0b0b0f]/95 backdrop-blur-md border-b border-white/10 px-4 py-2.5 flex items-center justify-between">
        <button onclick="state.activeTab='series'; render()" class="px-3 py-1.5 rounded-lg bg-[#16161f] text-xs font-bold text-rose-400">← Kembali</button>
        <span class="text-xs font-bold text-white truncate max-w-[220px]">${state.readerTitle}</span>
        <span class="text-[11px] text-neutral-400">${state.readerPages.length} hal</span>
      </div>
      <div class="flex flex-col items-center bg-black">
        ${
          state.readerPages.length
            ? state.readerPages.map((src) => `<img src="${src}" class="w-full h-auto block" loading="lazy" />`).join('')
            : `<p class="py-16 text-xs text-neutral-500">Halaman chapter tidak tersedia.</p>`
        }
      </div>
    </div>
  `;
}

// 3. DAFTAR KOMIK & SEARCH
function renderKomikList() {
  return `
    <div class="p-4 space-y-4">
      <h1 class="text-xl font-extrabold">Jelajah Komik</h1>
      <form onsubmit="event.preventDefault(); loadComicsFromApi({ q: document.getElementById('searchComicInput').value, page: 1 })" class="flex gap-2">
        <input id="searchComicInput" type="text" value="${state.searchQuery}" placeholder="Cari judul manhwa, manhua, manga..." class="flex-1 bg-[#16161f] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500" />
        <button type="submit" class="px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold">Cari</button>
      </form>
      ${renderComicGridBody()}
    </div>
  `;
}

// 4. PUSTAKA
function renderPustaka() {
  return `
    <div class="p-4 space-y-4">
      <h1 class="text-xl font-extrabold">Pustaka Saya</h1>
      <div class="flex gap-2">
        <span class="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold">🔖 Bookmark (${state.bookmarks.length})</span>
        <span class="px-3.5 py-2 rounded-xl bg-[#16161f] text-neutral-300 text-xs font-bold">🕒 Riwayat (${state.history.length})</span>
      </div>

      ${
        state.bookmarks.length === 0
          ? `
        <div class="py-14 text-center space-y-3">
          <div class="text-4xl">📚</div>
          <h3 class="text-base font-bold">Belum ada bookmark</h3>
          <p class="text-xs text-neutral-400 max-w-[240px] mx-auto">Simpan komik favoritmu agar mudah dibaca kapan saja.</p>
          <button onclick="switchTab('komik')" class="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold">Jelajah Komik</button>
        </div>
      `
          : `
        <div class="grid grid-cols-2 gap-3">
          ${state.bookmarks
            .map(
              (c) => `
            <div onclick="openSeries('${c.id}')" class="bg-[#14141c] rounded-2xl overflow-hidden border border-white/10 cursor-pointer">
              <img src="${c.cover}" class="w-full aspect-[3/4] object-cover" />
              <div class="p-2.5">
                <h4 class="text-xs font-bold truncate">${c.title}</h4>
                <p class="text-[11px] text-rose-400 mt-0.5">${c.type || 'Komik'}</p>
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      `
      }
    </div>
  `;
}

// 5. KOMUNITAS HUB (CHAT & FORUM)
function renderKomunitasHub() {
  return `
    <div class="p-4 space-y-4">
      <div class="flex items-center justify-between">
        <h1 class="text-xl font-extrabold">Komunitas</h1>
        <button onclick="openStickerModal('chat')" class="px-3 py-1.5 rounded-xl bg-[#191923] border border-white/10 text-xs font-bold text-rose-400">
          🎭 Stiker & Buat
        </button>
      </div>

      <div class="grid grid-cols-2 gap-1.5 bg-[#14141c] p-1 rounded-2xl border border-white/[0.07]">
        <button onclick="state.komunitasSubTab='chat'; render()" class="py-2 rounded-xl text-xs font-bold transition ${
          state.komunitasSubTab === 'chat' ? 'bg-[#252532] text-white shadow' : 'text-neutral-400'
        }">
          Chat
        </button>
        <button onclick="state.komunitasSubTab='forum'; render()" class="py-2 rounded-xl text-xs font-bold transition ${
          state.komunitasSubTab === 'forum' ? 'bg-rose-600 text-white shadow' : 'text-neutral-400'
        }">
          Forum
        </button>
      </div>

      ${state.komunitasSubTab === 'chat' ? renderChatDirectory() : renderForumFeed()}
    </div>
  `;
}

function renderChatDirectory() {
  return `
    <div class="space-y-4">
      <div>
        <p class="text-[11px] font-bold text-neutral-500 uppercase tracking-wider mb-2">INFO & PERINGKAT</p>
        <div class="bg-[#14141c] border border-white/[0.07] rounded-2xl divide-y divide-white/[0.06]">
          <button onclick="openChannel('pengumuman')" class="w-full flex items-center justify-between p-3.5 hover:bg-white/[0.03] text-left">
            <div class="flex items-center gap-3">
              <span>📢</span>
              <span class="text-sm font-bold text-white">pengumuman</span>
            </div>
            <span class="w-6 h-6 rounded-full bg-rose-600 text-white text-xs font-extrabold flex items-center justify-center">@</span>
          </button>
          <button onclick="switchTab('leaderboard')" class="w-full flex items-center justify-between p-3.5 hover:bg-white/[0.03] text-left">
            <div class="flex items-center gap-3">
              <span>⚡</span>
              <span class="text-sm font-bold text-white">Top EXP Leaderboard</span>
            </div>
            <span class="text-xs text-neutral-500">→</span>
          </button>
        </div>
      </div>

      <div>
        <p class="text-[11px] font-bold text-neutral-500 uppercase tracking-wider mb-2">CHANNEL DISKUSI</p>
        <div class="bg-[#14141c] border border-white/[0.07] rounded-2xl divide-y divide-white/[0.06]">
          <button onclick="openChannel('umum')" class="w-full flex items-center justify-between p-3.5 hover:bg-white/[0.03] text-left">
            <div class="flex items-center gap-3">
              <span class="text-neutral-500 font-bold">#</span>
              <span class="text-sm font-bold text-white">💬 • obrolan-umum</span>
            </div>
            <span class="w-2 h-2 rounded-full bg-rose-500"></span>
          </button>
          <button onclick="openChannel('umum')" class="w-full flex items-center justify-between p-3.5 hover:bg-white/[0.03] text-left">
            <div class="flex items-center gap-3">
              <span class="text-neutral-500 font-bold">#</span>
              <span class="text-sm font-bold text-white">🔮 • teori-spoiler</span>
            </div>
            <span class="w-2 h-2 rounded-full bg-rose-500"></span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderForumFeed() {
  return `
    <div class="space-y-3.5">
      <div class="flex items-center justify-between bg-[#14141c] border border-white/10 p-3 rounded-2xl">
        <div>
          <p class="text-xs font-bold text-white">Forum Diskusi Pembaca</p>
          <p class="text-[11px] text-neutral-400">Buat thread baru untuk dapat +25 EXP</p>
        </div>
        <button onclick="openForumModal()" class="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold">
          + Buat Post
        </button>
      </div>

      ${forumPosts
        .map(
          (post) => `
        <article class="bg-[#14141c] border border-white/[0.08] rounded-2xl p-3.5 space-y-2.5">
          <div class="flex items-center gap-2.5">
            <img src="${post.avatar}" class="w-8 h-8 rounded-full object-cover" />
            <div>
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-bold text-white">${post.author}</span>
                <span class="bg-rose-500/20 text-rose-400 text-[9px] font-extrabold px-1.5 py-0.5 rounded">${post.badge}</span>
              </div>
              <p class="text-[10px] text-neutral-500">${post.category} • ${post.time}</p>
            </div>
          </div>

          <div class="space-y-1.5">
            <h3 class="text-sm font-extrabold text-white leading-snug">${post.title}</h3>
            <p class="text-xs text-neutral-300 leading-relaxed">${post.body}</p>
            ${post.sticker ? `<img src="${post.sticker}" class="sticker-msg mt-2" alt="Stiker Forum" />` : ''}
          </div>

          <div class="flex flex-wrap items-center gap-1.5 pt-1">
            ${post.reactions
              .map(
                (r) => `
              <button onclick="toggleForumReaction('${post.id}', '${r.id}')" class="react-pill ${r.active ? 'active' : ''}">
                <img src="${r.img}" class="react-avatar" />
                <span>${r.count}</span>
              </button>
            `
              )
              .join('')}
            <button onclick="openReactionPickerForPost('${post.id}')" class="react-pill text-neutral-400 hover:text-rose-400">
              <span>+ 😊</span>
            </button>
          </div>
        </article>
      `
        )
        .join('')}
    </div>
  `;
}

function openChannel(ch) {
  state.activeTab = 'komunitas';
  state.activeChannel = ch;
  render();
}

function renderPengumumanChannel() {
  return `
    <div class="flex flex-col min-h-[calc(100vh-140px)]">
      <div class="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] bg-[#101017]">
        <div class="flex items-center gap-3">
          <button onclick="state.activeChannel=null; render()" class="text-neutral-300 text-lg">‹</button>
          <span class="text-neutral-400 font-bold">#</span>
          <span class="text-sm font-extrabold text-white">pengumuman</span>
        </div>
        <span class="text-xs text-rose-400 font-bold">Official</span>
      </div>

      <div class="p-4 flex-1 space-y-3">
        <div class="bg-[#1e1218] border-l-2 border-rose-500 rounded-r-2xl p-3.5 space-y-2">
          <p class="text-xs font-extrabold text-rose-400">Selamat datang di DevilComic!</p>
          <p class="text-xs text-neutral-200 leading-relaxed">
            Kumpulkan EXP dengan membaca chapter (+10 EXP), berdiskusi di forum (+25 EXP), dan aktif di ruang obrolan (+5 EXP).
          </p>
        </div>

        <div class="flex flex-wrap gap-1.5 pt-1">
          ${pengumumanReactions
            .map(
              (r) => `
            <button onclick="togglePengumumanReaction('${r.id}')" class="react-pill ${r.active ? 'active' : ''}">
              <img src="${r.img}" class="react-avatar" />
              <span>${r.count}</span>
            </button>
          `
            )
            .join('')}
          <button onclick="openStickerModal('reactPengumuman')" class="react-pill text-rose-400 border-rose-500/40">
            <span>+ 🎭</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderUmumChatChannel() {
  return `
    <div class="flex flex-col min-h-[calc(100vh-140px)]">
      <div class="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] bg-[#101017]">
        <div class="flex items-center gap-2.5">
          <button onclick="state.activeChannel=null; render()" class="text-neutral-300 text-lg">‹</button>
          <span class="text-neutral-400 font-bold">#</span>
          <span class="text-sm font-extrabold text-white">💬 • obrolan-umum</span>
        </div>
        <button onclick="openStickerModal('chat')" class="text-xs font-bold text-rose-400 bg-rose-500/10 px-2.5 py-1 rounded-lg">
          + Stiker
        </button>
      </div>

      <div id="chatMessagesBox" class="flex-1 p-4 space-y-4 overflow-y-auto">
        ${umumMessages
          .map(
            (m) => `
          <div class="flex items-start gap-2.5">
            <img src="${m.avatar}" class="w-9 h-9 rounded-full object-cover flex-shrink-0" />
            <div class="space-y-1 max-w-[80%]">
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-bold text-white">${m.user}</span>
                <span class="bg-violet-600 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded">${m.badge}</span>
                <span class="text-[10px] text-neutral-500">${m.time}</span>
              </div>
              ${m.text ? `<p class="text-xs text-neutral-200">${m.text}</p>` : ''}
              ${m.sticker ? `<img src="${m.sticker}" class="sticker-msg" alt="Sticker" />` : ''}
            </div>
          </div>
        `
          )
          .join('')}
      </div>

      <div class="px-4 py-2.5 border-t border-white/[0.08] bg-[#101017]">
        <form onsubmit="sendChatMessage(event)" class="flex items-center gap-2 bg-[#1a1a24] border border-white/10 rounded-xl px-3 py-1.5">
          <input id="chatTextInput" type="text" placeholder="Kirim pesan (+5 EXP)..." class="flex-1 bg-transparent text-xs text-white focus:outline-none py-1.5" />
          <button type="button" onclick="openStickerModal('chat')" class="p-1.5 text-rose-400 hover:bg-white/5 rounded-lg" title="Kirim Stiker">
            🎭
          </button>
          <button type="submit" class="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-extrabold">
            Kirim
          </button>
        </form>
      </div>
    </div>
  `;
}

function sendChatMessage(e) {
  e.preventDefault();
  const input = document.getElementById('chatTextInput');
  const val = input.value.trim();
  if (!val) return;
  const info = getExpLevelInfo(state.user.exp);
  umumMessages.push({
    id: 'm' + Date.now(),
    user: state.user.name,
    badge: `LV.${info.level}`,
    avatar: state.user.avatar,
    time: 'Baru saja',
    text: val,
    sticker: null
  });
  input.value = '';
  addUserExp(5, 'Chat');
  render();
}

// 6. PROFIL & EXP CARD
function renderProfil() {
  const expInfo = getExpLevelInfo(state.user.exp);
  return `
    <div class="space-y-4">
      <div class="relative h-32" style="background: ${state.user.banner}">
        <button onclick="switchTab('home')" class="absolute top-3 left-3 w-8 h-8 rounded-xl bg-black/60 text-rose-400 flex items-center justify-center">‹</button>
        <button onclick="switchTab('pengaturan')" class="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/60 text-rose-400 text-xs font-bold">
          ✏️ Edit Profil
        </button>
        <div class="absolute -bottom-10 left-4">
          <div class="relative w-20 h-20 rounded-full border-4 border-[#0b0b0f] overflow-hidden bg-neutral-800">
            <img src="${state.user.avatar}" class="w-full h-full object-cover" />
          </div>
        </div>
      </div>

      <div class="pt-9 px-4 space-y-4">
        <div class="flex items-start justify-between">
          <div>
            <h2 class="text-lg font-extrabold text-white">${state.user.name}</h2>
            <p class="text-xs text-neutral-400">${state.user.username}</p>
          </div>
          <span class="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs font-extrabold">
            Lv. ${expInfo.level} • ${expInfo.title}
          </span>
        </div>

        <!-- EXP Progress Bar -->
        <div class="bg-[#14141c] border border-white/[0.08] rounded-2xl p-3.5 space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-white">⚡ Total EXP</span>
            <span class="font-extrabold text-rose-400">${state.user.exp.toLocaleString('id-ID')} EXP</span>
          </div>
          <div class="w-full h-2.5 bg-[#0b0b0f] rounded-full overflow-hidden">
            <div class="h-full bg-gradient-to-r from-rose-600 to-violet-500 rounded-full transition-all" style="width: ${expInfo.percent}%"></div>
          </div>
          <p class="text-[11px] text-neutral-400">${expInfo.currentLevelExp} / ${expInfo.nextLevelExp} EXP menuju Level ${expInfo.level + 1}</p>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <div class="bg-[#14141c] rounded-xl py-2.5 text-center border border-white/[0.06]">
            <div class="text-sm font-extrabold text-rose-400">${state.history.length}</div>
            <div class="text-[10px] text-neutral-400">Riwayat</div>
          </div>
          <div class="bg-[#14141c] rounded-xl py-2.5 text-center border border-white/[0.06]">
            <div class="text-sm font-extrabold text-rose-400">${state.bookmarks.length}</div>
            <div class="text-[10px] text-neutral-400">Bookmark</div>
          </div>
          <div class="bg-[#14141c] rounded-xl py-2.5 text-center border border-white/[0.06]">
            <div class="text-sm font-extrabold text-rose-400">Lv.${expInfo.level}</div>
            <div class="text-[10px] text-neutral-400">Rank EXP</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderPengaturan() {
  return `
    <div class="p-4 space-y-4">
      <div class="flex items-center gap-3">
        <button onclick="switchTab('profil')" class="w-8 h-8 rounded-xl bg-[#16161f] text-rose-400 flex items-center justify-center">‹</button>
        <h1 class="text-lg font-extrabold">Pengaturan Akun</h1>
      </div>

      <div class="bg-[#14141c] border border-white/[0.08] rounded-2xl p-3.5 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <div class="relative w-12 h-12 rounded-full overflow-hidden bg-neutral-800">
            <img src="${state.user.avatar}" class="w-full h-full object-cover" />
            <div id="avatarUploadLoader" class="hidden absolute inset-0 bg-black/75 flex items-center justify-center">
              <div class="spinner w-5 h-5"></div>
            </div>
          </div>
          <div>
            <p class="text-xs font-bold text-white">Foto profil</p>
            <p id="avatarStatusText" class="text-[11px] text-neutral-400">JPG, PNG atau WebP, maks 5 MB</p>
          </div>
        </div>
        <label class="cursor-pointer px-3 py-1.5 rounded-xl border border-dashed border-rose-500/60 text-xs font-bold text-rose-400">
          Ganti
          <input type="file" accept="image/*" onchange="handleUploadWithLoading(event, 'avatar')" class="hidden" />
        </label>
      </div>

      <div class="bg-[#14141c] border border-white/[0.08] rounded-2xl p-3.5 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <div class="relative w-16 h-10 rounded-lg overflow-hidden border border-white/10" style="background: ${state.user.banner}">
            <div id="bannerUploadLoader" class="hidden absolute inset-0 bg-black/75 flex items-center justify-center">
              <div class="spinner w-5 h-5"></div>
            </div>
          </div>
          <div>
            <p class="text-xs font-bold text-white">Banner profil</p>
            <p id="bannerStatusText" class="text-[11px] text-neutral-400">Rasio 3:1, maksimal 4 MB</p>
          </div>
        </div>
        <label class="cursor-pointer px-3 py-1.5 rounded-xl border border-dashed border-rose-500/60 text-xs font-bold text-rose-400">
          Ganti
          <input type="file" accept="image/*" onchange="handleUploadWithLoading(event, 'banner')" class="hidden" />
        </label>
      </div>
    </div>
  `;
}

function handleUploadWithLoading(event, type) {
  const file = event.target.files[0];
  if (!file) return;
  const loader = document.getElementById(type === 'avatar' ? 'avatarUploadLoader' : 'bannerUploadLoader');
  const statusTxt = document.getElementById(type === 'avatar' ? 'avatarStatusText' : 'bannerStatusText');

  if (loader) loader.classList.remove('hidden');
  if (statusTxt) statusTxt.textContent = 'Mengunggah...';

  const reader = new FileReader();
  reader.onload = function (e) {
    setTimeout(() => {
      if (type === 'avatar') {
        state.user.avatar = e.target.result;
        document.getElementById('headerAvatarImg').src = e.target.result;
        showToast('✓ Foto profil diperbarui');
      } else {
        state.user.banner = `url('${e.target.result}') center/cover no-repeat`;
        showToast('✓ Banner profil diperbarui');
      }
      render();
    }, 800);
  };
  reader.readAsDataURL(file);
}

// 7. LEADERBOARD EXP
function renderLeaderboard() {
  const top3 = leaderboardUsers.slice(0, 3);
  const rest = leaderboardUsers.slice(3);
  return `
    <div class="p-4 space-y-4">
      <div class="flex items-center gap-3">
        <button onclick="switchTab('komunitas')" class="w-8 h-8 rounded-xl bg-[#16161f] text-rose-400 flex items-center justify-center">‹</button>
        <h1 class="text-xl font-extrabold">🏆 Top EXP Leaderboard</h1>
      </div>

      <div class="grid grid-cols-3 gap-2 items-end pt-2">
        <div class="bg-[#14141c] border border-white/10 rounded-2xl p-3 text-center">
          <div class="text-base font-extrabold text-neutral-300">#2</div>
          <img src="${top3[1].avatar}" class="w-12 h-12 rounded-full mx-auto my-1.5" />
          <p class="text-xs font-bold truncate">${top3[1].name}</p>
          <p class="text-[11px] font-extrabold text-rose-400 mt-1">⚡ ${top3[1].exp.toLocaleString('id-ID')} EXP</p>
        </div>
        <div class="bg-[#21121a] border border-rose-500/60 rounded-2xl p-3 text-center">
          <div class="text-xl font-extrabold text-rose-400">#1</div>
          <img src="${top3[0].avatar}" class="w-14 h-14 rounded-full mx-auto my-1.5 ring-2 ring-rose-500" />
          <p class="text-xs font-bold truncate">${top3[0].name}</p>
          <p class="text-xs font-extrabold text-rose-400 mt-1">⚡ ${top3[0].exp.toLocaleString('id-ID')} EXP</p>
        </div>
        <div class="bg-[#14141c] border border-white/10 rounded-2xl p-3 text-center">
          <div class="text-base font-extrabold text-violet-400">#3</div>
          <img src="${top3[2].avatar}" class="w-12 h-12 rounded-full mx-auto my-1.5" />
          <p class="text-xs font-bold truncate">${top3[2].name}</p>
          <p class="text-[11px] font-extrabold text-rose-400 mt-1">⚡ ${top3[2].exp.toLocaleString('id-ID')} EXP</p>
        </div>
      </div>

      <div class="space-y-2">
        ${rest
          .map(
            (u, i) => `
          <div class="flex items-center justify-between bg-[#14141c] border border-white/[0.07] p-3 rounded-2xl">
            <div class="flex items-center gap-3">
              <span class="text-xs font-extrabold text-neutral-500 w-5">#${i + 4}</span>
              <img src="${u.avatar}" class="w-9 h-9 rounded-full" />
              <div>
                <p class="text-xs font-bold text-white">${u.name}</p>
                <p class="text-[10px] text-neutral-500">Level ${u.level}</p>
              </div>
            </div>
            <span class="text-xs font-extrabold text-rose-400">⚡ ${u.exp.toLocaleString('id-ID')} EXP</span>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

// --- STICKER MODAL & REACTIONS ---
let customStickerDataUrl = 'https://api.dicebear.com/9.x/fun-emoji/svg?seed=DevilChibi&backgroundColor=262626';

function openStickerModal(target) {
  state.stickerTarget = target;
  document.getElementById('stickerModal').classList.remove('hidden');
  switchStickerTab('list');
  renderStickerGrid();
  renderPresetChars();
}

function closeStickerModal() {
  document.getElementById('stickerModal').classList.add('hidden');
}

function switchStickerTab(mode) {
  const isList = mode === 'list';
  document.getElementById('stickerListPanel').classList.toggle('hidden', !isList);
  document.getElementById('stickerCreatePanel').classList.toggle('hidden', isList);
  document.getElementById('tabStickerList').className = isList
    ? 'py-2 rounded-lg text-xs font-bold bg-rose-600 text-white'
    : 'py-2 rounded-lg text-xs font-bold text-neutral-400';
  document.getElementById('tabStickerCreate').className = !isList
    ? 'py-2 rounded-lg text-xs font-bold bg-rose-600 text-white'
    : 'py-2 rounded-lg text-xs font-bold text-neutral-400';
}

function renderStickerGrid() {
  const grid = document.getElementById('stickerListPanel');
  grid.innerHTML = stickerLibrary
    .map(
      (s) => `
    <button onclick="selectSticker('${s.img}', '${s.label}')" class="bg-[#1c1c26] hover:bg-[#252532] border border-white/[0.07] rounded-2xl p-2 flex flex-col items-center gap-1.5 transition">
      <img src="${s.img}" class="w-16 h-16 rounded-xl object-cover" />
      <span class="text-[10px] font-semibold text-neutral-300 truncate w-full text-center">${s.label}</span>
    </button>
  `
    )
    .join('');
}

function renderPresetChars() {
  const row = document.getElementById('presetCharRow');
  row.innerHTML = stickerLibrary
    .slice(0, 6)
    .map(
      (s) => `
    <button type="button" onclick="setPresetStickerImg('${s.img}')" class="w-12 h-12 rounded-xl overflow-hidden border border-white/15 flex-shrink-0">
      <img src="${s.img}" class="w-full h-full object-cover" />
    </button>
  `
    )
    .join('');
}

function setPresetStickerImg(url) {
  customStickerDataUrl = url;
  document.getElementById('customStickerPreview').src = url;
}

function handleCustomStickerFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    customStickerDataUrl = ev.target.result;
    document.getElementById('customStickerPreview').src = customStickerDataUrl;
  };
  reader.readAsDataURL(file);
}

function updateStickerCaption(val) {
  const el = document.getElementById('customStickerCaptionOverlay');
  el.textContent = val;
  el.style.display = val.trim() ? 'block' : 'none';
}

function saveAndUseCustomSticker() {
  const caption = document.getElementById('customStickerText').value.trim() || 'Custom Stiker';
  const newStk = {
    id: 'stk_' + Date.now(),
    label: caption,
    img: customStickerDataUrl
  };
  stickerLibrary.unshift(newStk);
  showToast('✓ Stiker custom ditambahkan!');
  selectSticker(newStk.img, newStk.label);
}

function selectSticker(imgUrl) {
  closeStickerModal();
  if (state.stickerTarget === 'forumPost') {
    state.pendingForumSticker = imgUrl;
    const box = document.getElementById('forumAttachedStickerBox');
    document.getElementById('forumAttachedStickerImg').src = imgUrl;
    box.classList.remove('hidden');
    box.classList.add('flex');
  } else if (state.stickerTarget === 'reactForum' && state.reactTargetPostId) {
    const post = forumPosts.find((p) => p.id === state.reactTargetPostId);
    if (post) {
      post.reactions.push({ id: 'fr_' + Date.now(), img: imgUrl, count: 1, active: true });
      render();
    }
  } else if (state.stickerTarget === 'reactPengumuman') {
    pengumumanReactions.push({ id: 'pr_' + Date.now(), img: imgUrl, count: 1, active: true });
    render();
  } else {
    state.activeTab = 'komunitas';
    state.activeChannel = 'umum';
    const info = getExpLevelInfo(state.user.exp);
    umumMessages.push({
      id: 'm_' + Date.now(),
      user: state.user.name,
      badge: `LV.${info.level}`,
      avatar: state.user.avatar,
      time: 'Baru saja',
      text: '',
      sticker: imgUrl
    });
    addUserExp(5, 'Stiker Chat');
    render();
  }
}

function openReactionPickerForPost(postId) {
  state.reactTargetPostId = postId;
  openStickerModal('reactForum');
}

function toggleForumReaction(postId, reactId) {
  const post = forumPosts.find((p) => p.id === postId);
  if (!post) return;
  const r = post.reactions.find((x) => x.id === reactId);
  if (!r) return;
  r.active = !r.active;
  r.count += r.active ? 1 : -1;
  render();
}

function togglePengumumanReaction(reactId) {
  const r = pengumumanReactions.find((x) => x.id === reactId);
  if (!r) return;
  r.active = !r.active;
  r.count += r.active ? 1 : -1;
  render();
}

// --- FORUM CREATE POST ---
function openForumModal() {
  document.getElementById('createForumModal').classList.remove('hidden');
}
function closeForumModal() {
  document.getElementById('createForumModal').classList.add('hidden');
}
function clearForumSticker() {
  state.pendingForumSticker = null;
  const box = document.getElementById('forumAttachedStickerBox');
  box.classList.add('hidden');
  box.classList.remove('flex');
}
function submitForumPost() {
  const title = document.getElementById('forumTitleInput').value.trim();
  const body = document.getElementById('forumBodyInput').value.trim();
  const category = document.getElementById('forumCategoryInput').value;
  if (!title) {
    showToast('Isi judul diskusi dulu!');
    return;
  }
  const info = getExpLevelInfo(state.user.exp);
  forumPosts.unshift({
    id: 'fp_' + Date.now(),
    author: state.user.name,
    badge: `LV.${info.level}`,
    avatar: state.user.avatar,
    category,
    time: 'Baru saja',
    title,
    body: body || 'Diskusi baru di forum DevilComic.',
    sticker: state.pendingForumSticker,
    commentsCount: 0,
    reactions: [
      { id: 'fr_' + Date.now(), img: 'https://api.dicebear.com/9.x/adventurer/svg?seed=BlueGirl&backgroundColor=1e3a8a', count: 1, active: true }
    ]
  });
  document.getElementById('forumTitleInput').value = '';
  document.getElementById('forumBodyInput').value = '';
  clearForumSticker();
  closeForumModal();
  state.komunitasSubTab = 'forum';
  addUserExp(25, 'Posting Forum');
  render();
}

// --- UTILITIES ---
function toggleProfileDropdown() {
  updateHeaderExpBadge();
  document.getElementById('profileDropdown').classList.toggle('hidden');
}
function closeDropdown() {
  document.getElementById('profileDropdown').classList.add('hidden');
}
function openNotifSheet() {
  document.getElementById('notifModal').classList.remove('hidden');
}
function closeNotifSheet() {
  document.getElementById('notifModal').classList.add('hidden');
}
function openSearchModal() {
  switchTab('komik');
  setTimeout(() => {
    const inp = document.getElementById('searchComicInput');
    if (inp) inp.focus();
  }, 100);
}
function showToast(msg) {
  const t = document.getElementById('toastBox');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.add('hidden'), 2400);
}

// INIT
updateHeaderExpBadge();
updateBottomNav();
loadComicsFromApi({ type: 'ALL', page: 1 });
