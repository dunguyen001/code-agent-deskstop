import React, { useState } from 'react';

export function MessageInput({ onSend, disabled }: { onSend: (text: string) => void; disabled?: boolean }) {
  const [text, setText] = useState('');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', gap: 8 }}>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Type a message..."
        disabled={!!disabled}
        style={{ flex: 1, padding: 10, border: '1px solid #ddd', borderRadius: 8, opacity: disabled ? 0.6 : 1 }}
      />
      <button type="submit" disabled={!!disabled} style={{ padding: '10px 14px' }}>Send</button>
    </form>
  );
}
