// バックグラウンド処理：字幕取得 → Gemini要約 → Notion保存

const processingVideos = new Set();

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "summarize") {
    if (processingVideos.has(message.videoId)) {
      sendResponse({ success: false, error: "この動画は既に処理中です。完了までお待ちください。" });
      return true;
    }
    processingVideos.add(message.videoId);
    handleSummarize(message, sender.tab.id)
      .then(sendResponse)
      .catch((err) => { sendResponse({ success: false, error: err.message }); })
      .finally(() => { processingVideos.delete(message.videoId); });
    return true;
  }
});

async function handleSummarize({ videoId, title, url, channel, thumbnail }, tabId) {
  console.log("[処理] 開始:", videoId);
  const { claudeApiKey, notionToken, notionDbId } =
    await chrome.storage.local.get(["claudeApiKey", "notionToken", "notionDbId"]);

  console.log("[設定] claudeApiKey:", claudeApiKey ? `取得済み(${claudeApiKey.slice(0,10)}...)` : "未設定");
  console.log("[設定] notionToken:", notionToken ? "取得済み" : "未設定");
  console.log("[設定] notionDbId:", notionDbId ? notionDbId : "未設定");

  if (!claudeApiKey || !notionToken || !notionDbId) {
    throw new Error("設定が未完了です。拡張機能の設定画面を開いてください。");
  }

  // まずMAIN worldで取得を試み、失敗したらbackgroundから直接フェッチ
  console.log("[処理] 字幕取得中...");
  let transcript = await fetchTranscriptFromPage(tabId, videoId);
  if (!transcript) {
    console.log("[字幕] MAINworld取得失敗。直接フェッチにフォールバック...");
    transcript = await fetchTranscriptDirectly(videoId);
  }
  console.log("[処理] 字幕:", transcript ? `${transcript.length}文字取得` : "取得失敗");

  let summary;
  if (transcript) {
    console.log("[処理] Claude要約中...");
    summary = await summarizeWithClaude(transcript, title, claudeApiKey);
    console.log("[処理] 要約完了:", summary?.slice(0, 50));
  } else {
    summary = "字幕が見つかりませんでした。要約を生成できませんでした。";
  }

  console.log("[処理] Notion保存中...");
  await saveToNotion({ title, url, channel, thumbnail, summary, notionToken, notionDbId });
  console.log("[処理] 完了！");
  return { success: true };
}

// 字幕XMLをテキストに変換する共通関数
function parseTranscriptXml(xml) {
  const matches = [...xml.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)];
  const texts = matches
    .map((m) =>
      m[1]
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/<[^>]+>/g, "")
        .trim()
    )
    .filter((t) => t.length > 0);
  return texts.length > 0 ? texts.join(" ") : null;
}

// ページのMAIN worldで字幕URLを取得→フェッチ→テキスト返却
async function fetchTranscriptFromPage(tabId, videoId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      args: [videoId],
      func: async (videoId) => {
        // page-bridge.jsのロード確認
        if (!window.__pageBridgeLoaded__) {
          return `__DIAG__:bridge_not_loaded`;
        }
        const cacheKeys = Object.keys(window.__captionCache__ || {}).join(",");

        // 1. page-bridge.jsがキャッシュした字幕データを確認（最優先）
        const cached = window.__captionCache__?.[videoId];
        if (cached && cached.trim()) {
          // XML形式
          if (cached.includes("<text")) {
            const matches = [...cached.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)];
            const texts = matches.map((m) =>
              m[1].replace(/&#39;/g,"'").replace(/&amp;/g,"&")
                .replace(/&lt;/g,"<").replace(/&gt;/g,">")
                .replace(/&quot;/g,'"').replace(/<[^>]+>/g,"").trim()
            ).filter(Boolean);
            if (texts.length) return texts.join(" ");
          }
          // JSON3形式
          try {
            const data = JSON.parse(cached);
            const texts = (data?.events || []).filter(e => e.segs)
              .flatMap(e => e.segs).map(s => (s.utf8 || "").trim()).filter(Boolean);
            if (texts.length) return texts.join(" ");
          } catch(e) {}
          return `__DIAG__:cache_parse_failed;len=${cached.length}`;
        }

        // 2. キャッシュがない場合：プレイヤーからcaptionTracks取得してfetch
        const tracks1 = window.ytInitialPlayerResponse?.captions
          ?.playerCaptionsTracklistRenderer?.captionTracks;
        const playerEl = document.querySelector("#movie_player");
        const tracks2 = playerEl?.getPlayerResponse?.()?.captions
          ?.playerCaptionsTracklistRenderer?.captionTracks;
        const captionTracks = tracks1?.length ? tracks1 : tracks2;

        if (!captionTracks?.length) {
          return `__DIAG__:no_tracks;cache_keys=${cacheKeys}`;
        }

        const track = captionTracks.find(t => t.languageCode === "ja") || captionTracks[0];
        if (!track?.baseUrl) return `__DIAG__:no_baseurl`;

        const res = await fetch(track.baseUrl);
        const body = await res.text();
        if (!body) return `__DIAG__:empty_response;status=${res.status};url_len=${track.baseUrl.length}`;

        const matches = [...body.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)];
        const texts = matches.map(m =>
          m[1].replace(/&#39;/g,"'").replace(/&amp;/g,"&")
            .replace(/&lt;/g,"<").replace(/&gt;/g,">")
            .replace(/&quot;/g,'"').replace(/<[^>]+>/g,"").trim()
        ).filter(Boolean);
        return texts.length > 0 ? texts.join(" ") : `__DIAG__:no_text_elements`;
      },
    });

    const result = results?.[0]?.result;
    if (typeof result === "string" && result.startsWith("__DIAG__:")) {
      console.log("[字幕] MAIN world 診断:", result);
      return null;
    }
    return result ?? null;
  } catch (e) {
    console.error("[字幕] executeScript エラー:", e);
    return null;
  }
}

// backgroundからYouTubeページを直接フェッチして字幕を取得（SPAナビゲーション問題の回避策）
async function fetchTranscriptDirectly(videoId) {
  try {
    console.log("[字幕] 直接フェッチ開始:", videoId);
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      credentials: "include",
      headers: { "Accept-Language": "ja,en-US;q=0.9,en;q=0.8" },
    });
    console.log("[字幕] ページ取得ステータス:", res.status, "サイズ:", res.headers.get("content-length"));
    const html = await res.text();
    console.log("[字幕] HTML長さ:", html.length);

    // "captionTracks": の位置を特定（JSON全体ではなく配列部分だけ抽出）
    const marker = '"captionTracks":';
    const markerIdx = html.indexOf(marker);
    if (markerIdx === -1) {
      console.log("[字幕] captionTracksがHTMLに存在しません（字幕なし動画の可能性）");
      return null;
    }
    console.log("[字幕] captionTracks発見 位置:", markerIdx);

    // 配列の開始 '[' を探す
    const arrStart = html.indexOf("[", markerIdx + marker.length);
    if (arrStart === -1) { console.log("[字幕] 配列開始が見つかりません"); return null; }

    // ブラケット対応で配列の終端 ']' を見つける
    let depth = 0, inStr = false, esc = false, arrEnd = 0;
    for (let i = arrStart; i < html.length; i++) {
      const c = html[i];
      if (esc) { esc = false; continue; }
      if (c === "\\" && inStr) { esc = true; continue; }
      if (c === '"') { inStr = !inStr; continue; }
      if (inStr) continue;
      if (c === "[") depth++;
      else if (c === "]") { if (--depth === 0) { arrEnd = i + 1; break; } }
    }
    if (arrEnd === 0) { console.log("[字幕] 配列終端が見つかりません"); return null; }

    const tracks = JSON.parse(html.slice(arrStart, arrEnd));
    console.log("[字幕] トラック数:", tracks?.length, "トラック:", JSON.stringify(tracks?.map(t => ({ lang: t.languageCode, kind: t.kind, hasUrl: !!t.baseUrl }))));
    if (!Array.isArray(tracks) || tracks.length === 0) return null;

    // 日本語 → 手動字幕 → 自動生成字幕 の優先順で選択
    const track =
      tracks.find((t) => t.languageCode === "ja") ||
      tracks.find((t) => t.kind !== "asr") ||
      tracks[0];

    if (!track?.baseUrl) { console.log("[字幕] baseUrlが存在しません"); return null; }
    console.log("[字幕] 選択トラック:", track.languageCode, track.kind);

    // 署名付きbaseUrlをそのまま使用し、credentials:includeでCookieも送信
    const captionUrl = track.baseUrl;
    console.log("[字幕] 字幕URL:", captionUrl.slice(0, 120));
    const captionRes = await fetch(captionUrl, { credentials: "include" });
    console.log("[字幕] 字幕URLステータス:", captionRes.status);
    const xml = await captionRes.text();
    console.log("[字幕] XML先頭:", xml.slice(0, 200));
    const result = parseTranscriptXml(xml);
    console.log("[字幕] パース結果:", result ? `${result.length}文字` : "null");
    return result;
  } catch (e) {
    console.error("[字幕] 直接フェッチエラー:", e);
    return null;
  }
}

// Claude APIで要約生成
async function summarizeWithClaude(transcript, title, apiKey) {
  const model = "claude-haiku-4-5-20251001";
  console.log("[Claude] リクエスト開始 モデル:", model);
  console.log("[Claude] 字幕文字数（送信前スライス後）:", Math.min(transcript.length, 8000));

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      messages: [
        {
          role: "user",
          content: `以下はYouTube動画「${title}」の字幕テキストです。
この動画の内容を日本語で箇条書き3〜5点で要約してください。
箇条書きのみで回答し、前置きや後書きは不要です。

字幕テキスト：
${transcript.slice(0, 8000)}`,
        },
      ],
    }),
  });

  console.log("[Claude] レスポンスステータス:", res.status);

  if (!res.ok) {
    const err = await res.json();
    const msg = err.error?.message || JSON.stringify(err);
    console.error("[Claude] エラー詳細:", res.status, msg);
    if (res.status === 404) {
      throw new Error(`Claude APIエラー(404): モデル名「${model}」が見つかりません。モデル名を確認してください。`);
    }
    throw new Error(`Claude APIエラー(${res.status}): ${msg}`);
  }

  const data = await res.json();
  console.log("[Claude] レスポンス受信 stop_reason:", data.stop_reason);
  return data.content?.[0]?.text || "要約を取得できませんでした。";
}

// Notion DBに保存
async function saveToNotion({ title, url, channel, thumbnail, summary, notionToken, notionDbId }) {
  const res = await fetch("https://api.notion.com/v1/pages", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${notionToken}`,
      "Content-Type": "application/json",
      "Notion-Version": "2022-06-28",
    },
    body: JSON.stringify({
      parent: { database_id: notionDbId },
      cover: {
        type: "external",
        external: { url: thumbnail },
      },
      properties: {
        タイトル: {
          title: [{ text: { content: title } }],
        },
        URL: {
          url: url,
        },
        要約: {
          rich_text: [{ text: { content: summary } }],
        },
        視聴日: {
          date: { start: new Date().toISOString().split("T")[0] },
        },
        サムネイル: {
          files: [{ type: "external", name: "thumbnail", external: { url: thumbnail } }],
        },
      },
      children: [
        {
          object: "block",
          type: "image",
          image: {
            type: "external",
            external: { url: thumbnail },
          },
        },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.json();
    const detail = err.message || JSON.stringify(err);
    console.error("[Notion] エラー詳細:", res.status, detail);
    throw new Error(`Notion APIエラー(${res.status}): ${detail}`);
  }
}
