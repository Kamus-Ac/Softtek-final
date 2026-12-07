/** Code-native pictograms. No emoji/font dependency or externally fetched assets. */
export function paintServiceGlyph(
  ctx: CanvasRenderingContext2D,
  kind: string,
  color: string,
  caption?: { label: string; recommended: boolean },
) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(10, 8, 172, 172, 45);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(82, 181);
  ctx.lineTo(96, 198);
  ctx.lineTo(110, 181);
  ctx.fill();
  ctx.strokeStyle = '#243e32';
  ctx.fillStyle = '#243e32';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = (x: number, y: number, a: number, b: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(a, b);
    ctx.stroke();
  };
  const circle = (x: number, y: number, r: number, fill = false) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) ctx.fill();
    else ctx.stroke();
  };
  const cloche = () => {
    ctx.beginPath();
    ctx.arc(96, 112, 47, Math.PI, Math.PI * 2);
    ctx.stroke();
    line(42, 125, 150, 125);
    line(96, 55, 96, 65);
  };
  if (['welcome', 'urgent', 'attention'].includes(kind)) {
    ctx.beginPath();
    ctx.roundRect(54, 42, 77, 110, 10);
    ctx.stroke();
    line(71, 44, 71, 150);
    line(84, 69, 114, 69);
    line(84, 91, 106, 91);
    ctx.strokeStyle = color;
    ctx.lineWidth = 12;
    line(141, 53, 101, 125);
    line(102, 124, 98, 137);
    if (kind !== 'welcome') {
      ctx.fillStyle = color;
      circle(148, 139, 19, true);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 6;
      line(148, 128, 148, 139);
      circle(148, 148, 1, true);
    }
  } else if (kind === 'ready') {
    cloche();
    ctx.fillStyle = color;
    circle(145, 51, 24, true);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 8;
    line(133, 51, 143, 61);
    line(143, 61, 158, 42);
  } else if (['pending', 'missing'].includes(kind)) {
    line(62, 42, 130, 42);
    line(62, 148, 130, 148);
    ctx.beginPath();
    ctx.moveTo(67, 45);
    ctx.bezierCurveTo(67, 84, 123, 105, 125, 143);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(125, 45);
    ctx.bezierCurveTo(125, 84, 69, 105, 67, 143);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(80, 58);
    ctx.lineTo(112, 58);
    ctx.lineTo(96, 83);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(77, 136);
    ctx.lineTo(115, 136);
    ctx.lineTo(96, 111);
    ctx.closePath();
    ctx.fill();
  } else if (['clearing', 'cleaning'].includes(kind)) {
    for (const y of [121, 105, 89]) {
      ctx.beginPath();
      ctx.ellipse(92, y, 46, 17, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#9a693e';
    circle(77, 85, 5, true);
    circle(103, 91, 6, true);
    ctx.strokeStyle = color;
    line(147, 43, 147, 79);
    line(130, 61, 164, 61);
  } else if (['dining', 'served', 'finishing'].includes(kind)) {
    circle(97, 99, 37);
    ctx.lineWidth = 5;
    circle(97, 99, 25);
    ctx.lineWidth = 9;
    line(42, 67, 42, 142);
    line(31, 47, 31, 74);
    line(42, 47, 42, 76);
    line(53, 47, 53, 74);
    line(31, 76, 53, 76);
    line(151, 48, 151, 143);
    ctx.beginPath();
    ctx.moveTo(151, 48);
    ctx.quadraticCurveTo(130, 66, 151, 93);
    ctx.stroke();
    if (kind === 'dining') {
      ctx.fillStyle = '#6d9954';
      circle(91, 95, 10, true);
      ctx.fillStyle = '#dca751';
      circle(106, 106, 8, true);
    }
    if (kind === 'finishing') {
      ctx.strokeStyle = color;
      line(118, 43, 130, 54);
      line(130, 54, 152, 30);
    }
  } else if (kind === 'bill') {
    ctx.beginPath();
    ctx.moveTo(62, 42);
    ctx.lineTo(130, 42);
    ctx.lineTo(130, 150);
    for (let x = 130; x > 62; x -= 17) {
      ctx.lineTo(x - 8, 140);
      ctx.lineTo(x - 17, 150);
    }
    ctx.closePath();
    ctx.stroke();
    line(78, 68, 114, 68);
    line(78, 91, 114, 91);
    line(78, 114, 101, 114);
  } else if (kind === 'blocked') {
    ctx.beginPath();
    ctx.arc(96, 78, 28, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(54, 80, 84, 65, 12);
    ctx.stroke();
    line(96, 101, 96, 120);
  } else {
    ctx.beginPath();
    ctx.arc(96, 81, 24, Math.PI, Math.PI * 2.8);
    ctx.stroke();
    line(96, 107, 96, 120);
    circle(96, 141, 3, true);
  }
  if (caption) {
    ctx.fillStyle = '#ffffff';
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
      ctx.strokeStyle = '#d3ef9e';
      ctx.lineWidth = 7;
      circle(165, 25, 22, true);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 32px system-ui';
      ctx.fillText('1', 165, 26);
    }
  }
}
