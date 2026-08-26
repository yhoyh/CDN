import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, copyFile, cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

import { applyOriginalRendererRouterPatch } from "./lib/router-renderer-patch.mjs";
import { applyOriginalRendererZhCnPatch } from "./lib/zh-cn-renderer-patch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, ".cache");
const UPSTREAM = path.join(ROOT, "upstream");
const INSTALLER = path.join(CACHE, "Grok_Bot_0.18.0_Setup.exe");
const INSTALLER_SHA256 = "464079a15ef5fa8b61ccea8fffcc78f63cfcf6df65fb0ad5e725d8b95f7e437e";
const INSTALLER_URL = process.env.GROK_BOT_018_INSTALLER_URL
  || "https://media.githubusercontent.com/media/xianyu110/grok-bot-0.18-reconstructed/main/research-archives/original/0.18.0/windows-x64/Grok_Bot_0.18.0_Setup.exe";

async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function sha256File(target) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(target)) hash.update(chunk);
  return hash.digest("hex");
}

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited ${code}`));
    });
  });
}

async function downloadInstaller() {
  await mkdir(CACHE, { recursive: true });
  if (await exists(INSTALLER) && await sha256File(INSTALLER) === INSTALLER_SHA256) return;
  console.log(`Downloading ${INSTALLER_URL}`);
  const response = await fetch(INSTALLER_URL, {
    redirect: "follow",
    headers: { "user-agent": "Mozilla/5.0 grok-web-bootstrap" },
  });
  if (!response.ok || response.body == null) throw new Error(`Download failed: HTTP ${response.status}`);
  const partial = `${INSTALLER}.partial`;
  await rm(partial, { force: true });
  await pipeline(response.body, createWriteStream(partial, { mode: 0o600 }));
  const digest = await sha256File(partial);
  if (digest !== INSTALLER_SHA256) {
    await rm(partial, { force: true });
    throw new Error(`Installer checksum mismatch: expected ${INSTALLER_SHA256}, got ${digest}`);
  }
  await rm(INSTALLER, { force: true });
  await copyFile(partial, INSTALLER);
  await rm(partial, { force: true });
}

async function extractRendererFromInstaller() {
  const work = await mkdtemp(path.join(tmpdir(), "grok-web-asar-"));
  try {
    await run("7z", ["x", "-y", `-o${work}/nsis`, INSTALLER]);
    const archive = path.join(work, "nsis", "$PLUGINSDIR", "app-64.7z");
    await run("7z", ["x", "-y", `-o${work}/app`, archive]);
    const asarPath = path.join(work, "app", "resources", "app.asar");
    const unpacked = path.join(work, "asar");
    await run("npx", ["--yes", "@electron/asar", "extract", asarPath, unpacked]);
    return path.join(unpacked, "dist", "renderer");
  } catch (error) {
    await rm(work, { recursive: true, force: true });
    throw error;
  }
}

function rendererReady(root) {
  return exists(path.join(root, "index.html"));
}

async function resolveSourceRenderer() {
  const configured = process.env.GROK_RENDERER_ROOT?.trim();
  if (configured && await rendererReady(configured)) return configured;
  if (await rendererReady("/tmp/grok-018/asar/dist/renderer")) return "/tmp/grok-018/asar/dist/renderer";
  await downloadInstaller();
  return extractRendererFromInstaller();
}

const source = await resolveSourceRenderer();
const stageRoot = UPSTREAM;
const destination = path.join(stageRoot, "dist", "renderer");
await rm(destination, { recursive: true, force: true });
await mkdir(path.dirname(destination), { recursive: true });
await cp(source, destination, { recursive: true });
const patched = await applyOriginalRendererRouterPatch({ stageRoot });
const localized = await applyOriginalRendererZhCnPatch({ stageRoot });
console.log(`Original Grok Bot 0.18 renderer staged at ${destination}`);
console.log(`Router patch: ${patched.chunks.map((chunk) => chunk.path).join(", ")}`);
console.log(`Chinese UI patch: ${localized.files.length} files`);
