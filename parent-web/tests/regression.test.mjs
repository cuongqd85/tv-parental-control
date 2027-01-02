import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { summarizeDeviceLockState } from '../src/utils/helpers.js';
import {
  appendTutorAttempt,
  blobToBase64,
  buildLessonContextForTutor,
  chunkTextForTts,
  coachFromAcousticReportWithAI,
  evaluateSpeakingHybrid,
  extractJsonFromAiText,
  generateSpeakingPromptsWithAI,
  getChildWeakPointsSummary,
  gradeLocalQuizDeterministic,
  gradeSpeakingAudioWithAI,
  resolveDetectedChild,
  speakEnglishText,
  stopEnglishSpeech,
  TUTOR_SUBJECT_OPTIONS
} from '../src/utils/studyTutorHelper.js';
import {
  buildFallbackAcousticCoaching,
  classifyPhonemeScore,
  computeIpaSimilarityScore,
  normalizeAzurePronunciationJson
} from '../src/utils/pronunciationEngine.js';
import {
  DEFAULT_AUTO_CONTEXT,
  normalizeAutoContext,
  getActiveContextSlotNow
} from '../src/utils/autoContextHelper.js';
import {
  buildKidHubPayload,
  buildUnifiedStudyTasks,
  createDefaultExtraStudy,
  extractChildComment,
  findLinkedExtraChild,
  findLinkedStudyChild,
  generatePersonalAppsScript,
  getLatestExtraNotificationSummary,
  getRecentClassComments,
  mergeSyncedLessons,
  normalizeExtraStudy,
  parseGoogleSheetUrl,
  parseGvizTableToLessons,
  parsePastedSheetOrDoc,
  resolveEmbedUrl,
  splitTextByChildKeyword
} from '../src/utils/extraStudyHelper.js';
import { extractHtmlZipLinksByRow } from '../../scripts/sync-extra-study-xlsx.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..', '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

// ==================== 1. Helper Logic Tests ====================

test('autoContextHelper normalizes slots and finds active slot safely', () => {
  const norm = normalizeAutoContext(null);
  assert.equal(norm.enabled, true);
  assert.equal(norm.exemptTvSports, true);
  assert.equal(norm.kidsYoutubeOnlyAutoLock, true);
  assert.ok(Array.isArray(norm.slots) && norm.slots.length >= 5);

  const slot = getActiveContextSlotNow(DEFAULT_AUTO_CONTEXT);
  assert.ok(slot && typeof slot.title === 'string' && slot.title.length > 0);
});

test('extraStudyHelper creates and normalizes per-child structure safely', () => {
  const base = createDefaultExtraStudy([{ id: 'c1', name: 'Thai Ha' }]);
  const norm = normalizeExtraStudy(base, [{ id: 'c1', name: 'Thai Ha' }]);
  assert.ok(norm && typeof norm === 'object');
  const summary = getLatestExtraNotificationSummary(norm);
  assert.equal(summary === null || typeof summary === 'object', true);
});

// ==================== 2. Android Regression Contract Guards ====================

test('LockOverlayActivity uses PolicyEngine.shouldDismissLockScreen and clears deviceForceLocked', () => {
  const src = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/ui/LockOverlayActivity.kt');
  assert.match(src, /PolicyEngine\.shouldDismissLockScreen\(/);
  assert.match(src, /PolicyRepository\.setDeviceForceLocked\(false\)/);
  assert.match(src, /if \(targetPackage\.isNotBlank\(\) && targetPackage != "__DEVICE_SCREEN__"\)/);
});

test('FirebaseCloudSync persists deviceForceLocked and syncs custom Shorts options', () => {
  const src = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/remote/FirebaseCloudSync.kt');
  assert.match(src, /"LOCK_NOW"\s*->[\s\S]*?PolicyRepository\.setDeviceForceLocked\(true\)/);
  assert.match(src, /"UNLOCK_NOW"\s*->[\s\S]*?PolicyRepository\.setDeviceForceLocked\(false\)/);
  assert.match(src, /"CLEAN_UNLOCK"\s*->[\s\S]*?PolicyRepository\.setDeviceForceLocked\(false\)/);
  assert.match(src, /"deviceForceLocked"/);
  assert.match(src, /"shortActionMode"/);
  assert.match(src, /"shortTargetApps"/);
});

test('AppMonitorAccessibilityService guards Shorts on BOTH TV and Tablet without skipping TV', () => {
  const src = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/service/AppMonitorAccessibilityService.kt');
  assert.doesNotMatch(src, /if \(!isTabletDevice\) return\s*\r?\n\s*if \(pkg in tabletContentWatchPackages\)/);
  assert.match(src, /com\.google\.android\.youtube\.tv/);
  assert.match(src, /bounceShortsFromMediaMonitor/);
  assert.match(src, /PolicyRepository\.setDeviceForceLocked\(true\)/);
});

test('MediaContentMonitorService respects BACK_SKIP Shorts mode', () => {
  const src = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/service/MediaContentMonitorService.kt');
  assert.match(src, /SHORT_ACTION_BACK_SKIP/);
  assert.match(src, /bounceShortsFromMediaMonitor/);
});

// ==================== 3. Parent-Web Feature Contract Guards ====================

test('WarningFilterTab exposes full custom Shorts controls and auto-enables cfEnabled', () => {
  const src = readRepoFile('parent-web/src/components/WarningFilterTab.jsx');
  assert.match(src, /cfShortActionMode/);
  assert.match(src, /cfShortTargetApps/);
  assert.match(src, /BACK_SKIP/);
  assert.match(src, /LOCK_PIN/);
  assert.match(src, /type="number"[\s\S]*?max=\{600\}/);
  assert.match(src, /setCfEnabled\(true\)/);
  assert.match(src, /onSaveContentFilter\(\{\}, deviceCount > 1\)/);
});

test('ControlTab preserves Lock, Clean Unlock, deviceForceLocked, and Shorts filter shortcut', () => {
  const src = readRepoFile('parent-web/src/components/ControlTab.jsx');
  assert.match(src, /st\.deviceForceLocked/);
  assert.match(src, /type:\s*'LOCK_NOW'/);
  assert.match(src, /type:\s*'CLEAN_UNLOCK'/);
  assert.match(src, /onQuickToggleShortsFilter/);
  assert.match(src, /onGoTab\('warning', 'filter'\)/);
});

test('AppsScheduleTab preserves CUSTOM_DAYS bedtime and extraSlots', () => {
  const src = readRepoFile('parent-web/src/components/AppsScheduleTab.jsx');
  assert.match(src, /CUSTOM_DAYS/);
  assert.match(src, /bedExtraSlots/);
  assert.match(src, /onSaveBedtimeFull/);
});

test('Version numbers stay synchronized across Web, Android, and Service Worker cache', () => {
  const pkg = JSON.parse(readRepoFile('parent-web/package.json'));
  const gradle = readRepoFile('tv-agent/app/build.gradle');
  const sw = readRepoFile('parent-web/public/sw.js');

  const verNameMatch = gradle.match(/versionName\s+'([^']+)'/);
  assert.ok(verNameMatch, 'versionName missing in build.gradle');
  assert.ok(
    verNameMatch[1].startsWith(pkg.version),
    `Version mismatch: package.json=${pkg.version} vs build.gradle=${verNameMatch[1]}`
  );

  const cacheMatch = sw.match(/tvguard-pwa-v(\d+)/);
  assert.ok(cacheMatch && Number(cacheMatch[1]) >= 27, 'sw.js cache version must be >= tvguard-pwa-v27');
});

// ==================== 4. Extra Study Google Sheet & Doc Sync Tests ====================

test('parseGoogleSheetUrl supports Sheet gid, Google Doc tab, and Drive file URLs', () => {
  const sheet = parseGoogleSheetUrl('https://docs.google.com/spreadsheets/d/ABC123xyz/edit?gid=386358239#gid=386358239');
  assert.equal(sheet.valid, true);
  assert.equal(sheet.type, 'sheet');
  assert.equal(sheet.fileId, 'ABC123xyz');
  assert.equal(sheet.gid, '386358239');

  const doc = parseGoogleSheetUrl('https://docs.google.com/document/d/DOC999/edit?tab=t.0');
  assert.equal(doc.valid, true);
  assert.equal(doc.type, 'doc');
  assert.equal(doc.fileId, 'DOC999');
  assert.equal(doc.tabId, 't.0');

  const drv = parseGoogleSheetUrl('https://drive.google.com/file/d/DRV777/view');
  assert.equal(drv.valid, true);
  assert.equal(drv.type, 'drive');
  assert.equal(drv.fileId, 'DRV777');
});

test('parsePastedSheetOrDoc parses Google Sheet HTML table with hyperlinks and child comment', () => {
  const html = `
    <table>
      <tr><th>Teacher</th><th>Unit</th><th>Date</th><th>Extra Materials</th><th>Comments</th><th>Vietnamese</th></tr>
      <tr>
        <td>Ms. Anna</td>
        <td>Unit 8 Lesson 1</td>
        <td>28/12/26</td>
        <td><a href="https://youtu.be/dQw4w9WgXcQ">Review Video</a></td>
        <td>Cả lớp học tốt. Thái Hà phát âm rất rõ ràng!</td>
        <td>Học từ vựng chủ đề thời tiết. BTVN: Làm trang 12 Workbook</td>
      </tr>
      <tr>
        <td>Ms. Anna</td>
        <td>Unit 8 Lesson 2</td>
        <td>30/12/26</td>
        <td><a href="https://drive.google.com/file/d/FILE123/view">Worksheet.png</a></td>
        <td>Thái Hà hăng hái giơ tay.</td>
        <td>Ôn tập thì hiện tại. BTVN: Quay video nói 1 phút</td>
      </tr>
    </table>
  `;
  const lessons = parsePastedSheetOrDoc({ html, childKeyword: 'Thái Hà' });
  assert.equal(lessons.length, 2);
  // Newest date (30/12/26) must come first!
  assert.equal(lessons[0].date, '30/12/26');
  assert.equal(lessons[0].viHomework, 'Quay video nói 1 phút');
  assert.match(lessons[0].childComment, /Thái Hà/);
  assert.equal(lessons[0].materials.length, 1);
  assert.equal(lessons[0].materials[0].type, 'image');
  assert.equal(lessons[1].materials[0].type, 'video');
});

test('parsePastedSheetOrDoc parses Google Doc notes with headings, links, BTVN, and comment', () => {
  const html = `
    <p>Ngày 29/12/26 - Unit 9 Speaking</p>
    <p>Nội dung: Luyện mẫu câu hỏi đường bằng tiếng Anh.</p>
    <p>Nhận xét: Minh Khôi đọc to, chú ý âm cuối nhé. Các bạn khác làm tốt.</p>
    <p>BTVN: Hoàn thành bài tập online <a href="https://youtu.be/abc123def45">Video luyện nghe</a></p>
  `;
  const lessons = parsePastedSheetOrDoc({ html, childKeyword: 'Khôi' });
  assert.equal(lessons.length, 1);
  assert.equal(lessons[0].date, '29/12/26');
  assert.match(lessons[0].childComment, /Minh Khôi/);
  assert.match(lessons[0].viHomework, /Hoàn thành bài tập online/);
  assert.equal(lessons[0].materials.length, 1);
  assert.equal(lessons[0].materials[0].type, 'video');
});

test('parseGvizTableToLessons parses Google Visualization JSON response', () => {
  const gviz = `/*O_o*/\ngoogle.visualization.Query.setResponse({"table":{"cols":[{"label":"Date"},{"label":"Unit"},{"label":"Vietnamese"},{"label":"Comments"}],"rows":[{"c":[{"v":"25/12/26"},{"v":"Unit 7"},{"v":"Ôn bài. BTVN: Trang 5"},{"v":"Thái Hà tiến bộ"}]},{"c":[{"v":"31/12/26"},{"v":"Unit 8"},{"v":"Từ mới. BTVN: Trang 8"},{"v":"Cả lớp tốt"}]}]}});`;
  const lessons = parseGvizTableToLessons(gviz, 'Thái Hà');
  assert.equal(lessons.length, 2);
  assert.equal(lessons[0].date, '31/12/26');
  assert.equal(lessons[1].viHomework, 'Trang 5');
  assert.match(lessons[1].childComment, /Thái Hà/);
});

test('mergeSyncedLessons preserves done checkmarks and manual parent notes', () => {
  const existing = [
    { id: 'old_1', date: '30/12/26', unit: 'Unit 8', viHomework: 'Old HW', done: true, source: 'sheet', materials: [] },
    { id: 'man_1', date: '29/12/26', unit: 'Ghi chú riêng bố mẹ', viHomework: 'Nhắc mang bút màu', done: false, source: 'manual', materials: [] }
  ];
  const incoming = [
    { id: 'row_1', date: '30/12/26', unit: 'Unit 8', viHomework: 'Updated HW', done: false, source: 'sheet', materials: [] },
    { id: 'row_2', date: '01/01/27', unit: 'Unit 9', viHomework: 'New HW', done: false, source: 'sheet', materials: [] }
  ];
  const res = mergeSyncedLessons(existing, incoming);
  assert.equal(res.addedCount, 1);
  assert.equal(res.updatedCount, 1);
  const unit8 = res.lessons.find((l) => l.unit === 'Unit 8');
  assert.equal(unit8.done, true, 'Must preserve existing done=true flag');
  assert.equal(unit8.viHomework, 'Updated HW');
  assert.ok(res.lessons.some((l) => l.id === 'man_1'), 'Must preserve manual parent note');
});

test('generatePersonalAppsScript includes Doc/Sheet/Live sync, doGet, and pre-fills API key & email', () => {
  const code = generatePersonalAppsScript({
    firebaseDbUrl: 'https://example.firebaseio.com',
    familyUid: 'uid_test',
    firebaseApiKey: 'AIzaTestKey123',
    userEmail: 'parent@example.com',
    ntfyTopic: 'tvguard-test',
    children: [{ id: 'c1', name: 'Thái Hà', commentKeyword: 'Thái Hà', classes: [] }]
  });
  assert.match(code, /readClassGoogleDoc_/);
  assert.match(code, /readLiveExtraStudy_/);
  assert.match(code, /mergeLessons_/);
  assert.match(code, /function doGet\(/);
  assert.match(code, /AIzaTestKey123/);
  assert.match(code, /parent@example\.com/);
  assert.doesNotMatch(code, /split\(\/\(\?<=\[\.!\?;\\\\n\]\)/, 'Must not contain broken regex');

  const standalone = readRepoFile('scripts/google-apps-script/ExtraStudySync.gs');
  assert.match(standalone, /readClassGoogleDoc_/);
  assert.match(standalone, /readLiveExtraStudy_/);
  assert.match(standalone, /function doGet\(/);

  const panel = readRepoFile('parent-web/src/components/ExtraStudyPanel.jsx');
  assert.match(panel, /syncClassFromGoogleUrl/);
  assert.match(panel, /parsePastedSheetOrDoc/);
  assert.match(panel, /handleSaveEditClass/);
  assert.match(panel, /handleOpenEditLesson/);
  assert.match(panel, /appsScriptWebAppUrl/);
  assert.match(panel, /handleSyncAllClasses/);
});

test('extractChildComment supports multi-alias Vietnamese names and rejects false compound names', () => {
  // Multi-word + short alias must match standalone & full name, reject compound names & "Chủ nhật"
  const sampleA = 'Nam Anh viết bài rất ẩu. Chủ nhật lớp nghỉ. Trần Nam phát âm tốt. Hôm nay Nam cần luyện nói thêm.';
  const hitNam = extractChildComment(sampleA, 'Trần Nam, Nam');
  assert.match(hitNam, /Trần Nam phát âm tốt/);
  assert.match(hitNam, /Nam cần luyện nói thêm/);
  assert.doesNotMatch(hitNam, /Nam Anh/);
  assert.doesNotMatch(hitNam, /Chủ nhật/);

  const rejectOnlyOther = extractChildComment('Linh Hà, Gia Hưng, Nam Phong chưa làm bài.', 'Trần Nam, Nam');
  assert.equal(rejectOnlyOther, '');

  const sampleB = 'Cô khen Lan Anh ôn bài kĩ. Minh Tú và Lan cần luyện tập đọc to hơn. Bảo Lan làm tốt.';
  const hitLan = extractChildComment(sampleB, 'Bảo Lan, Lan');
  assert.match(hitLan, /Minh Tú và Lan/);
  assert.match(hitLan, /Bảo Lan làm tốt/);
  assert.doesNotMatch(hitLan, /Lan Anh/);
});

test('multi-column header mapping preserves Vietnamese BTVN and skips Videos column as homework', () => {
  const gviz = {
    table: {
      cols: [{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }],
      rows: [
        { c: [{ v: 'Class 5 Folder' }, null, null, null, null, null, null, null] },
        {
          c: [
            { v: 'Teacher' }, { v: 'Unit' }, { v: 'Date' },
            { v: 'Videos' }, { v: 'Homework & Homework Videos' },
            { v: 'Comments about Students' }, { v: 'Lesson Content Homework' },
            { v: 'Vietnamese Content Homework' }
          ]
        },
        {
          c: [
            { v: 'Brian' }, { v: 'Unit 4 Lesson 1' }, { v: '19/06/26' },
            { v: 'Unit 4.mp4' }, { v: 'HW Video.mp4' },
            { v: 'Minh Tú và Lan cần luyện đọc to hơn.' }, { v: 'English content' },
            { v: 'Hôm nay học bài mới. BTVN: Ôn từ vựng Unit 4.' }
          ]
        }
      ]
    }
  };
  const lessons = parseGvizTableToLessons(JSON.stringify(gviz), 'Bảo Lan, Lan');
  assert.equal(lessons.length, 1);
  assert.equal(lessons[0].viHomework, 'Ôn từ vựng Unit 4.');
  assert.match(lessons[0].childComment, /Minh Tú và Lan/);
});

test('mergeSyncedLessons keeps existing hyperlink materials when incoming JSONP refresh has none', () => {
  const existing = [
    {
      id: 'row_10',
      date: '28/12/26',
      unit: 'Unit 8',
      viHomework: 'Old',
      done: true,
      source: 'sheet',
      materials: [{ id: 'xl_1', type: 'video', title: 'Sample.mp4', url: 'https://drive.google.com/file/d/ABC/view' }]
    }
  ];
  const incoming = [
    {
      id: 'row_10',
      date: '28/12/26',
      unit: 'Unit 8',
      viHomework: 'New HW',
      done: false,
      source: 'sheet',
      materials: []
    }
  ];
  const res = mergeSyncedLessons(existing, incoming);
  assert.equal(res.lessons[0].done, true);
  assert.equal(res.lessons[0].viHomework, 'New HW');
  assert.equal(res.lessons[0].materials.length, 1);
  assert.equal(res.lessons[0].materials[0].url, 'https://drive.google.com/file/d/ABC/view');
});

test('extraStudyHelper uses zero-setup browser JSONP with headers=0', () => {
  const helperSrc = readRepoFile('parent-web/src/utils/extraStudyHelper.js');
  assert.match(helperSrc, /fetchGvizJsonp/);
  assert.match(helperSrc, /headers=0/);
  assert.match(helperSrc, /direct_sheet_jsonp/);
  assert.match(helperSrc, /sheetName/);
});

test('splitTextByChildKeyword preserves full text verbatim and highlights exact child mentions only', () => {
  const sample =
    'Các bạn sau chưa thuộc bài: Hoàng An, Bình, Chi, Quang, Nam. Bạn Chi, Nam và Đức hay lơ đãng.\nNam Phong và Nam Anh học tốt. Chủ nhật nghỉ.';
  const segs = splitTextByChildKeyword(sample, 'Trần Nam, Nam');
  assert.equal(segs.map((s) => s.text).join(''), sample, 'Must preserve every single character');
  const hlTexts = segs.filter((s) => s.highlight).map((s) => s.text);
  assert.deepEqual(hlTexts, ['Nam', 'Nam']);

  const sampleLan = 'Cô khen Lan Anh. Bảo Lan và Lan học tốt.';
  const lanSegs = splitTextByChildKeyword(sampleLan, 'Bảo Lan, Lan');
  assert.equal(lanSegs.map((s) => s.text).join(''), sampleLan);
  assert.deepEqual(lanSegs.filter((s) => s.highlight).map((s) => s.text), ['Bảo Lan', 'Lan']);
});

test('getRecentClassComments supports 1-week, 2-week, all windows and minCount fallback', () => {
  const lessons = [
    { id: '1', date: '29/12/26', teacherCommentFull: 'Buổi mới nhất' },
    { id: '2', date: '25/12/26', teacherCommentFull: '' }, // empty skipped
    { id: '3', date: '22/12/26', teacherCommentFull: 'Cách 7 ngày' },
    { id: '4', date: '18/12/26', teacherCommentFull: 'Cách 11 ngày' },
    { id: '5', date: '15/12/26', teacherCommentFull: 'Cách 14 ngày' },
    { id: '6', date: '01/12/26', teacherCommentFull: 'Cũ hơn 2 tuần' }
  ];
  const week1 = getRecentClassComments(lessons, { days: 7, minCount: 2 });
  assert.deepEqual(week1.map((x) => x.id), ['1', '3']);

  const week2 = getRecentClassComments(lessons, { days: 14, minCount: 2 });
  assert.deepEqual(week2.map((x) => x.id), ['1', '3', '4', '5']);

  const fallback = getRecentClassComments(
    [
      { id: 'a', date: '29/12/26', teacherCommentFull: 'Moi' },
      { id: 'b', date: '01/11/26', teacherCommentFull: 'Cu 1' },
      { id: 'c', date: '20/10/26', teacherCommentFull: 'Cu 2' }
    ],
    { days: 7, minCount: 2 }
  );
  assert.deepEqual(fallback.map((x) => x.id), ['a', 'b']);

  const all = getRecentClassComments(lessons, { days: 0 });
  assert.deepEqual(all.map((x) => x.id), ['1', '3', '4', '5', '6']);
});

test('ExtraStudyPanel always displays full class comments and sync script supports sheetName', () => {
  const panel = readRepoFile('parent-web/src/components/ExtraStudyPanel.jsx');
  assert.match(panel, /getRecentClassComments/);
  assert.match(panel, /splitTextByChildKeyword/);
  assert.match(panel, /sheetName/);
  assert.match(panel, /buildUnifiedStudyTasks/);
  assert.match(panel, /findLinkedStudyChild/);
  assert.match(panel, /kid_hub/);
  assert.doesNotMatch(panel, /showAllCmtMap/);
  assert.doesNotMatch(panel, /Xem cả lớp/);

  const syncScript = readRepoFile('scripts/sync-extra-study-xlsx.mjs');
  assert.match(syncScript, /sheet=\$\{encodeURIComponent\(cleanSheetName\)\}/);
  assert.match(syncScript, /export\?format=zip/);
});

test('extractHtmlZipLinksByRow splits multiple hyperlinks in the same cell into separate entries', () => {
  const html = `
    <table>
      <tr>
        <th id="R57"><div>58</div></th>
        <td>Ms. A</td>
        <td>Unit 6 Lesson 8</td>
        <td>18/12/26</td>
        <td>
          <a href="https://drive.google.com/file/d/VID_ONE/view?usp=drive_link">I feel tired because...mp4</a><br>
          <a href="https://drive.google.com/file/d/VID_TWO/view?usp=drive_link">13-18 and Values.mp4</a><br>
          <a href="https://drive.google.com/file/d/VID_THREE/view?usp=drive_link">There are 4 people. Mom&#39;s name.mp4</a>
        </td>
        <td>
          <a href="https://www.google.com/url?q=https%3A%2F%2Fdrive.google.com%2Ffile%2Fd%2FIMG_FOUR%2Fview">B3 U6 U8.png</a>
        </td>
      </tr>
    </table>
  `;
  const byRow = extractHtmlZipLinksByRow({ 'Class 2A.html': html }, 'Class 2A');
  assert.ok(byRow[58], 'Must map 1-based Excel row 58');
  assert.equal(byRow[58].length, 4, 'Must extract all 4 distinct links from row 58');
  assert.equal(byRow[58][0].url, 'https://drive.google.com/file/d/VID_ONE/view?usp=drive_link');
  assert.equal(byRow[58][1].url, 'https://drive.google.com/file/d/VID_TWO/view?usp=drive_link');
  assert.equal(byRow[58][2].title, "There are 4 people. Mom's name.mp4");
  assert.equal(byRow[58][3].url, 'https://drive.google.com/file/d/IMG_FOUR/view');
});

test('findLinkedStudyChild, buildUnifiedStudyTasks, and buildKidHubPayload work cleanly without leaking secrets', () => {
  const studyChild = {
    id: 'sc_1',
    name: 'Bé A',
    grade: '2A',
    todayItems: [
      { id: 's1', text: 'Làm bài Toán trang 10', source: 'zalo', startDate: '2027-01-01', validUntil: '2027-01-02', done: true },
      { id: 's2', text: 'Bài cũ đã hết hạn', source: 'zalo', startDate: '2026-12-01', validUntil: '2026-12-02', done: false }
    ]
  };
  const extraChild = {
    id: 'ec_1',
    name: 'Trần Nam',
    linkedStudyChildId: 'sc_1',
    classes: [
      {
        id: 'cls_1',
        name: 'Tiếng Anh 2A',
        lessons: [
          { id: 'l1', date: '29/12/26', unit: 'Unit 6', viHomework: 'Ôn từ vựng', done: false, materials: [{ id: 'm1', type: 'video', title: 'V1.mp4', url: 'https://youtu.be/dQw4w9WgXcQ' }] }
        ]
      }
    ]
  };

  assert.equal(findLinkedStudyChild(extraChild, [studyChild])?.id, 'sc_1');
  assert.equal(findLinkedExtraChild(studyChild, [extraChild])?.id, 'ec_1');

  const unified = buildUnifiedStudyTasks({ studyChild, extraChild, todayYmd: '2027-01-01', maxExtraLessons: 2 });
  assert.equal(unified.school.length, 1);
  assert.equal(unified.school[0].done, true);
  assert.equal(unified.extra.length, 1);
  assert.equal(unified.all.length, 2);

  const yt = resolveEmbedUrl('https://youtu.be/dQw4w9WgXcQ');
  assert.match(yt.sandboxEmbedUrl, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);

  const hub = buildKidHubPayload({
    ownerUid: 'uid_demo',
    studyBoard: { children: [studyChild], subjectPackRules: [] },
    extraStudy: { appsScriptWebAppUrl: 'https://script.google.com/secret/exec', kidExitPin: '1234', children: [extraChild] }
  });
  assert.equal(hub.ownerUid, 'uid_demo');
  assert.equal(hub.extraStudy.appsScriptWebAppUrl, undefined);
  assert.equal(hub.extraStudy.kidExitPin, undefined);
});

test('KidStudyPage and Firebase rules enforce read-only kid sandbox without parent controls', () => {
  const kidPage = readRepoFile('parent-web/src/components/KidStudyPage.jsx');
  assert.doesNotMatch(kidPage, /LOCK_NOW/);
  assert.doesNotMatch(kidPage, /CLEAN_UNLOCK/);
  assert.match(kidPage, /sandboxEmbedUrl/);
  assert.match(kidPage, /Con đã làm xong/);

  const rulesRaw = readRepoFile('firebase/database.rules.json');
  const rules = JSON.parse(rulesRaw);
  assert.ok(rules.rules.kid_study_hubs, 'database.rules.json must define kid_study_hubs');
});

test('Phase 2: AI manual exempt picker, simplified slots, and Android sandboxed study player', () => {
  const wf = readRepoFile('parent-web/src/components/WarningFilterTab.jsx');
  assert.match(wf, /exemptPackages/);
  assert.match(wf, /showExemptPicker/);
  assert.match(wf, /showAiSlots/);

  const syncKt = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/remote/FirebaseCloudSync.kt');
  assert.match(syncKt, /StudyMediaPlayerActivity\.launchMedia/);
  assert.doesNotMatch(syncKt, /grantTemporaryUnlock\("com\.google\.android\.youtube/);

  const playerKt = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/ui/StudyMediaPlayerActivity.kt');
  assert.match(playerKt, /youtube-nocookie\.com\/embed/);

  const lockKt = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/ui/LockOverlayActivity.kt');
  assert.match(lockKt, /btnOpenKidStudy/);
});

test('v11.2.1: per-app lock survives PIN unlock & app exit, StudyMediaPlayer is shielded & pinnable', () => {
  const lockKt = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/ui/LockOverlayActivity.kt');
  assert.doesNotMatch(lockKt, /savePolicy\(policy\.copy\(forceLocked\s*=\s*false\)\)/, 'Must NOT permanently clear forceLocked on PIN unlock');
  assert.match(lockKt, /pauseTrackingForStudyHub/);

  const svcKt = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/service/AppMonitorAccessibilityService.kt');
  assert.match(svcKt, /StudyMediaPlayerActivity\.isActive/);
  assert.match(svcKt, /pauseTrackingForStudyHub/);
  assert.match(svcKt, /revokePerAppTemporaryUnlocks/);

  const playerKt = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/ui/StudyMediaPlayerActivity.kt');
  assert.match(playerKt, /pinKidStudyShortcut/);
  assert.match(playerKt, /ACTION_KID_STUDY/);

  const mainKt = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/ui/MainActivity.kt');
  assert.match(mainKt, /btnPinKidStudy/);
});

test('summarizeDeviceLockState accurately distinguishes FULL_LOCK, PARTIAL_LOCK, CLEAN_UNLOCK, and OPEN', () => {
  const open = summarizeDeviceLockState({ apps: [{ packageName: 'a', appName: 'App A' }] });
  assert.equal(open.mode, 'OPEN');
  assert.equal(open.totalLockedItems, 0);

  const partial = summarizeDeviceLockState({
    apps: [
      { packageName: 'fb', appName: 'Facebook', forceLocked: true },
      { packageName: 'zalo', appName: 'Zalo', safeChatCallOnly: true }
    ],
    contentFilter: { enabled: true, blockShorts: true },
    bedtime: { enabled: true }
  });
  assert.equal(partial.mode, 'PARTIAL_LOCK');
  assert.equal(partial.lockedApps.length, 2);
  assert.equal(partial.activeGuards.length, 2);
  assert.equal(partial.totalLockedItems, 4);

  const full = summarizeDeviceLockState({ deviceForceLocked: true, apps: [] });
  assert.equal(full.mode, 'FULL_LOCK');
  assert.ok(full.fullReasons.length >= 1);

  const clean = summarizeDeviceLockState({
    cleanUnlockActive: true,
    cleanUnlockUntilMs: Date.now() + 30 * 60_000,
    deviceForceLocked: true
  });
  assert.equal(clean.mode, 'CLEAN_UNLOCK');
  assert.match(clean.cleanUnlockLabel, /đến/);

  const ctl = readRepoFile('parent-web/src/components/ControlTab.jsx');
  assert.match(ctl, /summarizeDeviceLockState/);
  assert.match(ctl, /Đang khóa gì\?/);
  assert.match(ctl, /pendingAction/);
  assert.match(ctl, /Khóa toàn phần/);
});

test('Phase 1 Tutor: JSON extraction, lesson context, deterministic quiz grading, and weak points tracker', () => {
  const parsed = extractJsonFromAiText('```json\n{"score10": 8.5, "ok": true}\n```');
  assert.equal(parsed.score10, 8.5);
  assert.equal(parsed.ok, true);

  const ctx = buildLessonContextForTutor({
    extraChild: {
      classes: [{
        id: 'c1',
        name: 'Class 2A',
        lessons: [{
          id: 'l1',
          date: '29/12/26',
          unit: 'Unit 6',
          viHomework: 'Ôn từ vựng cảm xúc',
          childComment: 'Cần chú ý âm đuôi /s/.'
        }]
      }]
    },
    studyChild: { todayItems: [{ text: 'Làm bài Toán trang 10', startDate: '2027-01-01', validUntil: '2027-01-02' }] },
    todayYmd: '2027-01-01'
  });
  assert.match(ctx.contextPrompt, /Ôn từ vựng cảm xúc/);
  assert.match(ctx.contextPrompt, /âm đuôi/);
  assert.match(ctx.contextPrompt, /Toán trang 10/);

  const questions = [
    { id: 'q1', type: 'mcq', options: ['I am', 'I is', 'I are'], correctAnswer: 'I am', skillTag: 'Ngữ pháp' },
    { id: 'q2', type: 'fill', correctAnswer: 'drives', skillTag: 'Âm cuối /s/' },
    { id: 'q3', type: 'fix', correctAnswer: "I'm happy.", skillTag: "Mẫu câu I'm" }
  ];
  const res = gradeLocalQuizDeterministic(questions, { q1: 'I am', q2: 'drive', q3: "i'm happy" });
  assert.equal(res.correctCount, 2);
  assert.equal(res.total, 3);
  assert.equal(res.score10, 6.7);
  assert.equal(res.wrongQuestions.length, 1);
  assert.deepEqual(res.weakPoints, ['Âm cuối /s/']);

  let prog = null;
  prog = appendTutorAttempt(prog, 'child_demo', { mode: 'quiz', title: 'Test 1', score10: 6.7, stars: 3, weakPoints: ['Âm cuối /s/', 'Chính tả'] });
  prog = appendTutorAttempt(prog, 'child_demo', { mode: 'write', title: 'Test 2', score10: 8.0, stars: 4, weakPoints: ['Âm cuối /s/'] });
  const wps = getChildWeakPointsSummary(prog, 'child_demo');
  assert.equal(wps[0].tag, 'Âm cuối /s/');
  assert.equal(wps[0].count, 2);

  const panel = readRepoFile('parent-web/src/components/KidTutorPanel.jsx');
  assert.match(panel, /Trắc nghiệm/);
  assert.match(panel, /Chụp ảnh mới/);
  assert.match(panel, /Chọn ảnh có sẵn/);
  assert.match(panel, /Nghe & Nói/);

  const kidPage = readRepoFile('parent-web/src/components/KidStudyPage.jsx');
  assert.match(kidPage, /KidTutorPanel/);
  assert.match(kidPage, /Gia sư AI|Luyện AI/);

  const rules = JSON.parse(readRepoFile('firebase/database.rules.json'));
  assert.ok(rules.rules.kid_study_hubs.$token.kidTutorLogs, 'kidTutorLogs rule must exist');
});

test('v11.3.0 Web Share Target, auto-classify child/subject, speaking tutor, decluttered toolbar & Android sandbox contracts', () => {
  // 1. Web Share Target in manifest.json + sw.js
  const manifest = JSON.parse(readRepoFile('parent-web/public/manifest.json'));
  assert.equal(manifest.share_target?.action, '/share-target');
  assert.equal(manifest.share_target?.method, 'POST');
  assert.equal(manifest.share_target?.enctype, 'multipart/form-data');
  assert.equal(manifest.share_target?.params?.files?.[0]?.name, 'media');

  const sw = readRepoFile('parent-web/public/sw.js');
  assert.match(sw, /tvguard-shared-inbox/);
  assert.match(sw, /\/share-target/);
  assert.match(sw, /shared_photo=1/);
  assert.match(sw, /k !== CACHE_NAME && k !== SHARED_INBOX_CACHE/);

  // 2. Dynamic child/subject auto-classification helpers (zero hardcoded names)
  assert.ok(TUTOR_SUBJECT_OPTIONS.some((x) => x.id === 'auto'));
  assert.ok(TUTOR_SUBJECT_OPTIONS.some((x) => x.id === 'Toán'));
  assert.ok(TUTOR_SUBJECT_OPTIONS.some((x) => x.id === 'Tiếng Anh'));
  assert.ok(TUTOR_SUBJECT_OPTIONS.some((x) => x.id === 'Tiếng Việt'));

  const demoCandidates = [
    { id: 'c_a', name: 'Hoàng An', grade: '5A', keywords: 'Hoàng An, An', classNames: ['Alpha 5'] },
    { id: 'c_b', name: 'Bảo Lan', grade: '2B', keywords: 'Bảo Lan, Lan', classNames: ['Beta 2'] }
  ];
  assert.equal(resolveDetectedChild('hoang an', demoCandidates, 'c_b').childId, 'c_a');
  assert.equal(resolveDetectedChild('Beta 2 Unit 3', demoCandidates, 'c_a').childId, 'c_b');
  assert.equal(resolveDetectedChild('Lớp 5A Toán', demoCandidates, 'c_b').childId, 'c_a');
  assert.equal(resolveDetectedChild('Không rõ', demoCandidates, 'c_b').childId, 'c_b');

  // 3. Speaking tutor exports & attempt tracker support
  assert.equal(typeof speakEnglishText, 'function');
  assert.equal(typeof blobToBase64, 'function');
  assert.equal(typeof generateSpeakingPromptsWithAI, 'function');
  assert.equal(typeof gradeSpeakingAudioWithAI, 'function');

  const prog = appendTutorAttempt(null, 'c_a', {
    mode: 'speaking',
    subject: 'Tiếng Anh',
    title: 'Practice sentence',
    score10: 8.5,
    stars: 4,
    weakPoints: ['Âm cuối /s/']
  });
  assert.equal(prog.byChild.c_a.attempts[0].mode, 'speaking');
  assert.equal(prog.byChild.c_a.attempts[0].subject, 'Tiếng Anh');

  // 4. KidTutorPanel splits camera vs gallery and exposes speaking mode
  const panel = readRepoFile('parent-web/src/components/KidTutorPanel.jsx');
  assert.match(panel, /capture="environment"/);
  assert.match(panel, /galleryInputRef/);
  assert.match(panel, /Chọn ảnh có sẵn/);
  assert.match(panel, /TUTOR_SUBJECT_OPTIONS/);
  assert.match(panel, /MediaRecorder/);
  assert.match(panel, /evaluateSpeakingHybrid|gradeSpeakingAudioWithAI/);

  // 5. Decluttered 4-button ExtraStudyPanel toolbar
  const extraPanel = readRepoFile('parent-web/src/components/ExtraStudyPanel.jsx');
  assert.match(extraPanel, /gridTemplateColumns: 'repeat\(4, minmax\(0, 1fr\)\)'/);
  assert.match(extraPanel, /＋ Thêm bài ▾/);
  assert.match(extraPanel, /⋯ Khác ▾/);
  assert.match(extraPanel, /add_hub/);
  assert.match(extraPanel, /more_menu/);

  // 6. Android sandbox permissions & file chooser (no CAMERA permission!)
  const androidManifest = readRepoFile('tv-agent/app/src/main/AndroidManifest.xml');
  assert.match(androidManifest, /android\.permission\.RECORD_AUDIO/);
  assert.doesNotMatch(androidManifest, /android\.permission\.CAMERA/);

  const mediaActivity = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/ui/StudyMediaPlayerActivity.kt');
  assert.match(mediaActivity, /override fun onPermissionRequest/);
  assert.match(mediaActivity, /override fun onShowFileChooser/);
  assert.match(mediaActivity, /pickerGraceUntilMs/);
  assert.match(mediaActivity, /RESOURCE_AUDIO_CAPTURE/);
  assert.match(mediaActivity, /ACTION_IMAGE_CAPTURE/);
});

test('Hybrid 3-tier pronunciation engine: Azure F0, Wav2Vec2 ONNX Worker, lazy loading & security', () => {
  // 1. Deterministic scoring tiers & IPA similarity
  assert.equal(classifyPhonemeScore(92), 'good');
  assert.equal(classifyPhonemeScore(70), 'warn');
  assert.equal(classifyPhonemeScore(42), 'bad');
  assert.equal(computeIpaSimilarityScore('/kæts/', 'kæts'), 100);
  assert.ok(computeIpaSimilarityScore('kæt', 'kæts') >= 70 && computeIpaSimilarityScore('kæt', 'kæts') < 100);
  assert.equal(computeIpaSimilarityScore('', 'kæts'), 0);

  // 2. Azure PronunciationAssessment JSON normalization
  const sampleAzure = {
    NBest: [
      {
        Display: 'I like cats',
        PronunciationAssessment: {
          AccuracyScore: 78,
          FluencyScore: 84,
          CompletenessScore: 100,
          ProsodyScore: 80,
          PronScore: 82
        },
        Words: [
          {
            Word: 'cats',
            PronunciationAssessment: { AccuracyScore: 62, ErrorType: 'Mispronunciation' },
            Phonemes: [
              { Phoneme: 'k', PronunciationAssessment: { AccuracyScore: 95 } },
              { Phoneme: 'æ', PronunciationAssessment: { AccuracyScore: 88 } },
              { Phoneme: 't', PronunciationAssessment: { AccuracyScore: 82 } },
              { Phoneme: 's', PronunciationAssessment: { AccuracyScore: 28 } }
            ]
          },
          {
            Word: 'like',
            PronunciationAssessment: { AccuracyScore: 94, ErrorType: 'None' },
            Phonemes: []
          }
        ]
      }
    ]
  };
  const norm = normalizeAzurePronunciationJson(sampleAzure, 'I like cats');
  assert.equal(norm.engine, 'azure_f0');
  assert.equal(norm.accuracyScore, 78);
  assert.equal(norm.fluencyScore, 84);
  assert.equal(norm.prosodyScore, 80);
  assert.equal(norm.pronunciationScore, 82);
  assert.equal(norm.problemWords.length, 1);
  assert.equal(norm.problemWords[0].word, 'cats');
  assert.equal(norm.problemWords[0].phonemes[3].tier, 'bad');

  // 3. Offline fallback coaching works with zero LLM keys
  const fb = buildFallbackAcousticCoaching(norm, 'I like cats', '/aɪ laɪk kæts/');
  assert.equal(fb.usedRealAudio, true);
  assert.equal(fb.engineUsed, 'azure_f0');
  assert.ok(fb.score10 >= 8);
  assert.equal(fb.nextPracticeSentence, 'cats');
  assert.ok(fb.weakPoints.some((w) => w.includes('s')));

  // 4. Hybrid orchestrator exports
  assert.equal(typeof coachFromAcousticReportWithAI, 'function');
  assert.equal(typeof evaluateSpeakingHybrid, 'function');

  // 5. Lazy loading contract (NO static heavy SDK imports in main UI or App)
  const engineSrc = readRepoFile('parent-web/src/utils/pronunciationEngine.js');
  assert.match(engineSrc, /await import\('microsoft-cognitiveservices-speech-sdk'\)/);
  assert.match(engineSrc, /new URL\('\.\.\/workers\/phonemeWorker\.js', import\.meta\.url\)/);

  const workerSrc = readRepoFile('parent-web/src/workers/phonemeWorker.js');
  assert.match(workerSrc, /await import\('@huggingface\/transformers'\)/);
  assert.match(workerSrc, /wav2vec2-lv-60-espeak-cv-ft-ONNX/);

  const appSrc = readRepoFile('parent-web/src/App.jsx');
  assert.doesNotMatch(appSrc, /from 'microsoft-cognitiveservices-speech-sdk'/);
  assert.doesNotMatch(appSrc, /from '@huggingface\/transformers'/);
  assert.match(appSrc, /azureSpeech:/);

  // 6. Security contract: Azure key never enters anonymous kid_study_hubs payload
  const extraHelperSrc = readRepoFile('parent-web/src/utils/extraStudyHelper.js');
  assert.doesNotMatch(extraHelperSrc, /azureSpeech/);

  // 7. ELSA-style UI & Azure F0 settings exist
  const tutorPanel = readRepoFile('parent-web/src/components/KidTutorPanel.jsx');
  assert.match(tutorPanel, /Chính xác/);
  assert.match(tutorPanel, /Trôi chảy/);
  assert.match(tutorPanel, /Ngữ điệu/);
  assert.match(tutorPanel, /Wav2Vec2 Offline/);
  assert.match(tutorPanel, /Word Drill/);

  const studyTab = readRepoFile('parent-web/src/components/StudyTab.jsx');
  assert.match(studyTab, /Azure Speech F0/);
  assert.match(studyTab, /testAzureSpeechConnection/);
});

test('v11.3.1 optional Study Extension opt-in & dual Tablet/Parent responsive UI contracts', () => {
  const appSrc = readRepoFile('parent-web/src/App.jsx');
  assert.match(appSrc, /isStudyExtensionActive/);
  assert.match(appSrc, /tvguard_ext_study_v1/);

  const studyTab = readRepoFile('parent-web/src/components/StudyTab.jsx');
  assert.match(studyTab, /Tiện ích mở rộng tùy chọn/);
  assert.match(studyTab, /Cài &amp; Kích hoạt Tiện ích Học tập/);
  assert.match(studyTab, /showExtManager/);

  const css = readRepoFile('parent-web/src/styles.css');
  assert.match(css, /\.kid-shell/);
  assert.match(css, /\.kid-layout/);
  assert.match(css, /\.kid-rail/);
  assert.match(css, /\.kid-main/);
  assert.match(css, /\.study-hero-card/);
  assert.match(css, /\.tutor-prompt-card/);
  assert.match(css, /body\.theme-light \.tutor-prompt-en/);

  const kidPage = readRepoFile('parent-web/src/components/KidStudyPage.jsx');
  assert.match(kidPage, /kid-shell/);
  assert.match(kidPage, /kid-rail/);
  assert.match(kidPage, /kid-task-grid/);

  const extraPanel = readRepoFile('parent-web/src/components/ExtraStudyPanel.jsx');
  assert.match(extraPanel, /study-hero-card/);
  assert.match(extraPanel, /study-kpi-row/);
});

test('v11.3.1 live AI fix: MODIFY_AUDIO_SETTINGS, Groq dynamic models, Whisper audio, fail-fast 403 & WebView mic safety', () => {
  const androidManifest = readRepoFile('tv-agent/app/src/main/AndroidManifest.xml');
  assert.match(androidManifest, /android\.permission\.RECORD_AUDIO/);
  assert.match(androidManifest, /android\.permission\.MODIFY_AUDIO_SETTINGS/);

  const tutorHelper = readRepoFile('parent-web/src/utils/studyTutorHelper.js');
  assert.match(tutorHelper, /export async function transcribeAudioWithGroqWhisper/);
  assert.match(tutorHelper, /whisper-large-v3-turbo/);
  assert.match(tutorHelper, /discoverGroqTextModels/);
  assert.match(tutorHelper, /discoverOpenRouterFreeVisionModels/);
  assert.match(tutorHelper, /failedAuthKeySet/);
  assert.match(tutorHelper, /resp\.status === 401 \|\| resp\.status === 403/);
  assert.match(tutorHelper, /offlineWav2VecEnabled && isLocalWav2Vec2Ready\(\)/);

  const tutorPanel = readRepoFile('parent-web/src/components/KidTutorPanel.jsx');
  assert.match(tutorPanel, /tutor-error-card/);
  assert.match(tutorPanel, /isAndroidWebView/);
  assert.match(tutorPanel, /Groq Whisper \+ AI/);
});

test('v11.3.2 AI stability, 4-layer universal TTS & multi-page photo grading contracts', () => {
  // 1. extractJsonFromAiText strips <think>...</think> reasoning blocks before parsing
  const thinkRaw = '<think>Let me analyze the question carefully.\n{bad: 1}</think>\n```json\n{"ok":true,"score":9}\n```';
  const parsed = extractJsonFromAiText(thinkRaw);
  assert.deepEqual(parsed, { ok: true, score: 9 });

  // 2. chunkTextForTts splits long sentences cleanly at <= 160 chars
  const longText = 'I really enjoy learning English with my family every morning. We practice reading stories, speaking clearly, and listening to fun songs together after school!';
  const chunks = chunkTextForTts(longText, 80);
  assert.ok(chunks.length >= 2);
  for (const ch of chunks) {
    assert.ok(ch.length > 0 && ch.length <= 80, `chunk exceeded 80 chars: ${ch.length}`);
  }
  assert.equal(typeof stopEnglishSpeech, 'function');

  // 3. studyTutorHelper.js contracts: 4-layer TTS, Groq qwen priority + json_object, multi-page imgObjs
  const tutorHelper = readRepoFile('parent-web/src/utils/studyTutorHelper.js');
  assert.match(tutorHelper, /export function stopEnglishSpeech/);
  assert.match(tutorHelper, /qwen\/qwen3\.8-27b/);
  assert.match(tutorHelper, /response_format:\s*\{\s*type:\s*'json_object'\s*\}/);
  assert.match(tutorHelper, /imgObjs/);
  assert.match(tutorHelper, /normalizeMediaArray/);
  assert.match(tutorHelper, /no-referrer/);
  assert.match(tutorHelper, /srcdoc/);
  assert.match(tutorHelper, /orpheus-v1-english/);
  assert.match(tutorHelper, /en-US-JennyNeural/);
  assert.match(tutorHelper, /translate_tts/);
  assert.match(tutorHelper, /\[Trang /);
  assert.match(tutorHelper, /pageCount/);

  // 4. studyHelper.js contracts: real generateContent ping via x-goog-api-key + fail-fast 401/403
  const studyHelper = readRepoFile('parent-web/src/utils/studyHelper.js');
  assert.match(studyHelper, /x-goog-api-key/);
  assert.match(studyHelper, /generateContent/);
  assert.match(studyHelper, /401\s*\|\|\s*res\.status\s*===\s*403|401\s*\|\|\s*resp\.status\s*===\s*403/);
  assert.match(studyHelper, /discoverOpenRouterVisionModelsLive/);

  // 5. KidTutorPanel.jsx multi-page photo UI & universal TTS handler
  const tutorPanel = readRepoFile('parent-web/src/components/KidTutorPanel.jsx');
  assert.match(tutorPanel, /photoItems/);
  assert.match(tutorPanel, /multiple/);
  assert.match(tutorPanel, /Chụp thêm trang/);
  assert.match(tutorPanel, /Chấm gộp/);
  assert.match(tutorPanel, /handlePlaySample/);
  assert.match(tutorPanel, /azureConfig:\s*azureSpeechConfig/);

  // 6. StudyMediaPlayerActivity.kt enables multi-select gallery picker
  const mediaActivity = readRepoFile('tv-agent/app/src/main/java/com/tvguard/parental/ui/StudyMediaPlayerActivity.kt');
  assert.match(mediaActivity, /EXTRA_ALLOW_MULTIPLE/);
});
