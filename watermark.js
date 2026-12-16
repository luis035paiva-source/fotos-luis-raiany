(function () {
  const logoCache = new Map();

  function preload(cfg) {
    if (!cfg || cfg.enabled === false || !cfg.src) {
      return Promise.resolve(null);
    }

    const src = String(cfg.src);
    if (logoCache.has(src)) {
      return logoCache.get(src);
    }

    const promise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

    logoCache.set(src, promise);
    return promise;
  }

  function estimateCornerLuminance(ctx, x, y, w, h) {
    try {
      const data = ctx.getImageData(x, y, w, h).data;
      let total = 0;
      let count = 0;
      const step = 16; // 4 pixels * 4 canais RGBA
      for (let i = 0; i < data.length; i += step) {
        total += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        count += 1;
      }
      return count > 0 ? total / count : 255;
    } catch (_) {
      return 255;
    }
  }

  function buildTintedLogo(img, width, height, color) {
    const offscreen = document.createElement("canvas");
    offscreen.width = width;
    offscreen.height = height;
    const octx = offscreen.getContext("2d");
    if (!octx) return img;

    octx.drawImage(img, 0, 0, width, height);
    octx.globalCompositeOperation = "source-in";
    octx.fillStyle = color;
    octx.fillRect(0, 0, width, height);
    return offscreen;
  }

  async function stampCanvas(ctx, width, height, cfg) {
    if (!cfg || cfg.enabled === false) return;

    const img = await preload(cfg);
    if (!img || !img.naturalWidth || !img.naturalHeight) return;

    const shortSide = Math.min(width, height);
    const scale = typeof cfg.scale === "number" ? cfg.scale : 0.11;
    const marginRatio = typeof cfg.marginRatio === "number" ? cfg.marginRatio : 0.038;
    const opacity = typeof cfg.opacity === "number" ? cfg.opacity : 0.9;
    const threshold = typeof cfg.darkLuminanceThreshold === "number" ? cfg.darkLuminanceThreshold : 105;

    const logoH = Math.max(48, Math.min(260, Math.round(shortSide * scale)));
    const logoW = Math.max(1, Math.round(logoH * (img.naturalWidth / img.naturalHeight)));
    const margin = Math.max(16, Math.round(shortSide * marginRatio));

    const x = margin;
    const y = margin;
    const sampleW = Math.min(logoW, Math.max(1, width - x));
    const sampleH = Math.min(logoH, Math.max(1, height - y));
    const avgLuminance = estimateCornerLuminance(ctx, x, y, sampleW, sampleH);
    const isDarkCorner = avgLuminance < threshold;

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = isDarkCorner ? Math.max(2, Math.round(logoH * 0.03)) : 0;

    if (isDarkCorner) {
      const tinted = buildTintedLogo(img, logoW, logoH, cfg.lightColor || "#FBF8F3");
      ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
      ctx.shadowBlur = Math.round(logoH * 0.10);
      ctx.drawImage(tinted, x, y, logoW, logoH);
    } else {
      ctx.shadowColor = "rgba(251, 248, 243, 0.55)";
      ctx.shadowBlur = Math.round(logoH * 0.08);
      ctx.drawImage(img, x, y, logoW, logoH);
    }

    ctx.restore();
  }

  window.WeddingWatermark = {
    preload,
    stampCanvas
  };
})();
