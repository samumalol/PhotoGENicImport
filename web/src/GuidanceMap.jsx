import React from 'react';
import { titles } from './analysis.js';

// A schematic of one instruction, not measured scene geometry or live tracking.
// "left" reproduces the approved overlay study (design/map-photo.html); the other
// directions reuse its parts. viewBox units: 752 × 255.
const SIDE_VIEW = ['lower', 'raise', 'tilt_up', 'tilt_down'];
const LAYOUTS = {
  left: { subject: [410, 60], from: [520, 181], to: [325, 181] },
  right: { subject: [410, 60], from: [300, 181], to: [495, 181] },
  hold: { subject: [410, 60], to: [410, 181] },
  closer: { subject: [410, 42], from: [410, 225], to: [410, 115] },
  back: { subject: [410, 42], from: [410, 115], to: [410, 225] },
  raise: { subject: [620, 168], from: [420, 195], to: [420, 85] },
  lower: { subject: [620, 168], from: [420, 100], to: [420, 205] },
  tilt_up: { subject: [620, 168], to: [420, 150] },
  tilt_down: { subject: [620, 168], to: [420, 150] },
};

function labelAt(x, y, radius, side, below) {
  if (side === 'below') return { x, y: y + below, textAnchor: 'middle' };
  if (side === 'right') return { x: x + radius + 10, y: y + 4, textAnchor: 'start' };
  return { x: x - radius - 10, y: y + 4, textAnchor: 'end' };
}

function Subject({ at: [x, y], labelSide }) {
  return <g className="subject">
    <circle className="badge" cx={x} cy={y} r="29" />
    <circle className="figure" cx={x} cy={y - 8} r="7" />
    <path className="figure" d={`M${x - 12} ${y + 12}q0-14 12-14t12 14`} />
    <text {...labelAt(x, y, 29, labelSide, 48)}>Subject</text>
  </g>;
}

function Camera({ at: [x, y], label, labelSide, suggested = false, rotate = 0 }) {
  const radius = suggested ? 25 : 23;
  return <g className={suggested ? 'camera suggested' : 'camera'}>
    <circle className="badge" cx={x} cy={y} r={radius} />
    <g className="glyph" transform={`translate(${x} ${y}) rotate(${rotate}) translate(-11 -8)`}>
      <path d="M0 2h6l2-3h6l2 3h6v14H0Z" /><circle cx="11" cy="9" r="4" />
    </g>
    <text className={suggested ? 'target-label' : undefined} {...labelAt(x, y, radius, labelSide, 45)}>{label}</text>
  </g>;
}

function route(direction, from, to) {
  if (!from) return null;
  const [x1, y1] = from, [x2, y2] = to;
  if (direction === 'left' || direction === 'right') {
    // Curve under the subject, trimmed clear of both camera badges.
    const s = Math.sign(x2 - x1);
    const a = [x1 + s * 34, y1 + 9], b = [x2 - s * 32, y2 + 9];
    return `M${a} Q${(a[0] + b[0]) / 2} ${y1 + 46} ${b}`;
  }
  const s = Math.sign(y2 - y1);
  return `M${x1} ${y1 + s * 27}L${x2} ${y2 - s * 30}`;
}

function tiltArc(direction, [x, y]) {
  // A rotation cue beside the camera; the camera itself does not move.
  const point = degrees => {
    const radians = degrees * Math.PI / 180;
    return `${(x + 52 * Math.cos(radians)).toFixed(1)} ${(y + 52 * Math.sin(radians)).toFixed(1)}`;
  };
  return direction === 'tilt_up' ? `M${point(28)}A52 52 0 0 0 ${point(-42)}` : `M${point(-28)}A52 52 0 0 1 ${point(42)}`;
}

export default function GuidanceMap({ direction }) {
  const { subject, from, to } = LAYOUTS[direction] ?? LAYOUTS.hold;
  const side = SIDE_VIEW.includes(direction);
  const tilt = direction === 'tilt_up' || direction === 'tilt_down';
  const distance = direction === 'closer' || direction === 'back';
  const sideways = direction === 'left' || direction === 'right';
  const cameraLabel = side ? 'left' : distance ? 'right' : 'below';
  const target = direction === 'hold' ? 'Keep this angle' : tilt ? (direction === 'tilt_up' ? 'Tilt up' : 'Tilt down') : 'Try here';
  const path = route(direction, from, to);
  return <>
    <svg className="map" viewBox="0 0 752 255" role="img" aria-label={`${side ? 'Side' : 'Top'} view: ${titles[direction]} Suggested positions, not measured.`}>
      <defs><marker id="move-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path className="arrowhead" d="M2 1 8 5 2 9" /></marker></defs>
      {sideways && <path className="guide" d="M255 183Q410 245 565 183" strokeDasharray="2 7" />}
      <path className="guide" d={`M${from ?? to}L${subject}L${to}`} />
      <Subject at={subject} labelSide={distance || direction === 'hold' ? 'right' : 'below'} />
      {path && <path className="route" d={path} markerEnd="url(#move-arrow)" />}
      {tilt && <path className="route tilt-cue" d={tiltArc(direction, to)} markerEnd="url(#move-arrow)" />}
      {from && <Camera at={from} label="Last position" labelSide={cameraLabel} />}
      <Camera at={to} label={target} labelSide={cameraLabel} suggested rotate={tilt ? (direction === 'tilt_up' ? -20 : 20) : 0} />
    </svg>
    <span className="map-note">{side ? 'Side' : 'Top'} view · suggested positions</span>
  </>;
}
