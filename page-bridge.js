// MAIN worldで最速起動（document_start）
// YouTubeプレイヤーのfetch/XHRをインターセプトして字幕データをキャッシュする

window.__captionCache__ = {};
window.__pageBridgeLoaded__ = true; // ロード確認用マーカー

// ---- fetch インターセプト ----
const _originalFetch = window.fetch;
window.fetch = async function(input, init) {
  const url = (typeof input === "string" ? input : input?.url) || "";
  const response = await _originalFetch.apply(this, arguments);

  if (url.includes("timedtext")) {
    const videoMatch = url.match(/[?&]v=([^&]+)/);
    if (videoMatch) {
      try {
        response.clone().text().then((text) => {
          if (text && text.trim()) {
            window.__captionCache__[videoMatch[1]] = text;
          }
        }).catch(() => {});
      } catch (e) {}
    }
  }
  return response;
};

// ---- XMLHttpRequest インターセプト ----
const _xhrOpen = XMLHttpRequest.prototype.open;
const _xhrSend = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function(method, url, ...args) {
  this.__interceptUrl = url || "";
  return _xhrOpen.apply(this, [method, url, ...args]);
};

XMLHttpRequest.prototype.send = function(...args) {
  if (this.__interceptUrl.includes("timedtext")) {
    const videoMatch = this.__interceptUrl.match(/[?&]v=([^&]+)/);
    if (videoMatch) {
      const videoId = videoMatch[1];
      this.addEventListener("load", () => {
        if (this.responseText && this.responseText.trim()) {
          window.__captionCache__[videoId] = this.responseText;
        }
      });
    }
  }
  return _xhrSend.apply(this, args);
};

// ---- 後方互換イベント ----
document.addEventListener("__yt_get_player_response", () => {
  const data = window.ytInitialPlayerResponse;
  document.dispatchEvent(
    new CustomEvent("__yt_player_response_data", {
      detail: data ? JSON.stringify(data) : null,
    })
  );
});
