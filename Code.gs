/**
 * F & Y Studio — endpoint for newsletter signups and creative submissions.
 * Deploy this bound Apps Script as a Web App (execute as owner, access: anyone).
 */
const SUBSCRIBERS_SHEET = 'Підписники';
const IDEAS_SHEET = 'Ідеї';
const IDEAS_FOLDER_PROPERTY = 'FY_IDEAS_FOLDER_ID';
const MAX_IMAGE_BASE64_LENGTH = 3400000;

function doPost(e) {
  const p = (e && e.parameter) || {};
  const token = String(p.token || '');
  const validToken = /^[a-f0-9-]{20,50}$/i.test(token);
  let ok = false;
  try {
    if (validToken && !String(p.website || '')) {
      const action = String(p.action || 'subscribe');
      if (action === 'idea') {
        ok = saveIdea_(p);
      } else {
        ok = saveSubscriber_(p);
      }
    }
  } catch (err) {
    // Do not log form values or uploaded image contents.
    console.error('F & Y submission failed: ' + String(err && err.message || err));
  }

  const reply = JSON.stringify({ type: 'fy-submit', token: validToken ? token : '', ok: ok });
  return HtmlService.createHtmlOutput(
    '<!doctype html><meta charset="utf-8"><script>window.parent.postMessage(JSON.parse(' +
      JSON.stringify(reply) + '), "*");</script>'
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function saveSubscriber_(p) {
  const type = String(p.type || '');
  const contact = String(p.contact || '').trim();
  const isEmail = type === 'email' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
  const isTelegram = type === 'telegram' && /^@[A-Za-z0-9_]{5,32}$/.test(contact);
  if (!isEmail && !isTelegram) return false;
  const sheet = ensureSheet_(SUBSCRIBERS_SHEET, ['Дата й час', 'Тип контакту', 'Контакт', 'Джерело']);
  sheet.appendRow([new Date(), isEmail ? 'Email' : 'Telegram', "'" + contact, 'F & Y Studio']);
  return true;
}

function saveIdea_(p) {
  const title = String(p.title || '').trim().slice(0, 100);
  const idea = String(p.idea || '').trim().slice(0, 5000);
  const contact = String(p.contact || '').trim().slice(0, 120);
  if (!title || !idea) return false;

  let fileUrl = '';
  const base64 = String(p.imageData || '');
  if (base64) {
    const mime = String(p.imageMime || '');
    if (base64.length > MAX_IMAGE_BASE64_LENGTH) throw new Error('Image is too large');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new Error('Unsupported image type');
    const filename = String(p.imageName || 'reference.jpg').replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 100);
    const blob = Utilities.newBlob(Utilities.base64Decode(base64), mime, filename || 'reference.jpg');
    const folder = getIdeasFolder_();
    const file = folder.createFile(blob);
    // Keep submitted references private in the owner's Drive.
    fileUrl = file.getUrl();
  }

  const sheet = ensureSheet_(IDEAS_SHEET, ['Дата й час', 'Назва ідеї', 'Опис', 'Контакт для відповіді', 'Файл у Google Drive']);
  sheet.appendRow([new Date(), title, idea, "'" + contact, fileUrl]);
  return true;
}

function ensureSheet_(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('This script must remain bound to the F & Y Studio spreadsheet');
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sheet;
}

function getIdeasFolder_() {
  const props = PropertiesService.getScriptProperties();
  const existingId = props.getProperty(IDEAS_FOLDER_PROPERTY);
  if (existingId) {
    try {
      return DriveApp.getFolderById(existingId);
    } catch (err) {
      props.deleteProperty(IDEAS_FOLDER_PROPERTY);
    }
  }
  const folder = DriveApp.createFolder('F&Y — пропозиції');
  props.setProperty(IDEAS_FOLDER_PROPERTY, folder.getId());
  return folder;
}

// Run once from the editor so Google can request Drive authorization and create the folder.
function authorizeDrive() {
  const folder = getIdeasFolder_();
  console.log('Private idea uploads folder ready: ' + folder.getUrl());
}
