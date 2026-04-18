// YouTubeのアクションバーにボタンを挿入するスクリプト
// 字幕取得はbackground.jsがchrome.scripting.executeScriptで行う

const BUTTON_ID = "yt-summarize-btn-wrapper";

function createButton() {
  const wrapper = document.createElement("div");
  wrapper.id = BUTTON_ID;
  wrapper.style.cssText = "display: flex; align-items: center; margin-left: 8px;";

  const btn = document.createElement("button");
  btn.textContent = "要約→Notion";
  btn.style.cssText = `
    padding: 0 16px;
    height: 36px;
    background-color: #4285f4;
    color: white;
    border: none;
    border-radius: 18px;
    cursor: pointer;
    font-size: 14px;
    font-weight: bold;
    white-space: nowrap;
  `;

  btn.addEventListener("mouseenter", () => { btn.style.backgroundColor = "#2b6fd6"; });
  btn.addEventListener("mouseleave", () => { btn.style.backgroundColor = "#4285f4"; });

  btn.addEventListener("click", () => {
    btn.textContent = "処理中...";
    btn.disabled = true;
    btn.style.backgroundColor = "#aaa";

    const videoId = new URLSearchParams(window.location.search).get("v");
    const title = document.title.replace(" - YouTube", "").trim();
    const url = window.location.href;
    const channel =
      document.querySelector("ytd-channel-name yt-formatted-string")?.textContent?.trim() || "不明";
    const thumbnail = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

    chrome.runtime.sendMessage(
      { action: "summarize", videoId, title, url, channel, thumbnail },
      (response) => {
        if (response?.success) {
          btn.textContent = "✅ 保存完了！";
          btn.style.backgroundColor = "#34a853";
          setTimeout(resetButton, 3000);
        } else {
          btn.textContent = "❌ " + (response?.error || "エラー");
          btn.style.backgroundColor = "#ea4335";
          setTimeout(resetButton, 4000);
        }
      }
    );

    function resetButton() {
      btn.textContent = "要約→Notion";
      btn.style.backgroundColor = "#4285f4";
      btn.disabled = false;
    }
  });

  wrapper.appendChild(btn);
  return wrapper;
}

function insertButton() {
  if (document.getElementById(BUTTON_ID)) return;

  const actionsRow =
    document.querySelector("#actions #top-level-buttons-computed") ||
    document.querySelector("ytd-watch-metadata #actions") ||
    document.querySelector("#actions.ytd-watch-metadata");

  if (!actionsRow) return;
  actionsRow.appendChild(createButton());
}

function tryInsert(retries = 20, interval = 500) {
  insertButton();
  if (!document.getElementById(BUTTON_ID) && retries > 0) {
    setTimeout(() => tryInsert(retries - 1, interval), interval);
  }
}

let lastUrl = location.href;
const observer = new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    const old = document.getElementById(BUTTON_ID);
    if (old) old.remove();
    if (location.href.includes("/watch")) tryInsert();
  }
});

observer.observe(document.body, { childList: true, subtree: true });
if (location.href.includes("/watch")) tryInsert();
