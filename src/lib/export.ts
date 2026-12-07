export function download(filename: string, data: string | Blob, mime = 'text/plain') {
  const url = typeof data === 'string' && data.startsWith('data:') ? data : URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: mime }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  if (!url.startsWith('data:')) setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function svgString(svg: SVGSVGElement, bg: string): string {
  const c = svg.cloneNode(true) as SVGSVGElement;
  const { width, height } = svg.getBoundingClientRect();
  c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', String(width)); c.setAttribute('height', String(height));
  c.style.background = bg; c.style.fontFamily = 'Inter, system-ui, sans-serif';
  return new XMLSerializer().serializeToString(c);
}
export function svgToPng(svgText: string, width: number, height: number, cb: (dataUrl: string) => void) {
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = width * 2; cv.height = height * 2;
    const ctx = cv.getContext('2d')!; ctx.scale(2, 2); ctx.drawImage(img, 0, 0, width, height); cb(cv.toDataURL('image/png'));
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
}
/** GraphML export of the directed dependency network. */
export function toGraphML(nodes: { id: string; label: string; net: number; to: number; from: number }[], edges: { source: string; target: string; e: number; n: number; tau: number }[]): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const keys = [['label', 'node', 'string'], ['net', 'node', 'double'], ['to', 'node', 'double'], ['from', 'node', 'double'], ['e', 'edge', 'double'], ['n', 'edge', 'int'], ['tau', 'edge', 'double']];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n` +
    keys.map(([k, f, t]) => `  <key id="${k}" for="${f}" attr.name="${k}" attr.type="${t}"/>`).join('\n') +
    `\n  <graph edgedefault="directed">\n` +
    nodes.map((n) => `    <node id="${n.id}"><data key="label">${esc(n.label)}</data><data key="net">${n.net}</data><data key="to">${n.to}</data><data key="from">${n.from}</data></node>`).join('\n') + '\n' +
    edges.map((e, i) => `    <edge id="e${i}" source="${e.source}" target="${e.target}"><data key="e">${e.e}</data><data key="n">${e.n}</data><data key="tau">${e.tau}</data></edge>`).join('\n') +
    `\n  </graph>\n</graphml>\n`;
}
