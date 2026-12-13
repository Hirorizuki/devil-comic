function decodeJwtPayload(token) {
  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map(function (c) {
          return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        })
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch (_) {
    return null;
  }
}

function handleGoogleCredentialResponse(response) {
  const payload = decodeJwtPayload(response && response.credential ? response.credential : '');
  const fullName = (payload && payload.name) || 'Pengguna Google';
  const email = (payload && payload.email) || 'google.user@gmail.com';
  const picture =
    (payload && payload.picture) ||
    'https://api.dicebear.com/9.x/adventurer/svg?seed=' + encodeURIComponent(fullName) + '&backgroundColor=1e1b2e';

  const handle =
    email.split('@')[0].replace(/[^a-z0-9._]/gi, '').toLowerCase() || 'google.member';

  state.auth.isLoggedIn = true;
  state.auth.provider = 'google';
  state.auth.email = email;
  state.user.name = fullName;
  state.user.username = '@' + handle;
  state.user.avatar = picture;

  saveAuthSession();
  const hdr = document.getElementById('headerAvatarImg');
  if (hdr) hdr.src = state.user.avatar;
  updateHeaderExpBadge();
  closeAuthModal();
  addUserExp(20, 'Login Google');
  render();
  showToast('✓ Masuk dengan Google sebagai ' + state.user.name);
}

function initGoogleIdentityButton() {
  const notice = document.getElementById('googleClientNotice');
  const mount = document.getElementById('googleBtnMount');

  if (!GOOGLE_CLIENT_ID) {
    if (notice) {
      notice.textContent = 'GOOGLE_CLIENT_ID belum diisi di js/data.js (menggunakan simulasi Google bila tombol diklik).';
    }
    return;
  }

  if (notice) {
    notice.textContent = 'Google Sign-In aktif';
  }

  if (window.google && window.google.accounts && window.google.accounts.id && mount) {
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: handleGoogleCredentialResponse
    });
    mount.innerHTML = '';
    window.google.accounts.id.renderButton(mount, {
      theme: 'filled_black',
      size: 'large',
      width: 320
    });
  }
}

function triggerGoogleSignIn() {
  if (GOOGLE_CLIENT_ID && window.google && window.google.accounts && window.google.accounts.id) {
    window.google.accounts.id.prompt();
    return;
  }

  // Fallback simulasi Google saat GOOGLE_CLIENT_ID kosong
  state.auth.isLoggedIn = true;
  state.auth.provider = 'google';
  state.auth.email = 'devilcry.google@gmail.com';
  state.user.name = 'Devil Cry';
  state.user.username = '@devilcry.google';
  state.user.avatar = 'https://api.dicebear.com/9.x/adventurer/svg?seed=GoogleDevil&backgroundColor=1e1b2e';

  saveAuthSession();
  const hdr = document.getElementById('headerAvatarImg');
  if (hdr) hdr.src = state.user.avatar;
  updateHeaderExpBadge();
  closeAuthModal();
  addUserExp(20, 'Login Google');
  render();
  showToast('✓ Masuk dengan akun Google');
}

function openAuthModal(mode) {
  const modal = document.getElementById('authModal');
  if (!modal) return;
  const titleEl = document.getElementById('authModalTitle');
  if (titleEl) {
    titleEl.textContent = mode === 'register' ? 'Daftar Akun DevilComic' : 'Masuk ke DevilComic';
  }
  modal.classList.remove('hidden');
  initGoogleIdentityButton();
}

function closeAuthModal() {
  const modal = document.getElementById('authModal');
  if (modal) modal.classList.add('hidden');
}

function handleLoginSubmit(event) {
  event.preventDefault();
  const nameInput = document.getElementById('authNameInput');
  const emailInput = document.getElementById('authEmailInput');

  const rawName = (nameInput && nameInput.value.trim()) || 'Devil Cry';
  const rawEmail = (emailInput && emailInput.value.trim()) || 'devilcry@devilcomic.local';
  const handleBase =
    rawName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '') || 'user';

  state.auth.isLoggedIn = true;
  state.auth.provider = 'local';
  state.auth.email = rawEmail;
  state.user.name = rawName;
  state.user.username = '@' + handleBase;
  state.user.avatar =
    'https://api.dicebear.com/9.x/adventurer/svg?seed=' +
    encodeURIComponent(rawName) +
    '&backgroundColor=1e1b2e';

  saveAuthSession();
  const hdr = document.getElementById('headerAvatarImg');
  if (hdr) hdr.src = state.user.avatar;
  updateHeaderExpBadge();
  closeAuthModal();
  addUserExp(15, 'Login Akun');
  render();
  showToast('✓ Masuk sebagai ' + state.user.name);
}

function logoutAccount() {
  state.auth.isLoggedIn = false;
  saveAuthSession();
  updateHeaderExpBadge();
  closeDropdown();
  render();
  showToast('Kamu telah keluar dari akun');
}

function renderAuthStatusCard() {
  if (state.auth && state.auth.isLoggedIn) {
    const badge = state.auth.provider === 'google' ? 'Google Account' : 'Akun Lokal';
    return (
      '<div class="bg-[#14141c] border border-emerald-500/30 rounded-2xl p-3 flex items-center justify-between gap-2">' +
      '<div class="min-w-0">' +
      '<p class="text-xs font-extrabold text-emerald-400">● ' + badge + '</p>' +
      '<p class="text-[11px] text-neutral-400 truncate">' + (state.auth.email || state.user.username) + '</p>' +
      '</div>' +
      '<div class="flex items-center gap-1.5 flex-shrink-0">' +
      '<button onclick="openAuthModal(\'login\')" class="px-2.5 py-1.5 rounded-xl bg-white/10 text-xs font-bold text-white">Ganti</button>' +
      '<button onclick="logoutAccount()" class="px-2.5 py-1.5 rounded-xl bg-rose-600/20 border border-rose-500/40 text-xs font-bold text-rose-400">Keluar</button>' +
      '</div>' +
      '</div>'
    );
  }

  return (
    '<div class="bg-[#14141c] border border-rose-500/30 rounded-2xl p-3.5 space-y-2.5">' +
    '<p class="text-xs font-extrabold text-white">Kamu sedang dalam Mode Tamu</p>' +
    '<p class="text-[11px] text-neutral-400">Masuk dengan Google atau akun profil untuk menyimpan progres EXP dan identitas.</p>' +
    '<button onclick="openAuthModal(\'login\')" class="w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold">Masuk / Google</button>' +
    '</div>'
  );
}
