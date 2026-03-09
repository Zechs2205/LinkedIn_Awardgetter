const profileUrlEl = document.getElementById("profileUrl");
const maxPostsEl = document.getElementById("maxPosts");
const statusEl = document.getElementById("status");
const outputEl = document.getElementById("output");
const countEl = document.getElementById("count");

const openBtn = document.getElementById("openBtn");
const scrapeBtn = document.getElementById("scrapeBtn");
const copyBtn = document.getElementById("copyBtn");
const jsonBtn = document.getElementById("jsonBtn");
const csvBtn = document.getElementById("csvBtn");
const closeBtn = document.getElementById("closeBtn");

let lastPosts = [];

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", !!isError);
}

function setBusy(busy) {
  [openBtn, scrapeBtn, closeBtn].forEach((b) => (b.disabled = busy));
  if (busy) setStatus("Working...");
}

function enableExportButtons(enable) {
  copyBtn.disabled = !enable;
  jsonBtn.disabled = !enable;
  csvBtn.disabled = !enable;
}

function renderPosts(posts) {
  lastPosts = posts || [];
  countEl.textContent = String(lastPosts.length);

  const text = lastPosts
    .map((p) => {
      const lines = [
        `POST ${p.index}`,
        p.postUrl ? `URL: ${p.postUrl}` : "URL: (not found)",
        "",
        p.text
      ];
      return lines.join("\n");
    })
    .join("\n\n" + "=".repeat(80) + "\n\n");

  outputEl.value = text;
  enableExportButtons(lastPosts.length > 0);
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Request failed: ${res.status}`);
  }
  return data;
}

openBtn.addEventListener("click", async () => {
  try {
    const profileUrl = profileUrlEl.value.trim();
    if (!profileUrl) {
      setStatus("Please enter a LinkedIn profile URL.", true);
      return;
    }
    setBusy(true);
    const data = await postJson("/api/open", { profileUrl });
    setStatus(data.message + " If LinkedIn asks for sign-in, log in in the Chrome window.");
  } catch (e) {
    setStatus(e.message, true);
  } finally {
    setBusy(false);
  }
});

scrapeBtn.addEventListener("click", async () => {
  try {
    setBusy(true);
    setStatus("Scraping posts, scrolling page...");
    const maxPosts = Number(maxPostsEl.value) || 100;
    const data = await postJson("/api/scrape", { maxPosts });
    renderPosts(data.posts);
    setStatus(`Done. Collected ${data.count} posts.`);
  } catch (e) {
    setStatus(e.message, true);
  } finally {
    setBusy(false);
  }
});

copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(outputEl.value || "");
    setStatus("Copied all posts to clipboard.");
  } catch (e) {
    setStatus("Could not copy to clipboard. Try selecting and copying manually.", true);
  }
});

function downloadText(filename, text, mime) {
  const blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

jsonBtn.addEventListener("click", () => {
  downloadText("linkedin_posts.json", JSON.stringify(lastPosts, null, 2), "application/json");
});

function toCsv(rows) {
  const escape = (v) => {
    const s = String(v ?? "");
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const header = ["index", "postUrl", "text"];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push([r.index, r.postUrl || "", r.text || ""].map(escape).join(","));
  }
  return lines.join("\n");
}

csvBtn.addEventListener("click", () => {
  downloadText("linkedin_posts.csv", toCsv(lastPosts), "text/csv");
});

closeBtn.addEventListener("click", async () => {
  try {
    setBusy(true);
    await postJson("/api/close", {});
    setStatus("Chrome closed.");
  } catch (e) {
    setStatus(e.message, true);
  } finally {
    setBusy(false);
  }
});