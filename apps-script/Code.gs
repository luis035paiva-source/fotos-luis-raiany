const FOLDER_ID = '1iMUNrQC4rG39KImpBoBsF8KlPQ6_2T1s';
const MAX_BASE64_LENGTH = 20 * 1024 * 1024; // ~15 MB binários

function doGet() {
  return jsonResponse({ ok: true, service: 'fotos-luis-raiany' });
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

    return jsonResponse({
      ok: true,
      id: file.getId(),
      name: file.getName()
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
