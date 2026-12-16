(function () {
  const cfg = window.WEDDING_UPLOAD_CONFIG || {};
  const maxImageDimension = cfg.maxImageDimension || 2560;
  const jpegQuality = cfg.jpegQuality || 0.88;
  const maxRetries = typeof cfg.maxRetries === "number" ? cfg.maxRetries : 2;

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

  const items = [];
  let isProcessing = false;
  let deviceTag = "Dispositivo";
  let uploadSeq = 0;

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
        ctx.drawImage ? drawable.draw(ctx, targetW, targetH) : null;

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
    deviceTag = await resolveDeviceTag();
    devicePill.textContent = `Dispositivo: ${deviceTag}`;
    if (!isEndpointConfigured()) {
      configNotice.hidden = false;
    }
  })();
})();
