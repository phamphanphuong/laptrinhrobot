/**
 * Lập Trình Robot — Automated Reply Bot Widget (zero-dependency)
 * Modeled after sysquant.io.vn's clean RAG chatbot widget:
 *  - Circular FAB + dismissible hint pill
 *  - Panel with solid brand header, title/subtitle, bordered close button
 *  - Welcome card with embedded quick-reply chips (expanding to full questions)
 *  - Typing indicator (role="status") + smart scroll to top of long answers
 *  - Rich Markdown-lite rendering + "Nguồn:" clickable citations
 *  - Optional Cloudflare Worker endpoint (`workerUrl`) with local `knowledge.json` fallback
 *
 * Usage (drop into laptrinhrobot.com before </body>):
 *   <link rel="stylesheet" href="chatbot-widget.css" />
 *   <script src="chatbot-widget.js" defer
 *           data-knowledge-url="./knowledge.json"
 *           data-worker-url=""
 *           data-position="left"></script>
 */
(function () {
  'use strict';

  var currentScript = document.currentScript || (function () {
    var scripts = document.getElementsByTagName('script');
    return scripts[scripts.length - 1];
  })();

  var userConfig = window.LTR_CHATBOT_CONFIG || {};
  var config = {
    knowledgeUrl: userConfig.knowledgeUrl || (currentScript && currentScript.getAttribute('data-knowledge-url')) || './knowledge.json',
    workerUrl: userConfig.workerUrl || (currentScript && currentScript.getAttribute('data-worker-url')) || '',
    position: userConfig.position || (currentScript && currentScript.getAttribute('data-position')) || 'right',
    offsetBottom: userConfig.offsetBottom || (currentScript && currentScript.getAttribute('data-offset-bottom')) || '',
    title: userConfig.title || 'Trợ lý Lập Trình Robot',
    subtitle: userConfig.subtitle || 'Hỏi đáp khóa học 7–18 tuổi, học phí & học thử',
    hintText: userConfig.hintText || 'Hỏi AI về khóa học & học phí',
    placeholder: userConfig.placeholder || 'Hỏi về độ tuổi, Scratch, Python, học phí...',
    welcomeText: userConfig.welcomeText || 'Xin chào! Tôi hỗ trợ tư vấn lộ trình **Lập trình & Robotics** (7–18 tuổi), **bảng học phí**, lịch học thử miễn phí và thông tin liên hệ tại Quận 12. Bạn muốn tìm hiểu phần nào?'
  };

  var DEFAULT_HINT_DISMISSED_KEY = 'ltr_bot_hint_dismissed';

  var state = {
    isOpen: false,
    isBusy: false,
    knowledge: null,
    history: []
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeUrl(url) {
    if (!url) return '#';
    var trimmed = String(url).trim();
    if (/^(https?:|mailto:|tel:|\/|#)/i.test(trimmed)) {
      return trimmed;
    }
    return '#';
  }

  function formatInlineMarkdown(raw) {
    var safe = escapeHtml(raw);
    // Links: [label](url)
    safe = safe.replace(/\[([^\]]+)\]\(([^)]+)\)/g, function (_, label, url) {
      var cleanUrl = sanitizeUrl(url);
      var ext = /^https?:/i.test(cleanUrl) ? ' target="_blank" rel="noopener noreferrer"' : '';
      return '<a href="' + cleanUrl + '"' + ext + '>' + label + '</a>';
    });
    // Inline code: `code`
    safe = safe.replace(/`([^`]+)`/g, '<code>$1</code>');
    // Bold: **text**
    safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    // Italic: *text*
    safe = safe.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    return safe;
  }

  function renderRichText(text) {
    var lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    var html = [];
    var listType = null;

    function closeList() {
      if (listType) {
        html.push('</' + listType + '>');
        listType = null;
      }
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) {
        closeList();
        continue;
      }

      var olMatch = line.match(/^\d+\.\s+(.+)$/);
      var ulMatch = line.match(/^[-•]\s+(.+)$/);

      if (olMatch) {
        if (listType !== 'ol') {
          closeList();
          html.push('<ol>');
          listType = 'ol';
        }
        html.push('<li>' + formatInlineMarkdown(olMatch[1]) + '</li>');
      } else if (ulMatch) {
        if (listType !== 'ul') {
          closeList();
          html.push('<ul>');
          listType = 'ul';
        }
        html.push('<li>' + formatInlineMarkdown(ulMatch[1]) + '</li>');
      } else {
        closeList();
        html.push('<p>' + formatInlineMarkdown(line) + '</p>');
      }
    }

    closeList();
    return html.join('');
  }

  function normalizeVietnamese(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/[^a-z0-9\s:+]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function searchLocalKnowledge(question) {
    var kb = state.knowledge;
    if (!kb || !Array.isArray(kb.entries) || kb.entries.length === 0) {
      return {
        answer: 'Xin lỗi, tôi chưa tải được cơ sở dữ liệu câu hỏi. Phụ huynh vui lòng nhắn Zalo hoặc gọi Hotline **0915.514.419** để được giáo viên hỗ trợ ngay nhé.',
        sources: [{ title: 'Liên hệ Lập Trình Robot', url: 'https://laptrinhrobot.com/lien-he.html' }]
      };
    }

    var qNorm = normalizeVietnamese(question);
    var qTokens = qNorm.split(' ').filter(function (t) { return t.length >= 2; });

    // Extract age if mentioned (e.g. "bé 8 tuổi", "11 tuổi")
    var ageMatch = qNorm.match(/\b([6-9]|1[0-8])\s*tuoi\b/);
    var ageReplyPrefix = '';
    if (ageMatch) {
      var age = parseInt(ageMatch[1], 10);
      if (age >= 7 && age <= 9) {
        ageReplyPrefix = 'Với bé **' + age + ' tuổi**, khóa khởi đầu phù hợp nhất là **Scratch 3.0 & Lego WeDo 2.0**.\n\n';
      } else if (age >= 10 && age <= 12) {
        ageReplyPrefix = 'Với bé **' + age + ' tuổi**, khóa khởi đầu phù hợp nhất là **Python, Pygame & mạch thông minh Raspberry Pi Pico**.\n\n';
      } else if (age >= 13 && age <= 14) {
        ageReplyPrefix = 'Với bé **' + age + ' tuổi**, khóa phù hợp nhất là **ESP32 MicroPython & IoT** (định hướng thi PCAP).\n\n';
      } else if (age >= 15 && age <= 18) {
        ageReplyPrefix = 'Với học sinh **' + age + ' tuổi**, lộ trình phù hợp nhất là **AI, AP Computer Science & Luyện thi Chuyên Tin C++**.\n\n';
      }
    }

    var scored = kb.entries.map(function (entry) {
      var score = 0;
      var keywords = entry.keywords || [];
      for (var k = 0; k < keywords.length; k++) {
        var kwNorm = normalizeVietnamese(keywords[k]);
        if (!kwNorm) continue;
        if (qNorm.indexOf(kwNorm) !== -1) {
          score += kwNorm.indexOf(' ') !== -1 ? 6 : 3;
        }
      }
      var titleNorm = normalizeVietnamese(entry.title || '');
      for (var t = 0; t < qTokens.length; t++) {
        if (titleNorm.indexOf(qTokens[t]) !== -1) {
          score += 1.5;
        }
      }
      return { entry: entry, score: score };
    }).filter(function (item) {
      return item.score > 0;
    }).sort(function (a, b) {
      return b.score - a.score;
    });

    if (scored.length === 0) {
      return {
        answer: 'Cảm ơn câu hỏi của bạn! Hiện tôi chưa có thông tin chi tiết cho nội dung này trong tài liệu trả lời tự động.\n\nPhụ huynh vui lòng:\n1. Nhắn **Zalo** hoặc gọi **Hotline** `0915.514.419` để kỹ sư tư vấn trực tiếp.\n2. Hoặc hỏi tôi về **lộ trình theo độ tuổi (7–18)**, **bảng học phí**, **học thử miễn phí** hoặc **địa chỉ Quận 12**.',
        sources: [
          { title: 'Liên Hệ & Học Phí', url: 'https://laptrinhrobot.com/lien-he.html' },
          { title: 'Đăng Ký Học Thử Miễn Phí', url: 'https://laptrinhrobot.com/#dang-ky' }
        ]
      };
    }

    var primary = scored[0].entry;
    var sources = [{ title: primary.title, url: primary.url }];
    if (scored[1] && scored[1].score >= Math.max(3, scored[0].score * 0.5)) {
      sources.push({ title: scored[1].entry.title, url: scored[1].entry.url });
    }

    var finalAnswer = ageReplyPrefix
      ? (ageReplyPrefix + primary.answer.replace(/\n\nNếu bạn cho tôi biết \*\*số tuổi hoặc lớp của bé\*\*.*$/i, '\n\nPhụ huynh có muốn đăng ký **học thử & kiểm tra năng lực miễn phí** cho bé không?'))
      : primary.answer;

    return {
      answer: finalAnswer,
      sources: sources
    };
  }

  function loadKnowledge() {
    if (!config.knowledgeUrl || typeof fetch !== 'function') return Promise.resolve();
    return fetch(config.knowledgeUrl)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (data && Array.isArray(data.entries)) {
          state.knowledge = data;
          renderQuickReplies();
        }
      })
      .catch(function () {
        // Silent fallback if opened via file:// or offline
      });
  }

  function queryAssistant(question) {
    if (config.workerUrl) {
      // Google Apps Script Web Apps do not support CORS preflight (OPTIONS),
      // so send text/plain to keep it a simple request while sending JSON body.
      var isAppsScript = /script\.google\.com/i.test(config.workerUrl);
      return fetch(config.workerUrl, {
        method: 'POST',
        headers: {
          'Content-Type': isAppsScript ? 'text/plain;charset=utf-8' : 'application/json'
        },
        body: JSON.stringify({
          message: question,
          lang: getLang(),
          history: state.history.slice(-6)
        })
      })
        .then(function (res) {
          if (!res.ok) throw new Error('Worker HTTP ' + res.status);
          return res.json();
        })
        .then(function (data) {
          if (!data || !data.answer) throw new Error('Invalid worker payload');
          return {
            answer: data.answer,
            sources: Array.isArray(data.sources) ? data.sources : []
          };
        })
        .catch(function () {
          // Graceful fallback to local knowledge.json
          return searchLocalKnowledge(question);
        });
    }

    return new Promise(function (resolve) {
      window.setTimeout(function () {
        resolve(searchLocalKnowledge(question));
      }, 420);
    });
  }

  // SVG icons (crisp single stroke style, zero emoji)
  var ICONS = {
    robot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 3v3" />' +
      '<circle cx="12" cy="2.5" r="0.8" fill="currentColor" stroke="none" />' +
      '<rect x="4" y="7" width="16" height="12" rx="4" />' +
      '<circle cx="9.2" cy="12.5" r="1.2" fill="currentColor" stroke="none" />' +
      '<circle cx="14.8" cy="12.5" r="1.2" fill="currentColor" stroke="none" />' +
      '<path d="M9.5 16h5" />' +
      '<path d="M2 12v2" />' +
      '<path d="M22 12v2" />' +
      '</svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" aria-hidden="true">' +
      '<path d="M18 6 6 18" />' +
      '<path d="m6 6 12 12" />' +
      '</svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="m22 2-7 20-4-9-9-4Z" />' +
      '<path d="M22 2 11 13" />' +
      '</svg>'
  };

  // DOM References
  var root, panel, fab, hint, messagesEl, inputEl, sendBtn, formEl, welcomeChipsEl;

  function buildWidget() {
    root = document.createElement('div');
    root.className = 'ltr-bot-root';
    root.setAttribute('data-position', config.position === 'right' ? 'right' : 'left');
    if (config.offsetBottom) {
      root.style.setProperty('--ltr-bot-offset-bottom', config.offsetBottom);
    }

    root.innerHTML =
      '<section class="ltr-bot-panel" id="ltr-bot-panel" role="dialog" aria-modal="false" aria-labelledby="ltr-bot-title" hidden>' +
        '<header class="ltr-bot-header">' +
          '<div class="ltr-bot-header-text">' +
            '<h2 class="ltr-bot-title" id="ltr-bot-title">' + escapeHtml(config.title) + '</h2>' +
            '<p class="ltr-bot-subtitle">' + escapeHtml(config.subtitle) + '</p>' +
          '</div>' +
          '<button type="button" class="ltr-bot-close" id="ltr-bot-close" aria-label="Đóng cửa sổ chat">' + ICONS.close + '</button>' +
        '</header>' +
        '<div class="ltr-bot-messages" id="ltr-bot-messages" aria-live="polite" aria-relevant="additions">' +
          '<div class="ltr-bot-msg ltr-bot-msg--bot">' +
            '<div class="ltr-bot-bubble">' +
              renderRichText(config.welcomeText) +
              '<div class="ltr-bot-chips" id="ltr-bot-welcome-chips"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<form class="ltr-bot-form" id="ltr-bot-form">' +
          '<input type="text" class="ltr-bot-input" id="ltr-bot-input" placeholder="' + escapeHtml(config.placeholder) + '" aria-label="Nhập câu hỏi của bạn" autocomplete="off" required />' +
          '<button type="submit" class="ltr-bot-send" id="ltr-bot-send" aria-label="Gửi câu hỏi">' + ICONS.send + '</button>' +
        '</form>' +
      '</section>' +
      '<div class="ltr-bot-launcher">' +
        '<button type="button" class="ltr-bot-fab" id="ltr-bot-fab" aria-label="Mở Trợ lý Lập Trình Robot" aria-expanded="false" aria-controls="ltr-bot-panel">' +
          ICONS.robot +
        '</button>' +
        '<div class="ltr-bot-hint" id="ltr-bot-hint">' +
          '<button type="button" class="ltr-bot-hint-text" id="ltr-bot-hint-open">' + escapeHtml(config.hintText) + '</button>' +
          '<button type="button" class="ltr-bot-hint-close" id="ltr-bot-hint-close" aria-label="Ẩn gợi ý">' + ICONS.close + '</button>' +
        '</div>' +
      '</div>';

    document.body.appendChild(root);

    panel = root.querySelector('#ltr-bot-panel');
    fab = root.querySelector('#ltr-bot-fab');
    hint = root.querySelector('#ltr-bot-hint');
    messagesEl = root.querySelector('#ltr-bot-messages');
    inputEl = root.querySelector('#ltr-bot-input');
    sendBtn = root.querySelector('#ltr-bot-send');
    formEl = root.querySelector('#ltr-bot-form');
    welcomeChipsEl = root.querySelector('#ltr-bot-welcome-chips');

    // Restore hint dismissal state
    try {
      if (window.sessionStorage.getItem(DEFAULT_HINT_DISMISSED_KEY) === '1') {
        hint.hidden = true;
      }
    } catch (_) {}

    renderQuickReplies();
    bindEvents();
  }

  function getLang() {
    if (window.LTR_BRAND && typeof window.LTR_BRAND.getLang === 'function') {
      return window.LTR_BRAND.getLang();
    }
    try {
      return window.localStorage.getItem('ltr_lang') === 'en' ? 'en' : 'vi';
    } catch (_) {
      return 'vi';
    }
  }

  var UI_COPY = {
    vi: {
      title: userConfig.title || 'Trợ lý Lập Trình Robot',
      subtitle: userConfig.subtitle || 'Hỏi đáp khóa học 7–18 tuổi, học phí & học thử',
      hintText: userConfig.hintText || 'Hỏi AI về khóa học & học phí',
      placeholder: userConfig.placeholder || 'Hỏi về độ tuổi, Scratch, Python, học phí...',
      welcomeText: userConfig.welcomeText || 'Xin chào! Tôi hỗ trợ tư vấn lộ trình **Lập trình & Robotics** (7–18 tuổi), **bảng học phí**, lịch học thử miễn phí và thông tin liên hệ tại Quận 12. Bạn muốn tìm hiểu phần nào?',
      sourcesLabel: 'Nguồn:',
      typingLabel: 'Đang trả lời',
      closeLabel: 'Đóng cửa sổ chat',
      sendLabel: 'Gửi câu hỏi',
      dismissLabel: 'Ẩn gợi ý',
      openFab: 'Mở Trợ lý Lập Trình Robot',
      closeFab: 'Đóng Trợ lý Lập Trình Robot',
      quickReplies: [
        { label: 'Lộ trình theo độ tuổi', question: 'Bé từ 7 đến 18 tuổi sẽ học những khóa lập trình và robotics nào tại Lập Trình Robot?' },
        { label: 'Học phí & hình thức học', question: 'Học phí lớp nhóm và dạy kèm 1:1 tại Lập Trình Robot là bao nhiêu?' },
        { label: 'Đăng ký học thử miễn phí', question: 'Làm sao để đăng ký học thử và kiểm tra năng lực miễn phí cho con?' }
      ]
    },
    en: {
      title: 'Lap Trình Robot Assistant',
      subtitle: 'Courses (ages 7–18), tuition & free trial',
      hintText: 'Ask AI about courses & tuition',
      placeholder: 'Ask about ages, Scratch, Python, tuition...',
      welcomeText: 'Hello! I help parents and students explore our **Coding & Robotics** roadmap (ages 7–18), **tuition tiers**, free trial sessions, and District 12 center info. How can I help today?',
      sourcesLabel: 'Sources:',
      typingLabel: 'Typing',
      closeLabel: 'Close chat window',
      sendLabel: 'Send question',
      dismissLabel: 'Dismiss hint',
      openFab: 'Open Lap Trình Robot Assistant',
      closeFab: 'Close Lap Trình Robot Assistant',
      quickReplies: [
        { label: 'Roadmap by age', question: 'Please reply in English: What coding and robotics courses are offered for kids aged 7 to 18 at Lap Trinh Robot?' },
        { label: 'Tuition & formats', question: 'Please reply in English: What are the tuition fees for group classes and 1:1 coaching?' },
        { label: 'Book a free trial', question: 'Please reply in English: How can I book a free trial class and aptitude check?' }
      ]
    }
  };

  function t() {
    return UI_COPY[getLang()] || UI_COPY.vi;
  }

  function applyWidgetLang() {
    if (!root) return;
    var c = t();
    var titleEl = root.querySelector('#ltr-bot-title');
    var subEl = root.querySelector('.ltr-bot-subtitle');
    var hintOpenEl = root.querySelector('#ltr-bot-hint-open');
    var hintCloseEl = root.querySelector('#ltr-bot-hint-close');
    var closeEl = root.querySelector('#ltr-bot-close');
    var welcomeBubble = root.querySelector('.ltr-bot-msg--bot .ltr-bot-bubble');
    if (titleEl) titleEl.textContent = c.title;
    if (subEl) subEl.textContent = c.subtitle;
    if (hintOpenEl) hintOpenEl.textContent = c.hintText;
    if (hintCloseEl) hintCloseEl.setAttribute('aria-label', c.dismissLabel);
    if (closeEl) closeEl.setAttribute('aria-label', c.closeLabel);
    if (inputEl) {
      inputEl.placeholder = c.placeholder;
      inputEl.setAttribute('aria-label', c.placeholder);
    }
    if (sendBtn) sendBtn.setAttribute('aria-label', c.sendLabel);
    if (fab) fab.setAttribute('aria-label', state.isOpen ? c.closeFab : c.openFab);
    if (welcomeBubble && state.history.length === 0) {
      welcomeBubble.innerHTML = renderRichText(c.welcomeText) + '<div class="ltr-bot-chips" id="ltr-bot-welcome-chips"></div>';
      welcomeChipsEl = root.querySelector('#ltr-bot-welcome-chips');
    }
    renderQuickReplies();
  }

  function renderQuickReplies() {
    if (!welcomeChipsEl) return;
    var lang = getLang();
    var items = (lang === 'vi' && state.knowledge && Array.isArray(state.knowledge.quickReplies) && state.knowledge.quickReplies.length > 0)
      ? state.knowledge.quickReplies
      : UI_COPY[lang].quickReplies;

    welcomeChipsEl.innerHTML = '';
    items.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ltr-bot-chip';
      btn.textContent = item.label;
      btn.addEventListener('click', function () {
        if (!state.isBusy) {
          handleSubmit(item.question);
        }
      });
      welcomeChipsEl.appendChild(btn);
    });
  }

  function openPanel() {
    if (state.isOpen) return;
    state.isOpen = true;
    hint.hidden = true;
    panel.hidden = false;
    panel.classList.add('is-opening');
    fab.setAttribute('aria-expanded', 'true');
    fab.setAttribute('aria-label', t().closeFab);
    window.dispatchEvent(new CustomEvent('ltr:chatopen', { detail: { open: true } }));

    window.requestAnimationFrame(function () {
      panel.classList.remove('is-opening');
      window.setTimeout(function () {
        if (inputEl) inputEl.focus();
      }, 60);
    });
  }

  function closePanel() {
    if (!state.isOpen) return;
    state.isOpen = false;
    panel.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
    fab.setAttribute('aria-label', t().openFab);
    window.dispatchEvent(new CustomEvent('ltr:chatopen', { detail: { open: false } }));
    fab.focus();
  }

  function appendUserMessage(text) {
    var row = document.createElement('div');
    row.className = 'ltr-bot-msg ltr-bot-msg--user';
    var bubble = document.createElement('div');
    bubble.className = 'ltr-bot-bubble';
    bubble.textContent = text;
    row.appendChild(bubble);
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function appendTypingIndicator() {
    var row = document.createElement('div');
    row.className = 'ltr-bot-msg ltr-bot-msg--bot';
    row.setAttribute('role', 'status');
    row.setAttribute('aria-label', 'Đang trả lời');
    row.innerHTML = '<div class="ltr-bot-typing"><span></span><span></span><span></span></div>';
    messagesEl.appendChild(row);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return row;
  }

  function appendBotMessage(result) {
    var row = document.createElement('div');
    row.className = 'ltr-bot-msg ltr-bot-msg--bot';

    var bubble = document.createElement('div');
    bubble.className = 'ltr-bot-bubble';
    bubble.innerHTML = renderRichText(result.answer);

    if (Array.isArray(result.sources) && result.sources.length > 0) {
      var sourcesEl = document.createElement('div');
      sourcesEl.className = 'ltr-bot-sources';
      var label = document.createElement('span');
      label.className = 'ltr-bot-sources-label';
      label.textContent = t().sourcesLabel;
      sourcesEl.appendChild(label);

      result.sources.forEach(function (src, idx) {
        if (idx > 0) {
          sourcesEl.appendChild(document.createTextNode(' · '));
        }
        var link = document.createElement('a');
        link.href = sanitizeUrl(src.url);
        if (/^https?:/i.test(link.href)) {
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        }
        link.textContent = src.title || src.url;
        sourcesEl.appendChild(link);
      });

      bubble.appendChild(sourcesEl);
    }

    row.appendChild(bubble);
    messagesEl.appendChild(row);

    // Scroll to start of the new answer so long multi-point replies are easy to read (matches sysquant.io.vn)
    var topOffset = row.offsetTop - 12;
    messagesEl.scrollTop = topOffset > 0 ? topOffset : 0;
  }

  function handleSubmit(questionText) {
    var q = String(questionText || '').trim();
    if (!q || state.isBusy) return;

    state.isBusy = true;
    sendBtn.disabled = true;
    inputEl.value = '';

    appendUserMessage(q);
    state.history.push({ role: 'user', content: q });
    var typingRow = appendTypingIndicator();

    queryAssistant(q)
      .then(function (result) {
        if (typingRow && typingRow.parentNode) {
          typingRow.parentNode.removeChild(typingRow);
        }
        appendBotMessage(result);
        state.history.push({ role: 'assistant', content: result.answer });
      })
      .finally(function () {
        state.isBusy = false;
        sendBtn.disabled = false;
        if (state.isOpen) inputEl.focus();
      });
  }

  function bindEvents() {
    fab.addEventListener('click', function () {
      if (state.isOpen) closePanel();
      else openPanel();
    });

    root.querySelector('#ltr-bot-close').addEventListener('click', closePanel);
    root.querySelector('#ltr-bot-hint-open').addEventListener('click', openPanel);
    root.querySelector('#ltr-bot-hint-close').addEventListener('click', function () {
      hint.hidden = true;
      try {
        window.sessionStorage.setItem(DEFAULT_HINT_DISMISSED_KEY, '1');
      } catch (_) {}
    });

    formEl.addEventListener('submit', function (e) {
      e.preventDefault();
      handleSubmit(inputEl.value);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.isOpen) {
        closePanel();
      }
    });

    window.addEventListener('ltr:langchange', applyWidgetLang);
  }

  function init() {
    buildWidget();
    applyWidgetLang();
    loadKnowledge();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
