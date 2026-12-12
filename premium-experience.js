/* FlexUp Premium Experience — immersive startup and redesigned More screen. */
(function () {
  'use strict';

  const bootStartedAt = Date.now();
  let authResolved = false;
  let splashDismissed = false;
  let loadTimer = null;

  function lang() {
    try { return ((typeof LANGSEL !== 'undefined' ? LANGSEL : localStorage.getItem('ip_lang')) || 'en') === 'ka' ? 'ka' : 'en'; }
    catch (_) { return 'en'; }
  }

  function byId(id) { return document.getElementById(id); }

  function setSplashStatus(text, progress) {
    const status = byId('fu-splash-status');
    const bar = byId('fu-splash-progress');
    if (status && text) status.textContent = text;
    if (bar && Number.isFinite(progress)) bar.style.width = Math.max(8, Math.min(96, progress)) + '%';
  }

  function dismissSplash() {
    if (splashDismissed) return;
    splashDismissed = true;
    authResolved = true;
    if (loadTimer) clearTimeout(loadTimer);
    const wait = Math.max(0, 850 - (Date.now() - bootStartedAt));
    window.setTimeout(() => {
      const splash = byId('fu-splash');
      document.body.classList.remove('fu-starting');
      if (splash) {
        splash.classList.add('is-leaving');
        window.setTimeout(() => splash.remove(), 520);
      }
    }, wait);
  }

  function openLoginFromSplash() {
    // Only reveal the login form when Firebase's SDK is actually available.
    const firebaseReady = typeof window.firebase !== 'undefined' &&
      typeof window.firebase.auth === 'function';
    if (!firebaseReady) {
      showSplashError(
        lang() === 'ka' ? 'Firebase ვერ ჩაიტვირთა. შეამოწმე ინტერნეტი და Firebase SDK-ის კავშირი.' : 'Firebase could not load. Check your connection and the Firebase SDK scripts.',
        lang() === 'ka' ? 'თავიდან ცდა' : 'Retry'
      );
      return;
    }

    const authScreen = byId('auth-screen');
    if (authScreen) authScreen.classList.remove('hidden');
    document.querySelectorAll('.page').forEach(page => page.classList.remove('active'));
    const onboarding = byId('ob');
    if (onboarding) onboarding.classList.add('hidden');
    dismissSplash();
  }

  function showSplashError(message, retryLabel, allowLogin = true) {
    const status = byId('fu-splash-status');
    const progress = byId('fu-splash-progress');
    const actions = byId('fu-splash-actions');
    if (status) status.textContent = message;
    if (progress) progress.style.width = '100%';
    if (actions) {
      const canOpenLogin = allowLogin && typeof window.firebase !== 'undefined' && typeof window.firebase.auth === 'function';
      actions.innerHTML = `<button class="fu-splash-retry" type="button" onclick="location.reload()">${retryLabel}</button>${canOpenLogin ? `<button class="fu-splash-retry fu-splash-login" type="button" onclick="window.FlexUpBoot.openLogin()">${lang() === 'ka' ? 'შესვლის გვერდი' : 'Open sign in'}</button>` : ''}`;
      actions.hidden = false;
    }
    const splash = byId('fu-splash');
    if (splash) splash.classList.add('has-error');
  }

  window.FlexUpBoot = {
    beginAccountLoad() {
      setSplashStatus(lang() === 'ka' ? 'ანგარიშის უსაფრთხოდ ჩატვირთვა…' : 'Loading your account securely…', 64);
    },
    setStatus(text, progress) { setSplashStatus(text, progress); },
    finish() {
      dismissSplash();
    },
    showLogin() {
      const authScreen = byId('auth-screen');
      if (authScreen) authScreen.classList.remove('hidden');
      dismissSplash();
    },
    openLogin() { openLoginFromSplash(); },
    showLoadError(error) {
      console.error('FlexUp startup data load failed:', error);
      showSplashError(
        lang() === 'ka' ? 'ანგარიშის ჩატვირთვა ვერ მოხერხდა. შეამოწმე ინტერნეტი და თავიდან სცადე.' : 'We could not load your account. Check your connection and try again.',
        lang() === 'ka' ? 'თავიდან ცდა' : 'Try again'
      );
    }
  };

  // Do not trap local Live Server users in an endless animation. Firebase normally
  // resolves auth quickly; after 15s show a safe retry and (when the SDK loaded) a
  // manual route to the sign-in form. This does not change or clear any account data.
  loadTimer = window.setTimeout(() => {
    if (!splashDismissed) {
      showSplashError(
        lang() === 'ka' ? 'FlexUp-ის ჩატვირთვა ჭიანურდება. შეამოწმე Firebase და ინტერნეტკავშირი.' : 'FlexUp is taking longer than expected. Check Firebase and your connection.',
        lang() === 'ka' ? 'თავიდან ჩატვირთვა' : 'Reload app'
      );
    }
  }, 18000);

  // Surface synchronous script errors instead of leaving the animated splash silently running.
  window.addEventListener('error', event => {
    if (splashDismissed) return;
    const detail = event && event.message ? String(event.message).slice(0, 110) : 'Unknown startup error';
    console.error('FlexUp startup script error:', event);
    showSplashError(
      lang() === 'ka' ? `აპის გაშვების შეცდომა: ${detail}` : `App startup error: ${detail}`,
      lang() === 'ka' ? 'თავიდან ცდა' : 'Retry'
    );
  });

  window.addEventListener('unhandledrejection', event => {
    if (splashDismissed) return;
    const reason = event && event.reason;
    const detail = reason && (reason.message || reason.code) ? String(reason.message || reason.code).slice(0, 110) : 'Request failed';
    console.error('FlexUp startup promise error:', reason);
    showSplashError(
      lang() === 'ka' ? `ჩატვირთვის მოთხოვნა ვერ შესრულდა: ${detail}` : `Startup request failed: ${detail}`,
      lang() === 'ka' ? 'თავიდან ცდა' : 'Retry'
    );
  });

  // Professional More page. All actions reuse existing app handlers and Firebase data.
  window.renderMenu = function renderPremiumMore() {
    if (typeof S === 'undefined' || !S.user) return;
    const u = S.user;
    const ka = lang() === 'ka';
    const name = escapeHtml(u.name || (ka ? 'მომხმარებელი' : 'Athlete'));
    const xp = Number(u.xp) || 0;
    const level = typeof window.levelInfo === 'function' ? window.levelInfo(xp) : { level: 1, progress: 0, current: xp, needed: 100 };
    const avatar = u.avatarImg
      ? `<img src="${escapeHtml(u.avatarImg)}" alt="" class="mx-avatar-image">`
      : `<span class="mx-avatar-emoji">${escapeHtml(u.avatar || '💪')}</span>`;
    const title = u.equippedTitle && typeof window.getTitleText === 'function' ? window.getTitleText(u.equippedTitle) : '';
    const netOnline = navigator.onLine;
    const languageLabel = ka ? 'ქართული' : 'English';
    const uidShort = S.uid ? `${S.uid.slice(0, 12)}…${S.uid.slice(-5)}` : '';
    const journal = escapeHtml(u.journal || '');

    const page = byId('page-menu');
    if (!page) return;
    page.innerHTML = `
      <div class="mx-page">
        <header class="mx-heading">
          <div class="mx-eyebrow">FLEXUP <span></span> ${ka ? 'პერსონალური სივრცე' : 'PERSONAL SPACE'}</div>
          <h1>${ka ? 'მეტი' : 'More'}<b>.</b></h1>
          <p>${ka ? 'მართე შენი პროფილი, პარამეტრები და აპის გამოცდილება.' : 'Manage your profile, preferences and app experience.'}</p>
        </header>

        <button class="mx-account-card" type="button" onclick="go('prof')">
          <span class="mx-avatar">${avatar}<i></i></span>
          <span class="mx-account-copy">
            <small>${ka ? 'შენი ანგარიში' : 'YOUR ACCOUNT'}</small>
            <strong>${name}</strong>
            <span>${title ? escapeHtml(title) + ' · ' : ''}${ka ? 'დონე' : 'Level'} ${level.level} · ${xp.toLocaleString()} XP</span>
            <i class="mx-xp-track"><b style="width:${level.progress}%"></b></i>
          </span>
          <span class="mx-chevron">›</span>
        </button>

        <section class="mx-section">
          <div class="mx-section-heading"><div><small>${ka ? 'სწრაფი წვდომა' : 'QUICK ACCESS'}</small><h2>${ka ? 'შენი სივრცე' : 'Your space'}</h2></div></div>
          <div class="mx-shortcut-grid">
            <button class="mx-shortcut mx-shortcut-plan" type="button" onclick="go('plan')">
              <span class="mx-shortcut-icon">▦</span><strong>${ka ? 'სავარჯიშო გეგმა' : 'Training plan'}</strong><small>${ka ? 'დაგეგმე კვირა' : 'Plan your week'}</small><b>↗</b>
            </button>
            <button class="mx-shortcut mx-shortcut-inventory" type="button" onclick="openInventory()">
              <span class="mx-shortcut-icon">✧</span><strong>${ka ? 'ინვენტარი' : 'Inventory'}</strong><small>${ka ? 'შენი ნივთები და თემები' : 'Items, themes & frames'}</small><b>↗</b>
            </button>
          </div>
        </section>

        <section class="mx-section">
          <div class="mx-section-heading"><div><small>${ka ? 'მორგება' : 'PREFERENCES'}</small><h2>${ka ? 'პარამეტრები' : 'Settings'}</h2></div></div>
          <div class="mx-settings-card">
            <div class="mx-setting-row mx-language-row">
              <span class="mx-setting-icon">文</span><span class="mx-setting-copy"><strong>${ka ? 'აპის ენა' : 'App language'}</strong><small>${ka ? 'აირჩიე სასურველი ენა' : 'Choose your preferred language'}</small></span>
              <span class="mx-language-toggle"><button type="button" class="${!ka ? 'active' : ''}" onclick="setLang('en')">EN</button><button type="button" class="${ka ? 'active' : ''}" onclick="setLang('ka')">ქარ</button></span>
            </div>
            <button class="mx-setting-row" type="button" onclick="openInstructions()">
              <span class="mx-setting-icon">ⓘ</span><span class="mx-setting-copy"><strong>${ka ? 'როგორ გამოვიყენო FlexUp' : 'How to use FlexUp'}</strong><small>${ka ? 'ფუნქციები და მოკლე ინსტრუქცია' : 'Features and quick guide'}</small></span><span class="mx-chevron">›</span>
            </button>
            <div class="mx-setting-row mx-status-row">
              <span class="mx-setting-icon">◉</span><span class="mx-setting-copy"><strong>${ka ? 'კავშირის სტატუსი' : 'Connection status'}</strong><small>${netOnline ? (ka ? 'ონლაინ — სინქრონიზაცია ხელმისაწვდომია' : 'Online — sync is available') : (ka ? 'ოფლაინ — ცვლილებები დროებით შეინახება' : 'Offline — changes will queue locally')}</small></span><i class="mx-status-dot ${netOnline ? 'online' : 'offline'}"></i>
            </div>
          </div>
        </section>

        <section class="mx-section">
          <div class="mx-section-heading"><div><small>${ka ? 'პირადი ჩანაწერები' : 'PERSONAL NOTES'}</small><h2>${ka ? 'ჩემი ნოუთბუქი' : 'Your notebook'}</h2></div><span class="mx-section-symbol">✎</span></div>
          <div class="mx-notebook-card">
            <label for="mx-journal">${ka ? 'იდეები, მიზნები და მოტივაცია' : 'Thoughts, goals and motivation'}</label>
            <textarea id="mx-journal" maxlength="2000" placeholder="${ka ? 'დაიწყე წერა…' : 'Write something for your future self…'}" oninput="const c=document.getElementById('mx-journal-count');if(c)c.textContent=this.value.length+'/2000'">${journal}</textarea>
            <div class="mx-notebook-footer"><small id="mx-journal-count">${(u.journal || '').length}/2000</small><button type="button" onclick="savePremiumJournal()">${ka ? 'შენახვა' : 'Save note'} <span>↗</span></button></div>
          </div>
        </section>

        <section class="mx-section mx-account-section">
          <div class="mx-section-heading"><div><small>${ka ? 'ანგარიში და უსაფრთხოება' : 'ACCOUNT & SECURITY'}</small><h2>${ka ? 'ანგარიშის მართვა' : 'Account'}</h2></div></div>
          <div class="mx-settings-card">
            <button class="mx-setting-row" type="button" onclick="copyUID()"><span class="mx-setting-icon">⌘</span><span class="mx-setting-copy"><strong>${ka ? 'მომხმარებლის ID' : 'User ID'}</strong><small>${escapeHtml(uidShort)}</small></span><span class="mx-copy-pill">${ka ? 'კოპირება' : 'Copy'}</span></button>
            <button class="mx-setting-row mx-signout-row" type="button" onclick="signOut()"><span class="mx-setting-icon">↗</span><span class="mx-setting-copy"><strong>${ka ? 'ანგარიშიდან გასვლა' : 'Sign out'}</strong><small>${ka ? 'ამ მოწყობილობაზე სესიის დასრულება' : 'End your session on this device'}</small></span><span class="mx-chevron">›</span></button>
          </div>
        </section>
        <footer class="mx-footer"><span class="mx-footer-mark">F</span><span>FLEXUP</span><small>${ka ? 'შექმნილი პროგრესისთვის.' : 'BUILT FOR PROGRESS.'}</small><b>v3.3</b></footer>
      </div>`;
  };

  window.savePremiumJournal = function () {
    const input = byId('mx-journal');
    if (!input || !S.user) return;
    S.user.journal = input.value;
    saveUserToFirebase();
    if (typeof showToast === 'function') showToast(lang() === 'ka' ? 'ჩანაწერი შენახულია' : 'Note saved', '✎');
  };

  // Keep the startup visual present even if Firebase's auth callback arrives late.
  document.addEventListener('DOMContentLoaded', () => {
    setSplashStatus(lang() === 'ka' ? 'შენი სივრცე მზადდება…' : 'Preparing your training space…', 24);
  }, { once: true });
})();
