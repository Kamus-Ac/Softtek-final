import { serviceIconNode } from './service-icons';

const paths = new WeakMap<ReturnType<typeof serviceIconNode>, Path2D>();

function iconPath(kind: string) {
  const node = serviceIconNode(kind);
  const cached = paths.get(node);
  if (cached) return cached;

  const path = new Path2D();
  for (const [tag, attributes] of node) {
    if (tag === 'path') {
      path.addPath(new Path2D(String(attributes.d)));
    } else if (tag === 'circle') {
      const x = Number(attributes.cx);
      const y = Number(attributes.cy);
      const radius = Number(attributes.r);
      path.moveTo(x + radius, y);
      path.arc(x, y, radius, 0, 2 * Math.PI);
    } else if (tag === 'rect') {
      path.roundRect(
        Number(attributes.x),
        Number(attributes.y),
        Number(attributes.width),
        Number(attributes.height),
        Number(attributes.rx ?? 0),
      );
    }
  }
  paths.set(node, path);
  return path;
}

export function paintServiceGlyph(
  ctx: CanvasRenderingContext2D,
  kind: string,
  color: string,
  caption: { label: string; recommended: boolean },
) {
  ctx.save();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(10, 8, 172, 172, 45);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(82, 179);
  ctx.lineTo(96, 198);
  ctx.lineTo(110, 179);
  ctx.fill();

  ctx.save();
  ctx.translate(42, 40);
  ctx.scale(4.5, 4.5);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(iconPath(kind));
  ctx.restore();

  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(1, 207, 190, 49, 14);
  ctx.fill();
  ctx.fillStyle = '#213c31';
  ctx.font = '700 42px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let label = caption.label;
  while (label.length > 1 && ctx.measureText(label).width > 176)
    label = label.slice(0, -2) + '…';
  ctx.fillText(label, 96, 233);

  if (caption.recommended) {
    ctx.fillStyle = '#183d2b';
    ctx.beginPath();
    ctx.arc(165, 25, 22, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 32px system-ui';
    ctx.fillText('1', 165, 26);
  }
  ctx.restore();
}
