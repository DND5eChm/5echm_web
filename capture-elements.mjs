import { chromium } from "playwright";
import { readdir } from "node:fs/promises";
import { join, extname, relative, parse } from "node:path";
import { mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

// ========== 按需修改 ==========
const INPUT_DIR = "./数据卡";        // 存放 HTM 的文件夹
const OUTPUT_DIR = "./screenshots"; // 截图输出目录
const SELECTOR = ".stat-block";           // 要截图的节点选择器（同一类节点）
// ==============================

async function collectHtmlFiles(dir) {
  const results = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectHtmlFiles(fullPath)));
    } else if (entry.isFile() && extname(entry.name).toLowerCase() === ".htm") {
      results.push(fullPath);
    }
  }
  return results;
}

async function main() {
  const htmlFiles = await collectHtmlFiles(INPUT_DIR);
  if (htmlFiles.length === 0) {
    console.log("未找到， HTM 文件。");
    return;
  }

  await mkdir(OUTPUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });

  for (const file of htmlFiles) {
    const relPath = relative(INPUT_DIR, file);           // 例如 sub/a.htm
    const { dir, name } = parse(relPath);                 // dir: sub, name: a
    const pageOutDir = join(OUTPUT_DIR, dir);             // screenshots/sub
    await mkdir(pageOutDir, { recursive: true });

    const url = pathToFileURL(resolve(file)).href;

    try {
      await page.goto(url, {
        waitUntil: "networkidle",   // 等待网络基本空闲，字体/图片加载更完整
        timeout: 30_000,
      });

      // 等待字体加载完成，减少文字渲染抖动
      await page.evaluate(() => document.fonts.ready);

      const locators = page.locator(SELECTOR);
      const count = await locators.count();
      if (count === 0) {
        console.log(`[跳过] ${relPath} 未找到匹配 "${SELECTOR}" 的节点`);
        continue;
      }

      for (let i = 0; i < count; i++) {
        const locator = locators.nth(i);

        // 等待该节点可见且布局稳定（Playwright 的 screenshot 本身会自动等待，
        // 这里额外显式等待，避免异步内容尚未填充）
        await locator.waitFor({ state: "visible", timeout: 10_000 });

        const safeName = name.replace(/[^\w\u4e00-\u9fa5-]/g, "_");
        const outPath = join(pageOutDir, `${safeName}_${SELECTOR.replace(/[^\w-]/g, "")}_${i + 1}.png`);

        await locator.screenshot({
          path: outPath,
          animations: "disabled",   // 禁用 CSS 动画/过渡，避免截到中间帧
          caret: "hide",            // 隐藏文本光标
        });

        console.log(`[完成] ${relPath} → ${outPath}`);
      }
    } catch (err) {
      console.error(`[失败] ${relPath}:`, err.message);
    }
  }

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});