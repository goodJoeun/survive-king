import { useState } from 'react';
import ItemIcon from './ItemIcon';
import { isMuted, setMuted } from '../../core/sfx';

export default function SoundButton({ compact = false }: { compact?: boolean }) {
  const [muted, update] = useState(isMuted);
  const label = muted ? '소리 켜기' : '소리 끄기';
  return (
    <button className={compact ? 'icon-btn' : 'btn btn-small'} aria-label={label} onClick={() => {
      setMuted(!muted);
      update(!muted);
    }}>
      <ItemIcon id={muted ? 'ui-sound-off' : 'ui-sound-on'} size={compact ? 24 : 20} />{!compact && ` ${label}`}
    </button>
  );
}
