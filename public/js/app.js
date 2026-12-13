// Taruh/ganti fungsi-fungsi komunitas, chat, forum, leaderboard, dan inisialisasi di public/js/app.js dengan versi realtime ini:

function renderSyncBadge() {
  if (state.syncStatus === 'online') {
    return '<span class="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-400">● LIVE (' + (state.syncSource || 'sync') + ')</span>';
  }
  if (state.syncStatus === 'connecting') {
    return '<span class="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-300">◌ Menghubungkan...</span>';
  }
  return '<span class="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-neutral-400">○ Lokal</span>';
}

function renderKomunitasHub() {
  return (
    '<div class="p-4 space-y-4">' +
    '<div class="flex items-center justify-between"><div class="flex items-center gap-2"><h1 class="text-xl font-extrabold">Komunitas</h1>' + renderSyncBadge() + '</div><button onclick="openStickerModal(\'chat\')" class="px-3 py-1.5 rounded-xl bg-[#191923] border border-white/10 text-xs font-bold text-rose-400">🎭 Stiker</button></div>' +
    '<div class="grid grid-cols-2 gap-1.5 bg-[#14141c] p-1 rounded-2xl border border-white/[0.07]">' +
    '<button onclick="state.komunitasSubTab=\'chat\'; render()" class="py-2 rounded-xl text-xs font-bold ' + (state.komunitasSubTab === 'chat' ? 'bg-[#252532] text-white' : 'text-neutral-400') + '">Chat (' + umumMessages.length + ')</button>' +
    '<button onclick="state.komunitasSubTab=\'forum\'; render()" class="py-2 rounded-xl text-xs font-bold ' + (state.komunitasSubTab === 'forum' ? 'bg-rose-600 text-white' : 'text-neutral-400') + '">Forum (' + forumPosts.length + ')</button>' +
    '</div>' +
    (state.komunitasSubTab === 'chat' ? renderChatDirectory() : renderForumFeed()) +
    '</div>'
  );
}

function renderForumFeed() {
  return (
    '<div class="space-y-3">' +
    '<div class="flex items-center justify-between bg-[#14141c] border border-white/10 p-3 rounded-2xl"><div><p class="text-xs font-bold text-white">Forum Diskusi</p><p class="text-[11px] text-neutral-400">+25 EXP per posting • Sinkron Real-Time</p></div><button onclick="openForumModal()" class="px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold">+ Buat Post</button></div>' +
    (forumPosts.length === 0
      ? '<div class="py-12 text-center text-xs text-neutral-500 bg-[#14141c] rounded-2xl border border-white/[0.07]">Belum ada postingan forum (0). Jadilah yang pertama!</div>'
      : forumPosts
          .map(function (post) {
            return (
              '<article class="bg-[#14141c] border border-white/[0.08] rounded-2xl p-3.5 space-y-2">' +
              '<div class="flex items-center justify-between"><div class="flex items-center gap-2"><img src="' + post.avatar + '" class="w-7 h-7 rounded-full" /><span class="text-xs font-bold text-white">' + post.author + '</span><span class="text-[10px] text-neutral-500">' + post.time + '</span></div>' +
              (isAdmin() ? '<button onclick="deleteForumPost(\'' + post.id + '\')" class="text-[10px] text-rose-400 font-bold">Hapus</button>' : '') +
              '</div>' +
              '<h3 class="text-sm font-extrabold text-white">' + post.title + '</h3>' +
              '<p class="text-xs text-neutral-300">' + post.body + '</p>' +
              (post.sticker ? '<img src="' + post.sticker + '" class="sticker-msg" />' : '') +
              '<div class="flex flex-wrap gap-1.5 pt-1">' +
              post.reactions.map(function (r) { return '<button onclick="toggleForumReaction(\'' + post.id + '\', \'' + r.id + '\')" class="react-pill ' + (r.active ? 'active' : '') + '"><img src="' + r.img + '" class="react-avatar" /><span>' + r.count + '</span></button>'; }).join('') +
              '</div>' +
              '</article>'
            );
          })
          .join('')) +
    '</div>'
  );
}

function deleteForumPost(postId) {
  if (!isAdmin()) return;
  const idx = forumPosts.findIndex(function (p) { return p.id === postId; });
  if (idx !== -1) {
    forumPosts.splice(idx, 1);
    saveForumPosts();
    pushRealtimeSync('forum_delete', { id: postId });
    render();
    showToast('Postingan dihapus');
  }
}

function openChannel(ch) {
  state.activeTab = 'komunitas';
  state.activeChannel = ch;
  pullRealtimeSync(true);
  render();
}

function renderUmumChatChannel() {
  return (
    '<div class="p-4 space-y-3">' +
    '<div class="flex items-center justify-between"><div class="flex items-center gap-2"><button onclick="state.activeChannel=null; render()" class="text-xs font-bold text-rose-400">← Kembali</button>' + renderSyncBadge() + '</div><div class="flex items-center gap-3"><button onclick="openStickerModal(\'chat\')" class="text-xs font-bold text-rose-400">+ Stiker</button>' + (isAdmin() && umumMessages.length ? '<button onclick="clearChatHistory()" class="text-xs font-bold text-neutral-400">Bersihkan</button>' : '') + '</div></div>' +
    '<div class="space-y-3">' +
    (umumMessages.length === 0
      ? '<div class="py-12 text-center text-xs text-neutral-500 bg-[#14141c] rounded-2xl border border-white/[0.07]">Belum ada pesan di chat (0). Kirim pesan pertama kamu!</div>'
      : umumMessages
          .map(function (m) {
            return (
              '<div class="flex items-start gap-2.5 bg-[#14141c] p-3 rounded-2xl"><img src="' + m.avatar + '" class="w-8 h-8 rounded-full" /><div class="space-y-1"><div class="flex items-center gap-1.5"><span class="text-xs font-bold text-white">' + m.user + '</span><span class="text-[10px] text-rose-400">' + m.badge + '</span><span class="text-[10px] text-neutral-500">' + m.time + '</span></div>' +
              (m.text ? '<p class="text-xs text-neutral-200">' + m.text + '</p>' : '') +
              (m.sticker ? '<img src="' + m.sticker + '" class="sticker-msg" />' : '') +
              '</div></div>'
            );
          })
          .join('')) +
    '</div>' +
    '<form onsubmit="sendChatMessage(event)" class="flex gap-2"><input id="chatTextInput" type="text" placeholder="Kirim pesan (+5 EXP)..." class="flex-1 bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white" /><button type="submit" class="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">Kirim</button></form>' +
    '</div>'
  );
}

function clearChatHistory() {
  if (!isAdmin()) return;
  umumMessages.length = 0;
  saveChatMessages();
  pushRealtimeSync('chat_clear', {});
  render();
  showToast('Riwayat chat dibersihkan');
}

function sendChatMessage(e) {
  e.preventDefault();
  const input = document.getElementById('chatTextInput');
  const val = input.value.trim();
  if (!val) return;
  const info = getExpLevelInfo(state.user.exp);
  const msgObj = {
    id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    user: state.user.name,
    badge: isAdmin() ? 'ADMIN • LV.' + info.level : 'LV.' + info.level,
    avatar: state.user.avatar,
    time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    text: val,
    sticker: null
  };
  umumMessages.push(msgObj);
  saveChatMessages();
  pushRealtimeSync('chat_send', msgObj);
  input.value = '';
  addUserExp(5, 'Chat');
  render();
}

function selectSticker(imgUrl) {
  closeStickerModal();
  if (state.stickerTarget === 'forumPost') {
    state.pendingForumSticker = imgUrl;
    const box = document.getElementById('forumAttachedStickerBox');
    document.getElementById('forumAttachedStickerImg').src = imgUrl;
    box.classList.remove('hidden');
    box.classList.add('flex');
  } else {
    state.activeTab = 'komunitas';
    state.activeChannel = 'umum';
    const info = getExpLevelInfo(state.user.exp);
    const msgObj = {
      id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      user: state.user.name,
      badge: isAdmin() ? 'ADMIN • LV.' + info.level : 'LV.' + info.level,
      avatar: state.user.avatar,
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      text: '',
      sticker: imgUrl
    };
    umumMessages.push(msgObj);
    saveChatMessages();
    pushRealtimeSync('chat_send', msgObj);
    addUserExp(5, 'Stiker Chat');
    render();
  }
}

function toggleForumReaction(postId, reactId) {
  const post = forumPosts.find(function (p) { return p.id === postId; });
  if (!post) return;
  const r = post.reactions.find(function (x) { return x.id === reactId; });
  if (!r) return;
  r.active = !r.active;
  r.count += r.active ? 1 : -1;
  saveForumPosts();
  pushRealtimeSync('forum_update', post);
  render();
}

function togglePengumumanReaction(reactId) {
  const r = pengumumanReactions.find(function (x) { return x.id === reactId; });
  if (!r) return;
  r.active = !r.active;
  r.count += r.active ? 1 : -1;
  savePengumumanReactions();
  pushRealtimeSync('pengumuman_reactions', pengumumanReactions);
  render();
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
  const newPost = {
    id: 'fp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    author: state.user.name,
    badge: isAdmin() ? 'ADMIN • LV.' + info.level : 'LV.' + info.level,
    avatar: state.user.avatar,
    category: category,
    time: 'Baru saja',
    title: title,
    body: body || 'Diskusi baru di forum DevilComic.',
    sticker: state.pendingForumSticker,
    commentsCount: 0,
    reactions: [
      { id: 'fr_' + Date.now(), img: 'https://api.dicebear.com/9.x/adventurer/svg?seed=BlueGirl&backgroundColor=1e3a8a', count: 1, active: true }
    ]
  };
  forumPosts.unshift(newPost);
  saveForumPosts();
  pushRealtimeSync('forum_create', newPost);
  document.getElementById('forumTitleInput').value = '';
  document.getElementById('forumBodyInput').value = '';
  clearForumSticker();
  closeForumModal();
  state.komunitasSubTab = 'forum';
  addUserExp(25, 'Posting Forum');
  render();
}

function renderLeaderboard() {
  return (
    '<div class="p-4 space-y-3">' +
    '<div class="flex items-center justify-between"><div class="flex items-center gap-2"><button onclick="switchTab(\'komunitas\')" class="text-xs font-bold text-rose-400">← Kembali</button>' + renderSyncBadge() + '</div>' + (isAdmin() && leaderboardUsers.length ? '<button onclick="resetLeaderboard()" class="text-xs font-bold text-neutral-400">Reset 0</button>' : '') + '</div>' +
    '<h1 class="text-lg font-extrabold">🏆 Top EXP Leaderboard</h1>' +
    (leaderboardUsers.length === 0
      ? '<div class="py-12 text-center text-xs text-neutral-500 bg-[#14141c] rounded-2xl border border-white/[0.07]">Leaderboard masih 0. Dapatkan EXP untuk masuk peringkat!</div>'
      : leaderboardUsers
          .map(function (u, i) {
            return '<div class="flex items-center justify-between bg-[#14141c] border border-white/10 p-3 rounded-2xl"><div class="flex items-center gap-3"><span class="text-xs font-extrabold text-rose-400">#' + (i + 1) + '</span><img src="' + u.avatar + '" class="w-9 h-9 rounded-full" /><div><p class="text-xs font-bold text-white">' + u.name + (u.role === 'admin' ? ' [ADMIN]' : '') + '</p><p class="text-[10px] text-neutral-500">Lv. ' + u.level + '</p></div></div><span class="text-xs font-extrabold text-rose-400">⚡ ' + Number(u.exp || 0).toLocaleString('id-ID') + ' EXP</span></div>';
          })
          .join('')) +
    '</div>'
  );
}

function resetLeaderboard() {
  if (!isAdmin()) return;
  leaderboardUsers.length = 0;
  localStorage.setItem('dc_leaderboard', '[]');
  pushRealtimeSync('leaderboard_reset', {});
  render();
  showToast('Leaderboard direset ke 0');
}

// Jalankan polling real-time tiap 4 detik saat tab Komunitas atau Leaderboard dibuka
setInterval(function () {
  if (state.activeTab === 'komunitas' || state.activeTab === 'leaderboard') {
    pullRealtimeSync(true);
  }
}, 4000);

// Sinkron awal saat halaman dimuat
pullRealtimeSync(false).then(function () {
  syncLeaderboardWithUser(true);
});
