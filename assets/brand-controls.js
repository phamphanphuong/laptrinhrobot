/**
 * Lập Trình Robot (laptrinhrobot.com) — Shared Theme (Light/Dark) & FULL-PAGE Language (VI/EN) Controller
 * - Persists user choice across ALL 43 pages via localStorage (`ltr_theme`, `ltr_lang`)
 * - Defaults to Light mode & Vietnamese
 * - FULL-PAGE English translation via invisible Google Translate engine wired to the Globe VI/EN icon
 *   (default Google banner/toolbar completely hidden; code blocks & Chatbot use native handling)
 * - Emits `ltr:themechange` and `ltr:langchange` events so the Chatbot updates live
 */
(function () {
  'use strict';

  var THEME_KEY = 'ltr_theme';
  var LANG_KEY = 'ltr_lang';
  var root = document.documentElement;

  function getSavedTheme() {
    try {
      var saved = window.localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch (_) {}
    return 'light';
  }

  function getSavedLang() {
    try {
      var saved = window.localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'vi') return saved;
    } catch (_) {}
    return 'vi';
  }

  var state = {
    theme: getSavedTheme(),
    lang: getSavedLang()
  };

  function isLegacyDarkPage() {
    var body = document.body;
    if (!body) return false;
    var cls = body.className || '';
    if (/\b(bg-slate-900|bg-slate-950|bg-gray-900|bg-gray-950|bg-zinc-900|bg-neutral-900|bg-iot-dark|bg-iot-darker|bg-\[#0[0-9a-f]{5}\])\b/i.test(cls)) {
      return true;
    }
    try {
      var bg = window.getComputedStyle(body).backgroundColor;
      var m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (m) {
        var alpha = m[4] === undefined ? 1 : parseFloat(m[4]);
        if (alpha > 0.2) {
          var lum = (0.299 * parseInt(m[1], 10) + 0.587 * parseInt(m[2], 10) + 0.114 * parseInt(m[3], 10)) / 255;
          return lum < 0.3;
        }
      }
    } catch (_) {}
    return false;
  }

  var detectedOrigin = null;

  function applyTheme(theme, broadcast) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    root.setAttribute('data-theme', state.theme);
    root.classList.toggle('dark', state.theme === 'dark');
    if (document.body && detectedOrigin === null) {
      detectedOrigin = isLegacyDarkPage() ? 'dark' : 'light';
    }
    if (detectedOrigin) {
      root.setAttribute('data-page-origin', detectedOrigin);
    }
    var metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', state.theme === 'dark' ? '#0b1210' : '#047857');
    }
    try {
      window.localStorage.setItem(THEME_KEY, state.theme);
    } catch (_) {}

    updateControlLabels();
    if (broadcast) {
      window.dispatchEvent(new CustomEvent('ltr:themechange', { detail: { theme: state.theme } }));
    }
  }

  // ---- Google Translate full-page engine (invisible UI) ----
  function setGoogTransCookie(val) {
    var host = window.location.hostname;
    if (val) {
      document.cookie = 'googtrans=' + val + '; path=/; SameSite=Lax';
      if (host && host.indexOf('.') !== -1 && host !== '127.0.0.1') {
        document.cookie = 'googtrans=' + val + '; path=/; domain=.' + host + '; SameSite=Lax';
      }
    } else {
      document.cookie = 'googtrans=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax';
      if (host && host.indexOf('.') !== -1 && host !== '127.0.0.1') {
        document.cookie = 'googtrans=; path=/; domain=.' + host + '; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax';
      }
    }
  }

  var gtLoaded = false;
  var gtLoading = false;

  function loadGoogleTranslate(onReady) {
    if (gtLoaded) {
      if (onReady) onReady();
      return;
    }
    if (gtLoading) {
      if (onReady) {
        var waitTimer = window.setInterval(function () {
          if (gtLoaded) {
            window.clearInterval(waitTimer);
            onReady();
          }
        }, 120);
      }
      return;
    }
    gtLoading = true;

    if (!document.getElementById('ltr-google-translate')) {
      var div = document.createElement('div');
      div.id = 'ltr-google-translate';
      div.style.display = 'none';
      document.body.appendChild(div);
    }

    window.ltrGoogleTranslateInit = function () {
      try {
        new window.google.translate.TranslateElement({
          pageLanguage: 'vi',
          includedLanguages: 'en,vi',
          autoDisplay: false
        }, 'ltr-google-translate');
      } catch (_) {}

      // Wait briefly until the hidden <select.goog-te-combo> mounts
      var attempts = 0;
      var poll = window.setInterval(function () {
        attempts++;
        var sel = document.querySelector('select.goog-te-combo');
        if (sel || attempts > 30) {
          window.clearInterval(poll);
          gtLoaded = true;
          if (onReady) onReady();
        }
      }, 100);
    };

    var s = document.createElement('script');
    s.src = 'https://translate.google.com/translate_a/element.js?cb=ltrGoogleTranslateInit';
    s.async = true;
    document.head.appendChild(s);
  }

  function triggerGoogleTranslate(targetLang) {
    var sel = document.querySelector('select.goog-te-combo');
    if (sel) {
      sel.value = targetLang;
      sel.dispatchEvent(new Event('change'));
    }
  }

  function protectNoTranslateElements() {
    var skip = document.querySelectorAll('.ltr-controls, .ltr-bot-root, code, pre, kbd, samp');
    for (var i = 0; i < skip.length; i++) {
      skip[i].classList.add('notranslate');
      skip[i].setAttribute('translate', 'no');
    }
  }

  function applyLang(lang, broadcast) {
    var nextLang = lang === 'en' ? 'en' : 'vi';
    var prevLang = state.lang;
    state.lang = nextLang;
    root.setAttribute('lang', nextLang);
    root.setAttribute('data-lang', nextLang);

    try {
      window.localStorage.setItem(LANG_KEY, nextLang);
    } catch (_) {}

    updateControlLabels();
    if (broadcast) {
      window.dispatchEvent(new CustomEvent('ltr:langchange', { detail: { lang: nextLang } }));
    }

    if (document.body) {
      protectNoTranslateElements();
      if (nextLang === 'en') {
        setGoogTransCookie('/vi/en');
        loadGoogleTranslate(function () {
          triggerGoogleTranslate('en');
          // Retry once more in case dynamic content finished rendering
          window.setTimeout(function () {
            if (state.lang === 'en') triggerGoogleTranslate('en');
          }, 450);
        });
      } else {
        setGoogTransCookie('');
        // If Google Translate already mutated the DOM on this page, cleanly restore verbatim Vietnamese
        if (broadcast && prevLang === 'en' && (document.querySelector('font[style]') || root.classList.contains('translated-ltr'))) {
          window.location.reload();
        }
      }
    }
  }

  // Apply theme & cookie immediately before paint
  applyTheme(state.theme, false);
  if (state.lang === 'en') {
    setGoogTransCookie('/vi/en');
  } else {
    setGoogTransCookie('');
  }

  var ICONS = {
    sun: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="4" />' +
      '<path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />' +
      '</svg>',
    moon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />' +
      '</svg>',
    globe: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="10" />' +
      '<path d="M2 12h20" />' +
      '<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />' +
      '</svg>'
  };

  var themeBtn, langBtn, controlsEl;

  function updateControlLabels() {
    if (themeBtn) {
      var isDark = state.theme === 'dark';
      themeBtn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
      themeBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
      themeBtn.setAttribute('aria-label', state.lang === 'en'
        ? (isDark ? 'Switch to light mode' : 'Switch to dark mode')
        : (isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'));
      themeBtn.setAttribute('title', themeBtn.getAttribute('aria-label'));
    }
    if (langBtn) {
      var isEn = state.lang === 'en';
      langBtn.innerHTML = ICONS.globe + '<span class="ltr-ctrl-code">' + (isEn ? 'EN' : 'VI') + '</span>';
      langBtn.setAttribute('aria-label', isEn ? 'Switch language to Vietnamese' : 'Chuyển ngôn ngữ sang Tiếng Anh');
      langBtn.setAttribute('title', langBtn.getAttribute('aria-label'));
    }
  }

  function mountControls() {
    if (document.getElementById('ltr-controls')) return;

    controlsEl = document.createElement('div');
    controlsEl.id = 'ltr-controls';
    controlsEl.className = 'ltr-controls notranslate';
    controlsEl.setAttribute('translate', 'no');
    controlsEl.setAttribute('role', 'toolbar');
    controlsEl.setAttribute('aria-label', 'Giao diện và ngôn ngữ');

    var hasBot = !!document.querySelector('script[src*="chatbot-widget.js"]') || !!document.querySelector('.ltr-bot-root');
    if (hasBot) {
      controlsEl.classList.add('ltr-controls--with-bot');
    }

    themeBtn = document.createElement('button');
    themeBtn.type = 'button';
    themeBtn.className = 'ltr-ctrl-btn';
    themeBtn.addEventListener('click', function () {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark', true);
    });

    var divider = document.createElement('span');
    divider.className = 'ltr-ctrl-divider';
    divider.setAttribute('aria-hidden', 'true');

    langBtn = document.createElement('button');
    langBtn.type = 'button';
    langBtn.className = 'ltr-ctrl-btn ltr-ctrl-btn--lang';
    langBtn.addEventListener('click', function () {
      applyLang(state.lang === 'en' ? 'vi' : 'en', true);
    });

    controlsEl.appendChild(themeBtn);
    controlsEl.appendChild(divider);
    controlsEl.appendChild(langBtn);
    document.body.appendChild(controlsEl);

    applyTheme(state.theme, false);
    applyLang(state.lang, false);
  }

  window.addEventListener('ltr:chatopen', function (e) {
    if (controlsEl) {
      controlsEl.style.opacity = (e.detail && e.detail.open) ? '0' : '';
      controlsEl.style.pointerEvents = (e.detail && e.detail.open) ? 'none' : '';
    }
  });

  window.LTR_BRAND = {
    getTheme: function () { return state.theme; },
    getLang: function () { return state.lang; },
    setTheme: function (t) { applyTheme(t, true); },
    setLang: function (l) { applyLang(l, true); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountControls);
  } else {
    mountControls();
  }
})();
