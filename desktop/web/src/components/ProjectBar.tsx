import React from 'react';

export function ProjectBar({ project, onPick }: { project: { id: string; name: string; dir: string } | null; onPick: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {project ? (
        <div style={{ fontSize: 12, color: '#666' }} title={project.dir}>
          Project: <strong>{project.name}</strong>
        </div>
      ) : (
        <div style={{ fontSize: 12, color: '#a00' }}>No project selected</div>
      )}
      <button onClick={onPick} style={{ padding: '6px 10px' }}>{project ? 'Change Folder' : 'Choose Folder'}</button>
    </div>
  );
}

