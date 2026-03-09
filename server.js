const express = require("express");
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

let browserContext = null;
let page = null;

const USER_DATA_DIR = path.join(__dirname, ".chrome-profile");

function getChromePath() {
  const paths = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  for (const p of paths) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error("Chrome not found.");
}

function buildActivityUrl(profileUrl) {
  const clean = profileUrl.replace(/\/+$/, "");
  if (clean.includes("/recent-activity/")) return clean;
  return clean + "/recent-activity/all/";
}

async function ensureBrowser() {
  if (browserContext && page && !page.isClosed()) return;

  if (!fs.existsSync(USER_DATA_DIR)) {
    fs.mkdirSync(USER_DATA_DIR, { recursive: true });
  }

  browserContext = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: false,
    executablePath: getChromePath(),
    viewport: { width: 1400, height: 900 }
  });

  page = browserContext.pages()[0] || await browserContext.newPage();

  // Prevent LinkedIn opening new tab redirects
  page.on("popup", async popup => {
    await popup.close();
  });
}

async function goToActivity(profileUrl) {
  const activityUrl = buildActivityUrl(profileUrl);

  await page.goto(activityUrl, { waitUntil: "domcontentloaded" });

  // Wait until posts appear
  await page.waitForSelector("div.feed-shared-update-v2", {
    timeout: 20000
  });
}

async function smartScroll() {
  let previousHeight = 0;
  let stableCount = 0;

  while (stableCount < 4) {
    await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
    });

    await page.waitForTimeout(2000);

    const newHeight = await page.evaluate(() => document.body.scrollHeight);

    if (newHeight === previousHeight) {
      stableCount++;
    } else {
      stableCount = 0;
      previousHeight = newHeight;
    }
  }
}

async function scrapePosts(maxPosts) {
  const posts = await page.evaluate((limit) => {
    const clean = (t) =>
      (t || "")
        .replace(/\u00a0/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const containers = Array.from(
      document.querySelectorAll("div.feed-shared-update-v2")
    );

    return containers.slice(0, limit).map((c, index) => {
      const textEl = c.querySelector(".update-components-text");
      const text = clean(textEl?.innerText || "");

      const linkEl = c.querySelector("a[href*='/feed/update/']");
      const postUrl = linkEl ? linkEl.href.split("?")[0] : "";

      return {
        index: index + 1,
        text,
        postUrl
      };
    }).filter(p => p.text.length > 20);
  }, maxPosts);

  return posts;
}

app.post("/api/open", async (req, res) => {
  try {
    await ensureBrowser();
    await goToActivity(req.body.profileUrl);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/scrape", async (req, res) => {
  try {
    const maxPosts = Number(req.body.maxPosts) || 100;

    await smartScroll();
    const posts = await scrapePosts(maxPosts);

    res.json({ ok: true, count: posts.length, posts });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post("/api/close", async (_req, res) => {
  if (browserContext) await browserContext.close();
  browserContext = null;
  page = null;
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`App running on http://localhost:${PORT}`);
});