(function () {
  const cfg = window.WEDDING_UPLOAD_CONFIG || {};
  const maxImageDimension = cfg.maxImageDimension || 2560;
  const jpegQuality = cfg.jpegQuality || 0.88;
  const maxRetries = typeof cfg.maxRetries === "number" ? cfg.maxRetries : 2;

  const tabUpload = document.getElementById("tabUpload");
  const tabAlbum = document.getElementById("tabAlbum");
  const albumTabBadge = document.getElementById("albumTabBadge");
  const panelUpload = document.getElementById("panelUpload");
  const panelAlbum = document.getElementById("panelAlbum");

  const btnCamera = document.getElementById("btnCamera");
  const btnGallery = document.getElementById("btnGallery");
  const inputCamera = document.getElementById("inputCamera");
  const inputGallery = document.getElementById("inputGallery");
  const configNotice = document.getElementById("configNotice");
  const queueSection = document.getElementById("queueSection");
  const queueSummary = document.getElementById("queueSummary");
  const queueCount = document.getElementById("queueCount");
  const progressFill = document.getElementById("progressFill");
  const progressTrack = document.querySelector(".progress-track");
  const completionBanner = document.getElementById("completionBanner");
  const queueList = document.getElementById("queueList");
  const devicePill = document.getElementById("devicePill");

  const albumStatusText = document.getElementById("albumStatusText");
  const btnRefreshAlbum = document.getElementById("btnRefreshAlbum");
  const albumError = document.getElementById("albumError");
  const albumLoading = document.getElementById("albumLoading");
  const albumEmpty = document.getElementById("albumEmpty");
  const btnGoUpload = document.getElementById("btnGoUpload");
  const albumGrid = document.getElementById("albumGrid");

  const lightbox = document.getElementById("lightbox");
  const lightboxStage = document.getElementById("lightboxStage");
  const lightboxCounter = document.getElementById("lightboxCounter");
  const lightboxClose = document.getElementById("lightboxClose");
  const lightboxPrev = document.getElementById("lightboxPrev");
  const lightboxNext = document.getElementById("lightboxNext");
  const lightboxImg = document.getElementById("lightboxImg");
  const lightboxMeta = document.getElementById("lightboxMeta");
  const lightboxDownload = document.getElementById("lightboxDownload");

  const items = [];
  let isProcessing = false;
  let deviceTag = "Dispositivo";
  let uploadSeq = 0;

  let activeTab = "upload";
  let albumPhotos = [];
  let albumLoadedOnce = false;
  let albumDirty = false;
  let albumLoadingNow = false;
  let lightboxIndex = -1;
  let touchStartX = null;

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function sanitizeSegment(value, fallback) {
    const cleaned = String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32);
    return cleaned || fallback;
  }

  function getOrCreateDeviceId() {
    const key = "lr_device_id";
    try {
      const existing = localStorage.getItem(key);
      if (existing && /^[A-F0-9]{4}$/.test(existing)) {
        return existing;
      }
      const bytes = new Uint8Array(2);
      crypto.getRandomValues(bytes);
      const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
      localStorage.setItem(key, id);
      return id;
    } catch (_) {
      return Math.floor(0x1000 + Math.random() * 0xefff)
        .toString(16)
        .toUpperCase();
    }
  }

  function detectUserAgentLabel() {
    const ua = navigator.userAgent || "";
    if (/iPhone/i.test(ua)) return "iPhone";
    if (/iPad/i.test(ua)) return "iPad";
    const androidModel = ua.match(/Android[^;]*;\s*([^;)]+?)\s*(?:Build\/|\))/i);
    if (androidModel && androidModel[1]) {
      const rawModel = androidModel[1].trim();
      if (rawModel && rawModel.toUpperCase() !== "K") {
        return rawModel;
      }
      return "Android";
    }
    if (/Android/i.test(ua)) return "Android";
    if (/Windows|Macintosh|Linux/i.test(ua)) return "Computador";
    return "Celular";
  }

  async function resolveDeviceTag() {
    const shortId = getOrCreateDeviceId();
    let label = "";

    try {
      if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === "function") {
        const hints = await navigator.userAgentData.getHighEntropyValues(["model", "platform"]);
        if (hints.model && hints.model.trim()) {
          label = hints.model.trim();
        } else if (hints.platform && hints.platform.trim()) {
          label = hints.platform.trim();
        }
      }
    } catch (_) {
      // Fallback para navigator.userAgent
    }

    if (!label) {
      label = detectUserAgentLabel();
    }

    return `${sanitizeSegment(label, "Celular")}-${shortId}`;
  }

  function buildFilename(tag, seq, ext) {
    const now = new Date();
    const datePart = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    const timePart = `${pad2(now.getHours())}h${pad2(now.getMinutes())}m${pad2(now.getSeconds())}s`;
    const safeExt = sanitizeSegment(ext, "jpg").toLowerCase();
    return `${datePart}_${timePart}_${tag}_${pad2(seq)}.${safeExt}`;
  }

  function inferExtension(file) {
    if (file && file.name && file.name.includes(".")) {
      const ext = file.name.split(".").pop().toLowerCase();
      if (/^[a-z0-9]{2,5}$/.test(ext)) return ext;
    }
    if (file && file.type && file.type.includes("/")) {
      return file.type.split("/")[1].replace(/[^a-z0-9]/gi, "").toLowerCase() || "jpg";
    }
    return "jpg";
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Falha ao ler arquivo"));
      reader.readAsDataURL(file);
    });
  }

  async function loadDrawable(file) {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
          cleanup: () => bitmap.close()
        };
      } catch (_) {
        // Continua para fallback com <img>
      }
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Imagem não suportada no navegador"));
        el.src = objectUrl;
      });
      return {
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl)
      };
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      throw err;
    }
  }

  async function prepareImageForUpload(file) {
    try {
      const drawable = await loadDrawable(file);
      try {
        const srcW = drawable.width;
        const srcH = drawable.height;
        const maxSide = Math.max(srcW, srcH);
        const scale = maxSide > maxImageDimension ? maxImageDimension / maxSide : 1;
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas indisponível");
        drawable.draw(ctx, targetW, targetH);

        if (window.WeddingWatermark && typeof window.WeddingWatermark.stampCanvas === "function") {
          await window.WeddingWatermark.stampCanvas(ctx, targetW, targetH, cfg.watermark);
        }

        const dataUrl = canvas.toDataURL("image/jpeg", jpegQuality);
        const base64 = dataUrl.split(",")[1];
        if (!base64) throw new Error("Falha ao gerar JPEG");

        return {
          mimeType: "image/jpeg",
          ext: "jpg",
          base64
        };
      } finally {
        drawable.cleanup();
      }
    } catch (_) {
      const dataUrl = await fileToDataUrl(file);
      const parts = dataUrl.split(",");
      const base64 = parts[1] || "";
      if (!base64) {
        throw new Error("Não foi possível ler a foto");
      }
      return {
        mimeType: file.type || "application/octet-stream",
        ext: inferExtension(file),
        base64
      };
    }
  }

  function isEndpointConfigured() {
    return typeof cfg.endpointUrl === "string" && /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/i.test(cfg.endpointUrl.trim());
  }

  async function sendPayload(payload) {
    const endpoint = cfg.endpointUrl.trim();
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      redirect: "follow",
      body: JSON.stringify(payload)
    });

    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (_) {
      throw new Error(`Resposta inesperada (${res.status})`);
    }

    if (!res.ok || !json || !json.ok) {
      throw new Error((json && json.error) || `Erro HTTP ${res.status}`);
    }
    return json;
  }

  async function uploadWithRetry(payload) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await sendPayload(payload);
      } catch (err) {
        lastError = err;
        if (attempt < maxRetries) {
          const delay = attempt === 0 ? 1500 : 3000;
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }
    throw lastError;
  }

  function renderQueue() {
    if (items.length === 0) {
      queueSection.hidden = true;
      return;
    }

    queueSection.hidden = false;
    const total = items.length;
    const done = items.filter((i) => i.status === "done").length;
    const errors = items.filter((i) => i.status === "error").length;
    const pending = items.filter((i) => i.status === "queued" || i.status === "preparing" || i.status === "uploading").length;
    const pct = Math.round((done / total) * 100);

    queueSummary.textContent =
      pending > 0
        ? `Enviando ${done} de ${total} ${total === 1 ? "foto" : "fotos"}...`
        : `${done} de ${total} ${total === 1 ? "foto enviada" : "fotos enviadas"}${errors > 0 ? ` (${errors} com falha)` : ""}`;

    queueCount.textContent = `${pct}%`;
    progressFill.style.width = `${pct}%`;
    progressTrack.setAttribute("aria-valuenow", String(pct));

    completionBanner.hidden = !(pending === 0 && done > 0 && errors === 0);
    if (!completionBanner.hidden) {
      completionBanner.textContent =
        done === 1
          ? "Foto enviada com sucesso! Obrigado por compartilhar com a gente."
          : `${done} fotos enviadas com sucesso! Obrigado por compartilhar com a gente.`;
    }
  }

  function updateItemElement(item) {
    const li = item.el;
    li.className = `queue-item queue-item--${item.status}`;
    const statusEl = li.querySelector(".queue-item__status");
    const retryBtn = li.querySelector(".retry-btn");
    const nameEl = li.querySelector(".queue-item__name");

    if (item.targetName) {
      nameEl.textContent = item.targetName;
    }

    const labels = {
      queued: "Na fila...",
      preparing: "Preparando foto...",
      uploading: "Enviando para o álbum...",
      done: "Enviada",
      error: item.errorMessage || "Falha no envio"
    };
    statusEl.textContent = labels[item.status] || "";
    retryBtn.hidden = item.status !== "error";
    renderQueue();
  }

  function createItemElement(item) {
    const li = document.createElement("li");
    li.className = "queue-item";

    const img = document.createElement("img");
    img.className = "queue-item__thumb";
    img.alt = "";
    img.src = item.previewUrl;

    const meta = document.createElement("div");
    meta.className = "queue-item__meta";

    const name = document.createElement("p");
    name.className = "queue-item__name";
    name.textContent = item.targetName || item.file.name || "Foto";

    const status = document.createElement("p");
    status.className = "queue-item__status";
    status.textContent = "Na fila...";

    meta.appendChild(name);
    meta.appendChild(status);

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "retry-btn";
    retryBtn.textContent = "Tentar novamente";
    retryBtn.hidden = true;
    retryBtn.addEventListener("click", () => {
      item.status = "queued";
      item.errorMessage = "";
      updateItemElement(item);
      processQueue();
    });

    li.appendChild(img);
    li.appendChild(meta);
    li.appendChild(retryBtn);
    queueList.prepend(li);
    item.el = li;
  }

  async function processQueue() {
    if (isProcessing) return;
    isProcessing = true;

    try {
      while (true) {
        const next = items.find((i) => i.status === "queued");
        if (!next) break;

        if (!isEndpointConfigured()) {
          configNotice.hidden = false;
          next.status = "error";
          next.errorMessage = "Endpoint do Drive não configurado";
          updateItemElement(next);
          continue;
        }
        configNotice.hidden = true;

        try {
          next.status = "preparing";
          updateItemElement(next);

          const prepared = await prepareImageForUpload(next.file);
          next.targetName = buildFilename(deviceTag, next.seq, prepared.ext);

          next.status = "uploading";
          updateItemElement(next);

          await uploadWithRetry({
            filename: next.targetName,
            mimeType: prepared.mimeType,
            deviceTag,
            base64: prepared.base64
          });

          next.status = "done";
          updateItemElement(next);
          albumDirty = true;
          if (activeTab === "album") {
            loadAlbum({ nocache: true });
          }
        } catch (err) {
          next.status = "error";
          next.errorMessage = err && err.message ? err.message : "Erro ao enviar";
          updateItemElement(next);
        }
      }
    } finally {
      isProcessing = false;
      renderQueue();
    }
  }

  function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.size > 0);
    if (files.length === 0) return;

    for (const file of files) {
      uploadSeq += 1;
      const item = {
        file,
        seq: uploadSeq,
        targetName: "",
        previewUrl: URL.createObjectURL(file),
        status: "queued",
        errorMessage: "",
        el: null
      };
      items.push(item);
      createItemElement(item);
    }

    renderQueue();
    processQueue();
  }

  /* ==================== ÁLBUM ==================== */
  function formatPhotoMeta(photo) {
    const parts = [];
    if (photo.createdAt) {
      const dt = new Date(photo.createdAt);
      if (!Number.isNaN(dt.getTime())) {
        const d = dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
        const t = dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
        parts.push(`${d} às ${t}`);
      }
    }
    const match = String(photo.name || "").match(/^\d{4}-\d{2}-\d{2}_\d{2}h\d{2}m\d{2}s_([^_]+)_\d+\./);
    if (match && match[1]) {
      parts.push(match[1]);
    } else if (photo.name) {
      parts.push(photo.name);
    }
    return parts.join(" · ");
  }

  function renderAlbumGrid() {
    albumGrid.innerHTML = "";

    if (albumPhotos.length === 0) {
      albumGrid.hidden = true;
      albumEmpty.hidden = false;
      albumStatusText.textContent = "Nenhuma foto ainda";
      albumTabBadge.hidden = true;
      return;
    }

    albumEmpty.hidden = true;
    albumGrid.hidden = false;
    albumStatusText.textContent = `${albumPhotos.length} ${albumPhotos.length === 1 ? "foto" : "fotos"}`;
    albumTabBadge.textContent = String(albumPhotos.length);
    albumTabBadge.hidden = false;

    const frag = document.createDocumentFragment();
    albumPhotos.forEach((photo, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "album-tile";
      btn.setAttribute("aria-label", `Abrir foto ${idx + 1}`);

      const img = document.createElement("img");
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.alt = photo.name || `Foto ${idx + 1}`;
      img.src = photo.thumbUrl || `https://drive.google.com/thumbnail?id=${photo.id}&sz=w600`;
      img.addEventListener("error", () => {
        if (!img.dataset.fallbackTried && photo.id) {
          img.dataset.fallbackTried = "1";
          img.src = `https://lh3.googleusercontent.com/d/${photo.id}=w600`;
        }
      });

      btn.appendChild(img);
      btn.addEventListener("click", () => openLightbox(idx));
      frag.appendChild(btn);
    });
    albumGrid.appendChild(frag);
  }

  async function loadAlbum(options) {
    const opts = options || {};
    if (albumLoadingNow) return;

    if (!isEndpointConfigured()) {
      albumError.hidden = false;
      albumError.textContent = "Endpoint do Drive não configurado em config.js.";
      albumStatusText.textContent = "Indisponível";
      return;
    }

    albumLoadingNow = true;
    albumError.hidden = true;
    albumEmpty.hidden = true;
    btnRefreshAlbum.disabled = true;
    btnRefreshAlbum.classList.add("refresh-btn--spinning");

    if (!albumLoadedOnce) {
      albumLoading.hidden = false;
      albumGrid.hidden = true;
      albumStatusText.textContent = "Carregando fotos...";
    }

    try {
      const endpoint = cfg.endpointUrl.trim();
      const url = `${endpoint}?action=list${opts.nocache ? "&nocache=1" : ""}`;
      const res = await fetch(url, { method: "GET", redirect: "follow" });
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch (_) {
        throw new Error("Resposta inválida do Google Apps Script.");
      }

      if (!json || !json.ok || !Array.isArray(json.photos)) {
        if (json && json.ok && !Array.isArray(json.photos)) {
          throw new Error("Atualize o Apps Script (Code.gs → Gerenciar implantações → Nova versão) para liberar o álbum.");
        }
        throw new Error((json && json.error) || "Não foi possível carregar o álbum.");
      }

      albumPhotos = json.photos;
      albumLoadedOnce = true;
      albumDirty = false;
      renderAlbumGrid();
    } catch (err) {
      albumError.hidden = false;
      albumError.textContent = err && err.message ? err.message : "Erro ao carregar álbum.";
      if (!albumLoadedOnce) {
        albumStatusText.textContent = "Erro ao carregar";
      }
    } finally {
      albumLoadingNow = false;
      albumLoading.hidden = true;
      btnRefreshAlbum.disabled = false;
      btnRefreshAlbum.classList.remove("refresh-btn--spinning");
    }
  }

  function switchTab(tab) {
    activeTab = tab;
    const isAlbum = tab === "album";

    tabUpload.classList.toggle("tab--active", !isAlbum);
    tabUpload.setAttribute("aria-selected", String(!isAlbum));
    tabAlbum.classList.toggle("tab--active", isAlbum);
    tabAlbum.setAttribute("aria-selected", String(isAlbum));

    panelUpload.hidden = isAlbum;
    panelAlbum.hidden = !isAlbum;
    document.body.classList.toggle("album-open", isAlbum);

    if (isAlbum && (!albumLoadedOnce || albumDirty)) {
      loadAlbum({ nocache: albumDirty });
    }
  }

  /* ==================== LIGHTBOX ==================== */
  function updateLightboxView() {
    if (lightboxIndex < 0 || lightboxIndex >= albumPhotos.length) return;
    const photo = albumPhotos[lightboxIndex];

    lightboxCounter.textContent = `${lightboxIndex + 1} / ${albumPhotos.length}`;
    lightboxMeta.textContent = formatPhotoMeta(photo);
    lightboxPrev.hidden = albumPhotos.length <= 1;
    lightboxNext.hidden = albumPhotos.length <= 1;

    lightboxImg.dataset.fallbackTried = "";
    lightboxImg.src = photo.viewUrl || `https://drive.google.com/thumbnail?id=${photo.id}&sz=w1600`;
    lightboxImg.alt = photo.name || `Foto ${lightboxIndex + 1}`;

    lightboxDownload.href = photo.downloadUrl || `https://drive.google.com/uc?export=download&id=${photo.id}`;
    if (photo.name) {
      lightboxDownload.setAttribute("download", photo.name);
    } else {
      lightboxDownload.removeAttribute("download");
    }
  }

  function openLightbox(index) {
    if (!albumPhotos[index]) return;
    lightboxIndex = index;
    updateLightboxView();
    lightbox.hidden = false;
    document.body.classList.add("lightbox-open");
  }

  function closeLightbox() {
    lightbox.hidden = true;
    document.body.classList.remove("lightbox-open");
    lightboxIndex = -1;
  }

  function stepLightbox(delta) {
    if (albumPhotos.length <= 1 || lightboxIndex < 0) return;
    lightboxIndex = (lightboxIndex + delta + albumPhotos.length) % albumPhotos.length;
    updateLightboxView();
  }

  lightboxImg.addEventListener("error", () => {
    const photo = albumPhotos[lightboxIndex];
    if (photo && photo.id && !lightboxImg.dataset.fallbackTried) {
      lightboxImg.dataset.fallbackTried = "1";
      lightboxImg.src = `https://lh3.googleusercontent.com/d/${photo.id}=w1600`;
    }
  });

  lightboxClose.addEventListener("click", closeLightbox);
  lightboxPrev.addEventListener("click", () => stepLightbox(-1));
  lightboxNext.addEventListener("click", () => stepLightbox(1));

  lightbox.addEventListener("click", (ev) => {
    if (ev.target === lightbox || ev.target === lightboxStage) {
      closeLightbox();
    }
  });

  lightboxStage.addEventListener("touchstart", (ev) => {
    if (ev.touches && ev.touches.length === 1) {
      touchStartX = ev.touches[0].clientX;
    }
  }, { passive: true });

  lightboxStage.addEventListener("touchend", (ev) => {
    if (touchStartX === null || !ev.changedTouches || ev.changedTouches.length === 0) return;
    const dx = ev.changedTouches[0].clientX - touchStartX;
    touchStartX = null;
    if (Math.abs(dx) >= 45) {
      stepLightbox(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  document.addEventListener("keydown", (ev) => {
    if (lightbox.hidden) return;
    if (ev.key === "Escape") closeLightbox();
    else if (ev.key === "ArrowLeft") stepLightbox(-1);
    else if (ev.key === "ArrowRight") stepLightbox(1);
  });

  tabUpload.addEventListener("click", () => switchTab("upload"));
  tabAlbum.addEventListener("click", () => switchTab("album"));
  btnGoUpload.addEventListener("click", () => switchTab("upload"));
  btnRefreshAlbum.addEventListener("click", () => loadAlbum({ nocache: true }));

  btnCamera.addEventListener("click", () => inputCamera.click());
  btnGallery.addEventListener("click", () => inputGallery.click());

  inputCamera.addEventListener("change", () => {
    handleFiles(inputCamera.files);
    inputCamera.value = "";
  });

  inputGallery.addEventListener("change", () => {
    handleFiles(inputGallery.files);
    inputGallery.value = "";
  });

  (async function init() {
    if (window.WeddingWatermark && typeof window.WeddingWatermark.preload === "function") {
      window.WeddingWatermark.preload(cfg.watermark);
    }
    deviceTag = await resolveDeviceTag();
    devicePill.textContent = `Dispositivo: ${deviceTag}`;
    if (!isEndpointConfigured()) {
      configNotice.hidden = false;
    }
  })();
})();
