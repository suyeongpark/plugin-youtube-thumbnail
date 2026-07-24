const MENU_ID = "copy-youtube-thumbnail";
const FRAME_MENU_ID = "copy-youtube-current-frame";
const THUMBNAIL_VARIANTS = ["maxresdefault", "sddefault", "hqdefault", "mqdefault"];
const YOUTUBE_CONTEXTS = ["page", "link", "image", "video"];
const FRAME_DOCUMENT_URL_PATTERNS = [
  "*://*.youtube.com/watch*",
  "*://youtube.com/watch*",
  "*://*.youtube.com/shorts/*",
  "*://youtube.com/shorts/*",
  "*://*.youtube.com/live/*",
  "*://youtube.com/live/*",
  "*://*.youtube.com/embed/*",
  "*://youtube.com/embed/*",
  "*://youtu.be/*"
];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "YouTube Thumbnail Copy",
      // 영상 카드, 제목, 썸네일은 대부분 링크이므로 link 컨텍스트도 필요합니다.
      contexts: YOUTUBE_CONTEXTS,
      documentUrlPatterns: [
        "*://*.youtube.com/*",
        "*://youtube.com/*",
        "*://youtu.be/*"
      ]
    });
    chrome.contextMenus.create({
      id: FRAME_MENU_ID,
      title: "현재 프레임 복사",
      contexts: YOUTUBE_CONTEXTS,
      documentUrlPatterns: FRAME_DOCUMENT_URL_PATTERNS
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

async function openCopyWindow(url) {
  await chrome.windows.create({
    url: `${chrome.runtime.getURL("copy.html")}?url=${encodeURIComponent(url)}`,
    type: "popup",
    width: 720,
    height: 560
  });
}

async function copyThumbnailInPage(tabId, videoId) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    args: [videoId, THUMBNAIL_VARIANTS],
    func: async (id, variants) => {
      const imagePromise = (async () => {
        for (const variant of variants) {
          const response = await fetch(
            `https://i.ytimg.com/vi/${encodeURIComponent(id)}/${variant}.jpg`
          );
          if (!response.ok) continue;

          const sourceUrl = URL.createObjectURL(await response.blob());
          const image = new Image();
          image.src = sourceUrl;
          try {
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            canvas.getContext("2d").drawImage(image, 0, 0);
            const pngBlob = await new Promise((resolve, reject) => {
              canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error("PNG 변환에 실패했습니다."));
              }, "image/png");
            });
            return pngBlob;
          } finally {
            URL.revokeObjectURL(sourceUrl);
          }
        }
        throw new Error("다운로드할 썸네일을 찾을 수 없습니다.");
      })();

      // ClipboardItem에 Promise를 즉시 전달해 우클릭의 사용자 동작 권한을 유지합니다.
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": imagePromise })
      ]);
      return { success: true };
    }
  });

  if (!result?.success) throw new Error("클립보드 복사에 실패했습니다.");
}

async function copyCurrentFrameInPage(tabId) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: async () => {
      const video = [...document.querySelectorAll("video")]
        .find((element) => element.videoWidth > 0 && element.videoHeight > 0);
      if (!video) throw new Error("현재 재생 중인 영상을 찾을 수 없습니다.");

      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d").drawImage(video, 0, 0);
      const imagePromise = new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("현재 프레임을 이미지로 변환할 수 없습니다."));
        }, "image/png");
      });

      // 캔버스 변환이 끝나기 전에 복사 요청을 시작해 사용자 동작 권한을 유지합니다.
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": imagePromise })
      ]);
      return { success: true };
    }
  });

  if (!result?.success) throw new Error("현재 프레임 복사에 실패했습니다.");
}

async function showCopyToast(tabId, message) {
  await chrome.scripting.executeScript({
    target: { tabId },
    args: [message],
    func: (toastMessage) => {
      document.querySelector("#youtube-thumbnail-copy-toast")?.remove();

      const toast = document.createElement("div");
      toast.id = "youtube-thumbnail-copy-toast";
      toast.textContent = toastMessage;
      Object.assign(toast.style, {
        position: "fixed",
        right: "24px",
        bottom: "24px",
        zIndex: "2147483647",
        padding: "13px 18px",
        borderRadius: "10px",
        background: "#1f1f1f",
        color: "#fff",
        boxShadow: "0 4px 16px rgba(0, 0, 0, 0.35)",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontSize: "14px",
        fontWeight: "600",
        opacity: "0",
        transform: "translateY(8px)",
        transition: "opacity 160ms ease, transform 160ms ease"
      });

      document.documentElement.append(toast);
      requestAnimationFrame(() => {
        toast.style.opacity = "1";
        toast.style.transform = "translateY(0)";
      });
      setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transform = "translateY(8px)";
        setTimeout(() => toast.remove(), 180);
      }, 2600);
    }
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;

  if (info.menuItemId === FRAME_MENU_ID) {
    try {
      await copyCurrentFrameInPage(tab.id);
      await showCopyToast(tab.id, "✓ 현재 프레임을 클립보드에 복사했습니다");
    } catch (error) {
      console.warn("YouTube Image Copy: 현재 프레임 복사에 실패했습니다.", error);
      await showCopyToast(tab.id, "현재 프레임을 복사할 수 없습니다");
    }
    return;
  }

  if (info.menuItemId !== MENU_ID) return;

  // 홈/검색 결과의 영상 카드는 linkUrl에 /watch?v=... 주소를 제공합니다.
  // 영상 재생 페이지에서는 pageUrl 또는 tab.url를 사용합니다.
  const sourceUrl = info.linkUrl || info.pageUrl || tab?.url;
  const videoId = sourceUrl ? getVideoId(sourceUrl) : null;
  if (!videoId) {
    console.warn("YouTube Thumbnail Copy: 영상 ID를 찾을 수 없습니다.");
    return;
  }

  try {
    await copyThumbnailInPage(tab.id, videoId);
    await showCopyToast(tab.id, "✓ 썸네일을 클립보드에 복사했습니다");
    return;
  } catch (error) {
    console.warn("YouTube Thumbnail Copy: 자동 복사에 실패했습니다.", error);
    const thumbnail = await findThumbnail(videoId);
    if (thumbnail) await openCopyWindow(thumbnail.url);
  }
});
