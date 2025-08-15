import React from 'react';

type Props = {
  name: string;
  args: any;
  status: 'pending' | 'done' | 'error';
  result?: any;
  diff?: { path: string; before?: string; after: string };
};

export function ToolExecutionCard({ name, args, status, result, diff }: Props) {
  return (
    <div style={{ border: '1px solid #eee', borderRadius: 8, padding: 8, marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <strong>{name}</strong>
        <span style={{ color: status === 'done' ? 'green' : status === 'error' ? 'crimson' : '#b58900' }}>
          {status}
        </span>
      </div>
      <div style={{ fontSize: 12, color: '#666', marginTop: 4 }}>args: {JSON.stringify(args)}</div>
      {diff && (
        <pre style={{ whiteSpace: 'pre-wrap', background: '#fafafa', padding: 8, borderRadius: 6, marginTop: 6, maxHeight: 160, overflow: 'auto' }}>
{`Path: ${diff.path}
--- before ---
${diff.before ?? ''}
--- after ---
${diff.after}`}
        </pre>
      )}
      {result && (
        <pre style={{ whiteSpace: 'pre-wrap', background: '#f8fff4', padding: 8, borderRadius: 6, marginTop: 6 }}>
{typeof result === 'string' ? result : JSON.stringify(result, null, 2)}
        </pre>
      )}
    </div>
  );
}

