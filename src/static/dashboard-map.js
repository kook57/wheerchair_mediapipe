const worldWidth = 960;
const worldHeight = 560;

// 示意街区只用于展示围栏交互，画布与实际经纬度无关。
const parks = [
  'M -30 45 L 190 15 L 237 91 L 120 184 L -20 141 Z',
  'M 657 108 L 763 56 L 887 92 L 893 188 L 801 236 L 713 190 Z',
  'M 40 438 L 165 367 L 282 416 L 253 501 L 131 558 L 36 521 Z',
  'M 703 414 L 805 365 L 922 389 L 971 523 L 804 572 L 739 504 Z',
].map(path => new Path2D(path));

const streets = [
  'M -40 137 L 133 112 Q 157 109 175 126 L 276 214 L 360 228 L 483 207 L 634 242 L 1000 189',
  'M 50 -20 L 145 167 Q 158 183 179 183 L 291 185 L 463 133 L 551 158 L 664 126 L 840 141 L 999 104',
  'M 213 -30 L 247 103 L 296 153 L 345 239 L 372 377 L 450 580',
  'M 331 -20 L 365 82 L 424 162 L 442 252 L 477 344 L 560 600',
  'M 622 -20 L 576 133 L 609 240 L 559 371 L 607 453 L 652 601',
  'M 768 -20 L 719 112 L 750 227 L 673 361 L 721 479 L 746 603',
  'M 870 -20 L 829 109 L 857 217 L 816 322 L 856 471 L 866 603',
  'M -25 418 L 109 395 L 261 336 L 403 368 L 573 339 L 679 366 L 995 304',
  'M -10 526 L 119 493 L 255 464 L 360 475 L 495 439 L 602 465 L 757 428 L 998 437',
  'M 6 299 L 130 300 L 244 257 L 343 279 L 430 263 L 580 282 L 771 264 L 995 242',
  'M -18 213 L 91 201 L 152 249 L 124 326 L 165 403 L 148 576',
].map(path => new Path2D(path));

const mainRoads = [
  'M -35 342 C 78 356 166 342 245 307 C 324 272 383 301 480 289 C 608 275 666 310 787 283 L 998 266',
  'M 504 -35 C 478 50 505 128 512 199 C 519 256 468 300 503 384 C 529 445 532 488 516 602',
].map(path => new Path2D(path));

const river = new Path2D('M -45 96 C 66 122 10 212 100 240 S 253 215 294 295 S 204 448 336 484 Q 428 503 454 600');
const labels = [
  { x: 115, y: 86, text: '邻里公园', color: '#4f7862' },
  { x: 785, y: 159, text: '社区绿地', color: '#4f7862' },
  { x: 178, y: 455, text: '沿河步道', color: '#4f7862' },
  { x: 696, y: 321, text: '社区中心', color: '#6d7d8e' },
];

function paintStreets(context, paths, width, color) {
  context.lineWidth = width;
  context.strokeStyle = color;
  for (const path of paths) context.stroke(path);
}

function paintWorld(context) {
  context.fillStyle = '#e9eeea';
  context.fillRect(-worldWidth, -worldHeight, worldWidth * 3, worldHeight * 3);
  context.fillStyle = '#d6ebd8';
  for (const park of parks) context.fill(park);

  context.lineJoin = 'round';
  context.lineCap = 'round';
  paintStreets(context, [river], 37, '#d3e8ee');
  paintStreets(context, [river], 28, '#b8dceb');
  paintStreets(context, streets, 12, '#d9e0dd');
  paintStreets(context, streets, 8, '#f9faf8');
  paintStreets(context, mainRoads, 22, '#d9ddd6');
  paintStreets(context, mainRoads, 18, '#fffdf3');
  paintStreets(context, mainRoads, 1.25, '#e9dbad');

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = '600 16px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  for (const label of labels) {
    context.fillStyle = label.color;
    context.fillText(label.text, label.x, label.y);
  }
}

export function setupMap() {
  const canvas = document.getElementById('map-canvas');
  const context = canvas.getContext('2d');
  const radius = document.getElementById('fence-radius');
  const radiusValue = document.getElementById('radius-value');
  const fence = document.getElementById('fence-visible');
  const legend = document.getElementById('fence-legend');
  const zoomIn = document.getElementById('zoom-in');
  const zoomOut = document.getElementById('zoom-out');
  const reset = document.getElementById('reset-map');
  const zoomLevels = [0.85, 1, 1.25, 1.55, 1.9];
  let zoomLevel = 1;

  function draw() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!context || width === 0 || height === 0) return;
    const pixels = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * pixels);
    canvas.height = Math.round(height * pixels);
    const scale = Math.max(width / worldWidth, height / worldHeight) * zoomLevels[zoomLevel];
    context.setTransform(pixels, 0, 0, pixels, 0, 0);
    context.translate(width / 2, height / 2);
    context.scale(scale, scale);
    context.translate(-worldWidth / 2, -worldHeight / 2);
    paintWorld(context);

    if (fence.checked) {
      context.beginPath();
      context.arc(worldWidth / 2, worldHeight / 2, Number(radius.value) * 0.5, 0, Math.PI * 2);
      context.fillStyle = 'rgba(45, 112, 237, 0.15)';
      context.fill();
      context.strokeStyle = '#2165dd';
      context.lineWidth = 2.5;
      context.setLineDash([8, 6]);
      context.stroke();
    }
  }

  function updateMap() {
    radiusValue.value = radius.value + ' 米';
    radius.disabled = !fence.checked;
    legend.hidden = !fence.checked;
    zoomIn.disabled = zoomLevel === zoomLevels.length - 1;
    zoomOut.disabled = zoomLevel === 0;
    draw();
  }

  fence.addEventListener('change', updateMap);
  radius.addEventListener('input', updateMap);
  zoomIn.addEventListener('click', () => { zoomLevel += 1; updateMap(); });
  zoomOut.addEventListener('click', () => { zoomLevel -= 1; updateMap(); });
  reset.addEventListener('click', () => { zoomLevel = 1; updateMap(); });
  new ResizeObserver(draw).observe(canvas);
  updateMap();
}
