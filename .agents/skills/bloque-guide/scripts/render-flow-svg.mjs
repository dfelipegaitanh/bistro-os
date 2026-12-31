import fs from "node:fs";
import path from "node:path";

/**
 * Escapes XML special characters for safe SVG text output.
 * @param {unknown} value
 * @returns {string}
 */
export function esc(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Validates that every node and edge label fits inside canvas margins.
 */
export function assertBounds(name, width, height, nodes, labels = []) {
  for (const n of nodes) {
    const h = n.h ?? 42;
    if (n.x < 16 || n.y < 16 || n.x + n.w > width - 16 || n.y + h > height - 16) {
      throw new Error(`[OOB in ${name}] node "${n.text}" exceeds canvas (${width}x${height})`);
    }
  }
  for (const l of labels) {
    const w = l.w ?? Math.max(54, l.text.length * 6.5 + 18);
    if (l.x - w / 2 < 12 || l.x + w / 2 > width - 12 || l.y - 11 < 12 || l.y + 11 > height - 12) {
      throw new Error(`[OOB in ${name}] label "${l.text}" exceeds canvas (${width}x${height})`);
    }
  }
}

/**
 * Validates that no pair of nodes or edge labels overlaps (with padding).
 */
export function assertNoOverlaps(name, nodes, labels = [], pad = 6) {
  const rects = [
    ...nodes.map((n) => ({
      id: `node:${n.text}`,
      x1: n.x,
      y1: n.y,
      x2: n.x + n.w,
      y2: n.y + (n.h ?? 42),
    })),
    ...labels.map((l) => {
      const w = l.w ?? Math.max(54, l.text.length * 6.5 + 18);
      const h = 22;
      return {
        id: `label:${l.text}`,
        x1: l.x - w / 2,
        y1: l.y - h / 2,
        x2: l.x + w / 2,
        y2: l.y + h / 2,
      };
    }),
  ];

  let hits = 0;
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const overlapX = a.x1 - pad < b.x2 && a.x2 + pad > b.x1;
      const overlapY = a.y1 - pad < b.y2 && a.y2 + pad > b.y1;
      if (overlapX && overlapY) {
        console.error(`[OVERLAP in ${name}] ${a.id} <-> ${b.id}`);
        hits++;
      }
    }
  }

  if (hits > 0) {
    throw new Error(`${name} has ${hits} overlap(s)`);
  }
}

/**
 * Renders a dark-mode flow diagram SVG with bounds and overlap checks.
 *
 * @param {object} spec
 * @param {string} spec.name
 * @param {number} spec.width
 * @param {number} spec.height
 * @param {string} spec.title
 * @param {Array<{x:number,y:number,w:number,h?:number,text:string,sub?:string,accent?:boolean}>} spec.nodes
 * @param {string[]} spec.edges SVG path `d` attributes (orthogonal routing)
 * @param {Array<{x:number,y:number,text:string,w?:number}>} [spec.labels]
 * @returns {string}
 */
export function renderSvg({ name, width, height, title, nodes, edges, labels = [] }) {
  assertBounds(name, width, height, nodes, labels);
  assertNoOverlaps(name, nodes, labels);

  const defs = `
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#a3a3a3" />
    </marker>
    <style>
      .node-title { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif; font-size: 13px; font-weight: 600; fill: #f5f5f5; }
      .node-sub { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif; font-size: 11px; font-weight: 400; fill: #a3a3a3; }
      .edge-label { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif; font-size: 11px; font-weight: 500; fill: #b8b8b8; }
    </style>
  </defs>`;

  const edgeEls = edges
    .map(
      (d) =>
        `  <path d="${d}" fill="none" stroke="#737373" stroke-width="1.3" stroke-linejoin="round" marker-end="url(#arrow)" />`,
    )
    .join("\n");

  const labelEls = labels
    .map(({ x, y, text, w }) => {
      const boxW = w ?? Math.max(54, text.length * 6.5 + 18);
      const boxH = 22;
      return `  <g>
    <rect x="${x - boxW / 2}" y="${y - boxH / 2}" width="${boxW}" height="${boxH}" rx="4" fill="#181818" stroke="#303030" stroke-width="1" />
    <text x="${x}" y="${y + 4}" text-anchor="middle" class="edge-label">${esc(text)}</text>
  </g>`;
    })
    .join("\n");

  const nodeEls = nodes
    .map(({ x, y, w, h = 42, text, sub, accent = false }) => {
      const fill = accent ? "#182426" : "#212121";
      const stroke = accent ? "#2c5a5c" : "#3a3a3a";
      const textY = sub ? y + h / 2 - 4 : y + h / 2 + 4.5;
      return `  <g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="1.2" />
    <text x="${x + w / 2}" y="${textY}" text-anchor="middle" class="node-title">${esc(text)}</text>${
      sub
        ? `\n    <text x="${x + w / 2}" y="${y + h / 2 + 12}" text-anchor="middle" class="node-sub">${esc(sub)}</text>`
        : ""
    }
  </g>`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${width}px;height:auto;display:block;" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>${defs}
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="#141414" stroke="#262626" stroke-width="1" />
${edgeEls}
${labelEls}
${nodeEls}
</svg>
`;
}

// Optional CLI usage:
//   node .agents/skills/bloque-guide/scripts/render-flow-svg.mjs <spec.json> <output.svg>
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isDirectRun) {
  const [, , specPath, outPath] = process.argv;
  if (!specPath || !outPath) {
    console.error("Usage: node render-flow-svg.mjs <spec.json> <output.svg>");
    process.exit(1);
  }
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const svg = renderSvg(spec);
  fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
  fs.writeFileSync(outPath, svg, "utf8");
  console.log(`Generated ${outPath} (0 overlaps, 0 out-of-bounds)`);
}
