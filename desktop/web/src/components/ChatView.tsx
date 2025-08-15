import React from 'react';

type Msg = { role: 'user' | 'assistant' | 'system' | 'tool'; content: string; meta?: any };

export function ChatView({ messages }: { messages: Msg[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {messages.map((m, i) => (
        <div key={i} style={{
          alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
          background: m.role === 'user' ? '#e6f4ff' : m.role === 'assistant' ? '#f6f8fa' : '#fff8e1',
          border: '1px solid #eee',
          padding: 8,
          borderRadius: 8,
          maxWidth: '80%'
        }}>
          <div style={{ fontSize: 12, color: '#888', marginBottom: 4 }}>{m.role}</div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{m.content}</div>
        </div>
      ))}
    </div>
  );
}

