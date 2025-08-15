import React, { useEffect, useMemo, useState } from 'react';
import { ChatView } from './components/ChatView';
import { MessageInput } from './components/MessageInput';
import { ToolExecutionCard } from './components/ToolExecutionCard';
import { ProjectBar } from './components/ProjectBar';

type Msg = { role: 'user' | 'assistant' | 'system' | 'tool'; content: string; meta?: any };

export function App() {
  const [sessionId, setSessionId] = useState<string>('');
  const [project, setProject] = useState<{ id: string; name: string; dir: string } | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [tools, setTools] = useState<any[]>([]);
  const [pending, setPending] = useState<any | null>(null);
  const [thinking, setThinking] = useState(false);
  const [streaming, setStreaming] = useState(false);

  useEffect(() => {
    // no auto session; require project selection first
    const off = window.agent.onEvent((evt) => {
      switch (evt.type) {
        case 'thinking':
          setThinking(true);
          break;
        case 'final_message':
          setThinking(false);
          setStreaming(false);
          setMessages((m) => {
            // If we were streaming, finalize by ensuring one assistant message contains the full text
            if (m.length > 0 && m[m.length - 1].role === 'assistant') {
              const copy = m.slice();
              copy[copy.length - 1] = { ...copy[copy.length - 1], content: evt.data.message } as any;
              return copy;
            }
            return [...m, { role: 'assistant', content: evt.data.message }];
          });
          break;
        case 'delta':
          setStreaming(true);
          setMessages((m) => {
            if (m.length > 0 && m[m.length - 1].role === 'assistant') {
              const copy = m.slice();
              copy[copy.length - 1] = { ...copy[copy.length - 1], content: (copy[copy.length - 1].content || '') + evt.data.text } as any;
              return copy;
            }
            return [...m, { role: 'assistant', content: evt.data.text }];
          });
          break;
        case 'tool_start':
          setTools((t) => [...t, evt.data.run]);
          break;
        case 'tool_end':
          setTools((t) => t.map((r) => (r === evt.data.run ? evt.data.run : r)));
          break;
        case 'approval_required':
          setPending(evt.data.run);
          break;
        case 'error':
          setThinking(false);
          setMessages((m) => [...m, { role: 'system', content: `Error: ${evt.data?.message ?? ''}` }]);
          break;
      }
    });
    return () => off();
  }, []);

  async function onSend(text: string) {
    setMessages((m) => [...m, { role: 'user', content: text }]);
    await window.agent.chat({ sessionId, message: text });
  }

  async function onApprove(b: boolean) {
    await window.agent.approve({ sessionId, approved: b });
    setPending(null);
  }

  return (
    <div style={{ display: 'flex', height: '100vh', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: 16, gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3>AI Code Gen (MVP)</h3>
          <ProjectBar
            project={project}
            onPick={async () => {
              const dir = await window.agent.pickProjectDir();
              if (!dir) return;
              const p = await window.agent.createProject(dir);
              setProject(p);
              const sid = await window.agent.startSession({ projectId: p.id });
              setSessionId(sid);
              setMessages([]);
              setTools([]);
            }}
          />
        </div>
        {thinking && <div style={{ color: '#999' }}>Thinking…</div>}
        <div style={{ flex: 1, overflow: 'auto', border: '1px solid #eee', borderRadius: 8, padding: 8 }}>
          <ChatView messages={messages} />
        </div>
        <MessageInput onSend={onSend} disabled={!sessionId} />
      </div>
      <div style={{ width: 420, borderLeft: '1px solid #eee', padding: 12 }}>
        <h4>Tools</h4>
        {tools.map((t, i) => (
          <ToolExecutionCard key={i} name={t.name} args={t.args} status={t.status} result={t.result} diff={t.diff} />
        ))}
        {pending && (
          <div style={{ position: 'fixed', right: 24, bottom: 24, width: 360, background: '#fff', border: '1px solid #ddd', borderRadius: 8, padding: 12, boxShadow: '0 2px 10px rgba(0,0,0,0.1)' }}>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>Approval Required</div>
            <div style={{ fontSize: 12, color: '#666', marginBottom: 8 }}>Tool: {pending.name}</div>
            {pending.diff && (
              <pre style={{ whiteSpace: 'pre-wrap', background: '#fafafa', padding: 8, borderRadius: 6, maxHeight: 240, overflow: 'auto' }}>
{`Path: ${pending.diff.path}
--- before ---
${pending.diff.before ?? ''}
--- after ---
${pending.diff.after}`}
              </pre>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button onClick={() => onApprove(true)} style={{ padding: '6px 10px' }}>Approve</button>
              <button onClick={() => onApprove(false)} style={{ padding: '6px 10px' }}>Deny</button>
            </div>
          </div>
        )}
        <div style={{ fontSize: 12, color: '#888', marginTop: 16 }}>
          Tips: Try commands like "create file examples/hello.txt ::: Hello MVP" or "edit file examples/hello.txt ::: REPLACE\nNew content".
        </div>
      </div>
    </div>
  );
}
