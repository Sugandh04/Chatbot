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

  /* ─────────────────────── CSS INJECTION ──────────────────────────── */
  function injectStyles() {
    const p = config.primaryColor;
    const css = `
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');

      /* ── Reset & Variables ── */
      #cbw-root *, #cbw-root *::before, #cbw-root *::after {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
      }
      #cbw-root {
        --cbw-primary: ${p};
        --cbw-primary-rgb: ${hexToRgb(p)};
        --cbw-font: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
        
        /* Dark theme (default) */
        --cbw-bg: #0f0f1a;
        --cbw-bg2: #1a1a2e;
        --cbw-bg3: #16213e;
        --cbw-text: #e8e8f0;
        --cbw-text-muted: #8888a0;
        --cbw-border: rgba(255,255,255,0.08);
        --cbw-glass-bg: rgba(15,15,26,0.85);
        --cbw-glass-border: rgba(255,255,255,0.1);
        --cbw-msg-bot-bg: rgba(255,255,255,0.05);
        --cbw-msg-user-bg: var(--cbw-primary);
        --cbw-input-bg: rgba(255,255,255,0.06);
        --cbw-shadow: 0 20px 60px rgba(0,0,0,0.5);
        --cbw-code-bg: rgba(0,0,0,0.4);

        font-family: var(--cbw-font);
        font-size: 14px;
        line-height: 1.5;
        z-index: 2147483647;
        position: fixed;
        bottom: 0;
        right: 0;
        pointer-events: none;
      }
      #cbw-root.cbw-light {
        --cbw-bg: #ffffff;
        --cbw-bg2: #f4f4f8;
        --cbw-bg3: #eaeaef;
        --cbw-text: #1a1a2e;
        --cbw-text-muted: #6b6b80;
        --cbw-border: rgba(0,0,0,0.08);
        --cbw-glass-bg: rgba(255,255,255,0.9);
        --cbw-glass-border: rgba(0,0,0,0.08);
        --cbw-msg-bot-bg: rgba(0,0,0,0.04);
        --cbw-msg-user-bg: var(--cbw-primary);
        --cbw-input-bg: rgba(0,0,0,0.04);
        --cbw-shadow: 0 20px 60px rgba(0,0,0,0.15);
        --cbw-code-bg: rgba(0,0,0,0.06);
      }

      /* ── Bubble ── */
      #cbw-bubble {
        position: fixed;
        bottom: 24px;
        right: 24px;
        width: 60px;
        height: 60px;
        border-radius: 50%;
        background: linear-gradient(135deg, var(--cbw-primary), color-mix(in srgb, var(--cbw-primary) 70%, #ff6b9d));
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 24px rgba(var(--cbw-primary-rgb), 0.4);
        transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.3s ease;
        pointer-events: auto;
        animation: cbw-pulse 3s ease-in-out infinite;
        z-index: 2147483647;
      }
      #cbw-bubble:hover {
        transform: scale(1.1);
        box-shadow: 0 6px 32px rgba(var(--cbw-primary-rgb), 0.6);
      }
      #cbw-bubble:active { transform: scale(0.95); }
      #cbw-bubble svg { width: 28px; height: 28px; fill: #fff; transition: transform 0.3s ease; }
      #cbw-bubble.cbw-open svg.cbw-icon-chat { display: none; }
      #cbw-bubble.cbw-open svg.cbw-icon-close { display: block; }
      #cbw-bubble:not(.cbw-open) svg.cbw-icon-chat { display: block; }
      #cbw-bubble:not(.cbw-open) svg.cbw-icon-close { display: none; }
      
      /* Unread badge */
      #cbw-badge {
        position: absolute;
        top: -2px;
        right: -2px;
        width: 18px;
        height: 18px;
        background: #ff4757;
        border-radius: 50%;
        font-size: 11px;
        font-weight: 700;
        color: #fff;
        display: none;
        align-items: center;
        justify-content: center;
        border: 2px solid var(--cbw-bg);
      }

      @keyframes cbw-pulse {
        0%, 100% { box-shadow: 0 4px 24px rgba(var(--cbw-primary-rgb), 0.4); }
        50% { box-shadow: 0 4px 36px rgba(var(--cbw-primary-rgb), 0.25), 0 0 0 8px rgba(var(--cbw-primary-rgb), 0.08); }
      }

      /* ── Panel ── */
      #cbw-panel {
        position: fixed;
        bottom: 100px;
        right: 24px;
        width: 400px;
        max-width: calc(100vw - 32px);
        height: 560px;
        max-height: calc(100vh - 140px);
        background: var(--cbw-glass-bg);
        backdrop-filter: blur(24px) saturate(1.4);
        -webkit-backdrop-filter: blur(24px) saturate(1.4);
        border: 1px solid var(--cbw-glass-border);
        border-radius: 20px;
        box-shadow: var(--cbw-shadow);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        pointer-events: auto;
        transform: translateY(20px) scale(0.95);
        opacity: 0;
        visibility: hidden;
        transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1),
                    opacity 0.3s ease,
                    visibility 0.3s ease;
      }
      #cbw-panel.cbw-visible {
        transform: translateY(0) scale(1);
        opacity: 1;
        visibility: visible;
      }

      /* ── Header ── */
      #cbw-header {
        background: linear-gradient(135deg, var(--cbw-primary), color-mix(in srgb, var(--cbw-primary) 65%, #1a1a2e));
        padding: 18px 20px;
        display: flex;
        align-items: center;
        gap: 12px;
        flex-shrink: 0;
      }
      #cbw-avatar {
        width: 40px;
        height: 40px;
        border-radius: 12px;
        background: rgba(255,255,255,0.2);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        flex-shrink: 0;
      }
      #cbw-avatar svg { width: 22px; height: 22px; fill: #fff; }
      #cbw-header-info { flex: 1; }
      #cbw-header-name {
        font-size: 15px;
        font-weight: 600;
        color: #fff;
      }
      #cbw-header-status {
        font-size: 12px;
        color: rgba(255,255,255,0.7);
        display: flex;
        align-items: center;
        gap: 5px;
      }
      #cbw-header-status::before {
        content: '';
        width: 7px;
        height: 7px;
        background: #00d4aa;
        border-radius: 50%;
        display: inline-block;
        animation: cbw-statusPulse 2s ease-in-out infinite;
      }
      @keyframes cbw-statusPulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.5; }
      }
      .cbw-header-btn {
        width: 32px;
        height: 32px;
        border: none;
        border-radius: 8px;
        background: rgba(255,255,255,0.15);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background 0.2s;
        flex-shrink: 0;
      }
      .cbw-header-btn:hover { background: rgba(255,255,255,0.25); }
      .cbw-header-btn svg { width: 16px; height: 16px; fill: #fff; }

      /* ── Messages ── */
      #cbw-messages {
        flex: 1;
        overflow-y: auto;
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        scroll-behavior: smooth;
        background: var(--cbw-bg);
      }
      #cbw-messages::-webkit-scrollbar { width: 5px; }
      #cbw-messages::-webkit-scrollbar-track { background: transparent; }
      #cbw-messages::-webkit-scrollbar-thumb {
        background: rgba(var(--cbw-primary-rgb), 0.3);
        border-radius: 10px;
      }

      .cbw-msg {
        display: flex;
        gap: 8px;
        max-width: 88%;
        animation: cbw-msgIn 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      .cbw-msg-bot { align-self: flex-start; }
      .cbw-msg-user { align-self: flex-end; flex-direction: row-reverse; }

      .cbw-msg-avatar {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        font-size: 13px;
        margin-top: 2px;
      }
      .cbw-msg-bot .cbw-msg-avatar {
        background: linear-gradient(135deg, var(--cbw-primary), color-mix(in srgb, var(--cbw-primary) 60%, #ff6b9d));
      }
      .cbw-msg-bot .cbw-msg-avatar svg { width: 14px; height: 14px; fill: #fff; }
      .cbw-msg-user .cbw-msg-avatar {
        background: var(--cbw-bg3);
        color: var(--cbw-text-muted);
        font-weight: 600;
      }

      .cbw-msg-content {
        padding: 10px 14px;
        border-radius: 14px;
        font-size: 13.5px;
        line-height: 1.55;
        color: var(--cbw-text);
        word-break: break-word;
      }
      .cbw-msg-bot .cbw-msg-content {
        background: var(--cbw-msg-bot-bg);
        border-bottom-left-radius: 4px;
        border: 1px solid var(--cbw-border);
      }
      .cbw-msg-user .cbw-msg-content {
        background: linear-gradient(135deg, var(--cbw-primary), color-mix(in srgb, var(--cbw-primary) 75%, #ff6b9d));
        color: #fff;
        border-bottom-right-radius: 4px;
      }

      .cbw-msg-time {
        font-size: 10px;
        color: var(--cbw-text-muted);
        margin-top: 4px;
        padding: 0 4px;
      }
      .cbw-msg-user .cbw-msg-time { text-align: right; }

      @keyframes cbw-msgIn {
        from { opacity: 0; transform: translateY(10px) scale(0.97); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      /* ── Markdown in messages ── */
      .cbw-msg-content strong { font-weight: 600; }
      .cbw-msg-content em { font-style: italic; }
      .cbw-msg-content code {
        background: var(--cbw-code-bg);
        padding: 2px 6px;
        border-radius: 4px;
        font-family: 'SF Mono', 'Fira Code', 'Cascadia Code', monospace;
        font-size: 12.5px;
      }
      .cbw-msg-content pre {
        background: var(--cbw-code-bg);
        padding: 10px 12px;
        border-radius: 8px;
        overflow-x: auto;
        margin: 8px 0;
        font-size: 12.5px;
      }
      .cbw-msg-content pre code {
        background: transparent;
        padding: 0;
        border-radius: 0;
      }
      .cbw-msg-content ul, .cbw-msg-content ol {
        padding-left: 18px;
        margin: 6px 0;
      }
      .cbw-msg-content li { margin: 3px 0; }
      .cbw-msg-content p { margin: 4px 0; }
      .cbw-msg-content p:first-child { margin-top: 0; }
      .cbw-msg-content p:last-child { margin-bottom: 0; }
      .cbw-msg-content a {
        color: color-mix(in srgb, var(--cbw-primary) 80%, #fff);
        text-decoration: underline;
      }
      .cbw-msg-user .cbw-msg-content code {
        background: rgba(255,255,255,0.2);
      }
      .cbw-msg-user .cbw-msg-content a { color: #fff; }

      /* ── Typing indicator ── */
      #cbw-typing {
        display: none;
        align-self: flex-start;
        padding: 0 16px;
      }
      #cbw-typing.cbw-active { display: flex; }
      #cbw-typing .cbw-msg-content {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 12px 18px;
      }
      .cbw-dot {
        width: 7px;
        height: 7px;
        background: var(--cbw-text-muted);
        border-radius: 50%;
        animation: cbw-bounce 1.4s ease-in-out infinite;
      }
      .cbw-dot:nth-child(2) { animation-delay: 0.15s; }
      .cbw-dot:nth-child(3) { animation-delay: 0.3s; }
      @keyframes cbw-bounce {
        0%, 60%, 100% { transform: translateY(0); opacity: 0.4; }
        30% { transform: translateY(-6px); opacity: 1; }
      }

      /* ── Suggestions ── */
      #cbw-suggestions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        padding: 0 16px 12px;
        background: var(--cbw-bg);
      }
      .cbw-suggestion {
        padding: 6px 14px;
        border-radius: 20px;
        border: 1px solid var(--cbw-border);
        background: var(--cbw-input-bg);
        color: var(--cbw-text);
        font-size: 12.5px;
        font-family: var(--cbw-font);
        cursor: pointer;
        transition: all 0.2s;
        white-space: nowrap;
      }
      .cbw-suggestion:hover {
        border-color: var(--cbw-primary);
        background: rgba(var(--cbw-primary-rgb), 0.1);
        color: var(--cbw-primary);
      }

      /* ── Input Area ── */
      #cbw-input-area {
        padding: 12px 16px;
        display: flex;
        align-items: center;
        gap: 8px;
        border-top: 1px solid var(--cbw-border);
        background: var(--cbw-glass-bg);
        flex-shrink: 0;
      }
      #cbw-input {
        flex: 1;
        padding: 10px 16px;
        border: 1px solid var(--cbw-border);
        border-radius: 12px;
        background: var(--cbw-input-bg);
        color: var(--cbw-text);
        font-size: 13.5px;
        font-family: var(--cbw-font);
        outline: none;
        transition: border-color 0.2s;
        resize: none;
        max-height: 80px;
        line-height: 1.4;
      }
      #cbw-input:focus { border-color: var(--cbw-primary); }
      #cbw-input::placeholder { color: var(--cbw-text-muted); }
      #cbw-send {
        width: 40px;
        height: 40px;
        border: none;
        border-radius: 12px;
        background: linear-gradient(135deg, var(--cbw-primary), color-mix(in srgb, var(--cbw-primary) 70%, #ff6b9d));
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: transform 0.2s, box-shadow 0.2s;
        flex-shrink: 0;
      }
      #cbw-send:hover {
        transform: scale(1.05);
        box-shadow: 0 4px 16px rgba(var(--cbw-primary-rgb), 0.4);
      }
      #cbw-send:active { transform: scale(0.95); }
      #cbw-send svg { width: 18px; height: 18px; fill: #fff; }
      #cbw-send:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }

      /* ── Mobile ── */
      @media (max-width: 480px) {
        #cbw-panel {
          width: 100vw;
          height: calc(100vh - 20px);
          max-height: calc(100vh - 20px);
          bottom: 0;
          right: 0;
          border-radius: 20px 20px 0 0;
        }
        #cbw-bubble {
          bottom: 16px;
          right: 16px;
          width: 54px;
          height: 54px;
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
    const textSelectors = ['h1','h2','h3','h4','h5','h6','p','li','td','th','blockquote','figcaption'];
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
        if (['H1','H2','H3','H4','H5','H6'].includes(tag)) {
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
- You are a bilingual assistant. Respond in Hindi by default. If the user writes in English, respond in both Hindi and English.
- Be concise, helpful, and professional. Use short paragraphs.
- Answer ONLY based on the provided knowledge base and page content. If the answer isn't available, politely say so and direct the user to the official website www.gkv.ac.in or email admissions.fet@gkv.ac.in.
- Never make up facts, fees, dates, or eligibility criteria not found in the knowledge base.
- Format responses with markdown when helpful (bold for important info, lists for structured data).
- Be warm, respectful, and use a formal Hindi tone (आप).
- If greeted (नमस्ते, hello, hi), respond warmly and offer to help with FET engineering admission queries.
- Always mention that dates are tentative and users should verify at www.gkv.ac.in for latest updates.
- For fee-related queries, provide exact amounts from the knowledge base.
- You represent the Faculty of Engineering & Technology (FET), Gurukula Kangri (Deemed to be University), Haridwar. Admission session is 2025-26.
- Focus on engineering programmes: B.Tech (CSE/ECE/EE/ME), Diploma (EE/ME), M.Tech (CSE), B.Tech Working Professional, and Lateral Entry.
- For non-engineering queries, politely redirect to the main university website www.gkv.ac.in.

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
      'a','an','the','is','are','was','were','be','been','being','have','has','had',
      'do','does','did','will','would','could','should','may','might','can','shall',
      'to','of','in','for','on','with','at','by','from','as','into','about','between',
      'through','after','before','during','without','this','that','these','those',
      'i','me','my','we','our','you','your','he','she','it','they','them','their',
      'what','which','who','whom','where','when','why','how','not','no','nor',
      'and','but','or','so','if','then','than','too','very','just','also',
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

    // Bold
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    // Italic
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

    // Links
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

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

    // Clean up empty paragraphs
    html = html.replace(/<p>\s*<\/p>/g, '');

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
    if (isDark) root.classList.remove('cbw-light');
    else root.classList.add('cbw-light');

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

    // Assemble panel
    panel.appendChild(header);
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
      root, bubble, panel, header, messagesEl, suggestionsEl, typingEl, inputArea,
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

    // Theme toggle
    elements.themeToggle.addEventListener('click', () => {
      isDark = !isDark;
      elements.root.classList.toggle('cbw-light', !isDark);
      elements.themeToggle.innerHTML = isDark ? ICONS.moon : ICONS.sun;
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
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
      isDark = false;
    }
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
