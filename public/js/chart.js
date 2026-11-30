import { formatRate } from './format.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

export function showChartMessage(container, message) {
  container.replaceChildren();
  const div = document.createElement('div');
  div.className = 'chart-empty';
  div.textContent = message;
  container.append(div);
}

/** Dependency-free SVG line chart with hover tooltip. points: [{ date: 'YYYY-MM-DD', rate }] */
export function renderLineChart(container, points, { label = '' } = {}) {
  container.replaceChildren();
  const width = container.clientWidth || 600;
  const height = container.clientHeight || 220;
  const pad = { top: 12, right: 12, bottom: 24, left: 64 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const values = points.map((p) => p.rate);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min *= 0.99;
    max *= 1.01;
  }
  const padding = (max - min) * 0.08;
  min -= padding;
  max += padding;

  const x = (i) => pad.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v) => pad.top + innerH - ((v - min) / (max - min)) * innerH;

  const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: 'none' });

  // Horizontal grid + y labels
  for (let i = 0; i <= 3; i += 1) {
    const v = min + ((max - min) * i) / 3;
    const yy = y(v);
    svg.append(el('line', { class: 'grid-line', x1: pad.left, x2: width - pad.right, y1: yy, y2: yy }));
    const t = el('text', { class: 'axis-label', x: pad.left - 8, y: yy + 4, 'text-anchor': 'end' });
    t.textContent = formatRate(v);
    svg.append(t);
  }

  // X labels: first, middle, last
  const fmtDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  [0, Math.floor((points.length - 1) / 2), points.length - 1].forEach((i, idx) => {
    const t = el('text', { class: 'axis-label', x: x(i), y: height - 6, 'text-anchor': idx === 0 ? 'start' : idx === 2 ? 'end' : 'middle' });
    t.textContent = fmtDate(points[i].date);
    svg.append(t);
  });

  const linePath = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.rate).toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${x(points.length - 1).toFixed(1)},${pad.top + innerH} L${x(0).toFixed(1)},${pad.top + innerH} Z`;
  svg.append(el('path', { class: 'area', d: areaPath }));
  svg.append(el('path', { class: 'line', d: linePath }));

  // Hover
  const hoverLine = el('line', { class: 'hover-line', y1: pad.top, y2: pad.top + innerH, visibility: 'hidden' });
  const hoverDot = el('circle', { class: 'hover-dot', r: 4, visibility: 'hidden' });
  svg.append(hoverLine, hoverDot);
  const overlay = el('rect', { x: pad.left, y: pad.top, width: innerW, height: innerH, fill: 'transparent' });
  svg.append(overlay);

  const tooltip = document.createElement('div');
  tooltip.className = 'chart-tooltip';
  tooltip.hidden = true;

  const move = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * width;
    const i = Math.max(0, Math.min(points.length - 1, Math.round(((px - pad.left) / innerW) * (points.length - 1))));
    const cx = x(i);
    const cy = y(points[i].rate);
    hoverLine.setAttribute('x1', cx);
    hoverLine.setAttribute('x2', cx);
    hoverDot.setAttribute('cx', cx);
    hoverDot.setAttribute('cy', cy);
    hoverLine.setAttribute('visibility', 'visible');
    hoverDot.setAttribute('visibility', 'visible');
    tooltip.hidden = false;
    tooltip.textContent = `${fmtDate(points[i].date)}: ${formatRate(points[i].rate)} ${label}`;
    tooltip.style.left = `${(cx / width) * rect.width}px`;
    tooltip.style.top = `${(cy / height) * rect.height}px`;
  };
  const leave = () => {
    hoverLine.setAttribute('visibility', 'hidden');
    hoverDot.setAttribute('visibility', 'hidden');
    tooltip.hidden = true;
  };
  overlay.addEventListener('pointermove', (e) => move(e.clientX));
  overlay.addEventListener('pointerleave', leave);

  container.append(svg, tooltip);
}
