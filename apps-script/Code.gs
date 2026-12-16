const FOLDER_ID = '1iMUNrQC4rG39KImpBoBsF8KlPQ6_2T1s';
const MAX_BASE64_LENGTH = 20 * 1024 * 1024; // ~15 MB binários
const CACHE_KEY = 'album_list_v1';
const CACHE_TTL_SECONDS = 15;

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : '';
  if (action === 'list') {
    const nocache = Boolean(e && e.parameter && e.parameter.nocache === '1');
    return handleListPhotos(nocache);
  }
  return jsonResponse({ ok: true, service: 'fotos-luis-raiany', albumSupported: true });
}

function handleListPhotos(nocache) {
  try {
    const cache = CacheService.getScriptCache();
    if (!nocache) {
      const cached = cache.get(CACHE_KEY);
      if (cached) {
        return ContentService
          .createTextOutput(cached)
          .setMimeType(ContentService.MimeType.JSON);
      }
    }

    const folder = DriveApp.getFolderById(FOLDER_ID);
    const files = folder.getFiles();
    const collected = [];

    while (files.hasNext()) {
      const file = files.next();
      const mimeType = String(file.getMimeType() || '');
      if (mimeType.indexOf('image/') !== 0) {
        continue;
      }

      try {
        if (file.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) {
          file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        }
      } catch (_) {
        // Segue mesmo se algum arquivo já tiver política específica
      }

      const id = file.getId();
      const created = file.getDateCreated();
      collected.push({
        id: id,
        name: file.getName(),
        createdAt: created.toISOString(),
        createdAtMs: created.getTime(),
        thumbUrl: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w600',
        viewUrl: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1600',
        downloadUrl: 'https://drive.google.com/uc?export=download&id=' + id
      });
    }

    collected.sort(function (a, b) {
      return b.createdAtMs - a.createdAtMs;
    });

    const photos = collected.map(function (item) {
      return {
        id: item.id,
        name: item.name,
        createdAt: item.createdAt,
        thumbUrl: item.thumbUrl,
        viewUrl: item.viewUrl,
        downloadUrl: item.downloadUrl
      };
    });

    const jsonText = JSON.stringify({
      ok: true,
      count: photos.length,
      photos: photos
    });

    try {
      cache.put(CACHE_KEY, jsonText, CACHE_TTL_SECONDS);
    } catch (_) {
      // CacheService tem limite de 100 KB por chave
    }

    return ContentService
      .createTextOutput(jsonText)
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : 'Erro ao listar fotos do álbum.'
    });
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Requisição vazia.' });
    }

    const body = JSON.parse(e.postData.contents);
    const base64 = String(body.base64 || '').trim();
    if (!base64) {
      return jsonResponse({ ok: false, error: 'Imagem ausente.' });
    }
    if (base64.length > MAX_BASE64_LENGTH) {
      return jsonResponse({ ok: false, error: 'Arquivo excede o limite permitido.' });
    }

    const mimeType = String(body.mimeType || 'image/jpeg').trim();
    const rawName = String(body.filename || 'foto.jpg').trim();
    const safeName = sanitizeFilename(rawName);

    const bytes = Utilities.base64Decode(base64);
    const blob = Utilities.newBlob(bytes, mimeType, safeName);
    const folder = DriveApp.getFolderById(FOLDER_ID);
    const file = folder.createFile(blob);

    // Libera leitura somente por link direto da foto (a pasta continua privada)
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    try {
      CacheService.getScriptCache().remove(CACHE_KEY);
    } catch (_) {}

    return jsonResponse({
      ok: true,
      id: file.getId(),
      name: file.getName(),
      createdAt: file.getDateCreated().toISOString()
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : 'Erro interno ao salvar foto.'
    });
  }
}

function sanitizeFilename(name) {
  const cleaned = name
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120);
  return cleaned || ('foto_' + Date.now() + '.jpg');
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
