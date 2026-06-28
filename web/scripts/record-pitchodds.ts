// Films 4 short MP4s of PitchOdds' public pages for the Conduikt X playbook.
// No auth required — these are all public routes.
//
// Run:
//   cd ~/Desktop/projects/bet-spur/web
//   REC_BASE_URL=https://pitch-odds.vercel.app npx tsx scripts/record-pitchodds.ts
//
// Outputs (overwrites existing):
//   ~/Desktop/projects/_media/clips/clip-pitchodds-match.mp4
//   ~/Desktop/projects/_media/clips/clip-pitchodds-calibration.mp4
//   ~/Desktop/projects/_media/clips/clip-pitchodds-mix.mp4
//   ~/Desktop/projects/_media/clips/clip-pitchodds-bracket.mp4

import { chromium, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const BASE = process.env.REC_BASE_URL ?? "https://pitch-odds.vercel.app";
const OUT = process.env.REC_OUT ?? path.join(os.homedir(), "Desktop", "projects", "_media", "clips");
// Local-only dev tool: use the system ffmpeg (or FFMPEG_PATH). We deliberately do NOT depend on
// ffmpeg-static — its postinstall downloads a binary on every install and was breaking Vercel deploys.
const FFMPEG = process.env.FFMPEG_PATH ?? "ffmpeg";

interface Clip {
  name: string;
  steps: (page: Page) => Promise<void>;
}

const CLIPS: Clip[] = [
  {
    name: "clip-pitchodds-match",
    // Core demo — the "shows its reasoning" hero shot.
    steps: async (p) => {
      await p.goto(BASE);
      await p.waitForTimeout(1500);
      const firstMatch = p.locator('a[href^="/match/"]').first();
      await firstMatch.scrollIntoViewIfNeeded();
      await p.waitForTimeout(800);
      await firstMatch.click();
      await p.waitForURL("**/match/**", { timeout: 15_000 });
      // Linger on the prob bar + heatmap.
      await p.waitForTimeout(3500);
      // Try to click the Reasoning tab — it might be a tab or a button.
      const reasoning = p
        .getByRole("tab", { name: /Reason/i })
        .or(p.getByRole("button", { name: /Reason/i }))
        .or(p.getByText(/Reasoning/i).first());
      if (await reasoning.isVisible().catch(() => false)) {
        await reasoning.click().catch(() => {});
        await p.waitForTimeout(3000);
      }
    },
  },
  {
    name: "clip-pitchodds-calibration",
    // Honesty proof.
    steps: async (p) => {
      await p.goto(`${BASE}/calibration`);
      await p.waitForTimeout(4000);
      // Scroll once to expose more of the reliability chart.
      await p.mouse.wheel(0, 400);
      await p.waitForTimeout(2500);
    },
  },
  {
    name: "clip-pitchodds-mix",
    // Shareable / viral angle.
    steps: async (p) => {
      await p.goto(`${BASE}/mix`);
      await p.waitForTimeout(2200);
      const first = p.locator('a[href^="/mix/"]').first();
      if (await first.isVisible().catch(() => false)) {
        await first.click();
        await p.waitForTimeout(2800);
      } else {
        // No /mix/[id] cards exposed — just hold on the index.
        await p.waitForTimeout(2000);
      }
    },
  },
  {
    name: "clip-pitchodds-bracket",
    // Tournament simulator — verify the competition code is one with a bracket.
    // CL (Champions League) is the safe default per the spec.
    steps: async (p) => {
      await p.goto(`${BASE}/competition/CL`);
      await p.waitForTimeout(4000);
      await p.mouse.wheel(0, 500);
      await p.waitForTimeout(2500);
    },
  },
];

async function recordOne(clip: Clip): Promise<void> {
  const tmpDir = path.join(process.cwd(), `.rec-${clip.name}`);
  fs.rmSync(tmpDir, { recursive: true, force: true });

  const browser = await chromium.launch({ headless: true, slowMo: 450 });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 2,
      recordVideo: { dir: tmpDir, size: { width: 1920, height: 1080 } },
    });
    const page = await ctx.newPage();
    await clip.steps(page);
    await ctx.close();
  } finally {
    await browser.close();
  }

  const webm = fs.readdirSync(tmpDir).find((f) => f.endsWith(".webm"));
  if (!webm) {
    throw new Error(`no webm produced for ${clip.name}`);
  }

  fs.mkdirSync(OUT, { recursive: true });
  const outPath = path.join(OUT, `${clip.name}.mp4`);
  execFileSync(
    FFMPEG,
    [
      "-y",
      "-i",
      path.join(tmpDir, webm),
      "-vf",
      "scale=1920:1080",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      outPath,
    ],
    { stdio: "pipe" }
  );

  fs.rmSync(tmpDir, { recursive: true, force: true });
  const sizeMb = (fs.statSync(outPath).size / 1024 / 1024).toFixed(2);
  console.log(`✓ ${clip.name}.mp4 (${sizeMb} MB) → ${outPath}`);
}

(async () => {
  console.log(`base url: ${BASE}`);
  console.log(`output:   ${OUT}\n`);

  for (const clip of CLIPS) {
    console.log(`▶ recording ${clip.name}…`);
    try {
      await recordOne(clip);
    } catch (err) {
      console.error(`✗ ${clip.name} failed:`, err instanceof Error ? err.message : err);
    }
  }
})();
