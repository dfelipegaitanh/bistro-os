import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const bloquesDir = path.resolve(process.cwd(), "docs/bloques");

if (!fs.existsSync(bloquesDir)) {
  console.error(`Missing directory: ${bloquesDir}`);
  process.exit(1);
}

const files = fs
  .readdirSync(bloquesDir)
  .filter((f) => f.endsWith(".md"))
  .sort();

if (files.length === 0) {
  console.error("No .md guides found in docs/bloques/");
  process.exit(1);
}

let errors = 0;
let relativeLinks = 0;
let images = 0;

for (const file of files) {
  const fullPath = path.join(bloquesDir, file);
  const content = fs.readFileSync(fullPath, "utf8");

  if (content.includes("file://")) {
    console.error(`[FORBIDDEN file://] ${file}`);
    errors++;
  }

  if (content.includes("```mermaid")) {
    console.error(`[FORBIDDEN mermaid] ${file}`);
    errors++;
  }

  if (/[┌┐└┘├┤┬┴┼─│═║╔╗╚╝]/.test(content)) {
    console.error(`[FORBIDDEN ascii diagram] ${file}`);
    errors++;
  }

  const linkRegex = /(!?)\[[^\]]*\]\((?!https?:\/\/)([^)]+)\)/g;
  let match;
  while ((match = linkRegex.exec(content)) !== null) {
    const isImage = match[1] === "!";
    const rawTarget = match[2].trim();

    if (rawTarget.includes("#L")) {
      console.error(`[FORBIDDEN #L anchor] ${file}: ${rawTarget}`);
      errors++;
    }

    const fileTarget = rawTarget.split("#")[0];
    const resolved = path.resolve(bloquesDir, fileTarget);
    if (isImage) {
      images++;
      if (!fileTarget.startsWith("./assets/") || !fileTarget.endsWith(".svg")) {
        console.error(`[BAD IMAGE PATH] ${file}: ${rawTarget} (expected ./assets/<id>-flow.svg)`);
        errors++;
      }
    } else {
      relativeLinks++;
    }

    if (!fs.existsSync(resolved)) {
      console.error(`[BROKEN ${isImage ? "IMAGE" : "LINK"}] ${file}: ${rawTarget} -> ${resolved}`);
      errors++;
    }
  }

  const relPath = path.relative(process.cwd(), fullPath);
  const ignoreCheck = spawnSync("git", ["check-ignore", "-q", relPath], {
    encoding: "utf8",
  });
  if (ignoreCheck.status === 0) {
    console.error(`[GIT IGNORED] ${relPath} should be tracked in this repository`);
    errors++;
  }
}

const assetsDir = path.join(bloquesDir, "assets");
if (fs.existsSync(assetsDir)) {
  const svgs = fs
    .readdirSync(assetsDir)
    .filter((f) => f.endsWith(".svg"))
    .sort();
  for (const svg of svgs) {
    const fullPath = path.join(assetsDir, svg);
    const content = fs.readFileSync(fullPath, "utf8");
    if (!content.trimStart().startsWith("<svg") || !content.includes("</svg>")) {
      console.error(`[INVALID SVG] ${svg}`);
      errors++;
    }
    const relPath = path.relative(process.cwd(), fullPath);
    const ignoreCheck = spawnSync("git", ["check-ignore", "-q", relPath], {
      encoding: "utf8",
    });
    if (ignoreCheck.status === 0) {
      console.error(`[GIT IGNORED] ${relPath} should be tracked in this repository`);
      errors++;
    }
  }
}

// Also verify docs/commits/*.md contain no mermaid, ASCII diagrams, file:// or #L anchors.
const commitsDir = path.resolve(process.cwd(), "docs/commits");
let commitFilesChecked = 0;
if (fs.existsSync(commitsDir)) {
  for (const file of fs.readdirSync(commitsDir).filter((f) => f.endsWith(".md")).sort()) {
    commitFilesChecked++;
    const content = fs.readFileSync(path.join(commitsDir, file), "utf8");
    if (content.includes("file://")) {
      console.error(`[FORBIDDEN file://] docs/commits/${file}`);
      errors++;
    }
    if (content.includes("```mermaid")) {
      console.error(`[FORBIDDEN mermaid] docs/commits/${file}`);
      errors++;
    }
    if (/[┌┐└┘├┤┬┴┼─│═║╔╗╚╝]/.test(content)) {
      console.error(`[FORBIDDEN ascii diagram] docs/commits/${file}`);
      errors++;
    }
  }
}

console.log(
  `Verified ${files.length} block guide(s), ${commitFilesChecked} commit guide(s), ${relativeLinks} relative link(s), ${images} SVG image(s). Errors: ${errors}`,
);
process.exit(errors ? 1 : 0);
