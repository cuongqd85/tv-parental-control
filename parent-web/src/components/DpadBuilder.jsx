import React from 'react';
import { ARROWS } from '../utils/helpers';

export default function DpadBuilder({ value, onChange, emptyText = '(giữ nguyên)' }) {
  const pushDir = (d) => {
    if (value.length < 8) onChange([...value, d]);
  };
  const popDir = () => onChange(value.slice(0, -1));
  return (
    <div className="dpad-box">
      <div className="dpad-preview">
        {value.length ? value.map((d) => ARROWS[d]).join(' ') : emptyText}
      </div>
      <div className="dpad-grid">
        <div />
        <button type="button" className="dpad-key" onClick={() => pushDir('U')}>↑</button>
        <div />
        <button type="button" className="dpad-key" onClick={() => pushDir('L')}>←</button>
        <button type="button" className="dpad-key" style={{ fontSize: 13 }} onClick={popDir}>⌫</button>
        <button type="button" className="dpad-key" onClick={() => pushDir('R')}>→</button>
        <div />
        <button type="button" className="dpad-key" onClick={() => pushDir('D')}>↓</button>
        <button type="button" className="dpad-key" style={{ fontSize: 12 }} onClick={() => onChange([])}>Xóa</button>
      </div>
    </div>
  );
}
