const MENU_ID = "download-youtube-thumbnail";
const THUMBNAIL_VARIANTS = ["maxresdefault", "sddefault", "hqdefault", "mqdefault"];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "유튜브 썸네일 다운로드",
      // 영상 카드, 제목, 썸네일은 대부분 링크이므로 link 컨텍스트도 필요합니다.
      contexts: ["page", "link", "image", "video"],
      documentUrlPatterns: [
        "*://*.youtube.com/*",
        "*://youtube.com/*",
        "*://youtu.be/*"
      ]
    });
  });
});

function getVideoId(urlString) {
  try {
    const url = new URL(urlString);
    const host = url.hostname.replace(/^www\./, "");

    if (host === "youtu.be") {
      return url.pathname.split("/").filter(Boolean)[0] ?? null;
    }

    if (!host.endsWith("youtube.com")) return null;

    if (url.pathname === "/watch") return url.searchParams.get("v");

    const match = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

async function findThumbnail(videoId) {
  for (const variant of THUMBNAIL_VARIANTS) {
    const url = `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/${variant}.jpg`;
    try {
      const response = await fetch(url, { method: "HEAD" });
      if (response.ok) return { url, variant };
    } catch {
      // 다음 해상도의 썸네일을 시도합니다.
    }
  }
  return null;
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;

  // 홈/검색 결과의 영상 카드는 linkUrl에 /watch?v=... 주소를 제공합니다.
  // 영상 재생 페이지에서는 pageUrl 또는 tab.url를 사용합니다.
  const sourceUrl = info.linkUrl || info.pageUrl || tab?.url;
  const videoId = sourceUrl ? getVideoId(sourceUrl) : null;
  if (!videoId) {
    console.warn("YouTube Thumbnail Downloader: 영상 ID를 찾을 수 없습니다.");
    return;
  }

  const thumbnail = await findThumbnail(videoId);
  if (!thumbnail) {
    console.warn("YouTube Thumbnail Downloader: 다운로드할 썸네일을 찾을 수 없습니다.");
    return;
  }

  chrome.downloads.download({
    url: thumbnail.url,
    filename: `youtube-thumbnail-${videoId}-${thumbnail.variant}.jpg`,
    saveAs: true,
    conflictAction: "uniquify"
  });
});
