/**
 * Generic zero-dependency Google Sheet (.XLSX) hyperlink & GViz sync utility for TV Guard.
 * Downloads each class's .XLSX export, extracts real embedded cell hyperlinks from XML,
 * combines them with GViz headers=0 display values, merges safely preserving done/manual items,
 * and writes back to Firebase RTDB via the locally authenticated firebase-tools CLI.
 *
 * Usage:
 *   node scripts/sync-extra-study-xlsx.mjs --uid <FAMILY_UID> [--project tv-control-e1d8e] [--seed-json <path>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import {
  mergeSyncedLessons,
  parseGoogleSheetUrl,
  parseGvizTableToLessons
} from '../parent-web/src/utils/extraStudyHelper.js';

function parseArgs(argv) {
  const out = { project: 'tv-control-e1d8e', uid: '', seedJson: '', maxLessons: 30 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--uid') out.uid = argv[++i] || '';
    else if (a === '--project') out.project = argv[++i] || out.project;
    else if (a === '--seed-json') out.seedJson = argv[++i] || '';
    else if (a === '--max-lessons') out.maxLessons = Math.max(5, Number(argv[++i]) || 30);
  }
  return out;
}

function findCachedFirebaseJs() {
  const npxRoot = path.join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx');
  if (!fs.existsSync(npxRoot)) return null;
  for (const dir of fs.readdirSync(npxRoot)) {
    const candidate = path.join(npxRoot, dir, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function runFirebase(fbJs, args) {
  const out = execFileSync(process.execPath, [fbJs, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });
  return out.replace(/^\uFEFF/, '').trim();
}

function parseZipEntries(buf) {
  const entries = {};
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return entries;
  const cdOffset = buf.readUInt32LE(eocd + 16);
  const cdCount = buf.readUInt16LE(eocd + 10);
  let pos = cdOffset;
  for (let i = 0; i < cdCount; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const compMethod = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const cmtLen = buf.readUInt16LE(pos + 32);
    const localOff = buf.readUInt32LE(pos + 42);
    const name = buf.slice(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + cmtLen;
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.slice(dataStart, dataStart + compSize);
    try {
      entries[name] = compMethod === 8 ? zlib.inflateRawSync(raw).toString('utf8') : raw.toString('utf8');
    } catch {
      // ignore binary media entries
    }
  }
  return entries;
}

function decodeXmlEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function unwrapGoogleRedirectUrl(rawUrl) {
  const clean = decodeXmlEntities(String(rawUrl || '').trim());
  if (!/^https?:\/\//i.test(clean)) return '';
  try {
    const u = new URL(clean);
    if (/^www\.google\./i.test(u.hostname) && u.pathname === '/url') {
      const target = u.searchParams.get('q') || u.searchParams.get('url') || '';
      if (/^https?:\/\//i.test(target)) return target.trim();
    }
  } catch {
    // keep raw url
  }
  return clean;
}

function normalizeSheetKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\.html?$/i, '')
    .replace(/['’`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractHtmlZipLinksByRow(files, targetSheetName = '') {
  const htmlKeys = Object.keys(files || {}).filter(
    (k) => /\.html?$/i.test(k) && !k.startsWith('resources/') && !k.includes('__MACOSX')
  );
  if (htmlKeys.length === 0) return {};

  const targetNorm = normalizeSheetKey(targetSheetName);
  let chosenKey = '';
  if (targetNorm) {
    chosenKey =
      htmlKeys.find((k) => normalizeSheetKey(path.basename(k)) === targetNorm) ||
      htmlKeys.find((k) => normalizeSheetKey(path.basename(k)).includes(targetNorm)) ||
      '';
  }
  if (!chosenKey) chosenKey = htmlKeys[0];

  const html = files[chosenKey] || '';
  const linksByRow = {};
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let tm;
  let fallbackRow = 0;

  while ((tm = trRe.exec(html)) !== null) {
    fallbackRow += 1;
    const tr = tm[1];
    let rowNum = 0;

    // Google Sheets HTML export puts 1-based row number inside <th ...><div ...>135</div></th>
    const thMatch = tr.match(/<th\b[^>]*>[\s\S]*?<div[^>]*>\s*(\d+)\s*<\/div>[\s\S]*?<\/th>/i);
    if (thMatch) {
      rowNum = Number(thMatch[1]);
    } else {
      const idMatch = tr.match(/<th\b[^>]*\bid="[^"]*R(\d+)"/i);
      if (idMatch) rowNum = Number(idMatch[1]) + 1;
      else rowNum = fallbackRow;
    }

    const rowLinks = [];
    const seenUrls = new Set();
    const tdRe = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    let dm;
    let colIdx = 0;
    while ((dm = tdRe.exec(tr)) !== null) {
      const tdHtml = dm[1];
      const aRe = /<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      let am;
      while ((am = aRe.exec(tdHtml)) !== null) {
        const url = unwrapGoogleRedirectUrl(am[1]);
        if (!url || seenUrls.has(url)) continue;
        seenUrls.add(url);
        const label = decodeXmlEntities(am[2].replace(/<[^>]+>/g, ' '))
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 120);
        rowLinks.push({
          url,
          title: label || 'Tài liệu đính kèm',
          col: colIdx
        });
      }
      colIdx += 1;
    }

    if (rowLinks.length > 0 && rowNum > 0) {
      linksByRow[rowNum] = rowLinks;
    }
  }

  return linksByRow;
}

function parseSharedStrings(xml) {
  const out = [];
  if (!xml) return out;
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRe.exec(xml)) !== null) {
    const texts = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    while ((tm = tRe.exec(m[1])) !== null) texts.push(decodeXmlEntities(tm[1]));
    out.push(texts.join(''));
  }
  return out;
}

function colLettersToIndex(letters) {
  let n = 0;
  for (const ch of String(letters || '').toUpperCase()) {
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return n - 1;
}

function extractSheetHyperlinksByRow(files, targetSheetName) {
  const wbXml = files['xl/workbook.xml'] || '';
  const wbRelsXml = files['xl/_rels/workbook.xml.rels'] || '';

  // Map rId -> target path
  const rIdToPath = {};
  const relRe = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
  let rm;
  while ((rm = relRe.exec(wbRelsXml)) !== null) {
    rIdToPath[rm[1]] = rm[2].replace(/^\/+/, '');
  }

  // Find matching sheet entry
  const sheetRe = /<sheet\b[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g;
  let chosenTarget = '';
  let firstTarget = '';
  let sm;
  while ((sm = sheetRe.exec(wbXml)) !== null) {
    const sName = decodeXmlEntities(sm[1]).trim();
    const t = rIdToPath[sm[2]] || '';
    if (!firstTarget && t) firstTarget = t;
    if (targetSheetName && sName.toLowerCase() === targetSheetName.trim().toLowerCase()) {
      chosenTarget = t;
      break;
    }
  }
  const sheetPath = chosenTarget || firstTarget;
  if (!sheetPath) return {};
  const fullSheetPath = sheetPath.startsWith('xl/') ? sheetPath : `xl/${sheetPath}`;
  const sheetFile = path.basename(fullSheetPath);
  const sheetXml = files[fullSheetPath] || '';
  const sheetRelsXml = files[`xl/worksheets/_rels/${sheetFile}.rels`] || '';
  const sharedStrings = parseSharedStrings(files['xl/sharedStrings.xml'] || '');

  // Map link rId -> external URL
  const linkTargets = {};
  let lm;
  const lRe = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g;
  while ((lm = lRe.exec(sheetRelsXml)) !== null) {
    const url = decodeXmlEntities(lm[2]);
    if (/^https?:\/\//i.test(url)) linkTargets[lm[1]] = url;
  }

  // Map cell ref -> text label
  const cellTexts = {};
  const cellRe = /<c\b[^>]*r="([A-Z]+\d+)"([^>]*)>([\s\S]*?)<\/c>/g;
  let cm;
  while ((cm = cellRe.exec(sheetXml)) !== null) {
    const ref = cm[1];
    const attrs = cm[2] || '';
    const inner = cm[3] || '';
    const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
    if (!vm) continue;
    const rawV = decodeXmlEntities(vm[1]);
    if (/t="s"/.test(attrs)) {
      cellTexts[ref] = (sharedStrings[Number(rawV)] || '').trim();
    } else {
      cellTexts[ref] = rawV.trim();
    }
  }

  // Parse <hyperlink ref="D3" r:id="rId1"/> (supports cell ranges too)
  const linksByRow = {}; // 1-based row number -> [{ url, title, col }]
  const hlRe = /<hyperlink\b([^>]+)\/>/g;
  let hm;
  while ((hm = hlRe.exec(sheetXml)) !== null) {
    const attrs = hm[1] || '';
    const refM = attrs.match(/\bref="([A-Z]+)(\d+)(?::[A-Z]+\d+)?"/);
    const ridM = attrs.match(/\br:id="([^"]+)"/);
    if (!refM || !ridM) continue;
    const url = linkTargets[ridM[1]];
    if (!url) continue;
    const col = colLettersToIndex(refM[1]);
    const rowNum = Number(refM[2]);
    const cellRef = `${refM[1]}${refM[2]}`;
    const displayM = attrs.match(/\bdisplay="([^"]+)"/);
    const rawLabel = (displayM ? decodeXmlEntities(displayM[1]) : '') || cellTexts[cellRef] || '';
    const cleanTitle = rawLabel.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Tài liệu đính kèm';
    if (!linksByRow[rowNum]) linksByRow[rowNum] = [];
    if (!linksByRow[rowNum].some((x) => x.url === url)) {
      linksByRow[rowNum].push({ url, title: cleanTitle, col });
    }
  }

  return linksByRow;
}

function classifyMaterial(url, title) {
  const hay = `${url || ''} ${title || ''}`;
  if (/youtube\.com|youtu\.be|\.mp4|\.webm|\.mov|vimeo\.com|\bvideo\b/i.test(hay)) return 'video';
  if (/\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(hay)) return 'image';
  return 'link';
}

async function syncClassWithXlsx(cls, childKeyword, maxLessons) {
  const parsed = parseGoogleSheetUrl(cls.sheetUrl);
  if (!parsed.valid || !parsed.fileId) {
    throw new Error(`Invalid URL for ${cls.name}`);
  }
  const gid = cls.sheetGid || parsed.gid || '0';

  // 1. Fetch GViz headers=0 for accurate display dates & Vietnamese text
  const cleanSheetName = String(cls.sheetName || '').trim();
  const tabParam = cleanSheetName
    ? `sheet=${encodeURIComponent(cleanSheetName)}`
    : `gid=${encodeURIComponent(gid)}`;
  const gvizUrl = `https://docs.google.com/spreadsheets/d/${parsed.fileId}/gviz/tq?tqx=out:json&headers=0&${tabParam}`;
  const gvizResp = await fetch(gvizUrl);
  const gvizText = await gvizResp.text();
  if (!gvizResp.ok || !gvizText.includes('setResponse')) {
    throw new Error(`GViz failed (${gvizResp.status}) for ${cls.name}`);
  }
  const lessons = parseGvizTableToLessons(gvizText, childKeyword);

  // 2. Prefer HTML-ZIP export (preserves EVERY individual <a href> inside multi-link cells!)
  //    and fall back to .XLSX export only if HTML-ZIP fails or returns no links.
  let totalLinksAttached = 0;
  let linkSource = 'none';
  let linksByRow = {};
  try {
    const zipUrl = `https://docs.google.com/spreadsheets/d/${parsed.fileId}/export?format=zip`;
    const zipResp = await fetch(zipUrl);
    if (zipResp.ok) {
      const buf = Buffer.from(await zipResp.arrayBuffer());
      const files = parseZipEntries(buf);
      const htmlLinks = extractHtmlZipLinksByRow(files, cls.sheetName || '');
      if (Object.keys(htmlLinks).length > 0) {
        linksByRow = htmlLinks;
        linkSource = 'html-zip';
      }
    }
  } catch (e) {
    console.warn(`Warning: HTML-ZIP hyperlink extraction skipped for ${cls.name}: ${e.message}`);
  }

  if (Object.keys(linksByRow).length === 0) {
    try {
      const xlsxUrl = `https://docs.google.com/spreadsheets/d/${parsed.fileId}/export?format=xlsx`;
      const xlsxResp = await fetch(xlsxUrl);
      if (xlsxResp.ok) {
        const buf = Buffer.from(await xlsxResp.arrayBuffer());
        const files = parseZipEntries(buf);
        const xlsxLinks = extractSheetHyperlinksByRow(files, cls.sheetName || '');
        if (Object.keys(xlsxLinks).length > 0) {
          linksByRow = xlsxLinks;
          linkSource = 'xlsx';
        }
      }
    } catch (e) {
      console.warn(`Warning: XLSX hyperlink extraction skipped for ${cls.name}: ${e.message}`);
    }
  }

  for (const l of lessons) {
    const rowM = String(l.id || '').match(/^row_(\d+)$/);
    if (!rowM) continue;
    const excelRowNum = Number(rowM[1]);
    const rowLinks = linksByRow[excelRowNum] || [];
    if (rowLinks.length === 0) continue;
    const seenUrls = new Set();
    const nextMats = [];
    rowLinks.forEach((rl, idx) => {
      if (seenUrls.has(rl.url)) return;
      seenUrls.add(rl.url);
      nextMats.push({
        id: `hl_${excelRowNum}_${idx}`,
        type: classifyMaterial(rl.url, rl.title),
        title: rl.title,
        url: rl.url,
        desc: l.unit || ''
      });
      totalLinksAttached += 1;
    });
    for (const m of l.materials || []) {
      if (!m?.url || seenUrls.has(m.url)) continue;
      seenUrls.add(m.url);
      nextMats.push(m);
    }
    l.materials = nextMats;
  }

  return {
    merged: mergeSyncedLessons(cls.lessons || [], lessons, { maxLessons }),
    rawCount: lessons.length,
    totalLinksAttached,
    linkSource
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.uid) {
    console.error('Usage: node scripts/sync-extra-study-xlsx.mjs --uid <FAMILY_UID> [--project tv-control-e1d8e] [--seed-json <path>]');
    process.exit(1);
  }
  const fbJs = findCachedFirebaseJs();
  if (!fbJs) throw new Error('Cached firebase-tools not found');

  const rtdbPath = `/family_quotas/${args.uid}/extraStudy`;
  const rawExisting = runFirebase(fbJs, ['database:get', rtdbPath, '--project', args.project, '--non-interactive']);
  let extraStudy = rawExisting && rawExisting !== 'null' ? JSON.parse(rawExisting) : { version: 1, updatedAt: Date.now(), lastSeenAt: 0, children: [] };

  if (args.seedJson) {
    const seed = JSON.parse(fs.readFileSync(args.seedJson, 'utf8').replace(/^\uFEFF/, ''));
    extraStudy = {
      version: 1,
      updatedAt: Date.now(),
      lastSeenAt: Number(extraStudy.lastSeenAt || 0),
      appsScriptWebAppUrl: String(extraStudy.appsScriptWebAppUrl || seed.appsScriptWebAppUrl || ''),
      children: seed.children || []
    };
  }

  for (const child of extraStudy.children || []) {
    for (const cls of child.classes || []) {
      if (!cls.sheetUrl) continue;
      const { merged, rawCount, totalLinksAttached, linkSource } = await syncClassWithXlsx(
        cls,
        child.commentKeyword || child.name,
        args.maxLessons
      );
      cls.lessons = merged.lessons;
      cls.lastSyncAt = Date.now();
      cls.sourceType = parseGoogleSheetUrl(cls.sheetUrl).type || 'sheet';
      const parsed = parseGoogleSheetUrl(cls.sheetUrl);
      cls.sheetGid = parsed.gid || cls.sheetGid || '';
      cls.sheetName = String(cls.sheetName || '').trim();
      const commentHits = cls.lessons.filter((l) => l.childComment).length;
      console.log(
        `Synced ${child.name} / ${cls.name}: ${cls.lessons.length}/${rawCount} lessons (+${merged.addedCount} new, ${merged.updatedCount} upd), ${totalLinksAttached} hyperlinks (${linkSource}), ${commentHits} child-specific comments.`
      );
      if (cls.lessons[0]) {
        console.log(`  Latest: [${cls.lessons[0].date}] ${cls.lessons[0].unit} | mats=${(cls.lessons[0].materials || []).length}`);
      }
    }
  }

  extraStudy.updatedAt = Date.now();
  const tmpOut = path.join(os.tmpdir(), `tvguard_extrastudy_${Date.now()}.json`);
  try {
    fs.writeFileSync(tmpOut, JSON.stringify(extraStudy), 'utf8');
    runFirebase(fbJs, ['database:set', rtdbPath, tmpOut, '--project', args.project, '--force', '--non-interactive']);
    console.log(`SUCCESS: Uploaded extraStudy to ${rtdbPath} (${args.project})`);
  } finally {
    if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
  }
}

const isCliEntry = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCliEntry) {
  main().catch((err) => {
    console.error('FAILED:', err);
    process.exit(1);
  });
}
