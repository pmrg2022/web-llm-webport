
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const output = path.join(root, "webllm-vanilla-chat.zip");

const files = [
  "index.html",
  "styles.css",
  "package.json",
  "README.md",
  "make-zip.mjs",
  "app.js",
  "llm.js",
  "storage.js",
  "settings.js"
];

for (const file of files) {
  if (!fs.existsSync(path.join(root, file))) {
    throw new Error(`Missing project file: ${file}`);
  }
}

if (process.platform === "win32") {
  execFileSync("powershell.exe", [
    "-NoProfile",
    "-Command",
    `Compress-Archive -Path ${files.map(f => `'${f}'`).join(",")} -DestinationPath '${output}' -Force`
  ], { stdio: "inherit" });
} else {
  execFileSync("zip", [
    "-q", "-r", output, ...files
  ], { stdio: "inherit" });
}

console.log(`Created: ${output}`);