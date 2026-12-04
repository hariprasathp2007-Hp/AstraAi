import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Cpu,
  Lightbulb,
  Menu,
  MessageSquare,
  PenLine,
  Plus,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

const suggestions = [
  {
    icon: Lightbulb,
    title: "Learn something new",
    prompt: "Explain a fascinating idea in a simple, memorable way.",
    tint: "gold",
  },
  {
    icon: Code2,
    title: "Build with code",
    prompt: "Help me plan and build a small project in Python.",
    tint: "cyan",
  },
  {
    icon: PenLine,
    title: "Find the right words",
    prompt: "Help me write a thoughtful message for a friend.",
    tint: "violet",
  },
  {
    icon: Sparkles,
    title: "Think out loud",
    prompt: "Let's brainstorm some fresh ideas for my next project.",
    tint: "pink",
  },
];

const newConversation = () => ({
  id: crypto.randomUUID(),
  messages: [],
  createdAt: Date.now(),
});

function App() {
  const [chats, setChats] = useState(() => [newConversation()]);
  const [activeId, setActiveId] = useState(() => chats[0]?.id);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [backendStatus, setBackendStatus] = useState("checking");
  const [modelStatus, setModelStatus] = useState("unknown");
  const [modelError, setModelError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const endRef = useRef(null);
  const textareaRef = useRef(null);

  const activeChat = chats.find((chat) => chat.id === activeId) ?? chats[0];
  const messages = activeChat?.messages ?? [];

  const refreshHealth = useCallback(async () => {
    try {
      const response = await fetch("/api/health");
      if (!response.ok) throw new Error("Backend health check failed.");
      const health = await response.json();
      setBackendStatus("online");
      setModelStatus(health.model_status ?? "unknown");
      setModelError(health.error ?? "");
    } catch {
      setBackendStatus("offline");
      setModelStatus("unknown");
      setModelError("");
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    const timer = window.setInterval(refreshHealth, 5000);
    return () => window.clearInterval(timer);
  }, [refreshHealth]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  const updateChat = (id, updater) => {
    setChats((current) =>
      current.map((chat) => (chat.id === id ? updater(chat) : chat)),
    );
  };

  const createChat = () => {
    const chat = newConversation();
    setChats((current) => [chat, ...current]);
    setActiveId(chat.id);
    setDraft("");
    setSidebarOpen(false);
  };

  const sendMessage = async (text = draft, retryChatId = activeId, isRetry = false) => {
    const content = text.trim();
    if (!content || loading || !retryChatId) return;

    const existing = chats.find((chat) => chat.id === retryChatId);
    if (!existing) return;

    let updatedMessages;
    if (!isRetry) {
      updatedMessages = [
        ...existing.messages,
        { id: crypto.randomUUID(), role: "user", content },
      ];
      updateChat(retryChatId, (chat) => ({
        ...chat,
        messages: updatedMessages,
      }));
      setDraft("");
    } else {
      updatedMessages = existing.messages.filter((message) => message.role !== "error");
      updateChat(retryChatId, (chat) => ({ ...chat, messages: updatedMessages }));
    }

    setLoading(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: updatedMessages
            .filter((message) => message.role === "user" || message.role === "assistant")
            .slice(-32)
            .map(({ role, content: messageContent }) => ({
              role,
              content: messageContent,
            })),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.detail || `The local server returned ${response.status}.`);
      }
      if (typeof result.response !== "string" || !result.response.trim()) {
        throw new Error("The local model returned an invalid response.");
      }
      updateChat(retryChatId, (chat) => ({
        ...chat,
        messages: [
          ...chat.messages,
          { id: crypto.randomUUID(), role: "assistant", content: result.response },
        ],
      }));
      refreshHealth();
    } catch (error) {
      updateChat(retryChatId, (chat) => ({
        ...chat,
        messages: [
          ...chat.messages,
          {
            id: crypto.randomUUID(),
            role: "error",
            content: error instanceof Error ? error.message : "Something went wrong.",
          },
        ],
      }));
      refreshHealth();
    } finally {
      setLoading(false);
      textareaRef.current?.focus();
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    sendMessage();
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  };

  const clearChat = () => {
    if (!activeChat || loading) return;
    updateChat(activeChat.id, (chat) => ({ ...chat, messages: [] }));
  };

  const retryLast = (chatId) => {
    const chat = chats.find((item) => item.id === chatId);
    const lastUserMessage = [...(chat?.messages ?? [])]
      .reverse()
      .find((message) => message.role === "user");
    if (lastUserMessage) sendMessage(lastUserMessage.content, chatId, true);
  };

  const copyMessage = async (message) => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      window.setTimeout(() => setCopiedId(null), 1400);
    } catch {
      setCopiedId(null);
    }
  };

  const statusText =
    backendStatus === "offline"
      ? "Backend not connected"
      : modelStatus === "ready"
        ? "Model ready"
        : modelStatus === "loading"
          ? "Loading local model"
          : modelStatus === "error"
            ? "Model couldn't load"
            : backendStatus === "checking"
              ? "Connecting to Astra"
              : "Model loads on first message";

  return (
    <main className="app-shell">
      <div
        className={`sidebar-scrim ${sidebarOpen ? "visible" : ""}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />
      <aside className={`sidebar glass-panel ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">
            <Sparkles size={19} strokeWidth={1.8} />
          </div>
          <div className="brand-copy">
            <span className="brand-name">astra<span>ai</span></span>
            <span className="brand-tagline">Your ideas. Infinite possibilities.</span>
          </div>
          <button
            className="icon-button sidebar-close"
            type="button"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <button className="new-chat-button" type="button" onClick={createChat}>
          <Plus size={17} />
          <span>New chat</span>
          <span className="shortcut">⌘ K</span>
        </button>

        <div className="history-heading">
          <span>Your space</span>
          <ChevronDown size={14} />
        </div>
        <nav className="chat-history" aria-label="Chat history">
          {chats
            .filter((chat) => chat.messages.length > 0)
            .map((chat) => {
              const firstMessage = chat.messages.find((message) => message.role === "user");
              return (
                <button
                  type="button"
                  className={`history-item ${chat.id === activeId ? "selected" : ""}`}
                  key={chat.id}
                  onClick={() => {
                    setActiveId(chat.id);
                    setSidebarOpen(false);
                  }}
                  title={firstMessage?.content}
                >
                  <MessageSquare size={15} />
                  <span>{firstMessage?.content ?? "New conversation"}</span>
                </button>
              );
            })}
          {chats.every((chat) => chat.messages.length === 0) && (
            <p className="history-empty">Your conversations will appear here.</p>
          )}
        </nav>

        <div className="sidebar-bottom">
          {settingsOpen && (
            <section className="settings-card" aria-label="Local model settings">
              <div className="settings-card-title">
                <Cpu size={15} />
                <span>Running on your device</span>
              </div>
              <p>SmolLM2 135M Instruct</p>
              <p className={`settings-status ${backendStatus === "online" ? "online" : ""}`}>
                <span className="status-dot" />
                {statusText}
              </p>
              {modelError && <p className="settings-error">{modelError}</p>}
              <p className="privacy-note">Your messages stay on this computer.</p>
            </section>
          )}
          <button
            className={`settings-button ${settingsOpen ? "selected" : ""}`}
            type="button"
            onClick={() => setSettingsOpen((open) => !open)}
            aria-expanded={settingsOpen}
          >
            <Settings2 size={17} />
            <span>Settings</span>
          </button>
          <div className="sidebar-footer">
            <span className={`status-dot ${backendStatus === "online" ? "online" : ""}`} />
            <span>{statusText}</span>
          </div>
        </div>
      </aside>

      <section className="main-panel">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            type="button"
            aria-label="Open navigation"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu size={19} />
          </button>
          <div className="topbar-context">
            <span className="context-indicator" />
            <span>Personal workspace</span>
          </div>
          <div className="topbar-actions">
            {messages.length > 0 && (
              <button
                type="button"
                className="clear-button"
                onClick={clearChat}
                disabled={loading}
                title="Clear conversation"
              >
                <Trash2 size={15} />
                <span>Clear chat</span>
              </button>
            )}
            <div className="avatar" aria-label="Astra AI">A</div>
          </div>
        </header>

        {messages.length === 0 ? (
          <section className="welcome-view">
            <div className="welcome-orbit" aria-hidden="true">
              <div className="orbit-ring orbit-ring-one" />
              <div className="orbit-ring orbit-ring-two" />
              <div className="orbit-core"><Sparkles size={24} /></div>
              <span className="orbit-star star-one" />
              <span className="orbit-star star-two" />
              <span className="orbit-star star-three" />
            </div>
            <p className="eyebrow"><span /> A little space for big ideas</p>
            <h1>What shall we <span>explore</span> today?</h1>
            <p className="welcome-subtitle">
              A thought, a question, a half-formed idea — start anywhere.
            </p>
            <div className="suggestion-grid">
              {suggestions.map(({ icon: Icon, title, prompt, tint }) => (
                <button
                  type="button"
                  className="suggestion-card"
                  key={title}
                  onClick={() => sendMessage(prompt)}
                  disabled={loading}
                >
                  <span className={`suggestion-icon ${tint}`}><Icon size={17} /></span>
                  <span className="suggestion-title">{title}</span>
                  <span className="suggestion-prompt">{prompt}</span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section className="conversation-view" aria-label="Conversation">
            <div className="message-list">
              {messages.map((message, index) => (
                <article
                  className={`message-row ${message.role === "user" ? "user-row" : ""} ${message.role === "error" ? "error-row" : ""}`}
                  key={message.id ?? `${message.role}-${index}`}
                >
                  {message.role !== "user" && (
                    <div className={`message-avatar ${message.role === "error" ? "error-avatar" : ""}`}>
                      {message.role === "error" ? <X size={15} /> : <Sparkles size={15} />}
                    </div>
                  )}
                  <div className="message-content">
                    {message.role !== "error" && (
                      <div className="message-author">
                        {message.role === "user" ? "You" : "Astra"}
                      </div>
                    )}
                    <div className={`message-bubble ${message.role}`}>
                      {message.content}
                    </div>
                    {message.role === "assistant" && (
                      <button
                        type="button"
                        className="copy-button"
                        onClick={() => copyMessage(message)}
                        aria-label="Copy response"
                      >
                        {copiedId === message.id ? <Check size={14} /> : <Copy size={14} />}
                        {copiedId === message.id ? "Copied" : "Copy"}
                      </button>
                    )}
                    {message.role === "error" && (
                      <div className="error-actions">
                        <span>{message.content}</span>
                        <button
                          type="button"
                          className="retry-button"
                          onClick={() => retryLast(activeChat.id)}
                          disabled={loading}
                        >
                          <RotateCcw size={14} /> Try again
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}
              {loading && (
                <div className="message-row typing-row" aria-label="Astra is thinking">
                  <div className="message-avatar"><Sparkles size={15} /></div>
                  <div className="typing-bubble">
                    <span /><span /><span />
                    <span className="typing-label">
                      {modelStatus === "loading" ? "Waking up the local model…" : "Thinking"}
                    </span>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>
          </section>
        )}

        <div className="composer-wrap">
          <form className="composer glass-panel" onSubmit={handleSubmit}>
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask anything, imagine everything..."
              aria-label="Message Astra AI"
              rows={1}
              maxLength={12000}
              disabled={loading}
            />
            <div className="composer-footer">
              <span className="composer-note">
                <span className="composer-lock" /> Private &amp; local
              </span>
              <div className="composer-controls">
                <span className="key-hint">Shift + Enter for a new line</span>
                <button
                  className={`send-button ${draft.trim() && !loading ? "ready" : ""}`}
                  type="submit"
                  disabled={!draft.trim() || loading}
                  aria-label="Send message"
                >
                  <ArrowUp size={18} />
                </button>
              </div>
            </div>
          </form>
          <p className="disclaimer">
            Astra runs a local AI model. Responses may be inaccurate — use your judgment.
          </p>
        </div>
      </section>
    </main>
  );
}

export default App;
