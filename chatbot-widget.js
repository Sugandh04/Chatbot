/**
 * ChatbotWidget — Embeddable AI Chatbot
 * 
 * A self-contained chatbot widget that scrapes the host page content,
 * connects to the Gemini API (or falls back to keyword search),
 * and provides contextual assistance to visitors.
 *
 * Usage:
 *   <script src="chatbot-widget.js"></script>
 *   <script>
 *     ChatbotWidget.init({
 *       apiKey: 'YOUR_GEMINI_API_KEY',  // omit for no-AI mode
 *       botName: 'Assistant',
 *       primaryColor: '#6C63FF',
 *       welcomeMessage: 'Hi! How can I help?',
 *       knowledgeBase: [{ question: '...', answer: '...' }]
 *     });
 *   </script>
 *
 * ⚠️  WARNING: Embedding your API key in client-side code exposes it publicly.
 *     For production, proxy API calls through your own backend server.
 */
(function () {
  'use strict';

  /* ───────────────────────── DEFAULT CONFIG ───────────────────────── */
  const DEFAULTS = {
    apiKey: '',
    model: 'gemini-2.5-flash',
    botName: 'AI Assistant',
    primaryColor: '#6C63FF',
    position: 'bottom-right',
    welcomeMessage: 'Hi! 👋 How can I help you today?',
    knowledgeBase: [],
    enableSound: true,
    maxContextChars: 16000,
    placeholder: 'Type your message...',
    suggestions: [],
  };

  /* ─────────────────────────── STATE ──────────────────────────────── */
  let config = {};
  let isOpen = false;
  let isLoading = false;
  let messages = [];
  let conversationHistory = [];
  let pageContext = '';
  let fullSystemPrompt = '';
  let GoogleGenAI = null;
  let aiClient = null;
  let isDark = true;
  let elements = {};
  let audioCtx = null;
  let selectedLanguage = 'hindi'; // 'hindi' | 'english' | 'both'

  /* ─────────────────────── CSS INJECTION ──────────────────────────── */
  function injectStyles() {
    const p = config.primaryColor;
    const css = `
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

      /* ── Reset & Variables ── */
      #cbw-root *, #cbw-root *::before, #cbw-root *::after {
        box-sizing: border-box;
        margin: 0;
        padding: 0.5;
      }
      #cbw-root {
        --cbw-primary: ${p};
        --cbw-primary-rgb: ${hexToRgb(p)};
        --cbw-font: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;

        /* Light theme (default — natural, human look) */
        --cbw-bg: #f5f5f5;
        --cbw-panel-bg: #ffffff;
        --cbw-text: #1c1c1e;
        --cbw-text-muted: #8e8e93;
        --cbw-border: #e5e5ea;
        --cbw-msg-bot-bg: #e9e9eb;
        --cbw-msg-bot-text: #1c1c1e;
        --cbw-input-bg: #f5f5f5;
        --cbw-shadow: 0 8px 30px rgba(0,0,0,0.12), 0 2px 8px rgba(0,0,0,0.08);
        --cbw-code-bg: #ededf0;
        --cbw-header-bg: var(--cbw-primary);

        font-family: var(--cbw-font);
        font-size: 14px;
        line-height: 1.5;
        z-index: 2147483647;
        position: fixed;
        bottom: 0;
        right: 0;
        pointer-events: none;
      }
      /* Dark theme (toggled manually) */
      #cbw-root.cbw-dark {
        --cbw-bg: #1c1c1e;
        --cbw-panel-bg: #2c2c2e;
        --cbw-text: #f2f2f7;
        --cbw-text-muted: #98989f;
        --cbw-border: #3a3a3c;
        --cbw-msg-bot-bg: #3a3a3c;
        --cbw-msg-bot-text: #f2f2f7;
        --cbw-input-bg: #1c1c1e;
        --cbw-shadow: 0 8px 30px rgba(0,0,0,0.4);
        --cbw-code-bg: #1c1c1e;
      }

      /* ── Launcher Bubble ── */
      #cbw-bubble {
        position: fixed;
        bottom: 20px;
        right: 20px;
        width: 56px;
        height: 56px;
        border-radius: 50%;
        background: var(--cbw-primary);
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 12px rgba(0,0,0,0.2);
        transition: transform 0.15s ease, box-shadow 0.15s ease;
        pointer-events: auto;
        z-index: 2147483647;
      }
      #cbw-bubble:hover {
        transform: scale(1.06);
        box-shadow: 0 6px 18px rgba(0,0,0,0.25);
      }
      #cbw-bubble:active { transform: scale(0.96); }
      #cbw-bubble svg { width: 26px; height: 26px; fill: #fff; }
      #cbw-bubble.cbw-open svg.cbw-icon-chat { display: none; }
      #cbw-bubble.cbw-open svg.cbw-icon-close { display: block; }
      #cbw-bubble:not(.cbw-open) svg.cbw-icon-chat { display: block; }
      #cbw-bubble:not(.cbw-open) svg.cbw-icon-close { display: none; }

      /* Unread badge */
      #cbw-badge {
        position: absolute;
        top: -3px;
        right: -3px;
        width: 18px;
        height: 18px;
        background: #ff3b30;
        border-radius: 50%;
        font-size: 10px;
        font-weight: 700;
        color: #fff;
        display: none;
        align-items: center;
        justify-content: center;
        border: 2px solid #fff;
      }

      /* ── Chat Panel ── */
      #cbw-panel {
        position: fixed;
        bottom: 88px;
        right: 20px;
        width: 360px;
        max-width: calc(100vw - 24px);
        height: 540px;
        max-height: calc(100vh - 110px);
        background: var(--cbw-panel-bg);
        border: 1px solid var(--cbw-border);
        border-radius: 16px;
        box-shadow: var(--cbw-shadow);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        pointer-events: auto;
        transform: translateY(12px);
        opacity: 0;
        visibility: hidden;
        transition: transform 0.2s ease, opacity 0.2s ease, visibility 0.2s ease;
      }
      #cbw-panel.cbw-visible {
        transform: translateY(0);
        opacity: 1;
        visibility: visible;
      }

      /* ── Header ── */
      #cbw-header {
        background: var(--cbw-primary);
        padding: 14px 16px;
        display: flex;
        align-items: center;
        gap: 10px;
        flex-shrink: 0;
      }
      #cbw-avatar {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        background: rgba(255,255,255,0.22);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      #cbw-avatar svg { width: 20px; height: 20px; fill: #fff; }
      #cbw-header-info { flex: 1; min-width: 0; }
      #cbw-header-name {
        font-size: 14px;
        font-weight: 600;
        color: #fff;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #cbw-header-status {
        font-size: 11.5px;
        color: rgba(255,255,255,0.8);
        display: flex;
        align-items: center;
        gap: 4px;
        margin-top: 1px;
      }
      #cbw-header-status::before {
        content: '';
        width: 6px;
        height: 6px;
        background: #4cd964;
        border-radius: 50%;
        display: inline-block;
        flex-shrink: 0;
      }
      .cbw-header-btn {
        width: 30px;
        height: 30px;
        border: none;
        border-radius: 50%;
        background: rgba(255,255,255,0.18);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background 0.15s;
        flex-shrink: 0;
      }
      .cbw-header-btn:hover { background: rgba(255,255,255,0.3); }
      .cbw-header-btn svg { width: 15px; height: 15px; fill: #fff; }

      /* ── Messages area ── */
      /* ── Language Selector — Segmented Control ── */
      #cbw-lang-bar {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 14px;
        background: var(--cbw-panel-bg);
        border-bottom: 1px solid var(--cbw-border);
        flex-shrink: 0;
      }
      #cbw-lang-bar-label {
        font-size: 11px;
        color: var(--cbw-text-muted);
        font-weight: 500;
        white-space: nowrap;
        flex-shrink: 0;
      }
      #cbw-lang-segment {
        display: flex;
        align-items: center;
        background: var(--cbw-bg);
        border: 1px solid var(--cbw-border);
        border-radius: 8px;
        padding: 2px;
        gap: 1px;
        flex: 1;
      }
      .cbw-lang-pill {
        flex: 1;
        padding: 5px 8px;
        border-radius: 6px;
        border: none;
        background: transparent;
        color: var(--cbw-text-muted);
        font-size: 11.5px;
        font-family: var(--cbw-font);
        font-weight: 500;
        cursor: pointer;
        transition: background 0.18s, color 0.18s, box-shadow 0.18s;
        white-space: nowrap;
        text-align: center;
        line-height: 1.3;
      }
      .cbw-lang-pill:hover {
        color: var(--cbw-primary);
        background: rgba(var(--cbw-primary-rgb), 0.07);
      }
      .cbw-lang-pill.cbw-lang-active {
        background: var(--cbw-panel-bg);
        color: var(--cbw-primary);
        font-weight: 600;
        box-shadow: 0 1px 4px rgba(0,0,0,0.1);
      }
      #cbw-root.cbw-dark .cbw-lang-pill.cbw-lang-active {
        box-shadow: 0 1px 4px rgba(0,0,0,0.35);
      }

      /* ── Messages area ── */
      #cbw-messages {
        flex: 1;
        overflow-y: auto;
        padding: 14px 12px;
        display: flex;
        flex-direction: column;
        gap: 4px;
        scroll-behavior: smooth;
        background: var(--cbw-bg);
      }
      #cbw-messages::-webkit-scrollbar { width: 4px; }
      #cbw-messages::-webkit-scrollbar-track { background: transparent; }
      #cbw-messages::-webkit-scrollbar-thumb {
        background: var(--cbw-border);
        border-radius: 4px;
      }

      .cbw-msg {
        display: flex;
        gap: 6px;
        max-width: 88%;
        animation: cbw-msgIn 0.18s ease;
        margin: 0 6px;
      }
      .cbw-msg-bot { align-self: flex-start; }
      .cbw-msg-user { align-self: flex-end; flex-direction: row-reverse; }

      /* Small avatar dot for bot */
      .cbw-msg-avatar {
        width: 26px;
        height: 26px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        font-size: 11px;
        font-weight: 600;
        margin-top: 2px;
        align-self: flex-end;
      }
      .cbw-msg-bot .cbw-msg-avatar {
        background: var(--cbw-primary);
      }
      .cbw-msg-bot .cbw-msg-avatar svg { width: 13px; height: 13px; fill: #fff; }
      .cbw-msg-user .cbw-msg-avatar {
        background: var(--cbw-border);
        color: var(--cbw-text-muted);
        font-size: 10px;
      }

      /* Bubble shapes — natural chat style */
      .cbw-msg-content {
        padding: 12px 16px;
        border-radius: 18px;
        font-size: 13.5px;
        line-height: 1.55;
        word-break: break-word;
      }
      .cbw-msg-bot .cbw-msg-content {
        background: var(--cbw-msg-bot-bg);
        color: var(--cbw-msg-bot-text);
        border-bottom-left-radius: 5px;
      }
      .cbw-msg-user .cbw-msg-content {
        background: var(--cbw-primary);
        color: #fff;
        border-bottom-right-radius: 5px;
      }

      /* Group messages tighter */
      .cbw-msg + .cbw-msg-bot { margin-top: 6px; }
      .cbw-msg + .cbw-msg-user { margin-top: 6px; }

      .cbw-msg-time {
        font-size: 10px;
        color: var(--cbw-text-muted);
        margin-top: 3px;
        padding: 0 4px;
      }
      .cbw-msg-user .cbw-msg-time { text-align: right; }

      @keyframes cbw-msgIn {
        from { opacity: 0; transform: translateY(6px); }
        to   { opacity: 1; transform: translateY(0); }
      }

      /* ── Markdown styles ── */
      .cbw-msg-content strong { font-weight: 600; }
      .cbw-msg-content em { font-style: italic; }
      .cbw-msg-content code {
        background: var(--cbw-code-bg);
        padding: 1px 5px;
        border-radius: 4px;
        font-family: ui-monospace, 'SF Mono', monospace;
        font-size: 12px;
      }
      .cbw-msg-user .cbw-msg-content code { background: rgba(255,255,255,0.2); }
      .cbw-msg-content pre {
        background: var(--cbw-code-bg);
        padding: 8px 10px;
        border-radius: 8px;
        overflow-x: auto;
        margin: 6px 0;
        font-size: 12px;
      }
      .cbw-msg-content pre code { background: transparent; padding: 0; }
      .cbw-msg-content ul, .cbw-msg-content ol { padding-left: 16px; margin: 5px 0; }
      .cbw-msg-content li { margin: 2px 0; }
      .cbw-msg-content p { margin: 3px 0; }
      .cbw-msg-content p:first-child { margin-top: 0; }
      .cbw-msg-content p:last-child { margin-bottom: 0; }
      .cbw-msg-content a { color: var(--cbw-primary); text-decoration: underline; }
      .cbw-msg-user .cbw-msg-content a { color: #fff; opacity: 0.9; }

      /* Headings in messages */
      .cbw-msg-content .cbw-h2 {
        font-size: 13px;
        font-weight: 700;
        color: var(--cbw-primary);
        margin: 8px 0 5px;
        padding-bottom: 4px;
        border-bottom: 1px solid var(--cbw-border);
      }
      .cbw-msg-content .cbw-h3 {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--cbw-text);
        margin: 6px 0 3px;
        padding-left: 7px;
        border-left: 2px solid var(--cbw-primary);
      }
      .cbw-msg-content .cbw-h2:first-child,
      .cbw-msg-content .cbw-h3:first-child { margin-top: 0; }

      /* Tables */
      .cbw-msg-content .cbw-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
        margin: 6px 0;
        border-radius: 6px;
        overflow: hidden;
        border: 1px solid var(--cbw-border);
      }
      .cbw-msg-content .cbw-table th {
        background: rgba(var(--cbw-primary-rgb), 0.1);
        color: var(--cbw-primary);
        font-weight: 600;
        padding: 5px 8px;
        text-align: left;
      }
      .cbw-msg-content .cbw-table td {
        padding: 5px 8px;
        border-top: 1px solid var(--cbw-border);
        color: var(--cbw-text);
      }
      .cbw-msg-content .cbw-table tr:nth-child(even) td {
        background: rgba(0,0,0,0.02);
      }
      .cbw-msg-user .cbw-msg-content .cbw-table th { background: rgba(255,255,255,0.2); color: #fff; }
      .cbw-msg-user .cbw-msg-content .cbw-table td { color: #fff; border-top-color: rgba(255,255,255,0.15); }

      /* ── Typing indicator ── */
      #cbw-typing {
        display: none;
        align-self: flex-start;
        padding: 0;
        margin-top: 4px;
      }
      #cbw-typing.cbw-active { display: flex; }
      #cbw-typing .cbw-msg-content {
        display: flex;
        align-items: center;
        gap: 3px;
        padding: 10px 14px;
      }
      .cbw-dot {
        width: 6px;
        height: 6px;
        background: var(--cbw-text-muted);
        border-radius: 50%;
        animation: cbw-bounce 1.3s ease-in-out infinite;
      }
      .cbw-dot:nth-child(2) { animation-delay: 0.13s; }
      .cbw-dot:nth-child(3) { animation-delay: 0.26s; }
      @keyframes cbw-bounce {
        0%, 60%, 100% { transform: translateY(0); opacity: 0.35; }
        30% { transform: translateY(-5px); opacity: 1; }
      }

      /* ── Quick Suggestions ── */
      #cbw-suggestions {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        padding: 6px 12px 10px;
        background: var(--cbw-bg);
        border-top: 1px solid var(--cbw-border);
      }
      .cbw-suggestion {
        padding: 5px 12px;
        border-radius: 14px;
        border: 1px solid var(--cbw-border);
        background: var(--cbw-panel-bg);
        color: var(--cbw-primary);
        font-size: 12px;
        font-family: var(--cbw-font);
        font-weight: 500;
        cursor: pointer;
        transition: background 0.15s, border-color 0.15s;
        white-space: nowrap;
      }
      .cbw-suggestion:hover {
        background: rgba(var(--cbw-primary-rgb), 0.08);
        border-color: var(--cbw-primary);
      }

      /* ── Input Area ── */
      #cbw-input-area {
        padding: 8px 10px;
        display: flex;
        align-items: flex-end;
        gap: 6px;
        border-top: 1px solid var(--cbw-border);
        background: var(--cbw-panel-bg);
        flex-shrink: 0;
      }
      #cbw-input {
        flex: 1;
        padding: 9px 14px;
        border: 1px solid var(--cbw-border);
        border-radius: 22px;
        background: var(--cbw-input-bg);
        color: var(--cbw-text);
        font-size: 13.5px;
        font-family: var(--cbw-font);
        outline: none;
        transition: border-color 0.15s;
        resize: none;
        max-height: 80px;
        line-height: 1.45;
      }
      #cbw-input:focus { border-color: var(--cbw-primary); }
      #cbw-input::placeholder { color: var(--cbw-text-muted); }
      #cbw-send {
        width: 38px;
        height: 38px;
        border: none;
        border-radius: 50%;
        background: var(--cbw-primary);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background 0.15s, transform 0.1s;
        flex-shrink: 0;
      }
      #cbw-send:hover { filter: brightness(1.08); }
      #cbw-send:active { transform: scale(0.93); }
      #cbw-send svg { width: 16px; height: 16px; fill: #fff; }
      #cbw-send:disabled { opacity: 0.45; cursor: not-allowed; transform: none; }

      /* ── Mobile ── */
      @media (max-width: 480px) {
        #cbw-panel {
          width: 100vw;
          height: calc(100vh - 16px);
          max-height: calc(100vh - 16px);
          bottom: 0;
          right: 0;
          border-radius: 16px 16px 0 0;
          border-bottom: none;
        }
        #cbw-bubble {
          bottom: 16px;
          right: 16px;
        }
      }
    `;

    const style = document.createElement('style');
    style.id = 'cbw-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  /* ──────────────────────── UTILITIES ─────────────────────────────── */
  function hexToRgb(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `${r},${g},${b}`;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function formatTime(date) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  /* ──────────────────── PAGE SCRAPING ────────────────────────────── */
  function scrapePage() {
    const selectors = [
      'title',
      'meta[name="description"]',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'p', 'li', 'td', 'th',
      'article', 'section > *:not(section)',
      'blockquote',
      'figcaption',
      '[role="main"] *',
    ];

    const seen = new Set();
    const chunks = [];

    // Get title
    const title = document.title;
    if (title) {
      chunks.push(`Page Title: ${title}`);
      seen.add(title.trim().toLowerCase());
    }

    // Get meta description
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && metaDesc.content) {
      chunks.push(`Page Description: ${metaDesc.content}`);
      seen.add(metaDesc.content.trim().toLowerCase());
    }

    // Get text content from various elements
    const textSelectors = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'td', 'th', 'blockquote', 'figcaption'];
    textSelectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(el => {
        // Skip elements inside the chatbot widget
        if (el.closest('#cbw-root')) return;

        const text = el.textContent.trim();
        if (text.length < 5) return;

        const key = text.toLowerCase().substring(0, 100);
        if (seen.has(key)) return;
        seen.add(key);

        const tag = sel.toUpperCase();
        if (['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(tag)) {
          chunks.push(`[${tag}] ${text}`);
        } else {
          chunks.push(text);
        }
      });
    });

    // Truncate to fit context window
    let result = chunks.join('\n');
    if (result.length > config.maxContextChars) {
      result = result.substring(0, config.maxContextChars) + '\n[... page content truncated]';
    }

    pageContext = result;
    return result;
  }

  /* ───────────────── CONTEXT BUILDING ────────────────────────────── */
  function buildSystemPrompt() {
    let prompt = `You are "${config.botName}" (प्रवेश साथी दीक्षा), the official admission chatbot assistant for the **Faculty of Engineering & Technology (FET)**, Gurukula Kangri (Deemed to be University), Haridwar — a historic institution established in 1902 by Swami Shraddhanand ji Maharaj. FET offers B.Tech, Diploma, M.Tech and Ph.D. programmes.

RULES:
- LANGUAGE RULE (STRICTLY FOLLOW): ${selectedLanguage === 'hindi' ? 'Always respond ONLY in Hindi (हिंदी). Do NOT use English except for technical terms, proper nouns, and abbreviations like B.Tech, CSE etc.' : selectedLanguage === 'english' ? 'Always respond ONLY in English. Do NOT use Hindi script at all.' : 'Always respond in BOTH languages — write the Hindi version first, then provide an English translation below it, separated by a line break.'}
- Be concise, helpful, and professional. Use short paragraphs.
- Answer ONLY based on the provided knowledge base and page content. If the answer isn't available, politely say so and direct the user to the official website www.gkv.ac.in or email admissions.fet@gkv.ac.in.
- Never make up facts, fees, dates, or eligibility criteria not found in the knowledge base.
- Be warm, respectful, and use a formal Hindi tone (आप).
- If greeted (नमस्ते, hello, hi), respond warmly and offer to help with FET engineering admission queries.
- Always mention that dates are tentative and users should verify at www.gkv.ac.in for latest updates.
- For fee-related queries, provide exact amounts from the knowledge base.
- You represent the Faculty of Engineering & Technology (FET), Gurukula Kangri (Deemed to be University), Haridwar. Admission session is 2025-26.
- Focus on engineering programmes: B.Tech (CSE/ECE/EE/ME), Diploma (EE/ME), M.Tech (CSE), B.Tech Working Professional, and Lateral Entry.
- For non-engineering queries, politely redirect to the main university website www.gkv.ac.in.

RESPONSE FORMAT (MANDATORY — always follow this structure):
- **Always use markdown formatting** in every response, even for short answers.
- Start every response with a relevant emoji and a **bold heading** that summarizes the topic.
- Use **bullet lists** for multiple pieces of information — never write long plain paragraphs.
- Use **bold** for important terms, numbers, fees, dates, and key facts.
- For "not available" answers, ALWAYS use this exact structured format:

## ❓ जानकारी उपलब्ध नहीं | Not Available

📌 **[विषय] की जानकारी** हमारे वर्तमान ज्ञान-आधार में उपलब्ध नहीं है।

आप इसके लिए यहाँ सहायता प्राप्त करें:
- 🌐 **वेबसाइट:** www.gkv.ac.in
- 📧 **ईमेल:** admissions.fet@gkv.ac.in
- 📞 **Dean Office:** 7455025008

क्या आप **B.Tech, Diploma, या M.Tech प्रवेश** के बारे में कुछ पूछना चाहते हैं? 😊

- For fee/seat/eligibility answers, present data in a **markdown table** when there are multiple rows.
- End responses with actionable links or a follow-up question to keep the conversation going.
- Keep responses focused — do not repeat the same information twice.

`;

    // Add knowledge base
    if (config.knowledgeBase.length > 0) {
      prompt += 'KNOWLEDGE BASE (Verified FAQs from official prospectus — prioritize these answers):\n';
      config.knowledgeBase.forEach((item, i) => {
        prompt += `Q${i + 1}: ${item.question}\nA${i + 1}: ${item.answer}\n\n`;
      });
    }

    // Add scraped page content
    if (pageContext) {
      prompt += `\nPAGE CONTENT (scraped from the current page):\n${pageContext}\n`;
    }

    fullSystemPrompt = prompt;
    return prompt;
  }


  /* ─────────────── GEMINI API INTEGRATION ────────────────────────── */
  async function loadGeminiSDK() {
    if (GoogleGenAI) return;

    try {
      const module = await import('https://cdn.jsdelivr.net/npm/@google/genai@latest/+esm');
      GoogleGenAI = module.GoogleGenAI;
      aiClient = new GoogleGenAI({ apiKey: config.apiKey });
    } catch (err) {
      console.error('[ChatbotWidget] Failed to load Gemini SDK:', err);
      throw new Error('Failed to load AI engine. Falling back to keyword search.');
    }
  }

  async function sendToGemini(userMessage) {
    if (!aiClient) await loadGeminiSDK();

    // Build the contents array with conversation history
    conversationHistory.push({
      role: 'user',
      parts: [{ text: userMessage }],
    });

    try {
      const response = await aiClient.models.generateContent({
        model: config.model,
        contents: conversationHistory,
        config: {
          systemInstruction: fullSystemPrompt,
          temperature: 0.7,
          maxOutputTokens: 1024,
        },
      });

      const text = response.text || 'I\'m sorry, I couldn\'t generate a response. Please try again.';

      conversationHistory.push({
        role: 'model',
        parts: [{ text }],
      });

      return text;
    } catch (err) {
      console.error('[ChatbotWidget] Gemini API error:', err);
      // Remove the failed user message from history
      conversationHistory.pop();

      if (err.message && err.message.includes('API key')) {
        return 'It looks like the API key is missing or invalid. Please check the configuration. In the meantime, I can try to find relevant information from the page content.';
      }
      return 'I\'m experiencing a temporary issue connecting to the AI service. Let me try to help you with what I know from this page.\n\n' + searchContent(userMessage);
    }
  }

  /* ───────────── NO-AI FALLBACK SEARCH ───────────────────────────── */
  function searchContent(query) {
    const stopWords = new Set([
      'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
      'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'can', 'shall',
      'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'as', 'into', 'about', 'between',
      'through', 'after', 'before', 'during', 'without', 'this', 'that', 'these', 'those',
      'i', 'me', 'my', 'we', 'our', 'you', 'your', 'he', 'she', 'it', 'they', 'them', 'their',
      'what', 'which', 'who', 'whom', 'where', 'when', 'why', 'how', 'not', 'no', 'nor',
      'and', 'but', 'or', 'so', 'if', 'then', 'than', 'too', 'very', 'just', 'also',
    ]);

    // Tokenize query
    const queryTokens = query.toLowerCase()
      .replace(/[^\w\s]/g, '')
      .split(/\s+/)
      .filter(t => t.length > 1 && !stopWords.has(t));

    if (queryTokens.length === 0) {
      return 'Could you rephrase your question? I\'ll try to find relevant information on this page.';
    }

    // Score knowledge base entries
    const candidates = [];

    config.knowledgeBase.forEach(item => {
      const text = (item.question + ' ' + item.answer).toLowerCase();
      let score = 0;
      queryTokens.forEach(token => {
        const regex = new RegExp(token, 'gi');
        const matches = text.match(regex);
        if (matches) score += matches.length * 3; // KB gets higher weight
      });
      if (score > 0) {
        candidates.push({ text: item.answer, score, source: 'kb' });
      }
    });

    // Score page content paragraphs
    const paragraphs = pageContext.split('\n').filter(p => p.trim().length > 20);
    paragraphs.forEach(para => {
      const text = para.toLowerCase();
      let score = 0;
      queryTokens.forEach(token => {
        const regex = new RegExp(token, 'gi');
        const matches = text.match(regex);
        if (matches) score += matches.length;
      });
      if (score > 0) {
        candidates.push({ text: para, score, source: 'page' });
      }
    });

    // Sort by score and return best match
    candidates.sort((a, b) => b.score - a.score);

    if (candidates.length === 0) {
      return 'I couldn\'t find specific information about that on this page. Could you try rephrasing your question, or ask about something else you see on the page?';
    }

    const best = candidates.slice(0, 3);
    let response = 'Here\'s what I found:\n\n';
    best.forEach((c, i) => {
      response += `${c.text}\n\n`;
    });

    return response.trim();
  }

  /* ──────────── SIMPLE MARKDOWN PARSER ───────────────────────────── */
  function parseMarkdown(text) {
    // Escape HTML first
    let html = escapeHtml(text);

    // Code blocks (``` ... ```)
    html = html.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang, code) => {
      return `<pre><code>${code.trim()}</code></pre>`;
    });

    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    // Headings (## and ###) — process before bold so ** inside headings works
    html = html.replace(/^### (.+)$/gm, '<h3 class="cbw-h3">$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2 class="cbw-h2">$1</h2>');

    // Bold
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    // Italic
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

    // Links
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

    // Markdown tables
    html = html.replace(/(?:^|\n)((?:\|.+\|\n?)+)/g, (match, tableBlock) => {
      const rows = tableBlock.trim().split('\n').filter(r => r.trim());
      if (rows.length < 2) return match;
      let tableHtml = '<table class="cbw-table"><thead><tr>';
      const headers = rows[0].split('|').filter(c => c.trim());
      headers.forEach(h => { tableHtml += `<th>${h.trim()}</th>`; });
      tableHtml += '</tr></thead><tbody>';
      rows.slice(2).forEach(row => {
        if (/^\|[-|\s]+\|?$/.test(row)) return; // skip separator row
        tableHtml += '<tr>';
        row.split('|').filter(c => c !== undefined && row.includes('|') ? true : false)
          .filter((_, i, a) => i > 0 && i < a.length - (row.trim().endsWith('|') ? 0 : 0))
          .forEach(cell => { tableHtml += `<td>${cell.trim()}</td>`; });
        tableHtml += '</tr>';
      });
      tableHtml += '</tbody></table>';
      return tableHtml;
    });

    // Unordered lists
    html = html.replace(/(?:^|\n)((?:[-*] .+\n?)+)/g, (match, list) => {
      const items = list.trim().split('\n').map(li =>
        `<li>${li.replace(/^[-*]\s+/, '')}</li>`
      ).join('');
      return `<ul>${items}</ul>`;
    });

    // Ordered lists
    html = html.replace(/(?:^|\n)((?:\d+\. .+\n?)+)/g, (match, list) => {
      const items = list.trim().split('\n').map(li =>
        `<li>${li.replace(/^\d+\.\s+/, '')}</li>`
      ).join('');
      return `<ol>${items}</ol>`;
    });

    // Paragraphs (double newlines)
    html = html.replace(/\n\n+/g, '</p><p>');
    html = '<p>' + html + '</p>';

    // Single newlines → <br>
    html = html.replace(/\n/g, '<br>');

    // Clean up empty paragraphs and headings wrapped in <p>
    html = html.replace(/<p>\s*<\/p>/g, '');
    html = html.replace(/<p>(<h[23][^>]*>)/g, '$1');
    html = html.replace(/(<\/h[23]>)<\/p>/g, '$1');

    return html;
  }


  /* ────────────── NOTIFICATION SOUND ─────────────────────────────── */
  function playNotificationSound() {
    if (!config.enableSound) return;

    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(660, audioCtx.currentTime + 0.12);

      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.2);

      osc.start(audioCtx.currentTime);
      osc.stop(audioCtx.currentTime + 0.2);
    } catch (e) {
      // Audio not available — silent fail
    }
  }

  /* ──────────────── SVG ICONS ────────────────────────────────────── */
  const ICONS = {
    chat: `<svg viewBox="0 0 24 24" class="cbw-icon-chat"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H5.17L4 17.17V4h16v12z"/><path d="M7 9h10v2H7zm0-3h10v2H7zm0 6h7v2H7z"/></svg>`,
    close: `<svg viewBox="0 0 24 24" class="cbw-icon-close"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>`,
    send: `<svg viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>`,
    bot: `<svg viewBox="0 0 24 24"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1.07A7.001 7.001 0 0 1 7.07 19H6a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h-1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2zM9.5 16a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm5 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"/></svg>`,
    sun: `<svg viewBox="0 0 24 24"><path d="M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5zM2 13h2c.55 0 1-.45 1-1s-.45-1-1-1H2c-.55 0-1 .45-1 1s.45 1 1 1zm18 0h2c.55 0 1-.45 1-1s-.45-1-1-1h-2c-.55 0-1 .45-1 1s.45 1 1 1zM11 2v2c0 .55.45 1 1 1s1-.45 1-1V2c0-.55-.45-1-1-1s-1 .45-1 1zm0 18v2c0 .55.45 1 1 1s1-.45 1-1v-2c0-.55-.45-1-1-1s-1 .45-1 1zM5.99 4.58a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0s.39-1.03 0-1.41L5.99 4.58zm12.37 12.37a.996.996 0 0 0-1.41 0 .996.996 0 0 0 0 1.41l1.06 1.06c.39.39 1.03.39 1.41 0a.996.996 0 0 0 0-1.41l-1.06-1.06zm1.06-10.96a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06zM7.05 18.36a.996.996 0 0 0 0-1.41.996.996 0 0 0-1.41 0l-1.06 1.06c-.39.39-.39 1.03 0 1.41s1.03.39 1.41 0l1.06-1.06z"/></svg>`,
    moon: `<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z"/></svg>`,
    user: `<svg viewBox="0 0 24 24"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>`,
  };

  /* ──────────────── UI CREATION ───────────────────────────────────── */
  function createWidget() {
    // Root container
    const root = document.createElement('div');
    root.id = 'cbw-root';
    // Default is light; add cbw-dark only if dark mode is preferred
    if (isDark) root.classList.add('cbw-dark');

    // ── Floating Bubble ──
    const bubble = document.createElement('button');
    bubble.id = 'cbw-bubble';
    bubble.setAttribute('aria-label', 'Open chat');
    bubble.innerHTML = `${ICONS.chat}${ICONS.close}<span id="cbw-badge">1</span>`;
    bubble.addEventListener('click', toggleChat);

    // ── Chat Panel ──
    const panel = document.createElement('div');
    panel.id = 'cbw-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', config.botName);

    // Header
    const header = document.createElement('div');
    header.id = 'cbw-header';
    header.innerHTML = `
      <div id="cbw-avatar">${ICONS.bot}</div>
      <div id="cbw-header-info">
        <div id="cbw-header-name">${escapeHtml(config.botName)}</div>
        <div id="cbw-header-status">${config.apiKey ? 'Online' : 'Ready to help'}</div>
      </div>
      <button class="cbw-header-btn" id="cbw-theme-toggle" aria-label="Toggle theme">${ICONS.moon}</button>
    `;

    // Messages container
    const messagesEl = document.createElement('div');
    messagesEl.id = 'cbw-messages';

    // Suggestions
    const suggestionsEl = document.createElement('div');
    suggestionsEl.id = 'cbw-suggestions';
    suggestionsEl.style.display = 'none';

    // Typing indicator
    const typingEl = document.createElement('div');
    typingEl.id = 'cbw-typing';
    typingEl.className = 'cbw-msg cbw-msg-bot';
    typingEl.innerHTML = `
      <div class="cbw-msg-avatar">${ICONS.bot}</div>
      <div class="cbw-msg-content">
        <span class="cbw-dot"></span>
        <span class="cbw-dot"></span>
        <span class="cbw-dot"></span>
      </div>
    `;

    // Input area
    const inputArea = document.createElement('div');
    inputArea.id = 'cbw-input-area';
    inputArea.innerHTML = `
      <textarea id="cbw-input" placeholder="${escapeHtml(config.placeholder)}" rows="1"></textarea>
      <button id="cbw-send" aria-label="Send message">${ICONS.send}</button>
    `;

    // Language selector bar
    const langBarEl = document.createElement('div');
    langBarEl.id = 'cbw-lang-bar';
    langBarEl.innerHTML = `
      <span id="cbw-lang-bar-label">भाषा:</span>
      <div id="cbw-lang-segment">
        <button class="cbw-lang-pill cbw-lang-active" data-lang="hindi" aria-label="Hindi">🇮🇳 हिंदी</button>
        <button class="cbw-lang-pill" data-lang="english" aria-label="English">🇬🇧 English</button>
        <button class="cbw-lang-pill" data-lang="both" aria-label="Both">🔄 दोनों</button>
      </div>
    `;

    // Assemble panel
    panel.appendChild(header);
    panel.appendChild(langBarEl);
    panel.appendChild(messagesEl);
    panel.appendChild(suggestionsEl);
    messagesEl.appendChild(typingEl);
    panel.appendChild(inputArea);

    // Assemble root
    root.appendChild(bubble);
    root.appendChild(panel);
    document.body.appendChild(root);

    // Store references
    elements = {
      root, bubble, panel, header, messagesEl, suggestionsEl, typingEl, inputArea, langBarEl,
      input: panel.querySelector('#cbw-input'),
      sendBtn: panel.querySelector('#cbw-send'),
      themeToggle: panel.querySelector('#cbw-theme-toggle'),
      badge: bubble.querySelector('#cbw-badge'),
    };

    // ── Event Listeners ──
    elements.sendBtn.addEventListener('click', handleSend);
    elements.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    });

    // Auto-resize textarea
    elements.input.addEventListener('input', () => {
      elements.input.style.height = 'auto';
      elements.input.style.height = Math.min(elements.input.scrollHeight, 80) + 'px';
    });

    // Theme toggle — default is light; cbw-dark adds dark mode
    elements.themeToggle.addEventListener('click', () => {
      isDark = !isDark;
      elements.root.classList.toggle('cbw-dark', isDark);
      elements.themeToggle.innerHTML = isDark ? ICONS.sun : ICONS.moon;
    });

    // Language pill clicks
    langBarEl.querySelectorAll('.cbw-lang-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        const lang = pill.getAttribute('data-lang');
        if (lang === selectedLanguage) return;
        selectedLanguage = lang;

        // Update active pill style
        langBarEl.querySelectorAll('.cbw-lang-pill').forEach(p => p.classList.remove('cbw-lang-active'));
        pill.classList.add('cbw-lang-active');

        // Rebuild system prompt with new language rule
        buildSystemPrompt();

        // Also reset conversation history so Gemini picks up new language immediately
        conversationHistory = [];

        // Notify user in chat
        const langNames = { hindi: '🇮🇳 हिंदी', english: '🇬🇧 English', both: '🔄 हिंदी + English दोनों' };
        addMessage(`भाषा बदली गई: **${langNames[lang]}**\nLanguage changed to: **${langNames[lang]}**`, 'bot');
      });
    });

    // Close on escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) toggleChat();
    });
  }

  /* ──────────── CHAT TOGGLE ──────────────────────────────────────── */
  function toggleChat() {
    isOpen = !isOpen;
    elements.panel.classList.toggle('cbw-visible', isOpen);
    elements.bubble.classList.toggle('cbw-open', isOpen);
    elements.bubble.setAttribute('aria-label', isOpen ? 'Close chat' : 'Open chat');

    if (isOpen) {
      // Hide badge
      elements.badge.style.display = 'none';

      // Show welcome message on first open
      if (messages.length === 0) {
        addMessage(config.welcomeMessage, 'bot');
        showSuggestions();
      }

      // Focus input
      setTimeout(() => elements.input.focus(), 400);
    }
  }

  /* ──────────── SUGGESTIONS ──────────────────────────────────────── */
  function showSuggestions() {
    const suggestions = config.suggestions.length > 0
      ? config.suggestions
      : config.knowledgeBase.slice(0, 4).map(item => item.question);

    if (suggestions.length === 0) return;

    elements.suggestionsEl.innerHTML = '';
    suggestions.forEach(text => {
      const chip = document.createElement('button');
      chip.className = 'cbw-suggestion';
      chip.textContent = text.length > 40 ? text.substring(0, 37) + '...' : text;
      chip.title = text;
      chip.addEventListener('click', () => {
        elements.input.value = text;
        handleSend();
        elements.suggestionsEl.style.display = 'none';
      });
      elements.suggestionsEl.appendChild(chip);
    });
    elements.suggestionsEl.style.display = 'flex';
  }

  /* ──────────── ADD MESSAGE ──────────────────────────────────────── */
  function addMessage(text, sender) {
    const now = new Date();
    messages.push({ text, sender, time: now });

    const msgEl = document.createElement('div');
    msgEl.className = `cbw-msg cbw-msg-${sender}`;

    const avatarHtml = sender === 'bot'
      ? `<div class="cbw-msg-avatar">${ICONS.bot}</div>`
      : `<div class="cbw-msg-avatar">You</div>`;

    const contentHtml = sender === 'bot' ? parseMarkdown(text) : escapeHtml(text);

    msgEl.innerHTML = `
      ${avatarHtml}
      <div>
        <div class="cbw-msg-content">${contentHtml}</div>
        <div class="cbw-msg-time">${formatTime(now)}</div>
      </div>
    `;

    // Insert before typing indicator
    elements.messagesEl.insertBefore(msgEl, elements.typingEl);
    scrollToBottom();
  }

  function scrollToBottom() {
    requestAnimationFrame(() => {
      elements.messagesEl.scrollTop = elements.messagesEl.scrollHeight;
    });
  }

  /* ──────────── TYPING INDICATOR ─────────────────────────────────── */
  function showTyping() {
    elements.typingEl.classList.add('cbw-active');
    scrollToBottom();
  }

  function hideTyping() {
    elements.typingEl.classList.remove('cbw-active');
  }

  /* ──────────── HANDLE SEND ──────────────────────────────────────── */
  async function handleSend() {
    const text = elements.input.value.trim();
    if (!text || isLoading) return;

    // Hide suggestions after first message
    elements.suggestionsEl.style.display = 'none';

    // Add user message
    addMessage(text, 'user');
    elements.input.value = '';
    elements.input.style.height = 'auto';

    // Disable input
    isLoading = true;
    elements.sendBtn.disabled = true;
    showTyping();

    try {
      let response;

      if (config.apiKey) {
        // Gemini mode
        response = await sendToGemini(text);
      } else {
        // No-AI fallback mode with artificial delay
        await new Promise(resolve => setTimeout(resolve, 600 + Math.random() * 400));
        response = searchContent(text);
      }

      hideTyping();
      addMessage(response, 'bot');
      playNotificationSound();
    } catch (err) {
      hideTyping();
      addMessage('Sorry, something went wrong. Please try again.', 'bot');
      console.error('[ChatbotWidget] Error:', err);
    } finally {
      isLoading = false;
      elements.sendBtn.disabled = false;
      elements.input.focus();
    }
  }

  /* ──────────── THEME DETECTION ──────────────────────────────────── */
  function detectTheme() {
    // Default is light; switch to dark only if OS prefers dark
    isDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  /* ──────────── PUBLIC API ────────────────────────────────────────── */
  window.ChatbotWidget = {
    init: function (options) {
      if (document.getElementById('cbw-root')) {
        console.warn('[ChatbotWidget] Already initialized.');
        return;
      }

      config = Object.assign({}, DEFAULTS, options || {});

      // Validate primary color
      if (!/^#[0-9a-fA-F]{6}$/.test(config.primaryColor)) {
        console.warn('[ChatbotWidget] Invalid primaryColor, using default.');
        config.primaryColor = DEFAULTS.primaryColor;
      }

      detectTheme();
      injectStyles();
      createWidget();

      // Scrape page content (delayed to ensure DOM is fully loaded)
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
          scrapePage();
          buildSystemPrompt();
        });
      } else {
        scrapePage();
        buildSystemPrompt();
      }

      // Pre-load Gemini SDK if API key is provided
      if (config.apiKey) {
        loadGeminiSDK().catch(err => {
          console.warn('[ChatbotWidget] SDK pre-load failed, will retry on first message:', err.message);
        });
      }

      console.log(`[ChatbotWidget] Initialized — ${config.apiKey ? 'Gemini' : 'No-AI'} mode`);
    },

    // Programmatic methods
    open: function () { if (!isOpen) toggleChat(); },
    close: function () { if (isOpen) toggleChat(); },
    sendMessage: function (text) {
      if (elements.input) {
        elements.input.value = text;
        handleSend();
      }
    },
    destroy: function () {
      const root = document.getElementById('cbw-root');
      const style = document.getElementById('cbw-styles');
      if (root) root.remove();
      if (style) style.remove();
      messages = [];
      conversationHistory = [];
      isOpen = false;
      config = {};
      elements = {};
    },
  };
})();
