// ==========================================
// DEVILCOMIC — APP RENDERER & INTERACTION
// ==========================================
let _autoScrollTimer = null;

function syncHeaderAvatar() {
  const hdr = document.getElementById("headerAvatarImg");
  if (!hdr) return;
  const fallback = "https://api.dicebear.com/9.x/adventurer/svg?seed=DevilCry&backgroundColor=1e1b2e";
  hdr.onerror = function () {
    this.onerror = null;
    this.src = fallback;
  };
  hdr.src = (state.user && state.user.avatar) ? state.user.avatar : fallback;
}

function stopAutoScroll() {
  state.autoScrollSpeed = 0;
  if (_autoScrollTimer) {
    clearInterval(_autoScrollTimer);
    _autoScrollTimer = null;
  }
}

function cycleAutoScroll() {
  state.autoScrollSpeed = (state.autoScrollSpeed + 1) % 4;
  if (_autoScrollTimer) {
    clearInterval(_autoScrollTimer);
    _autoScrollTimer = null;
  }
  if (state.autoScrollSpeed > 0) {
    const stepPx = state.autoScrollSpeed === 1 ? 1 : state.autoScrollSpeed === 2 ? 2 : 4;
    _autoScrollTimer = setInterval(function () {
      if (state.activeTab !== "reader") {
        stopAutoScroll();
        return;
      }
      window.scrollBy(0, stepPx);
    }, 25);
    showToast("Auto-Scroll Lv." + state.autoScrollSpeed + " aktif");
  } else {
    showToast("Auto-Scroll dimatikan");
  }
  render();
}

function toggleDimTheme() {
  state.dimTheme = !state.dimTheme;
  localStorage.setItem("dc_dim_theme", state.dimTheme ? "1" : "0");
  if (document.body) {
    document.body.classList.toggle("theme-dim", state.dimTheme);
  }
  showToast(state.dimTheme ? "Tema Dim Malam aktif" : "Tema Hitam Pekat aktif");
  render();
}

async function loadComicsFromApi(opts) {
  const cfg = opts || {};
  state.selectedCategory = cfg.type || state.selectedCategory || "ALL";
  state.searchQuery = cfg.q !== undefined ? cfg.q : state.searchQuery;
  state.page = cfg.page || 1;
  state.loadingList = true;
  state.listError = null;
  render();

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 12000);

  try {
    const params = new URLSearchParams({
      action: "list",
      type: state.selectedCategory,
      page: String(state.page)
    });
    if (state.searchQuery && state.searchQuery.trim()) {
      params.set("q", state.searchQuery.trim());
    }

    const res = await fetch("/api/comic?" + params.toString(), { signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (_) {
      throw new Error("Respons API bukan JSON valid");
    }

    if (!res.ok || json.status !== "ok") {
      throw new Error((json && json.message) || "Gagal memuat daftar komik");
    }

    state.comicsList = Array.isArray(json.data) ? json.data : [];
    state.hasNext = Boolean(json.hasNext);
  } catch (err) {
    state.listError =
      err && err.name === "AbortError"
        ? "Koneksi lambat (Timeout 12 detik). Coba muat ulang."
        : (err && err.message) || "Terjadi kesalahan saat memuat data";
    state.comicsList = [];
  } finally {
    clearTimeout(timer);
    state.loadingList = false;
    render();
  }
}

function openRandomComic() {
  const pool = Array.isArray(state.comicsList) ? state.comicsList : [];
  if (!pool.length) {
    showToast("Daftar komik belum tersedia");
    return;
  }
  const picked = pool[Math.floor(Math.random() * pool.length)];
  if (picked && picked.id) {
    showToast("🎲 Acak: " + (picked.title || "Komik"));
    openSeries(picked.id);
  }
}

function getFilteredComics() {
  let list = Array.isArray(state.comicsList) ? state.comicsList.slice() : [];

  if (state.selectedGenre && state.selectedGenre !== "ALL") {
    const gLower = state.selectedGenre.toLowerCase();
    list = list.filter(function (c) {
      const genres = Array.isArray(c.genres) ? c.genres.join(" ").toLowerCase() : String(c.genre || c.title || "").toLowerCase();
      return genres.includes(gLower);
    });
  }

  if (state.selectedLetter && state.selectedLetter !== "ALL") {
    list = list.filter(function (c) {
      const t = String(c.title || "").trim();
      if (state.selectedLetter === "#") return /^[^A-Za-z]/.test(t);
      return t.toUpperCase().startsWith(state.selectedLetter);
    });
  }

  if (state.selectedStatus && state.selectedStatus !== "ALL") {
    list = list.filter(function (c) {
      return String(c.status || "").toLowerCase().includes(state.selectedStatus.toLowerCase());
    });
  }

  if (state.sortBy === "az") {
    list.sort(function (a, b) {
      return String(a.title || "").localeCompare(String(b.title || ""));
    });
  } else if (state.sortBy === "rank") {
    list.sort(function (a, b) {
      return (Number(a.rank) || 9999) - (Number(b.rank) || 9999);
    });
  }

  return list;
}

async function openSeries(id) {
  if (!id) {
    showToast("ID komik tidak valid");
    return;
  }
  stopAutoScroll();
  state.activeTab = "series";
  state.loadingSeries = true;
  state.currentSeries = null;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 12000);

  try {
    const res = await fetch("/api/comic?action=detail&id=" + encodeURIComponent(id), {
      signal: controller.signal
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (_) {
      throw new Error("Respons detail bukan JSON valid");
    }

    if (!res.ok || (json && json.status === "error")) {
      throw new Error((json && json.message) || "Gagal memuat detail komik");
    }

    const seriesObj = json && json.data ? json.data : json;
    if (!seriesObj || (!seriesObj.title && !seriesObj.id)) {
      throw new Error("Data detail komik kosong");
    }
    state.currentSeries = seriesObj;
  } catch (err) {
    const msg =
      err && err.name === "AbortError"
        ? "Timeout (12 detik) saat mengambil detail komik"
        : (err && err.message) || "Detail komik gagal dimuat";
    showToast(msg);
    state.currentSeries = {
      id: id,
      title: "Gagal Memuat Detail",
      synopsis: msg,
      type: "-",
      status: "-",
      chapters: []
    };
  } finally {
    clearTimeout(timer);
    state.loadingSeries = false;
    render();
  }
}

async function openChapterReader(chapterId, chapterTitle) {
  if (!chapterId) {
    showToast("Chapter belum tersedia");
    return;
  }
  state.activeTab = "reader";
  state.currentChapterId = chapterId;
  state.loadingReader = true;
  state.readerTitle = chapterTitle || "Membaca Chapter";
  state.readerPages = [];
  state.readerPageIdx = 0;
  markChapterRead(chapterId);
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });

  if (state.currentSeries) {
    saveHistory({
      id: state.currentSeries.id,
      title: state.currentSeries.title,
      cover: state.currentSeries.cover,
      lastChapter: state.readerTitle,
      lastChapterId: chapterId
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, 12000);

  try {
    const res = await fetch("/api/comic?action=chapter&id=" + encodeURIComponent(chapterId), {
      signal: controller.signal
    });
    const json = await res.json();
    if (!res.ok || json.status !== "ok") {
      throw new Error(json.message || "Gagal memuat halaman chapter");
    }
    state.readerPages = Array.isArray(json.pages) ? json.pages : [];
    addUserExp(10, "Baca Chapter");
  } catch (err) {
    showToast(err && err.name === "AbortError" ? "Timeout memuat gambar chapter" : err.message || "Gagal membuka chapter");
  } finally {
    clearTimeout(timer);
    state.loadingReader = false;
    render();
  }
}

function stepChapter(direction) {
  const chs = state.currentSeries && Array.isArray(state.currentSeries.chapters) ? state.currentSeries.chapters : [];
  if (!chs.length || !state.currentChapterId) {
    showToast("Chapter lain tidak tersedia");
    return;
  }
  const idx = chs.findIndex(function (c) { return String(c.id) === String(state.currentChapterId); });
  if (idx === -1) return;
  const targetIdx = direction === "prev" ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= chs.length) {
    showToast(direction === "prev" ? "Ini chapter paling awal" : "Ini chapter terbaru");
    return;
  }
  const target = chs[targetIdx];
  openChapterReader(target.id, target.title);
}

function stepReaderPage(delta) {
  const total = state.readerPages.length;
  if (!total) return;
  const next = state.readerPageIdx + delta;
  if (next < 0) { stepChapter("prev"); return; }
  if (next >= total) { stepChapter("next"); return; }
  state.readerPageIdx = next;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function jumpToReaderPage(idx) {
  const target = Math.max(0, Math.min(state.readerPages.length - 1, Number(idx) || 0));
  if (state.readerMode === "page") {
    state.readerPageIdx = target;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  } else {
    const el = document.getElementById("readerImg_" + target);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function reportBrokenChapter() {
  const note = prompt("Jelaskan masalah pada chapter ini (misal: gambar error / halaman hilang):", "Gambar gagal dimuat");
  if (note === null) return;
  state.chapterReports.unshift({
    id: "rep_" + Date.now(),
    seriesTitle: (state.currentSeries && state.currentSeries.title) || "Tidak diketahui",
    chapterTitle: state.readerTitle,
    chapterId: state.currentChapterId,
    reporter: state.user.name,
    note: note.trim() || "Gambar error",
    time: new Date().toLocaleString("id-ID")
  });
  saveChapterReports();
  showToast("⚠️ Laporan chapter terkirim ke Admin");
}

function switchTab(tab) {
  if (tab !== "reader") stopAutoScroll();
  state.activeTab = tab;
  state.activeChannel = null;
  updateBottomNav();
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateBottomNav() {
  document.querySelectorAll(".nav-btn").forEach(function (btn) {
    const isMatch = btn.dataset.nav === state.activeTab;
    btn.classList.toggle("text-rose-400", isMatch);
    btn.classList.toggle("text-neutral-400", !isMatch);
    const dot = btn.querySelector(".nav-dot");
    if (dot) dot.classList.toggle("hidden", !isMatch);
  });
}

function renderMaintenanceScreen() {
  return (
    "<div class=\"p-6 py-16 text-center space-y-4\">" +
    "<div class=\"text-4xl\">🛠️</div>" +
    "<h1 class=\"text-lg font-extrabold text-white\">Mode Perawatan (Maintenance)</h1>" +
    "<p class=\"text-xs text-neutral-400 max-w-xs mx-auto\">Situs sedang dalam pemeliharaan sementara oleh admin.</p>" +
    (isAdmin()
      ? "<button onclick=\"toggleMaintenanceMode()\" class=\"px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold\">Matikan Maintenance (Admin)</button>"
      : "<button onclick=\"toggleAdminRole()\" class=\"px-4 py-2.5 rounded-xl bg-white/10 text-white text-xs font-bold\">Login Admin</button>") +
    "</div>"
  );
}

function toggleMaintenanceMode() {
  if (!isAdmin()) { showToast("Khusus admin"); return; }
  state.maintenanceMode = !state.maintenanceMode;
  localStorage.setItem("dc_maintenance_mode", state.maintenanceMode ? "1" : "0");
  showToast(state.maintenanceMode ? "Maintenance Mode aktif" : "Maintenance Mode nonaktif");
  render();
}

function render() {
  const root = document.getElementById("mainContent");
  if (!root) return;
  syncHeaderAvatar();
  try {
    if (state.maintenanceMode && !isAdmin()) {
      root.innerHTML = renderMaintenanceScreen();
      return;
    }
    if (state.activeTab === "home") root.innerHTML = renderHome();
    else if (state.activeTab === "komik") root.innerHTML = renderKomikList();
    else if (state.activeTab === "pustaka") root.innerHTML = renderPustaka();
    else if (state.activeTab === "komunitas") {
      if (state.activeChannel === "pengumuman" || state.activeChannel === "info-komik") root.innerHTML = renderPengumumanChannel();
      else if (state.activeChannel === "umum") root.innerHTML = renderUmumChatChannel();
      else root.innerHTML = renderKomunitasHub();
    } else if (state.activeTab === "profil") root.innerHTML = renderProfil();
    else if (state.activeTab === "pengaturan") root.innerHTML = renderPengaturan();
    else if (state.activeTab === "leaderboard") root.innerHTML = renderLeaderboard();
    else if (state.activeTab === "kontak") root.innerHTML = renderKontakPage();
    else if (state.activeTab === "series") root.innerHTML = renderSeriesDetail();
    else if (state.activeTab === "reader") root.innerHTML = renderChapterReader();
    else root.innerHTML = renderHome();
  } catch (err) {
    root.innerHTML =
      "<div class=\"p-6 text-center space-y-3\">" +
      "<p class=\"text-xs font-bold text-rose-400\">Render error: " + (err && err.message ? err.message : "Unknown") + "</p>" +
      "<button onclick=\"state.activeTab='home'; loadComicsFromApi({ type:'ALL', page:1 })\" class=\"px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold\">Muat Ulang Beranda</button>" +
      "</div>";
  }
}

// === SKELETON LOADERS ===
function renderSkeletonGrid() {
  return (
    "<div class=\"grid grid-cols-2 gap-3.5\">" +
    Array.from({ length: 6 })
      .map(function () {
        return (
          "<div class=\"bg-[#14141c] border border-white/[0.06] rounded-2xl overflow-hidden\">" +
          "<div class=\"aspect-[3/4] skeleton-shimmer\"></div>" +
          "<div class=\"p-2.5 space-y-2\"><div class=\"h-3 rounded w-4/5 skeleton-shimmer\"></div><div class=\"h-6 rounded-lg skeleton-shimmer\"></div></div>" +
          "</div>"
        );
      })
      .join("") +
    "</div>"
  );
}

function renderSliderSkeleton() {
  return (
    "<div class=\"space-y-2\">" +
    "<div class=\"h-3 w-28 rounded skeleton-shimmer\"></div>" +
    "<div class=\"flex gap-2.5 overflow-hidden\">" +
    Array.from({ length: 4 })
      .map(function () {
        return (
          "<div class=\"w-32 flex-shrink-0 rounded-2xl overflow-hidden bg-[#14141c] border border-white/[0.06]\">" +
          "<div class=\"aspect-[3/4] skeleton-shimmer\"></div>" +
          "<div class=\"p-2\"><div class=\"h-3 rounded skeleton-shimmer\"></div></div>" +
          "</div>"
        );
      })
      .join("") +
    "</div></div>"
  );
}

function renderSkeletonDetail() {
  return (
    "<div class=\"p-4 space-y-4\">" +
    "<div class=\"flex items-center justify-between\">" +
    "<div class=\"w-9 h-9 rounded-xl skeleton-shimmer\"></div>" +
    "<div class=\"h-3 w-24 rounded skeleton-shimmer\"></div>" +
    "<div class=\"w-9 h-9 rounded-xl skeleton-shimmer\"></div>" +
    "</div>" +
    "<div class=\"flex flex-col items-center space-y-2.5 pt-1\">" +
    "<div class=\"w-40 aspect-[3/4] rounded-2xl skeleton-shimmer\"></div>" +
    "<div class=\"h-5 w-48 rounded skeleton-shimmer\"></div>" +
    "<div class=\"h-3 w-32 rounded skeleton-shimmer\"></div>" +
    "</div>" +
    "<div class=\"grid grid-cols-4 gap-2\">" +
    "<div class=\"h-14 rounded-xl skeleton-shimmer\"></div>" +
    "<div class=\"h-14 rounded-xl skeleton-shimmer\"></div>" +
    "<div class=\"h-14 rounded-xl skeleton-shimmer\"></div>" +
    "<div class=\"h-14 rounded-xl skeleton-shimmer\"></div>" +
    "</div>" +
    "<div class=\"h-20 rounded-2xl skeleton-shimmer\"></div>" +
    "<div class=\"grid grid-cols-2 gap-2.5\">" +
    "<div class=\"h-11 rounded-xl skeleton-shimmer\"></div>" +
    "<div class=\"h-11 rounded-xl skeleton-shimmer\"></div>" +
    "</div>" +
    "<div class=\"space-y-2 pt-2\">" +
    "<div class=\"h-3 w-28 rounded skeleton-shimmer\"></div>" +
    "<div class=\"h-12 rounded-xl skeleton-shimmer\"></div>" +
    "<div class=\"h-12 rounded-xl skeleton-shimmer\"></div>" +
    "<div class=\"h-12 rounded-xl skeleton-shimmer\"></div>" +
    "</div>" +
    "</div>"
  );
}

function renderSkeletonReader() {
  return (
    "<div class=\"p-4 space-y-3\">" +
    "<div class=\"h-10 rounded-xl skeleton-shimmer\"></div>" +
    "<div class=\"w-full h-96 rounded-2xl skeleton-shimmer\"></div>" +
    "<div class=\"w-full h-96 rounded-2xl skeleton-shimmer\"></div>" +
    "</div>"
  );
}

// === BERANDA ===
function renderHome() {
  const cats = [
    { key: "ALL", label: "🔥 Terbaru" },
    { key: "Manhwa", label: "🇰🇷 Manhwa" },
    { key: "Manhua", label: "🇨🇳 Manhua" },
    { key: "Manga", label: "🇯🇵 Manga" }
  ];
  const topSlides = Array.isArray(state.comicsList) ? state.comicsList.slice(0, 5) : [];

  const bannerBlock = state.bannerUrl
    ? "<div class=\"relative rounded-2xl overflow-hidden border border-white/10 h-32 bg-[#14141c]\">" +
      "<img src=\"" + state.bannerUrl + "\" class=\"w-full h-full object-cover\" alt=\"Banner\" />" +
      "<div class=\"absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent flex items-end justify-between p-3\">" +
      "<span class=\"text-xs font-extrabold text-white\">DEVILCOMIC</span>" +
      (isAdmin()
        ? "<div class=\"flex gap-1.5\"><button onclick=\"setHomeBannerPrompt()\" class=\"px-2 py-1 rounded-lg bg-black/75 text-[10px] font-bold text-rose-400\">URL</button><label class=\"cursor-pointer px-2 py-1 rounded-lg bg-rose-600 text-[10px] font-bold text-white\">Upload<input type=\"file\" accept=\"image/*\" onchange=\"handleBannerUpload(event)\" class=\"hidden\" /></label></div>"
        : "") +
      "</div></div>"
    : "<div class=\"rounded-2xl border border-dashed border-white/15 bg-[#14141c] p-3.5 flex items-center justify-between gap-2\">" +
      "<div><p class=\"text-xs font-extrabold text-white\">Banner Beranda</p><p class=\"text-[11px] text-neutral-400\">Belum ada banner terpasang</p></div>" +
      (isAdmin()
        ? "<div class=\"flex gap-1.5\"><button onclick=\"setHomeBannerPrompt()\" class=\"px-2.5 py-1.5 rounded-xl bg-white/10 text-white text-xs font-bold\">URL</button><label class=\"cursor-pointer px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold\">Upload<input type=\"file\" accept=\"image/*\" onchange=\"handleBannerUpload(event)\" class=\"hidden\" /></label></div>"
        : "") +
      "</div>";

  const slideStrip = state.loadingList
    ? renderSliderSkeleton()
    : topSlides.length
    ? "<div class=\"space-y-2\">" +
      "<div class=\"flex items-center justify-between\"><span class=\"text-xs font-extrabold text-white\">✨ Sorotan Update</span><button onclick=\"openRandomComic()\" class=\"px-2.5 py-1 rounded-lg bg-rose-600/20 border border-rose-500/30 text-[10px] font-extrabold text-rose-300\">🎲 Acak Komik</button></div>" +
      "<div class=\"flex gap-2.5 overflow-x-auto no-scrollbar pb-1\">" +
      topSlides
        .map(function (item) {
          return (
            "<div onclick=\"openSeries('" + item.id + "')\" class=\"w-32 flex-shrink-0 rounded-2xl overflow-hidden bg-[#14141c] border border-white/10 cursor-pointer\">" +
            "<div class=\"relative aspect-[3/4] bg-[#1c1c26]\">" +
            "<img src=\"" + item.cover + "\" class=\"w-full h-full object-cover\" loading=\"lazy\" />" +
            "<span class=\"absolute bottom-1.5 left-1.5 bg-rose-600 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded\">" + (item.latestChapterLabel || item.type || "HOT") + "</span>" +
            "</div>" +
            "<div class=\"p-2\"><p class=\"text-[11px] font-bold text-white line-clamp-1\">" + item.title + "</p></div>" +
            "</div>"
          );
        })
        .join("") +
      "</div></div>"
    : "";

  return (
    "<div class=\"p-4 space-y-4\">" +
    bannerBlock +
    slideStrip +
    "<div class=\"flex gap-2 overflow-x-auto no-scrollbar\">" +
    cats
      .map(function (c) {
        const active = state.selectedCategory === c.key;
        return (
          "<button onclick=\"loadComicsFromApi({ type: '" + c.key + "', q: '', page: 1 })\" class=\"px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition " +
          (active ? "bg-rose-600 text-white" : "bg-[#16161f] text-neutral-300 border border-white/10") +
          "\">" + c.label + "</button>"
        );
      })
      .join("") +
    "</div>" +
    renderComicGridBody() +
    "</div>"
  );
}

function handleBannerUpload(event) {
  if (!isAdmin()) return;
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    state.bannerUrl = e.target.result;
    localStorage.setItem("dc_home_banner", state.bannerUrl);
    showToast("✓ Banner beranda diupload");
    render();
  };
  reader.readAsDataURL(file);
}

function setHomeBannerPrompt() {
  if (!isAdmin()) { showToast("Khusus admin"); return; }
  const url = prompt("Masukkan URL gambar banner (atau kosongkan untuk hapus):", state.bannerUrl || "");
  if (url === null) return;
  state.bannerUrl = url.trim();
  if (state.bannerUrl) {
    localStorage.setItem("dc_home_banner", state.bannerUrl);
    showToast("✓ Banner beranda diperbarui");
  } else {
    localStorage.removeItem("dc_home_banner");
    showToast("Banner beranda dihapus");
  }
  render();
}

function renderComicGridBody() {
  if (state.loadingList) return renderSkeletonGrid();
  if (state.listError) {
    return (
      "<div class=\"py-12 text-center space-y-3 bg-[#14141c] border border-rose-500/30 rounded-2xl p-4\">" +
      "<p class=\"text-xs text-rose-400 font-semibold\">" + state.listError + "</p>" +
      "<button onclick=\"loadComicsFromApi()\" class=\"px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold\">Coba Lagi</button>" +
      "</div>"
    );
  }
  const filtered = getFilteredComics();
  if (!filtered.length) return "<div class=\"py-14 text-center text-xs text-neutral-500\">Tidak ada komik ditemukan.</div>";

  return (
    "<div class=\"grid grid-cols-2 gap-3.5\">" +
    filtered
      .map(function (c) {
        return (
          "<div onclick=\"openSeries('" + c.id + "')\" class=\"bg-[#14141c] border border-white/[0.07] rounded-2xl overflow-hidden cursor-pointer hover:border-rose-500/40 transition flex flex-col\">" +
          "<div class=\"relative aspect-[3/4] bg-[#1c1c26]\">" +
          "<img src=\"" + c.cover + "\" class=\"w-full h-full object-cover\" loading=\"lazy\" />" +
          "<span class=\"absolute top-2 left-2 bg-black/80 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded\">" + (c.type || "KOMIK") + "</span>" +
          (c.rank ? "<span class=\"absolute top-2 right-2 bg-rose-600/90 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded\">#" + c.rank + "</span>" : "") +
          "</div>" +
          "<div class=\"p-2.5 flex-1 flex flex-col justify-between space-y-2\">" +
          "<h3 class=\"text-xs font-bold text-white line-clamp-2 leading-snug\">" + c.title + "</h3>" +
          "<div class=\"flex items-center justify-between bg-[#1c1c26] px-2.5 py-1.5 rounded-lg text-[11px]\">" +
          "<span class=\"font-bold text-rose-400\">" + (c.latestChapterLabel || "Baca") + "</span>" +
          "<span class=\"text-neutral-500 text-[10px]\">" + (c.timeAgo || "") + "</span>" +
          "</div></div></div>"
        );
      })
      .join("") +
    "</div>" +
    "<div class=\"flex items-center justify-center gap-3 pt-2\">" +
    "<button onclick=\"loadComicsFromApi({ page: " + Math.max(1, state.page - 1) + " })\" " + (state.page <= 1 ? "disabled" : "") + " class=\"px-4 py-2 rounded-xl bg-[#16161f] border border-white/10 text-xs font-bold disabled:opacity-40\">← Prev</button>" +
    "<span class=\"text-xs font-bold text-neutral-400\">Halaman " + state.page + "</span>" +
    "<button onclick=\"loadComicsFromApi({ page: " + (state.page + 1) + " })\" " + (!state.hasNext ? "disabled" : "") + " class=\"px-4 py-2 rounded-xl bg-[#16161f] border border-white/10 text-xs font-bold disabled:opacity-40\">Next →</button>" +
    "</div>"
  );
}

// === DETAIL SERI ===
function rateSeries(seriesId, stars) {
  state.userRatings[seriesId] = stars;
  saveUserRatings();
  addUserExp(5, "Rating " + stars + " Bintang");
  render();
}

function getSeriesReactions(seriesId) {
  if (!state.seriesReactionsMap[seriesId]) state.seriesReactionsMap[seriesId] = {};
  return state.seriesReactionsMap[seriesId];
}

function toggleSeriesReaction(seriesId, key) {
  const map = getSeriesReactions(seriesId);
  map[key] = (map[key] || 0) + 1;
  saveSeriesReactionsMap();
  addUserExp(2, "Reaksi Seri");
  render();
}

function getSeriesComments(seriesId) {
  if (!Array.isArray(state.commentsMap[seriesId])) state.commentsMap[seriesId] = [];
  return state.commentsMap[seriesId];
}

function addSeriesComment(event, seriesId) {
  event.preventDefault();
  const input = document.getElementById("seriesCommentInput");
  const text = input ? input.value.trim() : "";
  if (!text) return;
  const list = getSeriesComments(seriesId);
  list.unshift({
    id: "cmt_" + Date.now(),
    author: state.user.name,
    avatar: state.user.avatar,
    badge: isAdmin() ? "ADMIN" : "Lv." + getExpLevelInfo(state.user.exp).level,
    time: "Baru saja",
    text: text,
    replies: []
  });
  saveCommentsMap();
  if (input) input.value = "";
  addUserExp(10, "Komentar");
  render();
}

function addCommentReply(seriesId, commentId) {
  const input = document.getElementById("replyInput_" + commentId);
  const text = input ? input.value.trim() : "";
  if (!text) return;
  const list = getSeriesComments(seriesId);
  const target = list.find(function (c) { return c.id === commentId; });
  if (!target) return;
  target.replies.push({
    id: "rpl_" + Date.now(),
    author: state.user.name,
    avatar: state.user.avatar,
    time: "Baru saja",
    text: text
  });
  saveCommentsMap();
  addUserExp(5, "Balas Komentar");
  render();
}

function shareSeries(target, title) {
  const shareUrl = window.location.href;
  const shareText = "Baca " + (title || "komik") + " di DEVILCOMIC: " + shareUrl;
  if (target === "wa") window.open("https://wa.me/?text=" + encodeURIComponent(shareText), "_blank");
  else if (target === "x") window.open("https://twitter.com/intent/tweet?text=" + encodeURIComponent(shareText), "_blank");
  else {
    if (navigator.clipboard) navigator.clipboard.writeText(shareUrl).catch(function () {});
    showToast("Link seri disalin!");
  }
}

function renderSeriesDetail() {
  if (state.loadingSeries || !state.currentSeries) return renderSkeletonDetail();

  const c = state.currentSeries;
  const isBookmarked = state.bookmarks.some(function (b) { return b.id === c.id; });
  const histEntry = state.history.find(function (h) { return String(h.id) === String(c.id); });
  const firstChap = c.chapters && c.chapters.length ? c.chapters[c.chapters.length - 1] : null;
  const playChapId = (histEntry && histEntry.lastChapterId) || (firstChap ? firstChap.id : "");
  const playChapLabel = histEntry && histEntry.lastChapterId ? "↻ Lanjut (" + (histEntry.lastChapter || "Baca") + ")" : "▶ Mulai Baca";
  const reacts = getSeriesReactions(c.id);
  const comments = getSeriesComments(c.id);
  const myStars = Number(state.userRatings[c.id] || 0);
  const topMonthly = Array.isArray(state.comicsList) ? state.comicsList.slice(0, 3) : [];
  const safeTitle = String(c.title || "").replace(/['"]/g, "");

  return (
    "<div class=\"p-4 space-y-4\">" +
    "<div class=\"flex items-center justify-between\">" +
    "<button onclick=\"switchTab('home')\" class=\"w-9 h-9 rounded-xl bg-[#16161f] border border-white/10 flex items-center justify-center text-rose-400\">←</button>" +
    "<div class=\"text-[11px] text-neutral-400 truncate px-2\">Beranda › <span class=\"text-white font-bold\">" + c.title + "</span></div>" +
    "<div class=\"flex items-center gap-1\">" +
    "<button onclick=\"shareSeries('wa', '" + safeTitle + "')\" class=\"px-2 h-9 rounded-xl bg-[#16161f] border border-white/10 text-[10px] font-bold text-emerald-400\">WA</button>" +
    "<button onclick=\"shareSeries('x', '" + safeTitle + "')\" class=\"px-2 h-9 rounded-xl bg-[#16161f] border border-white/10 text-[10px] font-bold text-sky-400\">X</button>" +
    "<button onclick=\"shareSeries('copy', '" + safeTitle + "')\" class=\"w-9 h-9 rounded-xl bg-[#16161f] border border-white/10 flex items-center justify-center text-neutral-300\">↗</button>" +
    "</div></div>" +
    "<div class=\"flex flex-col items-center text-center space-y-2.5 pt-1\">" +
    (c.cover ? "<img src=\"" + c.cover + "\" class=\"w-40 aspect-[3/4] rounded-2xl object-cover shadow-2xl border border-white/10\" />" : "") +
    "<h1 class=\"text-lg font-extrabold text-white px-2 leading-snug\">" + c.title + "</h1>" +
    "<p class=\"text-xs font-bold text-rose-400\">" + (c.type || "") + (c.status ? " • " + c.status : "") + (c.releaseYear ? " • " + c.releaseYear : "") + "</p>" +
    "<div class=\"flex items-center gap-1 bg-[#14141c] border border-white/[0.07] px-3 py-1.5 rounded-xl\">" +
    [1, 2, 3, 4, 5].map(function (s) {
      return "<button onclick=\"rateSeries('" + c.id + "', " + s + ")\" class=\"text-base " + (s <= myStars ? "text-amber-400" : "text-neutral-600") + "\">★</button>";
    }).join("") +
    "<span class=\"text-[11px] text-neutral-400 ml-1\">" + (myStars ? myStars + "/5" : "Beri Rating") + "</span>" +
    "</div></div>" +
    "<div class=\"grid grid-cols-4 gap-2\">" +
    "<div class=\"bg-[#14141c] border border-white/[0.07] rounded-xl py-2.5 text-center\"><div class=\"text-sm font-extrabold text-rose-400\">" + (c.rating != null ? c.rating : "-") + "</div><div class=\"text-[10px] text-neutral-400\">Rating</div></div>" +
    "<div class=\"bg-[#14141c] border border-white/[0.07] rounded-xl py-2.5 text-center\"><div class=\"text-sm font-extrabold text-rose-400\">" + (c.bookmarks != null ? c.bookmarks : "-") + "</div><div class=\"text-[10px] text-neutral-400\">Favorit</div></div>" +
    "<div class=\"bg-[#14141c] border border-white/[0.07] rounded-xl py-2.5 text-center\"><div class=\"text-sm font-extrabold text-rose-400\">" + (c.views != null ? c.views : "-") + "</div><div class=\"text-[10px] text-neutral-400\">Views</div></div>" +
    "<div class=\"bg-[#14141c] border border-white/[0.07] rounded-xl py-2.5 text-center\"><div class=\"text-sm font-extrabold text-rose-400\">" + (c.rank ? "#" + c.rank : "-") + "</div><div class=\"text-[10px] text-neutral-400\">Rank</div></div>" +
    "</div>" +
    "<p class=\"text-xs text-neutral-300 leading-relaxed bg-[#14141c] p-3 rounded-2xl border border-white/[0.06]\">" + (c.synopsis || "") + "</p>" +
    "<div class=\"flex flex-wrap gap-1.5\">" +
    reactionPresets.map(function (rp) {
      const cnt = reacts[rp.key] || 0;
      return "<button onclick=\"toggleSeriesReaction('" + c.id + "', '" + rp.key + "')\" class=\"px-2.5 py-1.5 rounded-xl bg-[#16161f] border border-white/10 text-[11px] font-bold text-neutral-200 flex items-center gap-1\"><span>" + rp.label + "</span><span class=\"text-rose-400\">" + cnt + "</span></button>";
    }).join("") +
    "</div>" +
    "<div class=\"grid grid-cols-2 gap-2.5\">" +
    "<button onclick=\"openChapterReader('" + playChapId + "', '" + ((histEntry && histEntry.lastChapter) || (firstChap ? String(firstChap.title || "").replace(/['"]/g, "") : "Chapter 1")) + "')\" class=\"py-3 rounded-xl bg-rose-600 text-white font-extrabold text-xs truncate px-2\">" + playChapLabel + "</button>" +
    "<button onclick=\"toggleCurrentBookmark()\" class=\"py-3 rounded-xl bg-[#16161f] border border-white/10 font-bold text-xs " + (isBookmarked ? "text-rose-400" : "text-white") + "\">" + (isBookmarked ? "★ Tersimpan" : "🔖 Bookmark") + "</button>" +
    "</div>" +
    "<div class=\"space-y-2 pt-2\">" +
    "<h3 class=\"text-xs font-bold text-neutral-400 uppercase tracking-wider\">Daftar Chapter (" + (c.chapters ? c.chapters.length : 0) + ")</h3>" +
    (c.chapters || []).map(function (ch) {
      const isRead = state.readChapters.includes(String(ch.id));
      return "<div onclick=\"openChapterReader('" + ch.id + "', '" + String(ch.title || "").replace(/['"]/g, "") + "')\" class=\"flex items-center justify-between bg-[#14141c] border border-white/[0.07] p-3 rounded-xl cursor-pointer hover:bg-[#1c1c26] " + (isRead ? "opacity-55" : "") + "\"><div><span class=\"text-xs font-bold " + (isRead ? "text-neutral-400" : "text-white") + "\">" + ch.title + (isRead ? " ✓" : "") + "</span><p class=\"text-[11px] text-neutral-500 mt-0.5\">" + (ch.date || "") + "</p></div><span class=\"text-xs font-bold text-rose-400\">" + (isRead ? "Dibaca" : "Baca →") + "</span></div>";
    }).join("") +
    "</div>" +
    (topMonthly.length
      ? "<div class=\"space-y-2 pt-2 border-t border-white/10\"><h3 class=\"text-xs font-extrabold text-white uppercase tracking-wider\">🔥 Rank Populer Bulan Ini</h3>" +
        topMonthly.map(function (m, idx) {
          return "<div onclick=\"openSeries('" + m.id + "')\" class=\"flex items-center gap-3 bg-[#14141c] border border-white/[0.07] p-2.5 rounded-xl cursor-pointer\"><span class=\"text-xs font-extrabold text-rose-400 w-5\">#" + (idx + 1) + "</span><img src=\"" + m.cover + "\" class=\"w-9 h-12 rounded-lg object-cover\" /><div class=\"min-w-0 flex-1\"><p class=\"text-xs font-bold text-white truncate\">" + m.title + "</p><p class=\"text-[10px] text-neutral-400\">" + (m.latestChapterLabel || m.type || "") + "</p></div></div>";
        }).join("") + "</div>"
      : "") +
    "<div class=\"space-y-3 pt-3 border-t border-white/10\">" +
    "<h3 class=\"text-xs font-extrabold text-white uppercase tracking-wider\">Komentar (" + comments.length + ")</h3>" +
    "<form onsubmit=\"addSeriesComment(event, '" + c.id + "')\" class=\"flex gap-2\">" +
    "<input id=\"seriesCommentInput\" type=\"text\" placeholder=\"Tulis komentar (+10 EXP)...\" class=\"flex-1 bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white\" />" +
    "<button type=\"submit\" class=\"px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold\">Kirim</button>" +
    "</form>" +
    (comments.length === 0
      ? "<p class=\"text-xs text-neutral-500 py-4 text-center\">Belum ada komentar (0).</p>"
      : comments.map(function (cmt) {
          return "<div class=\"bg-[#14141c] border border-white/[0.07] rounded-2xl p-3 space-y-2\"><div class=\"flex items-center gap-2\"><img src=\"" + cmt.avatar + "\" class=\"w-6 h-6 rounded-full\" /><span class=\"text-xs font-bold text-white\">" + cmt.author + "</span><span class=\"text-[10px] text-rose-400\">" + cmt.badge + "</span><span class=\"text-[10px] text-neutral-500\">" + cmt.time + "</span></div><p class=\"text-xs text-neutral-200\">" + cmt.text + "</p>" +
            (cmt.replies || []).map(function (rp) {
              return "<div class=\"ml-4 pl-2.5 border-l border-rose-500/40 space-y-0.5\"><div class=\"flex items-center gap-1.5\"><span class=\"text-[11px] font-bold text-rose-300\">" + rp.author + "</span><span class=\"text-[10px] text-neutral-500\">" + rp.time + "</span></div><p class=\"text-xs text-neutral-300\">" + rp.text + "</p></div>";
            }).join("") +
            "<div class=\"flex gap-1.5 pt-1\"><input id=\"replyInput_" + cmt.id + "\" type=\"text\" placeholder=\"Balas...\" class=\"flex-1 bg-[#1c1c26] border border-white/10 rounded-lg px-2.5 py-1 text-[11px] text-white\" /><button type=\"button\" onclick=\"addCommentReply('" + c.id + "', '" + cmt.id + "')\" class=\"px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-bold text-white\">Balas</button></div></div>";
        }).join("")) +
    "</div></div>"
  );
}

function toggleCurrentBookmark() {
  const c = state.currentSeries;
  if (!c) return;
  const idx = state.bookmarks.findIndex(function (b) { return b.id === c.id; });
  if (idx === -1) {
    state.bookmarks.unshift({ id: c.id, title: c.title, cover: c.cover, type: c.type });
    showToast("Ditambahkan ke Pustaka!");
  } else {
    state.bookmarks.splice(idx, 1);
    showToast("Dihapus dari Pustaka");
  }
  saveBookmarks();
  render();
}

// === CHAPTER READER ===
function renderChapterReader() {
  if (state.loadingReader) return renderSkeletonReader();
  const totalPages = state.readerPages.length;
  const widthClass = state.readerFitWidth ? "w-full h-auto block cursor-zoom-in" : "max-w-full h-auto block mx-auto cursor-zoom-in";
  const gapClass = state.readerGap ? "space-y-2 py-2" : "space-y-0";
  const lightboxHtml = state.lightboxSrc
    ? "<div onclick=\"state.lightboxSrc=null; render()\" class=\"fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-3\"><img src=\"" + state.lightboxSrc + "\" class=\"max-h-full max-w-full object-contain\" /></div>"
    : "";

  const pageJumpSelect = totalPages
    ? "<select onchange=\"jumpToReaderPage(this.value)\" class=\"bg-[#16161f] border border-white/10 rounded-lg px-1.5 py-1 text-[10px] font-bold text-neutral-200\">" +
      state.readerPages.map(function (_, i) {
        return "<option value=\"" + i + "\"" + (i === state.readerPageIdx ? " selected" : "") + ">Hal " + (i + 1) + "/" + totalPages + "</option>";
      }).join("") + "</select>"
    : "";

  let imagesHtml = "<p class=\"py-16 text-xs text-neutral-500\">Halaman chapter tidak tersedia.</p>";
  if (totalPages) {
    if (state.readerMode === "page") {
      const currentSrc = state.readerPages[state.readerPageIdx] || state.readerPages[0];
      const safeSrc = String(currentSrc).replace(/['"]/g, "");
      imagesHtml =
        "<div class=\"relative w-full flex flex-col items-center\">" +
        "<img src=\"" + currentSrc + "\" onclick=\"state.lightboxSrc='" + safeSrc + "'; render()\" class=\"" + widthClass + "\" />" +
        "<div class=\"w-full grid grid-cols-2 gap-2 p-3 bg-[#0e0e14]\">" +
        "<button onclick=\"stepReaderPage(-1)\" class=\"py-2 rounded-xl bg-[#16161f] text-xs font-bold text-white\">‹ Hal Sebelumnya</button>" +
        "<button onclick=\"stepReaderPage(1)\" class=\"py-2 rounded-xl bg-rose-600 text-xs font-bold text-white\">Hal Berikutnya ›</button>" +
        "</div></div>";
    } else {
      imagesHtml = state.readerPages.map(function (src, i) {
        const safeSrc = String(src || "").replace(/['"]/g, "");
        return "<img id=\"readerImg_" + i + "\" src=\"" + src + "\" onclick=\"state.lightboxSrc='" + safeSrc + "'; render()\" class=\"" + widthClass + "\" loading=\"lazy\" />";
      }).join("");
    }
  }

  return (
    "<div class=\"space-y-3 pb-6\">" +
    lightboxHtml +
    "<div class=\"sticky top-14 z-20 bg-[#0b0b0f]/95 backdrop-blur-md border-b border-white/10 px-2.5 py-2 space-y-1.5\">" +
    "<div class=\"flex items-center justify-between gap-1.5\">" +
    "<button onclick=\"stopAutoScroll(); state.activeTab='series'; render()\" class=\"px-2 py-1 rounded-lg bg-[#16161f] text-xs font-bold text-rose-400\">← Seri</button>" +
    "<span class=\"text-xs font-bold text-white truncate flex-1 text-center\">" + state.readerTitle + "</span>" +
    "<button onclick=\"reportBrokenChapter()\" class=\"px-2 py-1 rounded-lg bg-[#16161f] text-[10px] font-bold text-amber-400\">⚠️ Lapor</button>" +
    "</div>" +
    "<div class=\"flex items-center justify-between gap-1 overflow-x-auto no-scrollbar\">" +
    pageJumpSelect +
    "<button onclick=\"state.readerMode = state.readerMode==='strip' ? 'page' : 'strip'; render()\" class=\"px-2 py-1 rounded-lg bg-[#16161f] text-[10px] font-bold text-neutral-200\">" + (state.readerMode === "strip" ? "Mode: Strip" : "Mode: Page") + "</button>" +
    "<button onclick=\"cycleAutoScroll()\" class=\"px-2 py-1 rounded-lg text-[10px] font-bold " + (state.autoScrollSpeed ? "bg-rose-600 text-white" : "bg-[#16161f] text-neutral-300") + "\">Scroll " + (state.autoScrollSpeed || "Off") + "</button>" +
    "<button onclick=\"state.readerGap=!state.readerGap; render()\" class=\"px-2 py-1 rounded-lg bg-[#16161f] text-[10px] font-bold text-neutral-300\">Spasi</button>" +
    "<button onclick=\"state.readerFitWidth=!state.readerFitWidth; render()\" class=\"px-2 py-1 rounded-lg bg-[#16161f] text-[10px] font-bold text-neutral-200\">" + (state.readerFitWidth ? "Full" : "Fit") + "</button>" +
    "</div></div>" +
    "<div class=\"flex flex-col items-center bg-black " + gapClass + "\">" + imagesHtml + "</div>" +
    "<div class=\"px-4 grid grid-cols-2 gap-2.5 pt-1\">" +
    "<button onclick=\"stepChapter('prev')\" class=\"py-2.5 rounded-xl bg-[#16161f] border border-white/10 text-xs font-bold text-white\">← Chapter Sebelumnya</button>" +
    "<button onclick=\"stepChapter('next')\" class=\"py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold\">Chapter Berikutnya →</button>" +
    "</div></div>"
  );
}

// === JELAJAH KOMIK ===
function renderKomikList() {
  const letters = ["ALL", "#", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")];
  return (
    "<div class=\"p-4 space-y-3\">" +
    "<div class=\"flex items-center justify-between\"><h1 class=\"text-xl font-extrabold\">Jelajah Komik</h1><button onclick=\"openRandomComic()\" class=\"px-3 py-1.5 rounded-xl bg-rose-600/20 border border-rose-500/30 text-xs font-extrabold text-rose-300\">🎲 Acak</button></div>" +
    "<form onsubmit=\"event.preventDefault(); loadComicsFromApi({ q: document.getElementById('searchComicInput').value, page: 1 })\" class=\"flex gap-2\">" +
    "<input id=\"searchComicInput\" type=\"text\" value=\"" + (state.searchQuery || "") + "\" placeholder=\"Cari judul manhwa, manhua, manga...\" class=\"flex-1 bg-[#16161f] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500\" />" +
    "<button type=\"submit\" class=\"px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold\">Cari</button>" +
    "</form>" +
    "<div class=\"flex gap-1.5 overflow-x-auto no-scrollbar\">" +
    genrePresets.map(function (g) {
      const active = state.selectedGenre === g;
      return "<button onclick=\"state.selectedGenre='" + g + "'; render()\" class=\"px-3 py-1.5 rounded-xl text-[11px] font-bold flex-shrink-0 " + (active ? "bg-rose-600 text-white" : "bg-[#16161f] text-neutral-300 border border-white/10") + "\">" + (g === "ALL" ? "Semua Genre" : g) + "</button>";
    }).join("") +
    "</div>" +
    "<div class=\"flex items-center gap-2\">" +
    "<select onchange=\"state.selectedStatus=this.value; render()\" class=\"bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-neutral-200\">" +
    "<option value=\"ALL\"" + (state.selectedStatus === "ALL" ? " selected" : "") + ">Status: Semua</option>" +
    "<option value=\"Ongoing\"" + (state.selectedStatus === "Ongoing" ? " selected" : "") + ">Ongoing</option>" +
    "<option value=\"Completed\"" + (state.selectedStatus === "Completed" ? " selected" : "") + ">Completed</option>" +
    "</select>" +
    "<select onchange=\"state.sortBy=this.value; render()\" class=\"bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-neutral-200\">" +
    "<option value=\"default\"" + (state.sortBy === "default" ? " selected" : "") + ">Urutan: Default</option>" +
    "<option value=\"az\"" + (state.sortBy === "az" ? " selected" : "") + ">A – Z</option>" +
    "<option value=\"rank\"" + (state.sortBy === "rank" ? " selected" : "") + ">Rank Terbaik</option>" +
    "</select></div>" +
    "<div class=\"flex gap-1.5 overflow-x-auto no-scrollbar py-0.5\">" +
    letters.map(function (ltr) {
      const active = state.selectedLetter === ltr;
      return "<button onclick=\"state.selectedLetter='" + ltr + "'; render()\" class=\"px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex-shrink-0 " + (active ? "bg-rose-600 text-white" : "bg-[#14141c] text-neutral-400 border border-white/[0.06]") + "\">" + (ltr === "ALL" ? "A-Z" : ltr) + "</button>";
    }).join("") +
    "</div>" +
    renderComicGridBody() +
    "</div>"
  );
}

// === PUSTAKA ===
function renderPustaka() {
  const historyHtml = state.history.length
    ? "<div class=\"space-y-2\">" +
      state.history.map(function (h) {
        return (
          "<div class=\"flex items-center justify-between gap-2 bg-[#14141c] border border-white/[0.07] p-2.5 rounded-2xl\">" +
          "<div onclick=\"openSeries('" + h.id + "')\" class=\"flex items-center gap-3 min-w-0 flex-1 cursor-pointer\">" +
          "<img src=\"" + h.cover + "\" class=\"w-11 h-14 rounded-xl object-cover bg-[#1c1c26]\" />" +
          "<div class=\"min-w-0 flex-1\"><h4 class=\"text-xs font-bold text-white truncate\">" + h.title + "</h4><p class=\"text-[11px] text-rose-400 truncate\">" + (h.lastChapter || "Terakhir dibaca") + "</p></div>" +
          "</div>" +
          (h.lastChapterId
            ? "<button onclick=\"openChapterReader('" + h.lastChapterId + "', '" + String(h.lastChapter || "Lanjut").replace(/['"]/g, "") + "')\" class=\"px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-extrabold flex-shrink-0\">Lanjut ▶</button>"
            : "") +
          "</div>"
        );
      }).join("") + "</div>"
    : "<p class=\"text-xs text-neutral-500 py-4 text-center\">Belum ada riwayat baca.</p>";

  return (
    "<div class=\"p-4 space-y-4\">" +
    "<h1 class=\"text-xl font-extrabold\">Pustaka Saya</h1>" +
    "<div class=\"flex gap-2\">" +
    "<span class=\"px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold\">🔖 Bookmark (" + state.bookmarks.length + ")</span>" +
    "<span class=\"px-3.5 py-2 rounded-xl bg-[#16161f] text-neutral-300 text-xs font-bold\">🕒 Riwayat (" + state.history.length + ")</span>" +
    "</div>" +
    (state.bookmarks.length === 0
      ? "<div class=\"py-10 text-center space-y-3\"><div class=\"text-4xl\">📚</div><h3 class=\"text-base font-bold\">Belum ada bookmark</h3><p class=\"text-xs text-neutral-400 max-w-[240px] mx-auto\">Simpan komik favoritmu agar mudah dibaca kapan saja.</p><button onclick=\"switchTab('komik')\" class=\"px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold\">Jelajah Komik</button></div>"
      : "<div class=\"grid grid-cols-2 gap-3\">" +
        state.bookmarks.map(function (c) {
          return "<div onclick=\"openSeries('" + c.id + "')\" class=\"bg-[#14141c] rounded-2xl overflow-hidden border border-white/10 cursor-pointer\"><img src=\"" + c.cover + "\" class=\"w-full aspect-[3/4] object-cover\" /><div class=\"p-2.5\"><h4 class=\"text-xs font-bold truncate\">" + c.title + "</h4><p class=\"text-[11px] text-rose-400 mt-0.5\">" + (c.type || "Komik") + "</p></div></div>";
        }).join("") + "</div>") +
    "<div class=\"space-y-2 pt-2\"><h2 class=\"text-xs font-extrabold text-neutral-400 uppercase tracking-wider\">Riwayat Baca Terbaru</h2>" +
    historyHtml +
    "</div></div>"
  );
}

// === KOMUNITAS, CHAT, FORUM & LEADERBOARD ===
function renderSyncBadge() {
  if (state.syncStatus === "online") {
    return "<span class=\"px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-400\">● LIVE (" + (state.syncSource || "sync") + ")</span>";
  }
  if (state.syncStatus === "connecting") {
    return "<span class=\"px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold text-amber-300\">◌ Menghubungkan...</span>";
  }
  return "<span class=\"px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-neutral-400\">○ Lokal</span>";
}

function renderKomunitasHub() {
  return (
    "<div class=\"p-4 space-y-4\">" +
    "<div class=\"flex items-center justify-between\"><div class=\"flex items-center gap-2\"><h1 class=\"text-xl font-extrabold\">Komunitas</h1>" + renderSyncBadge() + "</div><button onclick=\"openStickerModal('chat')\" class=\"px-3 py-1.5 rounded-xl bg-[#191923] border border-white/10 text-xs font-bold text-rose-400\">🎭 Stiker &amp; Buat</button></div>" +
    "<div class=\"grid grid-cols-2 gap-1.5 bg-[#14141c] p-1 rounded-2xl border border-white/[0.07]\">" +
    "<button onclick=\"state.komunitasSubTab='chat'; render()\" class=\"py-2 rounded-xl text-xs font-bold " + (state.komunitasSubTab === "chat" ? "bg-[#252532] text-white" : "text-neutral-400") + "\">Chat (" + umumMessages.length + ")</button>" +
    "<button onclick=\"state.komunitasSubTab='forum'; render()\" class=\"py-2 rounded-xl text-xs font-bold " + (state.komunitasSubTab === "forum" ? "bg-rose-600 text-white" : "text-neutral-400") + "\">Forum (" + forumPosts.length + ")</button>" +
    "</div>" +
    (state.komunitasSubTab === "chat" ? renderChatDirectory() : renderForumFeed()) +
    "</div>"
  );
}

function renderChatDirectory() {
  return (
    "<div class=\"space-y-3\">" +
    "<button onclick=\"openChannel('pengumuman')\" class=\"w-full flex items-center justify-between bg-[#14141c] border border-white/[0.07] p-3.5 rounded-2xl text-left\"><span class=\"text-sm font-bold text-white\">📢 #pengumuman</span><span class=\"text-xs text-rose-400 font-bold\">Buka →</span></button>" +
    "<button onclick=\"openChannel('umum')\" class=\"w-full flex items-center justify-between bg-[#14141c] border border-white/[0.07] p-3.5 rounded-2xl text-left\"><span class=\"text-sm font-bold text-white\">💬 #obrolan-umum (" + umumMessages.length + ")</span><span class=\"text-xs text-rose-400 font-bold\">Buka →</span></button>" +
    "<button onclick=\"switchTab('leaderboard')\" class=\"w-full flex items-center justify-between bg-[#14141c] border border-white/[0.07] p-3.5 rounded-2xl text-left\"><span class=\"text-sm font-bold text-white\">⚡ Top EXP Leaderboard (" + leaderboardUsers.length + ")</span><span class=\"text-xs text-rose-400 font-bold\">Lihat →</span></button>" +
    "<button onclick=\"switchTab('kontak')\" class=\"w-full flex items-center justify-between bg-[#14141c] border border-white/[0.07] p-3.5 rounded-2xl text-left\"><span class=\"text-sm font-bold text-white\">📩 Request Judul &amp; Kontak Admin</span><span class=\"text-xs text-rose-400 font-bold\">Kirim →</span></button>" +
    "</div>"
  );
}

function renderForumFeed() {
  return (
    "<div class=\"space-y-3\">" +
    "<div class=\"flex items-center justify-between bg-[#14141c] border border-white/10 p-3 rounded-2xl\"><div><p class=\"text-xs font-bold text-white\">Forum Diskusi</p><p class=\"text-[11px] text-neutral-400\">+25 EXP per posting • Sinkron Real-Time</p></div><button onclick=\"openForumModal()\" class=\"px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-extrabold\">+ Buat Post</button></div>" +
    (forumPosts.length === 0
      ? "<div class=\"py-12 text-center text-xs text-neutral-500 bg-[#14141c] rounded-2xl border border-white/[0.07]\">Belum ada postingan forum (0). Jadilah yang pertama!</div>"
      : forumPosts.map(function (post) {
          return (
            "<article class=\"bg-[#14141c] border border-white/[0.08] rounded-2xl p-3.5 space-y-2\">" +
            "<div class=\"flex items-center justify-between\"><div class=\"flex items-center gap-2\"><img src=\"" + post.avatar + "\" class=\"w-7 h-7 rounded-full\" /><span class=\"text-xs font-bold text-white\">" + post.author + "</span><span class=\"text-[10px] text-neutral-500\">" + post.time + "</span></div>" +
            (isAdmin() ? "<button onclick=\"deleteForumPost('" + post.id + "')\" class=\"text-[10px] text-rose-400 font-bold\">Hapus</button>" : "") +
            "</div>" +
            "<h3 class=\"text-sm font-extrabold text-white\">" + post.title + "</h3>" +
            "<p class=\"text-xs text-neutral-300\">" + post.body + "</p>" +
            (post.sticker ? "<img src=\"" + post.sticker + "\" class=\"sticker-msg\" />" : "") +
            "<div class=\"flex flex-wrap gap-1.5 pt-1\">" +
            (post.reactions || []).map(function (r) {
              return "<button onclick=\"toggleForumReaction('" + post.id + "', '" + r.id + "')\" class=\"react-pill " + (r.active ? "active" : "") + "\"><img src=\"" + r.img + "\" class=\"react-avatar\" /><span>" + r.count + "</span></button>";
            }).join("") +
            "<button onclick=\"openReactionPickerForPost('" + post.id + "')\" class=\"react-pill text-neutral-400 hover:text-rose-400\">+ 😊</button>" +
            "</div></article>"
          );
        }).join("")) +
    "</div>"
  );
}

function deleteForumPost(postId) {
  if (!isAdmin()) return;
  const idx = forumPosts.findIndex(function (p) { return p.id === postId; });
  if (idx !== -1) {
    forumPosts.splice(idx, 1);
    saveForumPosts();
    pushRealtimeSync("forum_delete", { id: postId });
    render();
    showToast("Postingan dihapus");
  }
}

function openChannel(ch) {
  state.activeTab = "komunitas";
  state.activeChannel = ch;
  pullRealtimeSync(true);
  render();
}

function renderPengumumanChannel() {
  return (
    "<div class=\"p-4 space-y-3\">" +
    "<button onclick=\"state.activeChannel=null; render()\" class=\"text-xs font-bold text-rose-400\">← Kembali</button>" +
    "<div class=\"bg-[#1e1218] border-l-2 border-rose-500 rounded-r-2xl p-3.5 space-y-1.5\"><p class=\"text-xs font-extrabold text-rose-400\">Kanal Pengumuman</p><p class=\"text-xs text-neutral-300\">" + (pengumumanReactions.length ? "Reaksi tersimpan." : "Belum ada reaksi (0).") + "</p></div>" +
    "<div class=\"flex flex-wrap gap-1.5\">" +
    pengumumanReactions.map(function (r) {
      return "<button onclick=\"togglePengumumanReaction('" + r.id + "')\" class=\"react-pill " + (r.active ? "active" : "") + "\"><img src=\"" + r.img + "\" class=\"react-avatar\" /><span>" + r.count + "</span></button>";
    }).join("") +
    "<button onclick=\"openStickerModal('reactPengumuman')\" class=\"react-pill text-rose-400 border-rose-500/40\">+ 🎭</button>" +
    "</div></div>"
  );
}

function renderUmumChatChannel() {
  return (
    "<div class=\"p-4 space-y-3\">" +
    "<div class=\"flex items-center justify-between\"><div class=\"flex items-center gap-2\"><button onclick=\"state.activeChannel=null; render()\" class=\"text-xs font-bold text-rose-400\">← Kembali</button>" + renderSyncBadge() + "</div><div class=\"flex items-center gap-3\"><button onclick=\"openStickerModal('chat')\" class=\"text-xs font-bold text-rose-400\">+ Stiker</button>" + (isAdmin() && umumMessages.length ? "<button onclick=\"clearChatHistory()\" class=\"text-xs font-bold text-neutral-400\">Bersihkan</button>" : "") + "</div></div>" +
    "<div class=\"space-y-3\">" +
    (umumMessages.length === 0
      ? "<div class=\"py-12 text-center text-xs text-neutral-500 bg-[#14141c] rounded-2xl border border-white/[0.07]\">Belum ada pesan di chat (0). Kirim pesan pertama kamu!</div>"
      : umumMessages.map(function (m) {
          return (
            "<div class=\"flex items-start gap-2.5 bg-[#14141c] p-3 rounded-2xl\"><img src=\"" + m.avatar + "\" class=\"w-8 h-8 rounded-full\" /><div class=\"space-y-1\"><div class=\"flex items-center gap-1.5\"><span class=\"text-xs font-bold text-white\">" + m.user + "</span><span class=\"text-[10px] text-rose-400\">" + m.badge + "</span><span class=\"text-[10px] text-neutral-500\">" + m.time + "</span></div>" +
            (m.text ? "<p class=\"text-xs text-neutral-200\">" + m.text + "</p>" : "") +
            (m.sticker ? "<img src=\"" + m.sticker + "\" class=\"sticker-msg\" />" : "") +
            "</div></div>"
          );
        }).join("")) +
    "</div>" +
    "<form onsubmit=\"sendChatMessage(event)\" class=\"flex gap-2\"><input id=\"chatTextInput\" type=\"text\" placeholder=\"Kirim pesan (+5 EXP)...\" class=\"flex-1 bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white\" /><button type=\"submit\" class=\"px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold\">Kirim</button></form>" +
    "</div>"
  );
}

function clearChatHistory() {
  if (!isAdmin()) return;
  umumMessages.length = 0;
  saveChatMessages();
  pushRealtimeSync("chat_clear", {});
  render();
  showToast("Riwayat chat dibersihkan");
}

function sendChatMessage(e) {
  e.preventDefault();
  const input = document.getElementById("chatTextInput");
  const val = input.value.trim();
  if (!val) return;
  const info = getExpLevelInfo(state.user.exp);
  const msgObj = {
    id: "m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    user: state.user.name,
    badge: isAdmin() ? "ADMIN • LV." + info.level : "LV." + info.level,
    avatar: state.user.avatar,
    time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
    text: val,
    sticker: null
  };
  umumMessages.push(msgObj);
  saveChatMessages();
  pushRealtimeSync("chat_send", msgObj);
  input.value = "";
  addUserExp(5, "Chat");
  render();
}

// === KONTAK / REQUEST JUDUL ===
function submitContactRequest(e) {
  e.preventDefault();
  const subj = document.getElementById("contactSubjectInput").value.trim();
  const msg = document.getElementById("contactBodyInput").value.trim();
  if (!subj || !msg) { showToast("Lengkapi subjek dan pesan dulu"); return; }
  state.contactMessages.unshift({
    id: "cnt_" + Date.now(),
    sender: state.user.name,
    subject: subj,
    message: msg,
    time: new Date().toLocaleString("id-ID")
  });
  saveContactMessages();
  document.getElementById("contactSubjectInput").value = "";
  document.getElementById("contactBodyInput").value = "";
  addUserExp(10, "Kirim Request");
  render();
}

function renderKontakPage() {
  return (
    "<div class=\"p-4 space-y-4\">" +
    "<button onclick=\"switchTab('komunitas')\" class=\"text-xs font-bold text-rose-400\">← Kembali</button>" +
    "<h1 class=\"text-lg font-extrabold\">📩 Request Judul &amp; Kontak</h1>" +
    "<form onsubmit=\"submitContactRequest(event)\" class=\"bg-[#14141c] border border-white/10 rounded-2xl p-3.5 space-y-2.5\">" +
    "<input id=\"contactSubjectInput\" type=\"text\" placeholder=\"Judul komik / topik...\" class=\"w-full bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white\" />" +
    "<textarea id=\"contactBodyInput\" rows=\"3\" placeholder=\"Tulis request atau masukan untuk admin...\" class=\"w-full bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white\"></textarea>" +
    "<button type=\"submit\" class=\"w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold\">Kirim Pesan</button>" +
    "</form>" +
    (state.contactMessages.length
      ? "<div class=\"space-y-2\"><h2 class=\"text-xs font-bold text-neutral-400 uppercase\">Riwayat Pesan (" + state.contactMessages.length + ")</h2>" +
        state.contactMessages.map(function (m) {
          return "<div class=\"bg-[#14141c] border border-white/[0.07] p-3 rounded-xl space-y-1\"><div class=\"flex justify-between\"><span class=\"text-xs font-bold text-white\">" + m.subject + "</span><span class=\"text-[10px] text-neutral-500\">" + m.time + "</span></div><p class=\"text-xs text-neutral-300\">" + m.message + "</p></div>";
        }).join("") + "</div>"
      : "") +
    "</div>"
  );
}

// === PROFIL, EDIT PROFIL, ADMIN & PENGATURAN ===
function renderProfil() {
  const expInfo = getExpLevelInfo(state.user.exp);
  const displayName = state.auth && state.auth.isLoggedIn ? state.user.name : "Tamu";
  const displayHandle = state.auth && state.auth.isLoggedIn ? state.user.username : "@guest";

  const adminPanel = isAdmin()
    ? "<div class=\"bg-[#14141c] border border-rose-500/25 rounded-2xl p-3.5 space-y-2.5\">" +
      "<p class=\"text-xs font-extrabold text-rose-400\">📊 Statistik &amp; Panel Admin</p>" +
      "<div class=\"grid grid-cols-3 gap-2 text-center\">" +
      "<div class=\"bg-[#1c1c26] rounded-xl p-2\"><div class=\"text-sm font-extrabold text-white\">" + state.bookmarks.length + "</div><div class=\"text-[10px] text-neutral-400\">Bookmark</div></div>" +
      "<div class=\"bg-[#1c1c26] rounded-xl p-2\"><div class=\"text-sm font-extrabold text-white\">" + state.chapterReports.length + "</div><div class=\"text-[10px] text-neutral-400\">Laporan</div></div>" +
      "<div class=\"bg-[#1c1c26] rounded-xl p-2\"><div class=\"text-sm font-extrabold text-white\">" + state.contactMessages.length + "</div><div class=\"text-[10px] text-neutral-400\">Request</div></div>" +
      "</div>" +
      (state.chapterReports.length
        ? "<div class=\"space-y-1.5 pt-1\"><div class=\"flex justify-between items-center\"><span class=\"text-[11px] font-bold text-amber-400\">Laporan Chapter Rusak:</span><button onclick=\"state.chapterReports=[]; saveChapterReports(); render()\" class=\"text-[10px] text-neutral-400\">Hapus Semua</button></div>" +
          state.chapterReports.slice(0, 5).map(function (r) {
            return "<div class=\"bg-[#1c1c26] p-2 rounded-lg text-[11px]\"><p class=\"font-bold text-white\">" + r.seriesTitle + " • " + r.chapterTitle + "</p><p class=\"text-neutral-400\">" + r.note + " (" + r.time + ")</p></div>";
          }).join("") + "</div>"
        : "") +
      "</div>"
    : "";

  return (
    "<div class=\"space-y-4\">" +
    "<div class=\"relative h-28\" style=\"background: " + state.user.banner + "\">" +
    "<button onclick=\"switchTab('pengaturan')\" class=\"absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/60 text-rose-400 text-xs font-bold\">✏️ Edit Profil</button>" +
    "<div class=\"absolute -bottom-9 left-4\"><div class=\"w-20 h-20 rounded-full border-4 border-[#0b0b0f] overflow-hidden bg-[#1c1c26]\"><img src=\"" + state.user.avatar + "\" class=\"w-full h-full object-cover\" /></div></div>" +
    "</div>" +
    "<div class=\"pt-8 px-4 space-y-4\">" +
    "<div><div class=\"flex items-center gap-2\"><h2 class=\"text-lg font-extrabold text-white\">" + displayName + "</h2>" + (isAdmin() ? "<span class=\"px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold\">ADMIN</span>" : "<span class=\"px-2 py-0.5 rounded bg-white/10 text-neutral-300 text-[10px] font-bold\">MEMBER</span>") + "</div><p class=\"text-xs text-neutral-400\">" + displayHandle + "</p><p class=\"text-xs font-bold text-rose-400 mt-0.5\">Lv. " + expInfo.level + " • " + expInfo.title + "</p><p class=\"text-xs text-neutral-300 mt-1.5\">" + (state.user.bio || "") + "</p></div>" +
    "<div class=\"bg-[#14141c] border border-white/10 rounded-2xl p-3.5 space-y-2\"><div class=\"flex justify-between text-xs\"><span class=\"font-bold text-white\">⚡ Total EXP</span><span class=\"font-extrabold text-rose-400\">" + state.user.exp.toLocaleString("id-ID") + " EXP</span></div><div class=\"w-full h-2.5 bg-[#0b0b0f] rounded-full overflow-hidden\"><div class=\"h-full bg-rose-600\" style=\"width:" + expInfo.percent + "%\"></div></div></div>" +
    adminPanel +
    "<button onclick=\"toggleDimTheme()\" class=\"w-full py-2.5 rounded-xl bg-[#16161f] border border-white/10 text-xs font-bold text-neutral-200\">🌓 Mode Layar: " + (state.dimTheme ? "Dim Malam" : "Hitam Pekat") + "</button>" +
    "<button onclick=\"toggleAdminRole()\" class=\"w-full py-2.5 rounded-xl bg-[#16161f] border border-white/10 text-xs font-bold text-rose-400\">" + (isAdmin() ? "🔒 Mode Admin Aktif (Klik untuk ke Member)" : "🔓 Aktifkan Akses Admin") + "</button>" +
    (isAdmin()
      ? "<button onclick=\"toggleMaintenanceMode()\" class=\"w-full py-2.5 rounded-xl bg-[#16161f] border border-white/10 text-xs font-bold " + (state.maintenanceMode ? "text-amber-400" : "text-neutral-300") + "\">🛠️ Maintenance Mode: " + (state.maintenanceMode ? "ON" : "OFF") + "</button>"
      : "") +
    "<button onclick=\"switchTab('pengaturan')\" class=\"w-full py-2.5 rounded-xl bg-[#16161f] border border-white/10 text-xs font-bold text-white\">⚙️ Pengaturan Akun &amp; Backup Data</button>" +
    "</div></div>"
  );
}

function saveProfileDetails(e) {
  e.preventDefault();
  const nameVal = document.getElementById("editProfileNameInput").value.trim();
  const userVal = document.getElementById("editProfileUserInput").value.trim();
  const bioVal = document.getElementById("editProfileBioInput").value.trim();
  if (nameVal) state.user.name = nameVal;
  if (userVal) state.user.username = userVal.startsWith("@") ? userVal : "@" + userVal;
  state.user.bio = bioVal;
  saveAuthSession();
  syncLeaderboardWithUser(true);
  updateHeaderExpBadge();
  showToast("✓ Profil berhasil disimpan");
  render();
}

function toggleAdminRole() {
  if (isAdmin()) {
    state.auth.role = "member";
    saveAuthSession();
    syncLeaderboardWithUser(true);
    updateHeaderExpBadge();
    render();
    showToast("Role diubah ke Member");
    return;
  }
  const code = prompt("Masukkan kode admin:");
  if (code === ADMIN_PASSCODE) {
    state.auth.isLoggedIn = true;
    state.auth.role = "admin";
    saveAuthSession();
    syncLeaderboardWithUser(true);
    updateHeaderExpBadge();
    render();
    showToast("✓ Akses Admin aktif");
  } else if (code !== null) {
    showToast("Kode admin salah");
  }
}

function exportBackupJson() {
  const payload = {
    exportedAt: new Date().toISOString(),
    exp: state.user.exp,
    bookmarks: state.bookmarks,
    history: state.history,
    readChapters: state.readChapters,
    userRatings: state.userRatings,
    commentsMap: state.commentsMap,
    seriesReactionsMap: state.seriesReactionsMap,
    chat: umumMessages,
    forum: forumPosts,
    leaderboard: leaderboardUsers
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "devilcomic-backup.json";
  a.click();
  URL.revokeObjectURL(url);
  showToast("✓ Backup JSON diunduh");
}

function importBackupJson(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const data = JSON.parse(e.target.result);
      if (typeof data.exp === "number") {
        state.user.exp = Math.max(0, data.exp);
        localStorage.setItem("dc_user_exp", String(state.user.exp));
      }
      if (Array.isArray(data.bookmarks)) { state.bookmarks = data.bookmarks; saveBookmarks(); }
      if (Array.isArray(data.history)) { state.history = data.history; localStorage.setItem("dc_history", JSON.stringify(state.history)); }
      if (Array.isArray(data.readChapters)) { state.readChapters = data.readChapters; localStorage.setItem("dc_read_chapters", JSON.stringify(state.readChapters)); }
      if (data.userRatings && typeof data.userRatings === "object") { state.userRatings = data.userRatings; saveUserRatings(); }
      if (data.commentsMap && typeof data.commentsMap === "object") { state.commentsMap = data.commentsMap; saveCommentsMap(); }
      if (data.seriesReactionsMap && typeof data.seriesReactionsMap === "object") { state.seriesReactionsMap = data.seriesReactionsMap; saveSeriesReactionsMap(); }
      if (Array.isArray(data.chat)) { umumMessages.length = 0; data.chat.forEach(function (x) { umumMessages.push(x); }); saveChatMessages(); }
      if (Array.isArray(data.forum)) { forumPosts.length = 0; data.forum.forEach(function (x) { forumPosts.push(x); }); saveForumPosts(); }
      if (Array.isArray(data.leaderboard)) { leaderboardUsers.length = 0; data.leaderboard.forEach(function (x) { leaderboardUsers.push(x); }); localStorage.setItem("dc_leaderboard", JSON.stringify(leaderboardUsers)); }
      updateHeaderExpBadge();
      render();
      showToast("✓ Backup JSON berhasil dipulihkan");
    } catch (_) {
      showToast("File backup tidak valid");
    }
  };
  reader.readAsText(file);
}

function renderPengaturan() {
  return (
    "<div class=\"p-4 space-y-4\">" +
    "<button onclick=\"switchTab('profil')\" class=\"text-xs font-bold text-rose-400\">← Kembali</button>" +
    "<h1 class=\"text-lg font-extrabold\">Pengaturan Akun &amp; Backup</h1>" +
    "<div class=\"bg-[#14141c] border border-white/10 rounded-2xl p-3.5 flex items-center justify-between\">" +
    "<div class=\"flex items-center gap-3\"><div class=\"relative w-12 h-12 rounded-full overflow-hidden bg-[#1c1c26]\"><img src=\"" + state.user.avatar + "\" class=\"w-full h-full object-cover\" /><div id=\"avatarUploadLoader\" class=\"hidden absolute inset-0 bg-black/75 flex items-center justify-center\"><div class=\"spinner w-5 h-5\"></div></div></div><div><p class=\"text-xs font-bold text-white\">Foto Profil</p><p class=\"text-[11px] text-neutral-400\">JPG, PNG, atau WebP</p></div></div>" +
    "<label class=\"cursor-pointer px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold\">Ganti<input type=\"file\" accept=\"image/*\" onchange=\"handleUploadWithLoading(event, 'avatar')\" class=\"hidden\" /></label>" +
    "</div>" +
    "<div class=\"bg-[#14141c] border border-white/10 rounded-2xl p-3.5 flex items-center justify-between\">" +
    "<div class=\"flex items-center gap-3\"><div class=\"relative w-16 h-10 rounded-lg overflow-hidden border border-white/10\" style=\"background: " + state.user.banner + "\"><div id=\"bannerUploadLoader\" class=\"hidden absolute inset-0 bg-black/75 flex items-center justify-center\"><div class=\"spinner w-5 h-5\"></div></div></div><div><p class=\"text-xs font-bold text-white\">Banner Profil</p><p class=\"text-[11px] text-neutral-400\">Rasio lebar 3:1</p></div></div>" +
    "<label class=\"cursor-pointer px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold\">Ganti<input type=\"file\" accept=\"image/*\" onchange=\"handleUploadWithLoading(event, 'banner')\" class=\"hidden\" /></label>" +
    "</div>" +
    "<div class=\"bg-[#14141c] border border-white/10 rounded-2xl p-3.5 space-y-2.5\">" +
    "<p class=\"text-xs font-extrabold text-white\">Akun Google</p>" +
    "<p class=\"text-[11px] text-neutral-400\">Status: " + (state.auth && state.auth.isLoggedIn ? (state.auth.provider === "google" ? "Terhubung Google (" + (state.auth.email || "") + ")" : "Masuk Lokal") : "Mode Tamu") + "</p>" +
    "<div class=\"flex gap-2\">" +
    "<button onclick=\"loginGoogle()\" class=\"flex-1 py-2.5 rounded-xl bg-white text-neutral-900 text-xs font-extrabold flex items-center justify-center gap-2\"><span>G</span><span>Login Google</span></button>" +
    (state.auth && state.auth.isLoggedIn ? "<button onclick=\"logoutSession()\" class=\"px-3.5 py-2.5 rounded-xl bg-[#1c1c26] border border-white/10 text-xs font-bold text-rose-400\">Keluar</button>" : "") +
    "</div></div>" +
    "<form onsubmit=\"saveProfileDetails(event)\" class=\"bg-[#14141c] border border-white/10 rounded-2xl p-3.5 space-y-2.5\">" +
    "<p class=\"text-xs font-extrabold text-white\">Informasi Profil</p>" +
    "<input id=\"editProfileNameInput\" type=\"text\" value=\"" + state.user.name + "\" placeholder=\"Nama Tampilan\" class=\"w-full bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white\" />" +
    "<input id=\"editProfileUserInput\" type=\"text\" value=\"" + state.user.username + "\" placeholder=\"@username\" class=\"w-full bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white\" />" +
    "<textarea id=\"editProfileBioInput\" rows=\"2\" placeholder=\"Bio singkat...\" class=\"w-full bg-[#16161f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white\">" + (state.user.bio || "") + "</textarea>" +
    "<button type=\"submit\" class=\"w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold\">Simpan Perubahan Profil</button>" +
    "</form>" +
    "<div class=\"bg-[#14141c] border border-white/10 rounded-2xl p-3.5 space-y-2.5\">" +
    "<p class=\"text-xs font-extrabold text-white\">Backup &amp; Restore Data (JSON)</p>" +
    "<div class=\"flex gap-2\">" +
    "<button onclick=\"exportBackupJson()\" class=\"flex-1 py-2 rounded-xl bg-white/10 text-xs font-bold text-white\">Export JSON</button>" +
    "<label class=\"flex-1 py-2 rounded-xl bg-rose-600 text-xs font-bold text-white text-center cursor-pointer\">Import JSON<input type=\"file\" accept=\"application/json\" onchange=\"importBackupJson(event)\" class=\"hidden\" /></label>" +
    "</div></div></div>"
  );
}

function handleUploadWithLoading(event, type) {
  const file = event.target.files[0];
  if (!file) return;
  const loader = document.getElementById(type === "avatar" ? "avatarUploadLoader" : "bannerUploadLoader");
  if (loader) loader.classList.remove("hidden");

  const reader = new FileReader();
  reader.onload = function (e) {
    setTimeout(function () {
      if (type === "avatar") {
        state.user.avatar = e.target.result;
        saveAuthSession();
        syncLeaderboardWithUser(true);
        syncHeaderAvatar();
        showToast("✓ Foto profil diperbarui");
      } else {
        state.user.banner = "url('" + e.target.result + "') center/cover no-repeat";
        localStorage.setItem("dc_user_banner", state.user.banner);
        showToast("✓ Banner profil diperbarui");
      }
      render();
    }, 600);
  };
  reader.readAsDataURL(file);
}

function renderLeaderboard() {
  return (
    "<div class=\"p-4 space-y-3\">" +
    "<div class=\"flex items-center justify-between\"><div class=\"flex items-center gap-2\"><button onclick=\"switchTab('komunitas')\" class=\"text-xs font-bold text-rose-400\">← Kembali</button>" + renderSyncBadge() + "</div>" + (isAdmin() && leaderboardUsers.length ? "<button onclick=\"resetLeaderboard()\" class=\"text-xs font-bold text-neutral-400\">Reset 0</button>" : "") + "</div>" +
    "<h1 class=\"text-lg font-extrabold\">🏆 Top EXP Leaderboard</h1>" +
    (leaderboardUsers.length === 0
      ? "<div class=\"py-12 text-center text-xs text-neutral-500 bg-[#14141c] rounded-2xl border border-white/[0.07]\">Leaderboard masih 0. Dapatkan EXP untuk masuk peringkat!</div>"
      : leaderboardUsers.map(function (u, i) {
          return "<div class=\"flex items-center justify-between bg-[#14141c] border border-white/10 p-3 rounded-2xl\"><div class=\"flex items-center gap-3\"><span class=\"text-xs font-extrabold text-rose-400\">#" + (i + 1) + "</span><img src=\"" + u.avatar + "\" class=\"w-9 h-9 rounded-full\" /><div><p class=\"text-xs font-bold text-white\">" + u.name + (u.role === "admin" ? " [ADMIN]" : "") + "</p><p class=\"text-[10px] text-neutral-500\">Lv. " + u.level + "</p></div></div><span class=\"text-xs font-extrabold text-rose-400\">⚡ " + Number(u.exp || 0).toLocaleString("id-ID") + " EXP</span></div>";
        }).join("")) +
    "</div>"
  );
}

function resetLeaderboard() {
  if (!isAdmin()) return;
  leaderboardUsers.length = 0;
  localStorage.setItem("dc_leaderboard", "[]");
  pushRealtimeSync("leaderboard_reset", {});
  render();
  showToast("Leaderboard direset ke 0");
}

// === STICKER MODAL & CUSTOM CREATOR ===
let customStickerDataUrl = "https://api.dicebear.com/9.x/fun-emoji/svg?seed=ShockedChibi&backgroundColor=262626";

function openStickerModal(target) {
  state.stickerTarget = target;
  const modal = document.getElementById("stickerModal");
  if (modal) modal.classList.remove("hidden");
  switchStickerTab("list");
  renderStickerGrid();
  renderPresetChars();
}

function closeStickerModal() {
  const modal = document.getElementById("stickerModal");
  if (modal) modal.classList.add("hidden");
}

function switchStickerTab(mode) {
  const isList = mode === "list";
  document.getElementById("stickerListPanel").classList.toggle("hidden", !isList);
  document.getElementById("stickerCreatePanel").classList.toggle("hidden", isList);
  document.getElementById("tabStickerList").className = isList
    ? "py-2 rounded-lg text-xs font-bold bg-rose-600 text-white"
    : "py-2 rounded-lg text-xs font-bold text-neutral-400";
  document.getElementById("tabStickerCreate").className = !isList
    ? "py-2 rounded-lg text-xs font-bold bg-rose-600 text-white"
    : "py-2 rounded-lg text-xs font-bold text-neutral-400";
}

function renderStickerGrid() {
  const panel = document.getElementById("stickerListPanel");
  if (!panel) return;
  panel.innerHTML = stickerLibrary.map(function (s) {
    return "<button onclick=\"selectSticker('" + s.img + "')\" class=\"bg-[#1c1c26] border border-white/10 rounded-2xl p-2 flex flex-col items-center gap-1\"><img src=\"" + s.img + "\" class=\"w-16 h-16 rounded-xl object-cover\" /><span class=\"text-[10px] text-neutral-300 truncate w-full text-center\">" + s.label + "</span></button>";
  }).join("");
}

function renderPresetChars() {
  const row = document.getElementById("presetCharRow");
  if (!row) return;
  row.innerHTML = stickerLibrary.slice(0, 6).map(function (s) {
    return "<button type=\"button\" onclick=\"setPresetStickerImg('" + s.img + "')\" class=\"w-12 h-12 rounded-xl overflow-hidden border border-white/15 flex-shrink-0\"><img src=\"" + s.img + "\" class=\"w-full h-full object-cover\" /></button>";
  }).join("");
}

function setPresetStickerImg(url) {
  customStickerDataUrl = url;
  document.getElementById("customStickerPreview").src = url;
}

function handleCustomStickerFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function (ev) {
    customStickerDataUrl = ev.target.result;
    document.getElementById("customStickerPreview").src = customStickerDataUrl;
  };
  reader.readAsDataURL(file);
}

function updateStickerCaption(val) {
  const el = document.getElementById("customStickerCaptionOverlay");
  if (!el) return;
  el.textContent = val;
  el.style.display = val.trim() ? "block" : "none";
}

function saveAndUseCustomSticker() {
  const caption = document.getElementById("customStickerText").value.trim() || "Custom Stiker";
  const newStk = { id: "stk_" + Date.now(), label: caption, img: customStickerDataUrl };
  stickerLibrary.unshift(newStk);
  localStorage.setItem("dc_custom_stickers", JSON.stringify(stickerLibrary));
  showToast("✓ Stiker custom ditambahkan!");
  selectSticker(newStk.img);
}

function openReactionPickerForPost(postId) {
  state.reactTargetPostId = postId;
  openStickerModal("reactForum");
}

function selectSticker(imgUrl) {
  closeStickerModal();
  if (state.stickerTarget === "forumPost") {
    state.pendingForumSticker = imgUrl;
    const box = document.getElementById("forumAttachedStickerBox");
    const img = document.getElementById("forumAttachedStickerImg");
    if (img) img.src = imgUrl;
    if (box) { box.classList.remove("hidden"); box.classList.add("flex"); }
  } else if (state.stickerTarget === "reactForum" && state.reactTargetPostId) {
    const post = forumPosts.find(function (p) { return p.id === state.reactTargetPostId; });
    if (post) {
      post.reactions = post.reactions || [];
      post.reactions.push({ id: "fr_" + Date.now(), img: imgUrl, count: 1, active: true });
      saveForumPosts();
      pushRealtimeSync("forum_update", post);
      render();
    }
  } else if (state.stickerTarget === "reactPengumuman") {
    pengumumanReactions.push({ id: "pr_" + Date.now(), img: imgUrl, count: 1, active: true });
    savePengumumanReactions();
    pushRealtimeSync("pengumuman_reactions", pengumumanReactions);
    render();
  } else {
    state.activeTab = "komunitas";
    state.activeChannel = "umum";
    const info = getExpLevelInfo(state.user.exp);
    const msgObj = {
      id: "m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      user: state.user.name,
      badge: isAdmin() ? "ADMIN • LV." + info.level : "LV." + info.level,
      avatar: state.user.avatar,
      time: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      text: "",
      sticker: imgUrl
    };
    umumMessages.push(msgObj);
    saveChatMessages();
    pushRealtimeSync("chat_send", msgObj);
    addUserExp(5, "Stiker Chat");
    render();
  }
}

function toggleForumReaction(postId, reactId) {
  const post = forumPosts.find(function (p) { return p.id === postId; });
  if (!post || !Array.isArray(post.reactions)) return;
  const r = post.reactions.find(function (x) { return x.id === reactId; });
  if (!r) return;
  r.active = !r.active;
  r.count += r.active ? 1 : -1;
  saveForumPosts();
  pushRealtimeSync("forum_update", post);
  render();
}

function togglePengumumanReaction(reactId) {
  const r = pengumumanReactions.find(function (x) { return x.id === reactId; });
  if (!r) return;
  r.active = !r.active;
  r.count += r.active ? 1 : -1;
  savePengumumanReactions();
  pushRealtimeSync("pengumuman_reactions", pengumumanReactions);
  render();
}

function openForumModal() { document.getElementById("createForumModal").classList.remove("hidden"); }
function closeForumModal() { document.getElementById("createForumModal").classList.add("hidden"); }
function clearForumSticker() {
  state.pendingForumSticker = null;
  const box = document.getElementById("forumAttachedStickerBox");
  if (box) { box.classList.add("hidden"); box.classList.remove("flex"); }
}
function submitForumPost() {
  const titleEl = document.getElementById("forumTitleInput");
  const bodyEl = document.getElementById("forumBodyInput");
  const catEl = document.getElementById("forumCategoryInput");
  const title = titleEl ? titleEl.value.trim() : "";
  const body = bodyEl ? bodyEl.value.trim() : "";
  const category = catEl ? catEl.value : "Umum";
  if (!title) { showToast("Isi judul diskusi dulu!"); return; }
  const info = getExpLevelInfo(state.user.exp);
  const newPost = {
    id: "fp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    author: state.user.name,
    badge: isAdmin() ? "ADMIN • LV." + info.level : "LV." + info.level,
    avatar: state.user.avatar,
    category: category,
    time: "Baru saja",
    title: title,
    body: body || "Diskusi baru di forum DEVILCOMIC.",
    sticker: state.pendingForumSticker,
    commentsCount: 0,
    reactions: [
      { id: "fr_" + Date.now(), img: "https://api.dicebear.com/9.x/adventurer/svg?seed=BlueGirl&backgroundColor=1e3a8a", count: 1, active: true }
    ]
  };
  forumPosts.unshift(newPost);
  saveForumPosts();
  pushRealtimeSync("forum_create", newPost);
  if (titleEl) titleEl.value = "";
  if (bodyEl) bodyEl.value = "";
  clearForumSticker();
  closeForumModal();
  state.komunitasSubTab = "forum";
  addUserExp(25, "Posting Forum");
  render();
}

// === DROPDOWN, NOTIFIKASI & TOAST ===
function toggleProfileDropdown() {
  updateHeaderExpBadge();
  document.getElementById("profileDropdown").classList.toggle("hidden");
}
function closeDropdown() {
  document.getElementById("profileDropdown").classList.add("hidden");
}
function openNotifSheet() {
  const body = document.getElementById("notifListBody");
  if (body) {
    const items = [];
    if (state.history.length) {
      const latest = state.history[0];
      items.push(
        "<div class=\"flex items-center justify-between bg-[#1c1c26] p-3 rounded-2xl\">" +
        "<div class=\"pr-2\"><p class=\"text-xs font-bold text-white\">Lanjut baca " + latest.title + "</p><span class=\"text-[11px] text-rose-400\">" + (latest.lastChapter || "Terakhir dibaca") + "</span></div>" +
        "<button onclick=\"closeNotifSheet(); openSeries('" + latest.id + "')\" class=\"px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold\">Buka</button>" +
        "</div>"
      );
    }
    items.push(
      "<div class=\"flex items-center justify-between bg-[#1c1c26] p-3 rounded-2xl\">" +
      "<div class=\"pr-2\"><p class=\"text-xs font-bold text-white\">Kanal Komunitas &amp; Pengumuman</p><span class=\"text-[11px] text-neutral-400\">Cek update terbaru &amp; diskusi member</span></div>" +
      "<button onclick=\"closeNotifSheet(); openChannel('pengumuman')\" class=\"px-3 py-1.5 rounded-lg bg-white/10 text-white text-xs font-bold\">Lihat</button>" +
      "</div>"
    );
    body.innerHTML = items.join("");
  }
  document.getElementById("notifModal").classList.remove("hidden");
}
function closeNotifSheet() {
  document.getElementById("notifModal").classList.add("hidden");
}
function openSearchModal() { switchTab("komik"); }
function showToast(msg) {
  const t = document.getElementById("toastBox");
  if (!t) return;
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(function () { t.classList.add("hidden"); }, 2400);
}

// Keyboard Shortcuts Reader
document.addEventListener("keydown", function (e) {
  if (state.activeTab !== "reader") return;
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
  if (e.key === "ArrowLeft") {
    if (state.readerMode === "page") stepReaderPage(-1);
    else stepChapter("prev");
  } else if (e.key === "ArrowRight") {
    if (state.readerMode === "page") stepReaderPage(1);
    else stepChapter("next");
  } else if (e.key === "f" || e.key === "F") {
    state.readerFitWidth = !state.readerFitWidth;
    render();
  }
});

// INIT
syncHeaderAvatar();
render();
syncLeaderboardWithUser(false);
updateHeaderExpBadge();
updateBottomNav();
loadComicsFromApi({ type: "ALL", page: 1 });

setInterval(function () {
  if (state.activeTab === "komunitas" || state.activeTab === "leaderboard") {
    pullRealtimeSync(true);
  }
}, 4000);

pullRealtimeSync(false).then(function () {
  syncLeaderboardWithUser(true);
});
