import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Bot, Car, Check, Dices, Home, Info, LoaderCircle, Orbit, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import type { ServerStatus } from '../scene/types';

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  changes?: string[];
  mode?: 'local' | 'ai';
  suggestions?: string[];
}

const IDEAS = [
  { icon: Home, label: 'Cozy cabin in the woods', prompt: 'A cozy cabin in the woods' },
  { icon: Bot, label: 'Tiny robot barista', prompt: 'Build a tiny robot barista' },
  { icon: Car, label: 'Low-poly race car', prompt: 'Build a low-poly race car' },
  { icon: Orbit, label: 'Ringed planet with moons', prompt: 'Build a ringed planet with three moons' },
];

const SURPRISES = [
  'A snowman with a top hat',
  'A mid-century table',
  'An orange armchair',
  'A lime retro rocket',
  'A cozy cabin in the woods',
  'A ringed planet with three moons',
  'A race car in teal',
  'A golden robot barista',
];

interface CopilotProps {
  messages: UiMessage[];
  thinking: boolean;
  status: ServerStatus | null;
  open: boolean;
  onSend: (text: string) => void;
  onResetChat: () => void;
  onClose: () => void;
}

export function Copilot({ messages, thinking, status, open, onSend, onResetChat, onClose }: CopilotProps) {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const hasUserMessage = messages.some((message) => message.role === 'user');
  const lastMessageId = messages[messages.length - 1]?.id;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, thinking]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 116)}px`;
  }, [input]);

  const send = (text: string) => {
    const clean = text.trim();
    if (!clean || thinking) return;
    setInput('');
    onSend(clean);
  };

  const surprise = () => {
    if (thinking) return;
    const options = SURPRISES.filter((item) => item !== input);
    const next = options[Math.floor(Math.random() * options.length)] ?? SURPRISES[0] ?? '';
    setInput(next);
    textareaRef.current?.focus();
  };

  return (
    <aside className={`chat-panel ${open ? 'is-open' : ''}`} aria-label="AI copilot">
      <header className="chat-header">
        <div className="copilot-identity">
          <span className="copilot-mark" aria-hidden="true"><Sparkles size={15} /></span>
          <div className="copilot-title-wrap">
            <h2>AI Copilot</h2>
            <p
              className="copilot-sub"
              title={
                status?.mode === 'ai'
                  ? `${status.provider ?? 'AI'}${status.model ? ` · ${status.model}` : ''}`
                  : status?.mode === 'none'
                    ? 'No AI provider configured'
                    : 'Checking AI provider'
              }
            >
              <span className={`status-dot ${status?.mode === 'ai' ? 'is-ai' : ''}`} />
              <span className="copilot-sub-text">
                {status
                  ? status.mode === 'ai'
                    ? `${status.provider ?? 'AI'}${status.model ? ` · ${status.model}` : ''}`
                    : 'No AI provider'
                  : 'Connecting…'}
              </span>
            </p>
          </div>
        </div>
        <div className="chat-header-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={onResetChat}
            disabled={thinking || messages.length <= 1}
            title="Clear conversation"
            aria-label="Clear conversation"
          >
            <RotateCcw size={15} />
          </button>
          <button type="button" className="icon-btn chat-close" onClick={onClose} title="Close copilot" aria-label="Close copilot">
            <X size={16} />
          </button>
        </div>
      </header>

      {status?.mode === 'none' && (
        <div className="mode-note">
          <Info size={13} />
          <span>No AI provider is configured. Open Account settings and add a provider key or endpoint to start modeling.</span>
        </div>
      )}

      <div className="chat-scroll" ref={scrollRef} role="log" aria-live="polite">
        {messages.map((message) => {
          const isLast = message.id === lastMessageId;
          if (message.role === 'user') {
            return (
              <div key={message.id} className="msg msg-user">
                <div className="user-bubble">{message.content}</div>
              </div>
            );
          }
          return (
            <div key={message.id} className="msg msg-assistant">
              <span className="assistant-avatar" aria-hidden="true"><Sparkles size={12} /></span>
              <div className="assistant-body">
                <p className="assistant-text">{message.content}</p>
                {message.changes && message.changes.length > 0 && (
                  <div className="change-list">
                    {message.changes.map((change) => (
                      <span key={change} className="change-chip"><Check size={11} />{change}</span>
                    ))}
                  </div>
                )}
                {isLast && !thinking && message.suggestions && message.suggestions.length > 0 && (
                  <div className="suggestions" aria-label="Suggested next prompts">
                    {message.suggestions.map((suggestion) => (
                      <button key={suggestion} type="button" className="suggestion-chip" onClick={() => send(suggestion)}>
                        <Plus size={12} />{suggestion}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {!hasUserMessage && !thinking && (
          <div className="idea-block">
            <p className="eyebrow">Start with an idea</p>
            <div className="idea-grid">
              {IDEAS.map((idea) => {
                const Icon = idea.icon;
                return (
                  <button key={idea.label} type="button" className="idea-card" onClick={() => send(idea.prompt)}>
                    <span className="idea-icon"><Icon size={15} /></span>
                    <span className="idea-label">{idea.label}</span>
                    <span className="idea-arrow" aria-hidden="true">↗</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {thinking && (
          <div className="msg msg-assistant msg-thinking">
            <span className="assistant-avatar" aria-hidden="true"><Sparkles size={12} /></span>
            <div className="thinking-bubble">
              <span className="thinking-dots" aria-hidden="true"><i /><i /><i /></span>
              <span>Sketching parts…</span>
            </div>
          </div>
        )}
      </div>

      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          send(input);
        }}
      >
        <div className="composer-box">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                send(input);
              }
            }}
            placeholder={thinking ? 'Forma is working…' : 'Describe a model or an edit…'}
            aria-label="Message Forma"
            disabled={thinking}
            maxLength={1200}
          />
          <div className="composer-row">
            <button type="button" className="lucky-btn" onClick={surprise} disabled={thinking}>
              <Dices size={14} /> Surprise me
            </button>
            <span className="composer-hint"><kbd>Enter</kbd> to send</span>
            <button
              type="submit"
              className="send-btn"
              disabled={thinking || !input.trim()}
              aria-label="Send message"
              title="Send message"
            >
              {thinking ? <LoaderCircle size={18} className="spin" /> : <ArrowUp size={18} />}
            </button>
          </div>
        </div>
      </form>
    </aside>
  );
}
