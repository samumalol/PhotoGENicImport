import React from 'react';
import { titles } from '../src/analysis.js';

// One large cue, plus how far when the coach estimated it. The instruction text beside
// it already names the move, so the direction isn't repeated here.
export default function EasyGuidance({ direction, amount }) {
  const rotation = { left: 0, right: 180, raise: 90, lower: -90 }[direction];
  return <div className="easy" role="img" aria-label={`${titles[direction]}${amount ? ` About ${amount.replace('≈ ', '')}.` : ''}`}>
    <svg viewBox="0 0 100 100" aria-hidden="true">
      {rotation !== undefined && <path transform={`rotate(${rotation} 50 50)`} d="M80 50H20M40 30 20 50 40 70" />}
      {direction === 'closer' && <path d="M10 50H40M27 37 40 50 27 63M90 50H60M73 37 60 50 73 63" />}
      {direction === 'back' && <path d="M40 50H10M23 37 10 50 23 63M60 50H90M77 37 90 50 77 63" />}
      {(direction === 'tilt_up' || direction === 'tilt_down') && <g transform={direction === 'tilt_down' ? 'translate(0 100) scale(1 -1)' : undefined}><path d="M25 75Q80 75 75 25M60 37 75 25 87 40" /><path d="M20 60H40V78H20Z" /></g>}
      {direction === 'hold' && <><path d="M20 35V20H35M65 20H80V35M80 65V80H65M35 80H20V65" /><circle cx="50" cy="50" r="9" /></>}
    </svg>
    {amount && <span className="amount" aria-hidden="true">{amount}</span>}
  </div>;
}
