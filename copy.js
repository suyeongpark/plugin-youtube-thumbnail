const statusElement = document.querySelector("#status");
const thumbnailElement = document.querySelector("#thumbnail");
const copyButton = document.querySelector("#copy");
let imageBlob;

async function toPngBlob(imageUrl) {
  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error(`썸네일 요청 실패: ${response.status}`);

  const objectUrl = URL.createObjectURL(await response.blob());
  const image = new Image();
  image.src = objectUrl;

  try {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d").drawImage(image, 0, 0);

    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("이미지를 PNG로 변환할 수 없습니다."));
      }, "image/png");
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function prepareCopy() {
  const imageUrl = new URLSearchParams(location.search).get("url");
  if (!imageUrl?.startsWith("https://i.ytimg.com/vi/")) {
    throw new Error("잘못된 썸네일 주소입니다.");
  }

  thumbnailElement.src = imageUrl;
  imageBlob = await toPngBlob(imageUrl);
  copyButton.disabled = false;
  statusElement.textContent = "아래 버튼을 누르면 이미지가 복사됩니다.";
}

copyButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ "image/png": imageBlob })
    ]);
    statusElement.textContent = "복사되었습니다. 원하는 곳에 ⌘V로 붙여넣으세요.";
    copyButton.textContent = "복사 완료";
  } catch (error) {
    statusElement.textContent = `복사하지 못했습니다: ${error.message}`;
  }
});

prepareCopy().catch((error) => {
  statusElement.textContent = `이미지를 준비하지 못했습니다: ${error.message}`;
});
