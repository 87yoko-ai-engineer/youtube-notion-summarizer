// 設定画面の読み込み・保存処理

document.addEventListener("DOMContentLoaded", () => {
  // 保存済みの値を読み込んで表示
  chrome.storage.local.get(["claudeApiKey", "notionToken", "notionDbId"], (result) => {
    if (result.claudeApiKey) document.getElementById("claudeApiKey").value = result.claudeApiKey;
    if (result.notionToken) document.getElementById("notionToken").value = result.notionToken;
    if (result.notionDbId) document.getElementById("notionDbId").value = result.notionDbId;
  });

  // 保存ボタン
  document.getElementById("saveBtn").addEventListener("click", () => {
    const claudeApiKey = document.getElementById("claudeApiKey").value.trim();
    const notionToken = document.getElementById("notionToken").value.trim();
    const notionDbId = document.getElementById("notionDbId").value.trim();
    const status = document.getElementById("status");

    if (!claudeApiKey || !notionToken || !notionDbId) {
      status.textContent = "すべての項目を入力してください。";
      status.style.color = "#ea4335";
      return;
    }

    chrome.storage.local.set({ claudeApiKey, notionToken, notionDbId }, () => {
      status.textContent = "✅ 保存しました！";
      status.style.color = "#34a853";
      setTimeout(() => (status.textContent = ""), 3000);
    });
  });
});
