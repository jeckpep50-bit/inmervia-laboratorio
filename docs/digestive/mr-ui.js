export function wrap(ctx, text, x, y, width, lineHeight, maxLines = 4) {
  let line = '',
    row = 0;
  for (const word of String(text).split(' ')) {
    const next = line + word + ' ';
    if (ctx.measureText(next).width > width && line) {
      ctx.fillText(line.trim(), x, y + row * lineHeight);
      line = '';
      row++;
      if (row >= maxLines) return;
    }
    line += word + ' ';
  }
  if (row < maxLines) ctx.fillText(line.trim(), x, y + row * lineHeight);
}
function button(panel, ctx, item, x, y, w, h, hover) {
  const enabled = item.enabled !== false;
  ctx.fillStyle = !enabled
    ? '#e8eae3'
    : hover === item.id
      ? '#b6d8c6'
      : item.active
        ? '#214d4b'
        : '#e1eadd';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = hover === item.id ? '#247f72' : '#c6d5c4';
  ctx.lineWidth = hover === item.id ? 5 : 1;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = !enabled ? '#8d9a90' : item.active ? '#fff' : '#21473d';
  ctx.font = 'bold 27px Arial';
  wrap(ctx, item.label, x + 15, y + 43, w - 28, 30, 2);
  panel.buttons.push({ ...item, enabled, x, y, w, h });
}
export function paintControls(panel, view) {
  const signature = JSON.stringify(view);
  if (panel.signature === signature) return;
  panel.signature = signature;
  const ctx = panel.canvas.getContext('2d');
  panel.buttons = [];
  ctx.fillStyle = '#f5f8ed';
  ctx.fillRect(0, 0, 900, 1320);
  ctx.fillStyle = '#193e40';
  ctx.fillRect(0, 0, 900, 125);
  ctx.fillStyle = '#b6d2bb';
  ctx.font = 'bold 24px Arial';
  ctx.fillText('INMERVIA / ONE-CONTROLLER LAB', 30, 45);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 40px Arial';
  ctx.fillText('Digestive system', 30, 98);
  for (const [i, mode] of ['explore', 'journey'].entries())
    button(
      panel,
      ctx,
      { id: mode, label: ['Explore', 'Simulation'][i], active: view.mode === mode },
      30 + i * 440,
      145,
      400,
      75,
      view.hover,
    );
  ctx.fillStyle = '#244c43';
  ctx.font = 'bold 39px Arial';
  wrap(ctx, view.heading, 35, 285, 825, 43, 2);
  ctx.font = '26px Arial';
  ctx.fillStyle = '#4e6b5b';
  wrap(ctx, view.body, 35, 365, 825, 31, 4);
  view.buttons.forEach((item, i) =>
    button(panel, ctx, item, 30 + (i % 2) * 440, 500 + Math.floor(i / 2) * 92, 400, 76, view.hover),
  );
  ctx.fillStyle = '#315e51';
  ctx.font = '24px Arial';
  wrap(
    ctx,
    view.notice || 'Trigger: select · Grip: hold and turn · A/X: return organ',
    35,
    1080,
    830,
    30,
    2,
  );
  button(
    panel,
    ctx,
    { id: 'reset', label: view.interior ? 'Restart journey' : 'Reset / place body' },
    30,
    1150,
    400,
    67,
    view.hover,
  );
  button(
    panel,
    ctx,
    { id: 'recenter', label: 'Bring controls here' },
    470,
    1150,
    400,
    67,
    view.hover,
  );
  button(
    panel,
    ctx,
    { id: 'exit', label: view.interior ? 'Exit immersive view' : 'Exit mixed reality' },
    30,
    1240,
    840,
    58,
    view.hover,
  );
  panel.texture.needsUpdate = true;
}
export function paintTask(panel, view) {
  const signature = JSON.stringify(view);
  if (panel.signature === signature) return;
  panel.signature = signature;
  const ctx = panel.canvas.getContext('2d');
  panel.buttons = [];
  ctx.fillStyle = '#fff6d9';
  ctx.fillRect(0, 0, 1200, 450);
  ctx.strokeStyle = '#ce8d27';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 1190, 440);
  ctx.fillStyle = '#775925';
  ctx.font = 'bold 25px Arial';
  ctx.fillText(view.kicker, 30, 46);
  ctx.fillStyle = '#173d33';
  ctx.font = 'bold 51px Arial';
  wrap(ctx, view.heading, 30, 115, 1130, 55, 1);
  ctx.font = '29px Arial';
  wrap(ctx, view.body, 30, 170, 1130, 36, 3);
  if (view.progress !== undefined) {
    ctx.fillStyle = '#ddd7bd';
    ctx.fillRect(30, 287, 1130, 9);
    ctx.fillStyle = '#508c70';
    ctx.fillRect(30, 287, 1130 * view.progress, 9);
  }
  view.buttons.forEach((item, i) =>
    button(panel, ctx, item, 30 + i * 575, 327, 555, 78, view.hover),
  );
  panel.texture.needsUpdate = true;
}
