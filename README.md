# Chatbot

A self-contained, embeddable AI chatbot widget, with a demo page: an admissions assistant for the Faculty of Engineering & Technology (FET), Gurukula Kangri, Haridwar.

## How it works

`chatbot-widget.js` is a single script that injects a chat bubble and window into any page. It:

- reads the **host page's content** to answer questions about it
- uses a configurable **knowledge base** of question/answer pairs
- calls the **Gemini API** when an API key is supplied, and **falls back to keyword search** when it isn't
- supports dark/light themes, suggestion chips, sound and a custom accent colour

The demo (`index.html`) is a bilingual (Hindi/English) FET admissions page with the assistant "Pravesh Saathi Diksha" answering questions on fees, seats, departments, and diploma and lateral-entry eligibility.

## Usage

```html
<script src="chatbot-widget.js"></script>
<script>
  ChatbotWidget.init({
    apiKey: '',                      // optional: omit for no-AI (keyword) mode
    botName: 'Assistant',
    primaryColor: '#6C63FF',
    welcomeMessage: 'Hi! How can I help?',
    suggestions: ['What are the fees?'],
    knowledgeBase: [
      { question: 'What are the fees?', answer: '...' }
    ]
  });
</script>
```

### Options

| Option | Purpose | Default |
|---|---|---|
| `apiKey` | Gemini API key (leave empty for keyword mode) | `''` |
| `model` | Gemini model | `gemini-2.5-flash` |
| `botName` | Name shown in the header | `AI Assistant` |
| `primaryColor` | Accent colour | `#6C63FF` |
| `position` | Bubble position | `bottom-right` |
| `welcomeMessage` | First message | `Hi! 👋 How can I help you today?` |
| `knowledgeBase` | Array of `{ question, answer }` | `[]` |
| `suggestions` | Quick-reply chips | `[]` |
| `enableSound` | Notification sound | `true` |

> **Security note:** an API key placed in client-side code is visible to everyone who opens the page. For production, proxy Gemini calls through your own backend instead of embedding the key.

## Run the demo

Open `index.html` in a browser, or serve the folder with `npx serve`.

## Files

```
chatbot-widget.js   The widget (styles are injected by the script)
index.html          FET admissions demo page and widget configuration
index.css           Demo page styles
FET-brochure.pdf    Source material for the knowledge base
```

## Tech

Vanilla JavaScript, Google Gemini API, HTML/CSS
