/**
 * Lập Trình Robot (laptrinhrobot.com) — Shared Theme (Light/Dark) & Language (VI/EN) Controller
 * - Persists user choice across ALL pages via localStorage (`ltr_theme`, `ltr_lang`)
 * - Defaults to Light mode for unified brand consistency across every page
 * - Renders a compact floating Sun/Moon + Globe VI/EN pill stacked cleanly above the bottom-left chatbot FAB
 * - Zero collision with headers, right-side Zalo pill, or open chat panel
 * - Emits `ltr:themechange` and `ltr:langchange` custom events so the Chatbot widget updates live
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

  // Detect originally dark-themed subpages reliably via class OR computed background luminance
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

  // Remember detected page origin once on DOM ready so toggling themes doesn't flip origin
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

  // Exact-match UI translation dictionary (preserves factual content, numbers, prices & links)
  var VI_TO_EN = [
    ['Trang Chủ', 'Home'],
    ['Trang chủ', 'Home'],
    ['Liên Hệ', 'Contact'],
    ['Liên hệ', 'Contact'],
    ['Liên Hệ & Học Phí', 'Contact & Tuition'],
    ['Đăng Ký Học Thử', 'Book Free Trial'],
    ['Đăng ký học thử', 'Book Free Trial'],
    ['Đăng Ký Kiểm Tra Năng Lực Miễn Phí', 'Book Free Aptitude Check'],
    ['Lịch Âm', 'Lunar Calendar'],
    ['Lịch Âm & Tết', 'Lunar Calendar & Tet'],
    ['Chính sách bảo mật', 'Privacy Policy'],
    ['Điều khoản dịch vụ', 'Terms of Service'],
    ['Nhắn Zalo: 0915.514.419', 'Zalo: 0915.514.419'],
    ['Nhắn Zalo 0915.514.419', '0915.514.419'],
    ['Trung Tâm Đào Tạo Lập Trình & Robotics Cho Trẻ 7–18 Tuổi Tại TP.HCM', 'Coding & Robotics Center for Kids & Teens (Ages 7–18) in HCMC'],
    ['Học Chung (3–8 HS)', 'Group Class (3–8 Students)'],
    ['Dạy Kèm 1:1 Tại Khoá Học', '1:1 Coaching at Center'],
    ['Dạy Kèm 1:1 Tại Trung Tâm', '1:1 Coaching at Center'],
    ['Dạy Kèm 1:1 Tận Nhà', '1:1 Home Tutoring'],
    ['ĐĂNG KÝ HỌC NGAY', 'ENROLL NOW'],
    ['Đăng Ký Ngay', 'Enroll Now'],
    ['LỰA CHỌN PHỔ BIẾN', 'MOST POPULAR'],
    ['Xem chi tiết', 'Learn More'],
    ['Xem Chi Tiết', 'Learn More'],
    ['Gửi Thông Tin', 'Submit'],
    ['Học phí', 'Tuition'],
    ['Lộ trình', 'Roadmap'],
    ['Giáo trình', 'Curriculum']
  ];

  // Store original Vietnamese text once so toggling EN -> VI restores 100% verbatim
  var originalTextNodes = [];
  var captured = false;

  function captureTextNodes() {
    if (captured || !document.body) return;
    captured = true;
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.parentElement) return NodeFilter.FILTER_REJECT;
        var tag = node.parentElement.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE') {
          return NodeFilter.FILTER_REJECT;
        }
        if (node.parentElement.closest && (node.parentElement.closest('.ltr-bot-root') || node.parentElement.closest('.ltr-controls'))) {
          return NodeFilter.FILTER_REJECT;
        }
        var trimmed = node.nodeValue.trim();
        if (!trimmed) return NodeFilter.FILTER_REJECT;
        for (var i = 0; i < VI_TO_EN.length; i++) {
          if (trimmed === VI_TO_EN[i][0]) return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_REJECT;
      }
    });
    var n;
    while ((n = walker.nextNode())) {
      originalTextNodes.push({ node: n, vi: n.nodeValue });
    }
  }

  function applyLang(lang, broadcast) {
    state.lang = lang === 'en' ? 'en' : 'vi';
    root.setAttribute('lang', state.lang);
    root.setAttribute('data-lang', state.lang);

    if (document.body) {
      captureTextNodes();
      for (var i = 0; i < originalTextNodes.length; i++) {
        var entry = originalTextNodes[i];
        if (state.lang === 'en') {
          var trimmed = entry.vi.trim();
          for (var j = 0; j < VI_TO_EN.length; j++) {
            if (trimmed === VI_TO_EN[j][0]) {
              entry.node.nodeValue = entry.vi.replace(trimmed, VI_TO_EN[j][1]);
              break;
            }
          }
        } else {
          entry.node.nodeValue = entry.vi;
        }
      }
    }

    try {
      window.localStorage.setItem(LANG_KEY, state.lang);
    } catch (_) {}

    updateControlLabels();
    if (broadcast) {
      window.dispatchEvent(new CustomEvent('ltr:langchange', { detail: { lang: state.lang } }));
    }
  }

  // Apply immediately in <head> / earliest execution to prevent flash
  applyTheme(state.theme, false);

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
    controlsEl.className = 'ltr-controls';
    controlsEl.setAttribute('role', 'toolbar');
    controlsEl.setAttribute('aria-label', 'Giao diện và ngôn ngữ');

    // Detect if chatbot is present so controls sit neatly above it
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

  // Hide floating control pill whenever chatbot panel opens (zero overlap)
  window.addEventListener('ltr:chatopen', function (e) {
    if (controlsEl) {
      controlsEl.style.opacity = (e.detail && e.detail.open) ? '0' : '';
      controlsEl.style.pointerEvents = (e.detail && e.detail.open) ? 'none' : '';
    }
  });

  // Expose tiny public API for chatbot / pages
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
