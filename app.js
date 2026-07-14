(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const input = $("imageInput");
  const threshold = $("threshold");
  const thresholdValue = $("thresholdValue");
  const resolution = $("resolution");
  const invert = $("invert");
  const transparent = $("transparent");
  const originalCanvas = $("originalCanvas");
  const bwCanvas = $("bwCanvas");
  const filenameInput = $("filename");
  const downloadBtn = $("downloadBtn");
  const uploadBtn = $("uploadBtn");
  const status = $("status");

  let sourceImage = null;
  let currentSvg = "";

  function setStatus(message, type = "") {
    status.textContent = message;
    status.className = "status" + (type ? " " + type : "");
  }

  function safeFilename(value) {
    const base = (value || "3D列印作品")
      .trim()
      .replace(/[\\/:*?"<>|#%{}[\]]/g, "_")
      .replace(/\s+/g, "_")
      .slice(0, 60);
    return (base || "3D列印作品") + ".svg";
  }

  function fitSize(width, height, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(width, height));
    return {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale))
    };
  }

  function drawOriginal() {
    if (!sourceImage) return;
    const maxPreview = 900;
    const size = fitSize(sourceImage.naturalWidth, sourceImage.naturalHeight, maxPreview);
    originalCanvas.width = size.width;
    originalCanvas.height = size.height;
    originalCanvas.getContext("2d").drawImage(sourceImage, 0, 0, size.width, size.height);
  }

  function buildSvgFromMask(mask, width, height, whiteTransparent) {
    const parts = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`
    ];
    if (!whiteTransparent) parts.push(`<rect width="100%" height="100%" fill="white"/>`);
    parts.push(`<g fill="black">`);

    // 將每一列相鄰的黑色像素合併成矩形，產生真正可編輯的向量 SVG。
    for (let y = 0; y < height; y++) {
      let x = 0;
      while (x < width) {
        while (x < width && !mask[y * width + x]) x++;
        if (x >= width) break;
        const start = x;
        while (x < width && mask[y * width + x]) x++;
        parts.push(`<rect x="${start}" y="${y}" width="${x - start}" height="1"/>`);
      }
    }
    parts.push(`</g></svg>`);
    return parts.join("");
  }

  function processImage() {
    if (!sourceImage) return;
    const maxSide = Number(resolution.value);
    const size = fitSize(sourceImage.naturalWidth, sourceImage.naturalHeight, maxSide);

    const temp = document.createElement("canvas");
    temp.width = size.width;
    temp.height = size.height;
    const ctx = temp.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(sourceImage, 0, 0, size.width, size.height);

    const imageData = ctx.getImageData(0, 0, size.width, size.height);
    const data = imageData.data;
    const mask = new Uint8Array(size.width * size.height);
    const t = Number(threshold.value);
    const shouldInvert = invert.checked;

    bwCanvas.width = size.width;
    bwCanvas.height = size.height;
    const bwCtx = bwCanvas.getContext("2d");
    const out = bwCtx.createImageData(size.width, size.height);

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      const gray = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      let isBlack = gray < t;
      if (shouldInvert) isBlack = !isBlack;
      mask[p] = isBlack ? 1 : 0;
      const v = isBlack ? 0 : 255;
      out.data[i] = out.data[i + 1] = out.data[i + 2] = v;
      out.data[i + 3] = transparent.checked && !isBlack ? 0 : 255;
    }

    bwCtx.putImageData(out, 0, 0);
    currentSvg = buildSvgFromMask(mask, size.width, size.height, transparent.checked);
    downloadBtn.disabled = false;
    uploadBtn.disabled = false;
    setStatus(`已完成黑白向量化：${size.width} × ${size.height}。`, "success");
  }

  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setStatus("請選擇圖片檔案。", "error");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setStatus("圖片超過 20 MB，請改用較小檔案。", "error");
      return;
    }

    $("fileInfo").textContent = `${file.name}｜${(file.size / 1024 / 1024).toFixed(2)} MB`;
    const reader = new FileReader();
    reader.onerror = () => setStatus("無法讀取圖片。", "error");
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        sourceImage = img;
        if (!filenameInput.value) filenameInput.value = file.name.replace(/\.[^.]+$/, "");
        drawOriginal();
        processImage();
      };
      img.onerror = () => setStatus("圖片格式無法辨識。", "error");
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  [threshold, resolution, invert, transparent].forEach((control) => {
    control.addEventListener("input", () => {
      thresholdValue.value = threshold.value;
      processImage();
    });
    control.addEventListener("change", processImage);
  });

  downloadBtn.addEventListener("click", () => {
    if (!currentSvg) return;
    const blob = new Blob([currentSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = safeFilename(filenameInput.value);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setStatus("SVG 已下載至您的裝置。", "success");
  });

  uploadBtn.addEventListener("click", () => {
    if (!currentSvg) return;
    const cfg = window.APP_CONFIG || {};
    if (!cfg.APPS_SCRIPT_URL || cfg.APPS_SCRIPT_URL.includes("請貼上")) {
      setStatus("尚未設定 Apps Script 上傳網址，請先修改 config.js。", "error");
      return;
    }
    if (!filenameInput.value.trim()) {
      filenameInput.focus();
      setStatus("請先輸入作品名稱。", "error");
      return;
    }

    $("uploadForm").action = cfg.APPS_SCRIPT_URL;
    $("formToken").value = cfg.UPLOAD_TOKEN || "";
    $("formFilename").value = safeFilename(filenameInput.value);
    $("formSvg").value = currentSvg;
    uploadBtn.disabled = true;
    setStatus("正在上傳，請勿關閉頁面……");
    $("uploadForm").submit();

    // Apps Script 回傳頁面會透過 postMessage 通知成功或失敗。
    window.setTimeout(() => {
      if (uploadBtn.disabled) {
        uploadBtn.disabled = false;
        setStatus("上傳回應較慢；請稍後到 Google Drive 確認檔案。");
      }
    }, 15000);
  });

  window.addEventListener("message", (event) => {
    if (!event.data || event.data.source !== "photo-svg-uploader") return;
    uploadBtn.disabled = false;
    if (event.data.ok) {
      setStatus(`上傳成功：${event.data.filename}`, "success");
    } else {
      setStatus(`上傳失敗：${event.data.message || "未知錯誤"}`, "error");
    }
  });
})();
