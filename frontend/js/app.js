import { api } from "./api.js?v=10";

const app = document.querySelector("#app");
const dialogRoot = document.querySelector("#dialog-root");
const toastRegion = document.querySelector("#toast-region");

const categories = ["Elektronik", "Cüzdan", "Öğrenci Kartı", "Anahtar", "Çanta", "Giyim", "Diğer"];
const faculties = ["İİBF", "Mühendislik Fakültesi", "Edebiyat Fakültesi", "Tıp Fakültesi", "Merkez Kampüs", "Merkez Kütüphane", "Diğer"];
const colors = ["Siyah", "Beyaz", "Gri", "Lacivert", "Mavi", "Kırmızı", "Bordo", "Yeşil", "Sarı", "Turuncu", "Kahverengi", "Bej", "Mor", "Pembe", "Çok Renkli / Diğer"];
const CLAIM_THRESHOLD = 60;
const state = {
  user: null,
  loginRole: "student",
  authView: "login",
  page: "dashboard",
  filters: { query: "", category: "", faculty: "", dateFrom: "", dateTo: "" },
  photos: { lost: "", found: "" },
};

const iconPaths = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  box: '<path d="m4 7 8-4 8 4-8 4z"/><path d="M4 7v10l8 4 8-4V7M12 11v10"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
  shield: '<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11"/><path d="m9 12 2 2 4-4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
  sparkle: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z"/>',
  logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/>',
  wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 14h2"/>',
  headphones: '<path d="M3 14v-3a9 9 0 0 1 18 0v3"/><rect x="3" y="13" width="4" height="7" rx="2"/><rect x="17" y="13" width="4" height="7" rx="2"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
  bag: '<path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  camera: '<path d="M14 5h-4L8 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>',
  filter: '<path d="M4 7h16M7 12h10m-7 5h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>',
};

function icon(name, extraClass = "") {
  return `<svg class="icon ${extraClass}" viewBox="0 0 24 24" aria-hidden="true">${iconPaths[name] || iconPaths.box}</svg>`;
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatDate(value, includeTime = true) {
  if (!value) return "Tarih belirtilmedi";
  const options = includeTime
    ? { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "long", year: "numeric" };
  return new Intl.DateTimeFormat("tr-TR", options).format(new Date(value));
}

function localDateTimeValue() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function initials(name = "") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toLocaleUpperCase("tr");
}

function roleTitle(role) {
  return role === "student" ? "Öğrenci" : "Güvenlik Personeli";
}

function showToast(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.innerHTML = `${icon(type === "error" ? "info" : "check")}<span>${escapeHtml(message)}</span>`;
  toastRegion.append(toast);
  window.setTimeout(() => toast.remove(), 4200);
}

function showLogin() {
  const student = state.loginRole === "student";
  const registering = student && state.authView === "register";
  app.innerHTML = `
    <main class="login-page">
      <section class="login-hero">
        <div class="brand-lockup">
          <img class="brand-logo" src="./assets/deu-logo.png" alt="Dokuz Eylül Üniversitesi logosu">
          <div><p class="brand-name">Kayıp-Buluntu</p><p class="brand-caption">Dokuz Eylül Üniversitesi</p></div>
        </div>
        <div class="hero-copy">
          <h1>Kampüs yaşamınızı <span>kolaylaştırıyoruz.</span></h1>
          <p>Dokuz Eylül Üniversitesi Kayıp Eşya Platformu</p>
        </div>
        <div class="hero-points">
          <div class="hero-point">${icon("search")}<strong>Kolayca keşfet</strong><span>Aktif bulunan eşyalara göz at.</span></div>
          <div class="hero-point">${icon("sparkle")}<strong>Akıllı eşleşme</strong><span>Benzer kayıtları öncelikli gör.</span></div>
          <div class="hero-point">${icon("shield")}<strong>Güvenli teslim</strong><span>Tek kullanımlık kodla teslim al.</span></div>
        </div>
      </section>

      <section class="login-card" aria-labelledby="login-title">
        <p class="eyebrow">DEÜ · Kayıp eşya platformu</p>
      <h2 id="login-title">${registering ? "Öğrenci hesabı oluştur" : student ? "Hoş geldiniz" : "Güvenlik paneline giriş"}</h2>
      <p>${registering ? "DEÜ öğrenci e-postanızla kayıt olun." : student ? "Öğrenci hesabınızla devam edin ve kayıp eşya sürecinizi takip edin." : "Buluntu ilanlarını ve teslim işlemlerini yönetmek için giriş yapın."}</p>
        <div class="role-switch" role="group" aria-label="Giriş türü">
          <button type="button" data-action="login-role" data-role="student" aria-pressed="${student}">Öğrenci</button>
          <button type="button" data-action="login-role" data-role="staff" aria-pressed="${!student}">Güvenlik</button>
        </div>
      <form id="${registering ? "register-form" : "login-form"}" class="form-stack">
        ${registering ? `<label class="field">Ad soyad
          <input name="display_name" type="text" autocomplete="name" maxlength="120" placeholder="Adınız ve soyadınız" required>
        </label>` : ""}
        <label class="field">${student ? "DEÜ öğrenci e-postası" : "Yetkili e-posta adresi"}
          <input name="identity" type="email" autocomplete="${registering ? "email" : "username"}" placeholder="${student ? "ad.soyad@ogr.deu.edu.tr" : "yetkili@deu.edu.tr"}" required>
        </label>
          <label class="field">Şifre
          <input name="password" type="password" autocomplete="${registering ? "new-password" : "current-password"}" minlength="${registering ? 10 : 1}" maxlength="256" placeholder="${registering ? "En az 10 karakter" : "Şifrenizi girin"}" required>
          </label>
        <div id="${registering ? "register-error" : "login-error"}" class="form-error hidden" role="alert"></div>
        <button type="submit" class="button button-primary button-full">${registering ? "Kayıt ol" : student ? "Öğrenci olarak giriş yap" : "Güvenlik paneline gir"} ${icon("arrow")}</button>
        </form>
      ${student && api.mode === "remote" ? `<p class="auth-switch">${registering ? "Zaten hesabınız var?" : "Hesabınız yok mu?"} <button type="button" class="text-button" data-action="auth-view" data-view="${registering ? "login" : "register"}">${registering ? "Giriş yapın" : "Kayıt olun"}</button></p>` : ""}
      <p class="login-footnote">${api.mode === "remote" ? "Giriş ve öğrenci kaydı sunucu üzerinden doğrulanır." : "Giriş ve kayıt için sunucu bağlantısı gereklidir."}</p>
      </section>
    </main>`;
}

function studentNavigation() {
  return [
    { label: "GENEL", links: [{ id: "dashboard", label: "Ana sayfa", icon: "home" }] },
    { label: "EŞYA İŞLEMLERİ", links: [
      { id: "report-lost", label: "Kayıp eşya bildir", icon: "plus" },
      { id: "found", label: "Bulunan eşyalar", icon: "search" },
      { id: "my-reports", label: "İlanlarım", icon: "file" },
    ] },
    { label: "TAKİP", links: [
      { id: "matches", label: "Eşleşmeler", icon: "sparkle" },
      { id: "claims", label: "Teslim taleplerim", icon: "box" },
      { id: "notifications", label: "Bildirimler", icon: "bell" },
    ] },
  ];
}

function staffNavigation() {
  return [
    { label: "GENEL", links: [{ id: "dashboard", label: "Genel görünüm", icon: "home" }] },
    { label: "BULUNTU YÖNETİMİ", links: [
      { id: "add-found", label: "Buluntu ilanı ekle", icon: "plus" },
      { id: "inventory", label: "Aktif ilanlar", icon: "box" },
      { id: "delivered", label: "Teslim Edilen İlanlar", icon: "check" },
      { id: "staff-matches", label: "Olası eşleşmeler", icon: "sparkle" },
    ] },
    { label: "TESLİM", links: [
      { id: "pending-claims", label: "Teslim talepleri", icon: "file" },
      { id: "verify", label: "Kod doğrulama", icon: "shield" },
    ] },
  ];
}

function renderShell(content) {
  const user = state.user;
  const groups = user.role === "student" ? studentNavigation() : staffNavigation();
  const activeRole = user.role === "student" ? "Öğrenci Paneli" : "Güvenlik Paneli";
  return `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand-lockup">
          <img class="brand-logo" src="./assets/deu-logo.png" alt="Dokuz Eylül Üniversitesi logosu">
          <div><p class="brand-name">Kayıp-Buluntu</p><p class="brand-caption">Kampüs hizmetleri</p></div>
        </div>
        <nav class="sidebar-nav" aria-label="Ana menü">
          ${groups.map((group) => `<div class="sidebar-label">${group.label}</div>${group.links.map((link) => `
            <button type="button" class="nav-link ${state.page === link.id ? "active" : ""}" data-action="navigate" data-page="${link.id}" ${state.page === link.id ? 'aria-current="page"' : ""}>
              ${icon(link.icon)}<span>${link.label}</span>
              ${link.id === "notifications" && user.role === "student" ? `<span class="nav-count" id="nav-unread"></span>` : ""}
            </button>`).join("")}`).join("")}
        </nav>
        <div class="sidebar-spacer"></div>
        <div class="sidebar-user">
          <div class="avatar">${escapeHtml(initials(user.name))}</div>
          <div class="sidebar-user-copy"><div class="sidebar-user-name">${escapeHtml(user.name)}</div><div class="sidebar-user-role">${activeRole}</div></div>
        </div>
        <button type="button" class="nav-link sidebar-logout" data-action="logout">${icon("logout")}<span>Güvenli çıkış</span></button>
      </aside>
      <div class="main-area">
        <header class="topbar">
          <div class="topbar-left">
            <div class="mobile-brand"><div class="brand-mark">DEÜ</div><div><div class="brand-name">Kayıp-Buluntu</div></div></div>
            <span class="topbar-date">${new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long" }).format(new Date())}</span>
          </div>
          <div class="topbar-actions">
            <span class="topbar-chip">${icon(user.role === "student" ? "user" : "shield", "icon-sm")} ${activeRole}</span>
            ${user.role === "student" ? `<div class="notification-anchor">
              <button type="button" class="notification-trigger" data-action="toggle-notifications" aria-label="Olası eşleşme bildirimlerini aç" aria-expanded="false">
                ${icon("bell")}<span class="notification-badge" id="topbar-unread"></span>
              </button>
              <aside class="notification-drawer hidden" id="notification-drawer" aria-label="Olası eşleşmeler">
                <div class="drawer-heading"><div><strong>Olası eşleşmeler</strong><span>Size önerilen buluntular</span></div><button type="button" class="drawer-close" data-action="close-notifications" aria-label="Paneli kapat">${icon("close", "icon-sm")}</button></div>
                <div class="drawer-content" id="notification-drawer-content">${emptyState("Yükleniyor", "Eşleşmeler getiriliyor.", "sparkle")}</div>
              </aside>
            </div>` : ""}
            <div class="topbar-profile"><div class="avatar">${escapeHtml(initials(user.name))}</div><div><div class="topbar-profile-name">${escapeHtml(user.name)}</div><div class="topbar-profile-role">${user.role === "student" ? "Öğrenci hesabı" : "Yetkili personel"}</div></div></div>
            <button type="button" class="button button-ghost topbar-logout" data-action="logout" aria-label="Çıkış yap">${icon("logout")}</button>
          </div>
        </header>
        <main class="page-content">${content}<footer class="page-footer">DEÜ Kayıp-Buluntu · ${api.mode === "remote" ? "FastAPI servisi" : "Sunucu bağlantısı yok"} · Eşleşme puanı kesin sahiplik anlamına gelmez.</footer></main>
      </div>
    </div>`;
}

function pageHeading(title, description, action = "") {
  return `<div class="page-heading"><div><p class="eyebrow">${state.user.role === "student" ? "ÖĞRENCİ PANELİ" : "GÜVENLİK PANELİ"}</p><h1>${title}</h1><p>${description}</p></div>${action ? `<div class="page-actions">${action}</div>` : ""}</div>`;
}

function statCard(label, value, iconName, tone = "") {
  return `<div class="stat-card"><div class="stat-icon ${tone}">${icon(iconName)}</div><div><span class="stat-value">${value}</span><span class="stat-label">${label}</span></div></div>`;
}

function actionCard(title, description, iconName, page, tone = "") {
  return `<button type="button" class="action-card" data-action="navigate" data-page="${page}"><span class="action-icon ${tone}">${icon(iconName)}</span><strong>${title}</strong><span>${description}</span></button>`;
}

function renderDeliveryAnimation() {
  return `
    <div class="deu-delivery-visual" aria-hidden="true">
      <svg class="deu-delivery-scene" viewBox="0 0 360 200">
        <path d="M22 154h316" fill="none" stroke="#d8e0ec" stroke-width="2"/>
        <path d="M50 154V91h62v63M58 103h46M58 114h46M58 125h46" fill="#e9eef8" stroke="#ccd6e6" stroke-width="2"/>
        <path d="M244 154V78h57v76M252 91h41M252 102h41M252 113h41" fill="#edf1f7" stroke="#ccd6e6" stroke-width="2"/>
        <path d="M38 154h28M294 154h30" fill="none" stroke="#a9b8cb" stroke-width="3" stroke-linecap="round"/>
        <circle cx="181" cy="40" r="13" fill="#fff3d8"/>
        <path d="M176 40h10M181 35v10" stroke="#e9a326" stroke-width="2" stroke-linecap="round"/>

        <g class="deu-student">
          <path d="M92 105c-12 0-19 9-19 21v17h38v-17c0-12-7-21-19-21Z" fill="#4774b8"/>
          <path d="M75 111c-11 0-15 8-15 19v13h14" fill="#e9a326"/>
          <path d="M77 139h14l-2 16H76Z M97 139h14l6 16H99Z" fill="#263c5a"/>
          <circle cx="92" cy="91" r="14" fill="#e9b18c"/>
          <path d="M78 89c1-13 22-18 29-4l-1 7c-5-3-10-7-15-8-3 4-7 6-13 6Z" fill="#33445d"/>
          <path d="M105 115c9 4 14 10 18 17" fill="none" stroke="#e9b18c" stroke-width="6" stroke-linecap="round"/>
          <rect x="119" y="126" width="12" height="19" rx="3" fill="#263c5a"/>
          <rect x="122" y="129" width="6" height="11" rx="1.5" fill="#dcecff"/>
        </g>

        <g class="deu-guard">
          <path d="M269 103c-13 0-21 9-21 22v18h42v-18c0-13-8-22-21-22Z" fill="#31547f"/>
          <path d="M253 139h15l-1 16h-14Z M271 139h15l2 16h-15Z" fill="#263c5a"/>
          <circle cx="269" cy="89" r="14" fill="#e9b18c"/>
          <path d="M255 86c1-13 25-16 29-2v7h-5l-4-7c-5 3-12 4-20 2Z" fill="#33445d"/>
          <path d="M248 79h42l-4-8h-34Z" fill="#31547f"/>
          <path d="M252 114c-10 5-15 11-19 18" fill="none" stroke="#e9b18c" stroke-width="6" stroke-linecap="round"/>
        </g>

        <g class="deu-signal">
          <path d="M135 124c6-7 15-7 21 0M139 129c4-4 9-4 13 0" fill="none" stroke="#e9a326" stroke-width="2.5" stroke-linecap="round"/>
          <circle cx="145.5" cy="133" r="2" fill="#e9a326"/>
        </g>

        <g class="deu-code-badge">
          <rect x="123" y="59" width="112" height="28" rx="14" fill="#fff" stroke="#cbd7e8"/>
          <circle cx="138" cy="73" r="4.5" fill="#f0ad37"/>
          <text x="181" y="77" text-anchor="middle" fill="#263c5a" font-size="11" font-family="Arial, sans-serif" font-weight="700">DEU-XXXX</text>
        </g>

        <g class="deu-transfer-item">
          <rect x="215" y="124" width="20" height="16" rx="3" fill="#e9a326"/>
          <path d="M220 124v-4c0-6 10-6 10 0v4" fill="none" stroke="#c98617" stroke-width="2"/>
          <path d="M225 128v7" stroke="#fff4d8" stroke-width="2" stroke-linecap="round"/>
        </g>

        <g class="deu-delivered-badge">
          <rect x="135" y="95" width="100" height="28" rx="14" fill="#e5f6e9" stroke="#9edaae"/>
          <path d="m148 109 4 4 7-8" fill="none" stroke="#15803d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
          <text x="193" y="113" text-anchor="middle" fill="#166534" font-size="8" font-family="Arial, sans-serif" font-weight="700">TESLİM EDİLDİ</text>
        </g>
      </svg>
    </div>`;
}

async function renderStudentDashboard() {
  const dashboard = await api.getDashboard(state.user.id);
  return `
    <section class="welcome-banner">
      <div class="welcome-copy"><p class="eyebrow">Merhaba, ${escapeHtml(state.user.name.split(" ")[0])}</p><h1>Eşyalarınızı birlikte bulalım.</h1><p>Kayıp ilanlarınızı paylaşın, kampüsteki buluntuları inceleyin ve size önerilen eşleşmeleri kaçırmayın.</p></div>
      ${renderDeliveryAnimation()}
    </section>
    <section class="stats-grid" aria-label="Özet istatistikler">
      ${statCard("Açık kayıp ilanım", dashboard.lostCount, "file", "blue")}
      ${statCard("Eşleşme çifti", dashboard.matchCount, "sparkle")}
      ${statCard("Bekleyen teslim", dashboard.claimCount, "clock", "amber")}
      ${statCard("Aktif buluntu ilanı", dashboard.foundCount, "box", "green")}
    </section>
    <div class="section-heading"><div><h2>Hızlı işlemler</h2><p>En çok kullanılan işlemlere tek dokunuşla ulaşın.</p></div></div>
    <section class="action-grid">
      ${actionCard("Kayıp eşya bildir", "Eşyanızın bilgilerini ve son konumunu paylaşın.", "plus", "report-lost")}
      ${actionCard("Bulunan eşyalar", "Aktif ilanları filtreleyerek inceleyin.", "search", "found", "green")}
      ${actionCard("İlanlarım ve bildirimlerim", "İlan ve eşleşme durumlarını takip edin.", "bell", "matches", "amber")}
    </section>
    <div class="two-column">
      <section><div class="section-heading"><div><h2>Size önerilen eşleşmeler</h2><p>Benzerlik puanına göre sıralanır.</p></div><button class="text-link" data-action="navigate" data-page="matches">Tümünü gör ${icon("arrow", "icon-sm")}</button></div>
        ${dashboard.matches.length ? `<div class="match-list">${dashboard.matches.slice(0, 2).map((match) => renderMatchCard(match)).join("")}</div>` : emptyState("Henüz eşleşme yok", "Yeni buluntu ilanları eklendikçe burada görüntülenir.", "sparkle")}
      </section>
      <section><div class="section-heading"><div><h2>Son bulunanlar</h2><p>Kampüsten güncel ilanlar.</p></div></div>
        <div class="surface-card"><div class="quick-list">${dashboard.recentFound.slice(0, 3).map((item) => `<div class="quick-row"><div class="avatar">${icon(item.icon || "box", "icon-sm")}</div><div><strong>${escapeHtml(item.title)}</strong><span>${escapeHtml(item.faculty)} · ${formatDate(item.foundAt)}</span></div></div>`).join("")}</div></div>
      </section>
    </div>`;
}

async function renderStaffDashboard() {
  const dashboard = await api.getDashboard(state.user.id);
  const claims = await api.getPendingClaims();
  return `
    <section class="welcome-banner staff-welcome">
      <div class="welcome-copy"><p class="eyebrow">GÜVENLİK VE EŞYA YÖNETİMİ</p><h1>Kampüs buluntuları kontrolünüzde.</h1><p>Yeni buluntu kaydı oluşturun, olası eşleşmeleri gözden geçirin ve teslim sürecini güvenle tamamlayın.</p></div>
      ${renderDeliveryAnimation()}
    </section>
    <section class="stats-grid" aria-label="Özet istatistikler">
      ${statCard("Aktif buluntu ilanı", dashboard.foundCount, "box", "green")}
      ${statCard("Eşleşme çifti", dashboard.matchCount, "sparkle")}
      ${statCard("Bekleyen teslim talebi", dashboard.claimCount, "clock", "amber")}
      ${statCard("Açık kayıp ilanı", dashboard.lostCount, "file", "blue")}
    </section>
    <div class="section-heading"><div><h2>Hızlı işlemler</h2><p>Günlük işlemleriniz için kısayollar.</p></div></div>
    <section class="action-grid">
      ${actionCard("Buluntu ilanı ekle", "Fotoğraf ve eşya bilgilerini kaydedin.", "plus", "add-found")}
      ${actionCard("Aktif ilanları yönet", "Yayındaki buluntuları ve durumlarını görüntüleyin.", "box", "inventory", "green")}
      ${actionCard("Teslim kodu doğrula", "Tek kullanımlık kodla teslimatı tamamlayın.", "shield", "verify", "amber")}
    </section>
    <div class="section-heading"><div><h2>Bekleyen teslim talepleri</h2><p>Öğrencilerin teslim için oluşturduğu talepler.</p></div><button class="text-link" data-action="navigate" data-page="pending-claims">Tüm talepler ${icon("arrow", "icon-sm")}</button></div>
    ${claims.length ? `<div class="surface-card quick-list">${claims.slice(0, 3).map((claim) => `<div class="quick-row"><div class="avatar">${icon("clock", "icon-sm")}</div><div><strong>${escapeHtml(claim.found?.title || "Buluntu eşya")}</strong><span>${escapeHtml(claim.lost?.title || "")} · ${escapeHtml(claim.userName || (claim.userId === "student-demo" ? "Deniz Yılmaz" : "Öğrenci"))} · ${formatDate(claim.createdAt)}</span></div></div>`).join("")}</div>` : emptyState("Bekleyen talep yok", "Yeni teslim talepleri geldiğinde burada görünür.", "check")}`;
}

function emptyState(title, message, iconName = "box") {
  return `<div class="empty-state"><div class="empty-icon">${icon(iconName, "icon-lg")}</div><h3>${title}</h3><p>${message}</p></div>`;
}

function statusPill(status) {
  const labels = {
    ACTIVE: ["Aktif", "success"],
    OPEN: ["Açık", "success"],
    CLAIM_PENDING: ["Teslim talebi", "warning"],
    CLAIMED: ["Teslim bekliyor", "warning"],
    DELIVERED: ["Teslim edildi", "neutral"],
    PENDING: ["Bekliyor", "warning"],
    CANCELLED: ["İptal edildi", "neutral"],
  };
  const [label, tone] = labels[status] || [status, "neutral"];
  return `<span class="status-pill ${tone}">${label}</span>`;
}

function itemArt(item) {
  const image = item.image
    ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)} fotoğrafı">`
    : icon(item.icon || "box", "icon-lg");
  const tone = item.category === "Cüzdan" ? "tone-amber" : item.category === "Elektronik" ? "tone-blue" : "tone-green";
  return `<div class="item-art ${tone}">${image}</div>`;
}

function itemCard(item, options = {}) {
  const action = options.action || "view-found";
  const date = item.foundAt || item.lostAt;
  const canView = options.canView !== false;
  const canDelete = options.deleteAction && ["OPEN", "ACTIVE"].includes(item.status);
  return `
    <article class="item-card">
      ${itemArt(item)}
      <div class="item-body">
        <span class="item-category">${escapeHtml(item.category)}</span>
        <div class="item-title-row"><h3 class="item-title">${escapeHtml(item.title)}</h3>${statusPill(item.status)}</div>
        <p class="item-subtitle">${escapeHtml(item.features || item.description || "Açıklama eklenmemiş.")}</p>
        <div class="item-meta">
          <span>${icon("pin")} ${escapeHtml(item.faculty || item.location)}</span>
          <span>${icon("calendar")} ${formatDate(date)}</span>
        </div>
        ${canView || canDelete ? `<div class="item-actions">${canView ? `<button type="button" class="button button-secondary button-sm button-full" data-action="${action}" data-id="${item.id}">Detayları incele ${icon("arrow", "icon-sm")}</button>` : ""}${canDelete ? `<button type="button" class="button button-danger button-sm" data-action="${options.deleteAction}" data-id="${item.id}">Sil</button>` : ""}</div>` : ""}
      </div>
    </article>`;
}

function renderMatchCard(match, staff = false) {
  const foundTitle = match.found?.title || "Buluntu ilanı";
  const lostTitle = match.lost?.title || "Kayıp ilanı";
  const foundLocation = match.found?.faculty || match.found?.location || match.desk || "Konum belirtilmedi";
  const foundCategory = match.found?.category || match.lost?.category || "Eşleşme";
  const summary = match.found?.features || match.found?.description || "Kategori, konum ve zaman bilgileri benzerlik gösteriyor.";
  const foundPhoto = match.found?.image
    ? `<img class="match-list-photo" src="${escapeHtml(match.found.image)}" alt="${escapeHtml(foundTitle)} fotoğrafı">`
    : `<div class="match-list-photo-empty">${icon(match.found?.icon || "box", "icon-lg")}</div>`;
  return `
    <article class="match-card">
      <div class="match-visual">${foundPhoto}</div>
      <div class="match-main">
        <span class="match-category">${escapeHtml(foundCategory)}</span>
        <div class="match-title-row"><h3>${escapeHtml(foundTitle)}</h3><div class="match-score">${match.score}%<small>${matchLevelLabel(match.level)}</small></div></div>
        <p>${staff ? `Öğrenci ilanı: ${escapeHtml(lostTitle)}` : `“${escapeHtml(lostTitle)}” ilanınızla olası eşleşme`}</p>
        <div class="match-inline-meta"><span>${escapeHtml(foundLocation)}</span><span>${formatDate(match.found?.foundAt || match.lost?.lostAt)}</span></div>
        <p class="match-summary">${escapeHtml(summary)}</p>
      </div>
      <button type="button" class="button button-secondary button-sm" data-action="${staff ? "staff-match-detail" : "match-detail"}" data-id="${match.id}">İncele</button>
    </article>`;
}

function renderDetailedBreakdown(match) {
  const labels = [
    ["visual", "Fotoğraf görünüm benzerliği"],
    ["category", "Kategori uyumu"],
    ["color", "Renk benzerliği"],
    ["features", "Ayırt edici özellikler"],
    ["location", "Konum / fakülte yakınlığı"],
    ["time", "Tarih ve saat yakınlığı"],
  ];
  return `<div class="match-breakdown"><strong>Kriter bazlı puan kırılımı</strong>${labels.map(([key, label]) => {
    const component = match.breakdown?.[key] || { score: 0, max: 0, available: false, status: "missing" };
    return componentLine(label, component);
  }).join("")}<small>Fotoğraf puanı renk dağılımı ve genel desen benzerliğine dayanır; ürün kimliğini tanımaz.</small><div class="match-reliability">Veri kapsamı %${match.coverage ?? 0} · ${confidenceLabel(match.confidence)} güvenilirlik · ${matchLevelLabel(match.level)}</div>${renderMatchDiagnostics(match)}</div>`;
}

function matchLevelLabel(level) {
  return ({ very_strong: "Çok güçlü", strong: "Güçlü", possible: "Olası", weak: "Zayıf" })[level] || "Olası";
}

function confidenceLabel(confidence) {
  return ({ high: "Yüksek", medium: "Orta", low: "Düşük" })[confidence] || "Düşük";
}

function renderMatchDiagnostics(match) {
  const labels = {
    visual: "Görsel",
    category: "Kategori",
    color: "Renk",
    features: "Ayırt edici özellik",
    location: "Konum",
    time: "Tarih/saat",
  };
  const missing = (match.missingCriteria || []).map((key) => labels[key] || key);
  const mismatched = (match.mismatchedCriteria || []).map((key) => labels[key] || key);
  return `<div class="match-diagnostics"><span><strong>Eksik bilgi:</strong> ${escapeHtml(missing.length ? missing.join(", ") : "Yok")}</span><span><strong>Uyuşmayan:</strong> ${escapeHtml(mismatched.length ? mismatched.join(", ") : "Yok")}</span></div>`;
}

async function renderFoundPage() {
  const items = await api.getFoundItems(state.filters);
  return `
    ${pageHeading("Bulunan eşyalar", "Güvenlik tarafından yayımlanan aktif ilanları arayın ve filtreleyin.")}
    <div class="privacy-note">${icon("info")}<span>Bu listede yalnızca güvenlik tarafından yayımlanan buluntu ilanları yer alır. Öğrencilerin kayıp ilanları diğer öğrencilere açık değildir.</span></div>
    <form id="found-filter-form" class="filters-bar">
      <label class="field">İlanlarda ara<input name="query" type="search" value="${escapeHtml(state.filters.query)}" placeholder="Örn. siyah cüzdan"></label>
      <label class="field">Fakülte / bina<select name="faculty">${selectOptions(faculties, state.filters.faculty, "Tüm konumlar")}</select></label>
      <label class="field">Kategori<select name="category">${selectOptions(categories, state.filters.category, "Tüm kategoriler")}</select></label>
      <label class="field">Başlangıç tarihi<input name="dateFrom" type="date" value="${escapeHtml(state.filters.dateFrom)}"></label>
      <label class="field">Bitiş tarihi<input name="dateTo" type="date" value="${escapeHtml(state.filters.dateTo)}"></label>
      <button type="submit" class="button button-primary">${icon("filter", "icon-sm")} Filtrele</button>
    </form>
    <div class="inventory-meta"><span id="found-count">${items.length} aktif ilan</span><span>Son eklenenler önce gösterilir</span></div>
    <div id="found-results" class="item-grid">${renderItemGrid(items)}</div>`;
}

function selectOptions(items, selected, placeholder) {
  return `<option value="">${placeholder}</option>${items.map((item) => `<option value="${escapeHtml(item)}" ${selected === item ? "selected" : ""}>${escapeHtml(item)}</option>`).join("")}`;
}

function renderItemGrid(items) {
  return items.length
    ? items.map((item) => itemCard(item)).join("")
    : emptyState("İlan bulunamadı", "Filtreleri değiştirebilir veya daha sonra yeniden deneyebilirsiniz.", "search");
}

async function renderLostForm() {
  return `
    ${pageHeading("Kayıp eşya bildir", "Eşyanızla ilgili bilgileri paylaşın; benzer bir buluntu olduğunda size bildirim gösterelim.")}
    <section class="form-card">
      <div class="privacy-note">${icon("shield")}<span><strong>Gizlilik bilgilendirmesi</strong><br>Kayıp ilanınızı yalnızca siz ve yetkili güvenlik personeli görebilir. Diğer öğrenciler bu ilanı görüntüleyemez.</span></div>
      ${itemForm("lost")}
    </section>`;
}

async function renderFoundForm() {
  return `
    ${pageHeading("Buluntu ilanı oluştur", "Kampüste bulunan eşyayı kaydedin; eşleşmeler otomatik olarak kontrol edilir.")}
    <section class="form-card">
      <div class="privacy-note staff-note">${icon("info")}<span>İlan, kaydedildikten sonra öğrencilerin aktif bulunan eşyalar listesinde görünür.</span></div>
      ${itemForm("found")}
    </section>`;
}

function itemForm(mode) {
  const lost = mode === "lost";
  const title = lost ? "Eşya adı" : "Bulunan eşya";
  const dateLabel = lost ? "Kaybolduğu tarih ve yaklaşık saat" : "Bulunduğu tarih ve saat";
  return `
    <form id="${mode}-form" class="form-stack item-form">
      <div class="field-grid">
        <label class="field"> ${title}<input name="title" maxlength="120" placeholder="${lost ? "Örn. siyah deri cüzdan" : "Örn. beyaz kablosuz kulaklık"}" required></label>
        <label class="field">Kategori<select name="category" required>${selectOptions(categories, "", "Kategori seçin")}</select></label>
        <label class="field">Renk<select name="color">${selectOptions(colors, "", "Renk seçin")}</select></label>
        <label class="field">Fakülte / bina<select name="faculty" required>${selectOptions(faculties, "", "Konum seçin")}</select></label>
        <label class="field">Tam konum<input name="location" maxlength="160" placeholder="Örn. İİBF, zemin kat" required></label>
        <label class="field">${dateLabel}<input name="date" type="datetime-local" value="${localDateTimeValue()}" required></label>
        <label class="field field-wide">Ayırt edici özellikler<textarea name="features" maxlength="500" placeholder="Marka, desen, üzerindeki işaretler..."></textarea></label>
        <label class="field field-wide">Açıklama (isteğe bağlı)<textarea name="description" maxlength="1000" placeholder="Ek bilgi ekleyin"></textarea></label>
      </div>
      <div class="field">
        <span class="field">Fotoğraf (isteğe bağlı)</span>
        <label class="file-drop" for="${mode}-photo">${icon("camera")}<span><strong>Fotoğraf seçmek için dokunun</strong><span>JPG, PNG veya WebP · En fazla 5 MB</span></span></label>
        <input id="${mode}-photo" name="photo" type="file" accept="image/*" class="sr-only">
        <img id="${mode}-preview" class="photo-preview ${state.photos[mode] ? "" : "hidden"}" src="${state.photos[mode]}" alt="Seçilen fotoğrafın önizlemesi">
      </div>
      <div class="form-actions"><button type="submit" class="button button-primary">${icon("check")} ${lost ? "Kayıp ilanını oluştur" : "Buluntu ilanını yayımla"}</button><button type="reset" class="button button-secondary" data-action="reset-photo" data-mode="${mode}">Temizle</button></div>
    </form>`;
}

async function renderMyReports() {
  const reports = (await api.getMyReports(state.user.id)).sort((left, right) => {
    const deliveryOrder = Number(left.status === "DELIVERED") - Number(right.status === "DELIVERED");
    if (deliveryOrder) return deliveryOrder;
    return new Date(right.lostAt) - new Date(left.lostAt);
  });
  return `
    ${pageHeading("İlanlarım", "Oluşturduğunuz kayıp ilanlarının durumunu buradan takip edin.", `<button class="button button-primary" data-action="navigate" data-page="report-lost">${icon("plus")} Yeni ilan</button>`)}
    ${reports.length ? `<div class="item-grid">${reports.map((item) => itemCard(item, { action: "view-lost", deleteAction: "delete-lost" })).join("")}</div>` : emptyState("Henüz ilanınız yok", "Kayıp eşya bildirerek süreci başlatabilirsiniz.", "file")}`;
}

async function renderMatches() {
  const matches = await api.getMatches(state.user.id);
  return `
    ${pageHeading("Eşleşme bildirimleri", "Sistem, kayıp ilanlarınızı yeni buluntu kayıtlarıyla karşılaştırır.")}
    <div class="notice-banner">${icon("info")}<span>Yalnızca 40/100 ve üzeri puanlı eşleşmeler gösterilir. Puan eksik bilgileri tamamlanmış gibi saymaz; aynı buluntu ilanı birden fazla kayıp ilanıyla eşleşebilir. Benzerlik kesin sahiplik anlamına gelmez.</span></div>
    ${matches.length ? `<div class="match-list">${matches.map((match) => `
      <div class="match-result">${renderMatchCard(match)}
        <div class="match-action-row"><span>${escapeHtml(match.found?.faculty || "")} · ${formatDate(match.found?.foundAt)}</span>${match.score >= CLAIM_THRESHOLD ? `<button class="button button-primary button-sm" data-action="claim-match" data-id="${match.id}">Teslim almak istiyorum ${icon("arrow", "icon-sm")}</button>` : `<span class="field-hint">Teslim talebi için en az ${CLAIM_THRESHOLD} puan gerekir</span>`}</div>
      </div>`).join("")}</div>` : emptyState("Yeni eşleşme yok", "Yeni bir buluntu ilanı eklendiğinde size burada bildireceğiz.", "sparkle")}`;
}

async function renderNotifications() {
  const notifications = await api.getNotifications(state.user.id);
  await api.markNotificationsRead(state.user.id);
  return `
    ${pageHeading("Bildirimlerim", "Olası eşleşmeler ve teslim süreciyle ilgili güncellemeler.")}
    ${notifications.length ? `<div class="notification-list">${notifications.map((item) => renderNotificationCard(item)).join("")}</div>` : emptyState("Bildiriminiz yok", "Yeni gelişmeler burada görüntülenecek.", "bell")}`;
}

async function renderClaims() {
  const claims = await api.getClaims(state.user.id);
  const pendingClaims = claims.filter((claim) => claim.status === "PENDING");
  const deliveredClaims = claims.filter((claim) => claim.status === "DELIVERED");
  return `
    ${pageHeading("Teslim taleplerim", "Oluşturduğunuz talepleri ve güvenlikte göstereceğiniz teslim kodlarını takip edin.")}
    ${pendingClaims.length ? `<div class="claim-list">${pendingClaims.map((claim) => `
      <article class="claim-card">
        <div class="claim-main"><div class="claim-title-row"><h3>${escapeHtml(claim.found?.title || "Buluntu eşya")}</h3>${statusPill(claim.status)}</div><p>Kayıp ilanı: ${escapeHtml(claim.lost?.title || dbLostTitle(claim.lostId))} · ${formatDate(claim.createdAt)}</p>
          ${claim.status === "PENDING" ? `<div class="code-card"><div><span class="field-hint">Güvenlik personeline göstereceğiniz tek kullanımlık kod</span><div class="delivery-code">${escapeHtml(claim.code)}</div></div><button class="button button-secondary button-sm" data-action="copy-code" data-code="${escapeHtml(claim.code)}">${icon("copy")} Kopyala</button></div>` : ""}
        </div>
        ${claim.status === "PENDING" ? `<button class="button button-ghost button-sm" data-action="cancel-claim" data-id="${claim.id}">Talebi iptal et</button>` : ""}
      </article>`).join("")}</div>` : ""}
    ${deliveredClaims.length ? `<section class="delivered-claims"><div class="section-heading"><div><h2>Teslim edilenler</h2><p>Size teslim edilmiş eşyalar.</p></div></div><div class="item-grid">${deliveredClaims.map((claim) => itemCard({
      ...claim.found,
      title: claim.found?.title || claim.found_title || "Buluntu eşya",
      status: "DELIVERED",
      foundAt: claim.deliveredAt || claim.found?.foundAt || claim.createdAt,
    }, { canView: false })).join("")}</div></section>` : ""}
    ${claims.length ? "" : emptyState("Henüz teslim talebiniz yok", "Bir eşleşme üzerinden teslim talebi oluşturduğunuzda kodunuz burada görünür.", "box")}`;
}

function dbLostTitle(lostId) {
  return state.cachedReports?.find((item) => item.id === lostId)?.title || "Kayıp ilanı";
}

async function renderInventory() {
  const items = await api.getStaffFoundItems();
  const activeItems = items.filter((item) => item.status === "ACTIVE");
  return `
    ${pageHeading("Aktif ilanlar", "Güvenlik tarafından sisteme girilen buluntu kayıtları.", `<button class="button button-primary" data-action="navigate" data-page="add-found">${icon("plus")} İlan ekle</button>`)}
    <div class="inventory-meta"><span>${activeItems.length} aktif ilan</span><span>Teslim bekleyen kayıtlar bu listede yer almaz</span></div>
    <div class="item-grid staff-item-grid">${activeItems.length ? activeItems.map((item) => itemCard(item, {
      action: "view-found",
      deleteAction: item.createdBy === state.user.id || item.submittedBy === state.user.name ? "delete-found" : null,
    })).join("") : ""}</div>
    ${activeItems.length ? "" : emptyState("Aktif buluntu ilanı yok", "Yeni bulunan eşyaları ekleyerek başlayın.", "box")}`;
}

async function renderDeliveredItems() {
  const items = await api.getDeliveredFoundItems();
  return `
    ${pageHeading("Teslim Edilen İlanlar", "Teslim kodu doğrulanarak öğrenciye ulaştırılmış kayıtlar.")}
    <div class="inventory-meta"><span>${items.length} teslim edilmiş ilan</span><span>Bu kayıtlar aktif ilanlardan ayrıdır</span></div>
    ${items.length ? `<div class="item-grid staff-item-grid">${items.map((item) => itemCard(item, { action: "view-found" })).join("")}</div>` : emptyState("Teslim edilen ilan yok", "Doğrulanan teslim kayıtları burada saklanır.", "check")}`;
}

async function renderStaffMatches() {
  const matches = await api.getStaffMatches();
  return `
    ${pageHeading("Olası eşleşmeler", "Sistemin eşleştirdiği kayıp ve buluntu ilanlarını inceleyin.")}
    <div class="notice-banner">${icon("info")}<span>Yalnızca 40/100 ve üzeri puanlı eşleşmeler gösterilir. Bir buluntu ilanı birden fazla kayıp ilanıyla eşleşebilir. Teslim öncesinde öğrencinin beyanını ve eşyayı doğrulayın.</span></div>
    ${matches.length ? `<div class="match-list">${matches.map((match) => renderMatchCard(match, true)).join("")}</div>` : emptyState("Olası eşleşme yok", "Yeni kayıp ve buluntu ilanları geldikçe eşleşmeler burada görünür.", "sparkle")}`;
}

function renderNotificationCard(notification, drawer = false) {
  const match = notification.match;
  if (!match) return "";
  const found = match.found || {};
  const lost = match.lost || {};
  const foundTitle = found.title || "Buluntu ilanı";
  const lostTitle = lost.title || "Kayıp ilanı";
  const place = [found.faculty, found.location].filter((value, index, list) => value && list.indexOf(value) === index).join(" · ") || "Konum belirtilmedi";
  const summary = found.features || found.description || "Kategori, konum ve zaman bilgileri benzerlik gösteriyor.";
  const photo = found.image
    ? `<img class="notification-photo" src="${escapeHtml(found.image)}" alt="${escapeHtml(foundTitle)}">`
    : `<div class="notification-photo notification-photo-empty">${icon("box")}</div>`;
  return `<article class="${drawer ? "drawer-match" : "notification-card"}">
      ${photo}
      <div class="notification-copy">
        <div class="drawer-match-heading"><strong>${escapeHtml(foundTitle)}</strong><span>%${match.score} · ${matchLevelLabel(match.level)}</span></div>
        <p>“${escapeHtml(lostTitle)}” ilanınızla olası eşleşme · ${escapeHtml(found.category || "Kategori belirtilmedi")}</p>
        <span class="drawer-match-place">${icon("pin", "icon-sm")} ${escapeHtml(place)}</span>
        <p class="drawer-summary">${escapeHtml(summary)}</p>
        <span class="notification-date">Bulunma tarihi: ${formatDate(found.foundAt)} · Veri kapsamı %${match.coverage ?? 0}</span>
        <div class="drawer-match-actions">
          <button type="button" class="button button-secondary button-sm" data-action="match-detail" data-id="${match.id}">Eşleşme detayı</button>
          <button type="button" class="button button-primary button-sm" data-action="claim-match" data-id="${match.id}">Teslim akışına geç</button>
        </div>
      </div>
    </article>`;
}

function renderNotificationDrawer(notifications) {
  if (!notifications.length) return emptyState("Yeni eşleşme yok", "Yeni buluntu ilanları eklendikçe burada görüntülenir.", "sparkle");
  return notifications.map((notification) => renderNotificationCard(notification, true)).join("");
}

async function toggleNotificationDrawer() {
  const drawer = document.querySelector("#notification-drawer");
  const trigger = document.querySelector('[data-action="toggle-notifications"]');
  if (!drawer || !trigger) return;
  if (!drawer.classList.contains("hidden")) {
    closeNotificationDrawer();
    return;
  }
  drawer.classList.remove("hidden");
  trigger.setAttribute("aria-expanded", "true");
  const content = document.querySelector("#notification-drawer-content");
  try {
    const notifications = await api.getNotifications(state.user.id);
    if (content) content.innerHTML = renderNotificationDrawer(notifications);
    await api.markNotificationsRead(state.user.id);
    updateUnreadCount();
  } catch (error) {
    closeNotificationDrawer();
    showToast(error.message, "error");
  }
}

function closeNotificationDrawer() {
  const drawer = document.querySelector("#notification-drawer");
  const trigger = document.querySelector('[data-action="toggle-notifications"]');
  drawer?.classList.add("hidden");
  trigger?.setAttribute("aria-expanded", "false");
}

async function renderPendingClaims() {
  const claims = await api.getPendingClaims();
  return `
    ${pageHeading("Teslim talepleri", "Öğrencilerin teslim almak istediği eşyaları takip edin.")}
    ${claims.length ? `<div class="claim-list">${claims.map((claim) => `
      <article class="claim-card">
        <div class="claim-main"><div class="claim-title-row"><h3>${escapeHtml(claim.found?.title || "Buluntu eşya")}</h3>${statusPill("PENDING")}</div>
          <p>Öğrenci: ${escapeHtml(claim.userName || (claim.userId === "student-demo" ? "Deniz Yılmaz" : "Öğrenci"))} · Kayıp ilanı: ${escapeHtml(claim.lost?.title || "")}</p>
          <p>Talep zamanı: ${formatDate(claim.createdAt)}</p>
        </div>
        <button class="button button-primary button-sm" data-action="navigate" data-page="verify">Kodu doğrula</button>
      </article>`).join("")}</div>` : emptyState("Bekleyen talep yok", "Yeni teslim talepleri oluştuğunda burada görünecek.", "check")}`;
}

async function renderVerifyPage() {
  const claims = await api.getPendingClaims();
  return `
    ${pageHeading("Teslim kodu doğrulama", "Öğrencinin kodunu girerek eşya teslimini tamamlayın.")}
    <div class="verify-layout">
      <section class="verify-card">
        <div class="verify-icon">${icon("shield", "icon-lg")}</div>
        <h2>Kodu güvenli şekilde doğrulayın</h2>
        <p>Doğru kod girildiğinde ilgili kayıp ve buluntu ilanları “Teslim Edildi” olarak kapatılır.</p>
        <form id="verify-form" class="form-stack">
          <label class="field">Tek kullanımlık teslim kodu<input name="code" placeholder="DEU-XXXX" minlength="8" maxlength="8" pattern="DEU-[A-Z0-9]{4}" autocomplete="off" required></label>
          <div id="verify-error" class="form-error hidden" role="alert"></div>
          <button class="button button-primary button-full" type="submit">${icon("check")} Kodu doğrula ve teslim et</button>
        </form>
      </section>
      <aside class="verify-aside"><div class="section-heading"><div><h2>Bekleyen talepler</h2><p>${claims.length} teslim işlemi bekliyor</p></div></div>
        ${claims.length ? `<div class="claim-list">${claims.slice(0, 4).map((claim) => `<article class="pending-mini"><div class="avatar">${icon("clock", "icon-sm")}</div><div><strong>${escapeHtml(claim.found?.title || "Eşya")}</strong><span>${escapeHtml(claim.lost?.title || "Kayıp ilanı")}</span></div></article>`).join("")}</div>` : emptyState("Bekleyen işlem yok", "Yeni talepler burada listelenir.", "check")}
      </aside>
    </div>`;
}

async function renderPage() {
  if (!state.user) return "";
  if (state.page === "dashboard") return state.user.role === "student" ? renderStudentDashboard() : renderStaffDashboard();
  if (state.page === "report-lost") return renderLostForm();
  if (state.page === "found") return renderFoundPage();
  if (state.page === "my-reports") return renderMyReports();
  if (state.page === "matches") return renderMatches();
  if (state.page === "notifications") return renderNotifications();
  if (state.page === "claims") return renderClaims();
  if (state.page === "add-found") return renderFoundForm();
  if (state.page === "inventory") return renderInventory();
  if (state.page === "delivered") return renderDeliveredItems();
  if (state.page === "staff-matches") return renderStaffMatches();
  if (state.page === "pending-claims") return renderPendingClaims();
  if (state.page === "verify") return renderVerifyPage();
  state.page = "dashboard";
  return renderStudentDashboard();
}

async function render() {
  if (!state.user) {
    showLogin();
    return;
  }
  try {
    const reports = state.user.role === "student" ? await api.getMyReports(state.user.id) : [];
    state.cachedReports = reports;
    const content = await renderPage();
    app.innerHTML = renderShell(content);
    updateUnreadCount();
  } catch (error) {
    app.innerHTML = `<main class="fatal-error"><div class="empty-state"><div class="empty-icon">${icon("info")}</div><h3>Veriler yüklenemedi</h3><p>${escapeHtml(error.message)}</p><button class="button button-secondary" data-action="retry">Yeniden dene</button></div></main>`;
  }
}

function updateUnreadCount() {
  if (state.user?.role !== "student") return;
  api.getNotifications(state.user.id).then((notifications) => {
    const count = notifications.filter((item) => !item.read).length;
    const badge = document.querySelector("#nav-unread");
    const topbarBadge = document.querySelector("#topbar-unread");
    if (topbarBadge) {
      topbarBadge.textContent = count ? String(count) : "";
      topbarBadge.classList.toggle("notification-badge-visible", count > 0);
    }
    if (badge) {
      badge.textContent = count ? String(count) : "";
      badge.classList.toggle("nav-count-visible", count > 0);
    }
  });
}

function showPage(page) {
  closeNotificationDrawer();
  state.page = page;
  render().catch((error) => showToast(error.message, "error"));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function imageDataUrl(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    image.onload = () => {
      const maxSize = 1000;
      const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(objectUrl);
      resolve(canvas.toDataURL("image/jpeg", .82));
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Bu görsel açılamadı. JPG veya PNG dosyası deneyin."));
    };
    image.src = objectUrl;
  });
}

function readForm(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function handleSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();

  if (form.id === "login-form") {
    const errorBox = document.querySelector("#login-error");
    errorBox?.classList.add("hidden");
    try {
      const values = readForm(form);
      state.user = await api.login({ ...values, role: state.loginRole });
      state.page = "dashboard";
      await render();
      showToast(`Hoş geldiniz, ${state.user.name}.`);
    } catch (error) {
      if (errorBox) {
        errorBox.textContent = error.message;
        errorBox.classList.remove("hidden");
      }
    }
    return;
  }

  if (form.id === "register-form") {
    const errorBox = document.querySelector("#register-error");
    errorBox?.classList.add("hidden");
    try {
      const values = readForm(form);
      state.user = await api.register({
        displayName: values.display_name,
        email: values.identity,
        password: values.password,
      });
      state.page = "dashboard";
      await render();
      showToast(`Hoş geldiniz, ${state.user.name}.`);
    } catch (error) {
      if (errorBox) {
        errorBox.textContent = error.message;
        errorBox.classList.remove("hidden");
      }
    }
    return;
  }

  if (form.id === "found-filter-form") {
    const filters = readForm(form);
    state.filters = { ...state.filters, ...filters };
    await render();
    return;
  }

  if (form.id === "lost-form" || form.id === "found-form") {
    const lost = form.id === "lost-form";
    const mode = lost ? "lost" : "found";
    const values = readForm(form);
    const payload = {
      title: values.title,
      category: values.category,
      color: values.color || "",
      features: values.features || "",
      faculty: values.faculty,
      location: values.location,
      description: values.description || "",
      image: state.photos[mode],
      [lost ? "lostAt" : "foundAt"]: new Date(values.date).toISOString(),
    };
    try {
      if (lost) await api.createLostReport(payload, state.user.id);
      else await api.createFoundItem(payload);
      state.photos[mode] = "";
      showToast(lost ? "Kayıp ilanınız kaydedildi." : "Buluntu ilanı yayımlandı.");
      showPage(lost ? "my-reports" : "inventory");
    } catch (error) {
      showToast(error.message, "error");
    }
    return;
  }

  if (form.id === "verify-form") {
    const errorBox = document.querySelector("#verify-error");
    errorBox?.classList.add("hidden");
    try {
      const result = await api.verifyDelivery(readForm(form).code);
      showToast(`${result.found.title} teslim edildi ve ilan kapatıldı.`);
      await render();
    } catch (error) {
      if (errorBox) {
        errorBox.textContent = error.message;
        errorBox.classList.remove("hidden");
      }
    }
  }
}

async function handleClick(event) {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const { action, page, id, role, code } = target.dataset;

  if (action === "login-role") {
    state.loginRole = role;
    if (role !== "student") state.authView = "login";
    showLogin();
  } else if (action === "auth-view") {
    state.authView = target.dataset.view === "register" ? "register" : "login";
    showLogin();
  } else if (action === "navigate") {
    closeModal();
    showPage(page);
  } else if (action === "logout") {
    await api.logout();
    state.user = null;
    state.page = "dashboard";
    state.authView = "login";
    showLogin();
  } else if (action === "retry") {
    await render();
  } else if (action === "view-found") {
    await openFoundDetail(Number(id));
  } else if (action === "view-lost") {
    openLostDetail(Number(id));
  } else if (action === "delete-lost" || action === "delete-found") {
    const isLostReport = action === "delete-lost";
    const confirmed = window.confirm(isLostReport ? "Bu kayıp ilanını silmek istiyor musunuz?" : "Bu buluntu ilanını silmek istiyor musunuz?");
    if (!confirmed) return;
    try {
      if (isLostReport) await api.deleteLostReport(Number(id), state.user.id);
      else await api.deleteFoundItem(Number(id));
      showToast(isLostReport ? "Kayıp ilanı silindi." : "Buluntu ilanı silindi.");
      await render();
    } catch (error) {
      showToast(error.message, "error");
    }
  } else if (action === "toggle-notifications") {
    await toggleNotificationDrawer();
  } else if (action === "close-notifications") {
    closeNotificationDrawer();
  } else if (action === "match-detail") {
    closeNotificationDrawer();
    const [matches, notifications] = await Promise.all([
      api.getMatches(state.user.id),
      api.getNotifications(state.user.id),
    ]);
    const match = matches.find((item) => item.id === Number(id))
      || notifications.find((item) => Number(item.matchId) === Number(id))?.match;
    if (match) await openFoundDetail(match.foundId, match);
  } else if (action === "staff-match-detail") {
    const matches = await api.getStaffMatches();
    const match = matches.find((item) => item.id === Number(id));
    if (match) openStaffMatchDetail(match);
  } else if (action === "claim-match") {
    try {
      closeNotificationDrawer();
      const claim = await api.createClaim(id, state.user.id);
      closeModal();
      showToast(`Talep oluşturuldu. Teslim kodunuz: ${claim.code}`);
      showPage("claims");
    } catch (error) {
      showToast(error.message, "error");
    }
  } else if (action === "claim-found") {
    try {
      const claim = await api.createFoundItemClaim(Number(id), state.user.id);
      closeModal();
      showToast(`Teslim talebi oluşturuldu. Teslim kodunuz: ${claim.code}`);
      showPage("claims");
    } catch (error) {
      showToast(error.message, "error");
    }
  } else if (action === "copy-code") {
    try {
      await navigator.clipboard.writeText(code);
      showToast("Teslim kodu panoya kopyalandı.");
    } catch {
      showToast("Kod kopyalanamadı. Kodu seçip elle kopyalayabilirsiniz.", "error");
    }
  } else if (action === "cancel-claim") {
    try {
      await api.cancelClaim(id, state.user.id);
      showToast("Teslim talebi iptal edildi.");
      await render();
    } catch (error) {
      showToast(error.message, "error");
    }
  } else if (action === "mark-read") {
    await api.markNotificationsRead(state.user.id);
    await render();
  } else if (action === "close-modal") {
    closeModal();
  } else if (action === "reset-photo") {
    state.photos[target.dataset.mode] = "";
    const form = target.closest("form");
    const preview = form?.querySelector(".photo-preview");
    if (preview) {
      preview.src = "";
      preview.classList.add("hidden");
    }
  }
}

async function handleChange(event) {
  const input = event.target;
  const filterForm = input.form?.id === "found-filter-form";
  if (filterForm && (input instanceof HTMLSelectElement || (input instanceof HTMLInputElement && input.type === "date"))) {
    state.filters = { ...state.filters, [input.name]: input.value };
    await updateFoundResults();
    return;
  }
  if (!(input instanceof HTMLInputElement) || input.type !== "file") return;
  const mode = input.id === "lost-photo" ? "lost" : "found";
  const preview = document.querySelector(`#${mode}-preview`);
  const file = input.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    showToast("Lütfen bir görsel dosyası seçin.", "error");
    input.value = "";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    showToast("Fotoğraf en fazla 5 MB olabilir.", "error");
    input.value = "";
    return;
  }
  try {
    state.photos[mode] = await imageDataUrl(file);
    if (preview) {
      preview.src = state.photos[mode];
      preview.classList.remove("hidden");
    }
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function updateFoundResults() {
  const items = await api.getFoundItems(state.filters);
  const grid = document.querySelector("#found-results");
  const count = document.querySelector("#found-count");
  if (grid) grid.innerHTML = renderItemGrid(items);
  if (count) count.textContent = `${items.length} aktif ilan`;
}

function closeModal() {
  dialogRoot.replaceChildren();
}

function dbFoundItems() {
  return state.user.role === "student" ? api.getFoundItems() : api.getStaffFoundItems();
}

async function openFoundDetail(foundId, match = null) {
  const items = await dbFoundItems();
  const item = items.find((record) => record.id === foundId);
  if (!item) return;
  const score = match?.score;
  const directClaimButton = state.user.role === "student" && !match
    ? `<div class="notice-banner">${icon("info")}<span>Bu eşya size aitse, kayıp ilanı oluşturmadan doğrudan teslim talebi gönderebilirsiniz. Güvenlik teslim sırasında sahipliği doğrular.</span></div><button class="button button-primary button-full" data-action="claim-found" data-id="${item.id}">Bu eşya bana ait ${icon("arrow")}</button>`
    : "";
  dialogRoot.innerHTML = `
    <div class="modal-backdrop" data-action="close-modal">
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button class="modal-close" data-action="close-modal" aria-label="Kapat">${icon("close")}</button>
        ${item.image ? `<img class="modal-photo" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}">` : `<div class="modal-art">${icon(item.icon || "box", "icon-lg")}<span>${escapeHtml(item.category)}</span></div>`}
        ${score ? `<div class="match-label">${icon("sparkle")} %${score} olası eşleşme</div>` : ""}
        <h2 id="modal-title">${escapeHtml(item.title)}</h2>
        <p>${escapeHtml(item.description || item.features || "Bu ilan için ek açıklama bulunmuyor.")}</p>
        <div class="modal-details">
          ${detailCell("Kategori", item.category)}${detailCell("Renk", item.color || "Belirtilmedi")}
          ${detailCell("Fakülte / bina", item.faculty)}${detailCell("Bulunduğu yer", item.location)}
          ${detailCell("Bulunma zamanı", formatDate(item.foundAt))}
        </div>
        ${score ? `${renderDetailedBreakdown(match)}<div class="notice-banner">${icon("info")}<span>Benzerlik oranı kesin sahiplik anlamına gelmez, yalnızca muhtemel eşleşmeleri öne çıkarır.</span></div>` : ""}
        ${score && state.user.role === "student" ? `<button class="button button-primary button-full" data-action="claim-match" data-id="${match.id}">Teslim talebi oluştur ${icon("arrow")}</button>` : ""}
        ${directClaimButton}
      </section>
    </div>`;
}

function detailCell(label, value) {
  return `<div class="modal-detail"><span>${label}</span><strong>${escapeHtml(value || "Belirtilmedi")}</strong></div>`;
}

function componentLine(label, component) {
  const score = Math.max(0, Number(component.score) || 0);
  const maximum = Math.max(0, Number(component.max) || 0);
  const width = maximum ? Math.max(0, Math.min(100, score / maximum * 100)) : 0;
  const statusLabels = { missing: "Eksik veri", matched: "Eşleşiyor", partial: "Kısmi", mismatch: "Uyuşmuyor" };
  const available = component.available !== false;
  const status = available ? statusLabels[component.status] || "" : "Eksik veri";
  return `<div class="breakdown-row"><span>${label}</span><div class="component-track"><i style="width:${width}%"></i></div><small>${status}</small><b>${available ? `${score}/${maximum}` : "—"}</b></div>`;
}

function openLostDetail(id) {
  api.getMyReports(state.user.id).then((reports) => {
    const item = reports.find((record) => record.id === id);
    if (!item) return;
    dialogRoot.innerHTML = `
      <div class="modal-backdrop" data-action="close-modal">
        <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button class="modal-close" data-action="close-modal" aria-label="Kapat">${icon("close")}</button>
          ${item.image ? `<img class="modal-photo" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}">` : `<div class="modal-art">${icon("file", "icon-lg")}<span>Özel kayıp ilanı</span></div>`}
          <h2 id="modal-title">${escapeHtml(item.title)}</h2><p>${escapeHtml(item.description || item.features || "")}</p>
          <div class="modal-details">${detailCell("Durum", item.status)}${detailCell("Kategori", item.category)}${detailCell("Renk", item.color)}${detailCell("Son görüldüğü yer", item.location)}${detailCell("Tarih", formatDate(item.lostAt))}</div>
          <p class="field-hint">Bu ilan diğer öğrencilere açık değildir.</p>
        </section>
      </div>`;
  }).catch((error) => showToast(error.message, "error"));
}

function openStaffMatchDetail(match) {
  const lost = match.lost || {};
  const found = match.found || {};
  dialogRoot.innerHTML = `
    <div class="modal-backdrop" data-action="close-modal">
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button class="modal-close" data-action="close-modal" aria-label="Kapat">${icon("close")}</button>
        <div class="match-label">${icon("sparkle")} %${match.score} ${matchLevelLabel(match.level)} eşleşme</div>
        <h2 id="modal-title">${escapeHtml(found.title || "Buluntu")} ↔ ${escapeHtml(lost.title || "Kayıp ilanı")}</h2>
        <p>Öğrenci: ${escapeHtml(match.student || (lost.userId === "student-demo" ? "Deniz Yılmaz" : "Öğrenci"))}</p>
        <div class="match-item-pair">
          <section class="match-item-summary"><h3>Öğrencinin kayıp ilanı</h3>${itemArt(lost)}<p>${escapeHtml(lost.features || lost.description || "Açıklama eklenmemiş.")}</p><div class="modal-details">${detailCell("Kategori", lost.category)}${detailCell("Renk", lost.color)}${detailCell("Fakülte / konum", [lost.faculty, lost.location].filter(Boolean).join(" · "))}${detailCell("Kayıp zamanı", formatDate(lost.lostAt))}</div></section>
          <section class="match-item-summary"><h3>Güvenliğin buluntu ilanı</h3>${itemArt(found)}<p>${escapeHtml(found.features || found.description || "Açıklama eklenmemiş.")}</p><div class="modal-details">${detailCell("Kategori", found.category)}${detailCell("Renk", found.color)}${detailCell("Fakülte / konum", [found.faculty, found.location].filter(Boolean).join(" · "))}${detailCell("Bulunma zamanı", formatDate(found.foundAt))}</div></section>
        </div>
        ${renderDetailedBreakdown(match)}
        <div class="notice-banner">${icon("info")}<span>Eşleşme olasılık önerisidir; sahiplik teslim öncesinde doğrulanmalıdır.</span></div>
        <button class="button button-primary button-full" data-action="navigate" data-page="pending-claims">Teslim taleplerini görüntüle</button>
      </section>
    </div>`;
}

app.addEventListener("click", (event) => {
  handleClick(event).catch((error) => showToast(error.message, "error"));
});

app.addEventListener("submit", (event) => {
  handleSubmit(event).catch((error) => showToast(error.message, "error"));
});

app.addEventListener("change", (event) => {
  handleChange(event).catch((error) => showToast(error.message, "error"));
});

document.addEventListener("click", (event) => {
  if (!(event.target instanceof Element) || event.target.closest(".notification-anchor")) return;
  closeNotificationDrawer();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeNotificationDrawer();
});

app.addEventListener("input", async (event) => {
  if (!(event.target instanceof HTMLInputElement) || event.target.name !== "query" || state.page !== "found") return;
  state.filters.query = event.target.value;
  try {
    await updateFoundResults();
  } catch (error) {
    showToast(error.message, "error");
  }
});

dialogRoot.addEventListener("click", (event) => {
  if (event.target.closest("[data-action]")) {
    handleClick(event).catch((error) => showToast(error.message, "error"));
  } else if (event.target.classList.contains("modal-backdrop")) {
    closeModal();
  }
});

async function init() {
  try {
    await api.logout();
    state.user = null;
  } catch (error) {
    app.innerHTML = `<main class="fatal-error">${emptyState("Oturum kapatılamadı", escapeHtml(error.message), "info")}</main>`;
    return;
  }
  await render();
}

init();
