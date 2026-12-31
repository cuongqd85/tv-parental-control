/**
 * ============================================================================
 * TV Guard v11 — Google Apps Script Đồng Bộ Tự Động Dặn Dò Học Thêm (0 VNĐ)
 * ============================================================================
 * Ưu điểm cho mục đích cá nhân / gia đình:
 * - Đọc được 100% file Google Sheet, Google Doc VÀ file Excel (.XLSX) trên Drive
 *   kể cả khi cô giáo chỉ chia sẻ riêng theo email (không bật công khai).
 * - Tự động giữ nguyên toàn bộ hyperlink ảnh/video/PDF trong cột Extra Materials.
 * - Tự động chạy nền mỗi 30 phút (0 VNĐ, không cần bật máy tính), đẩy thẳng lên
 *   Firebase của TV Guard và gửi thông báo sớm về điện thoại qua ntfy.sh / Telegram.
 *
 * HƯỚNG DẪN CÀI ĐẶT NHANH (2 PHÚT — 1 LẦN DUY NHẤT):
 * 1. Vào https://script.google.com -> bấm "Dự án mới".
 * 2. Copy toàn bộ mã trong file này (hoặc bấm nút "🔗 Auto Sheet -> Copy Script đã điền sẵn"
 *    ngay trong tab 📚 Học tập của Web TV Guard 4G để tự động điền sẵn danh sách lớp!).
 * 3. Trong cột bên trái Apps Script, bấm dấu "+" ở mục "Dịch vụ" -> thêm "Drive API (v3)".
 * 4. Điền FIREBASE_API_KEY, FIREBASE_EMAIL, FIREBASE_PASSWORD, FAMILY_UID và link các lớp.
 * 5. Chọn hàm "installTrigger" trên thanh công cụ -> bấm "Chạy" và cấp quyền Google 1 lần.
 */

const CONFIG = {
  FIREBASE_DB_URL: "https://tv-control-e1d8e-default-rtdb.asia-southeast1.firebasedatabase.app",
  FAMILY_UID: "YOUR_FAMILY_UID",
  FIREBASE_API_KEY: "",
  FIREBASE_EMAIL: "",
  FIREBASE_PASSWORD: "",
  NTFY_TOPIC: "",
  MAX_LESSONS_PER_CLASS: 25,
  CHILDREN: [
    {
      id: "child_1",
      name: "Thái Hà",
      avatar: "👧",
      color: "#0284c7",
      commentKeyword: "Thái Hà",
      classes: [
        {
          id: "cls_coral_26",
          name: "Tiếng Anh Coral 2-6",
          sheetUrl: "https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit?gid=386358239#gid=386358239",
          fileId: "YOUR_SHEET_ID",
          gid: "386358239"
        }
      ]
    }
  ]
};

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("syncAllExtraClasses").timeBased().everyMinutes(30).create();
  syncAllExtraClasses();
}

function getFirebaseIdToken_() {
  if (!CONFIG.FIREBASE_API_KEY || !CONFIG.FIREBASE_EMAIL || !CONFIG.FIREBASE_PASSWORD) return "";
  const resp = UrlFetchApp.fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + encodeURIComponent(CONFIG.FIREBASE_API_KEY),
    {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({
        email: CONFIG.FIREBASE_EMAIL,
        password: CONFIG.FIREBASE_PASSWORD,
        returnSecureToken: true
      })
    }
  );
  return JSON.parse(resp.getContentText()).idToken || "";
}

function syncAllExtraClasses() {
  const token = getFirebaseIdToken_();
  const props = PropertiesService.getScriptProperties();
  const resultChildren = [];

  CONFIG.CHILDREN.forEach(child => {
    const outClasses = [];
    (child.classes || []).forEach(cls => {
      if (!cls.fileId || cls.fileId === "YOUR_SHEET_ID") return;
      try {
        const lessons = readClassSpreadsheet_(cls.fileId, cls.gid, child.commentKeyword);
        const latestKey = lessons[0] ? (lessons[0].date + "|" + lessons[0].unit) : "";
        const propKey = "LAST_" + child.id + "_" + cls.id;
        const prevKey = props.getProperty(propKey) || "";
        if (latestKey && latestKey !== prevKey) {
          props.setProperty(propKey, latestKey);
          if (prevKey && CONFIG.NTFY_TOPIC) {
            const note = lessons[0].childComment ? (" — Cô nhắc riêng " + child.name + "!") : "";
            UrlFetchApp.fetch("https://ntfy.sh/" + encodeURIComponent(CONFIG.NTFY_TOPIC), {
              method: "post",
              headers: { "Title": "Dặn dò mới: " + cls.name, "Priority": "high" },
              payload: "Ngày " + lessons[0].date + " (" + lessons[0].unit + ")" + note + "\n" + (lessons[0].viHomework || lessons[0].viSummary || "")
            });
          }
        }
        outClasses.push({
          id: cls.id,
          name: cls.name,
          sheetUrl: cls.sheetUrl,
          sheetGid: String(cls.gid || ""),
          lastSyncAt: Date.now(),
          lessons: lessons.slice(0, CONFIG.MAX_LESSONS_PER_CLASS)
        });
      } catch (e) {
        Logger.log("Lỗi đọc lớp " + cls.name + ": " + e);
      }
    });
    resultChildren.push({
      id: child.id,
      name: child.name,
      avatar: child.avatar,
      color: child.color,
      commentKeyword: child.commentKeyword,
      classes: outClasses
    });
  });

  const payload = { version: 1, updatedAt: Date.now(), children: resultChildren };
  const authQs = token ? ("?auth=" + encodeURIComponent(token)) : "";
  UrlFetchApp.fetch(
    CONFIG.FIREBASE_DB_URL + "/family_quotas/" + CONFIG.FAMILY_UID + "/extraStudy.json" + authQs,
    {
      method: "put",
      contentType: "application/json",
      payload: JSON.stringify(payload)
    }
  );
}

function readClassSpreadsheet_(fileId, gid, childKeyword) {
  let ss = null;
  let tempId = "";
  try {
    ss = SpreadsheetApp.openById(fileId);
  } catch (e) {
    // Tự động chuyển tạm file .XLSX (chỉ xem) sang Google Sheets qua Drive API v3 rồi xóa bản tạm ngay sau khi đọc
    const copy = Drive.Files.copy({ name: "_tvguard_tmp_" + Date.now(), mimeType: MimeType.GOOGLE_SHEETS }, fileId);
    tempId = copy.id;
    ss = SpreadsheetApp.openById(tempId);
  }
  try {
    const sheets = ss.getSheets();
    const targetSheet = sheets.find(s => String(s.getSheetId()) === String(gid)) || sheets[0];
    const lastRow = targetSheet.getLastRow();
    const lastCol = Math.min(targetSheet.getLastColumn(), 12);
    if (lastRow < 2 || lastCol < 2) return [];

    const range = targetSheet.getRange(1, 1, lastRow, lastCol);
    const values = range.getDisplayValues();
    const rich = range.getRichTextValues();

    let headerIdx = 0;
    for (let r = 0; r < Math.min(6, values.length); r++) {
      const joined = values[r].join(" ").toLowerCase();
      if (joined.includes("date") || joined.includes("unit") || joined.includes("homework")) {
        headerIdx = r;
        break;
      }
    }
    const headers = values[headerIdx].map(h => String(h || "").toLowerCase());
    const colOf = (pats, fallback) => {
      const idx = headers.findIndex(h => pats.some(p => h.includes(p)));
      return idx >= 0 ? idx : fallback;
    };
    const cTeacher = colOf(["teacher", "giáo viên"], 0);
    const cUnit = colOf(["unit", "bài"], 1);
    const cDate = colOf(["date", "ngày"], 2);
    const cExtra = colOf(["extra", "material", "video", "link", "tài liệu"], 3);
    const cComment = colOf(["comment", "nhận xét", "student"], 4);
    const cEn = colOf(["lesson content", "english"], 5);
    const cVi = colOf(["vietnamese", "tiếng việt", "nội dung"], 6);

    const lessons = [];
    for (let r = headerIdx + 1; r < values.length; r++) {
      const row = values[r];
      const dateStr = String(row[cDate] || "").trim();
      const unitStr = String(row[cUnit] || "").trim();
      const viRaw = String(row[cVi] || "").trim();
      const enRaw = String(row[cEn] || "").trim();
      const cmtRaw = String(row[cComment] || "").trim();
      if (!dateStr && !unitStr && !viRaw && !enRaw) continue;

      const materials = [];
      const rt = rich[r][cExtra];
      if (rt) {
        rt.getRuns().forEach((run, ri) => {
          const u = run.getLinkUrl();
          const t = String(run.getText() || "").trim();
          if (u) {
            const isVid = /youtube|youtu\.be|mp4|video/i.test(u + " " + t);
            const isImg = /\.png|\.jpg|\.jpeg|\.webp/i.test(t + " " + u);
            materials.push({ id: "m_" + r + "_" + ri, type: isVid ? "video" : isImg ? "image" : "link", title: t || "Tài liệu", url: u, desc: unitStr });
          }
        });
      }
      const extraText = String(row[cExtra] || "").trim();
      if (materials.length === 0 && extraText) {
        const urls = extraText.match(/https?:\/\/\S+/g) || [];
        urls.forEach((u, ui) => {
          materials.push({ id: "u_" + r + "_" + ui, type: /youtube|youtu\.be/i.test(u) ? "video" : "link", title: "Link đính kèm " + (ui + 1), url: u, desc: unitStr });
        });
      }

      const hwMatch = viRaw.match(/BTVN\s*[:\-]\s*([\s\S]+)$/i);
      const viHomework = hwMatch ? hwMatch[1].trim() : "";
      const viSummary = hwMatch ? viRaw.slice(0, hwMatch.index).trim() : viRaw;

      lessons.push({
        id: "row_" + (r + 1),
        teacher: String(row[cTeacher] || "").trim(),
        unit: unitStr.replace(/\s+/g, " "),
        date: dateStr,
        teacherCommentFull: cmtRaw,
        childComment: extractChildSentence_(cmtRaw, childKeyword),
        viSummary: viSummary,
        viHomework: viHomework,
        enContent: enRaw,
        materials: materials,
        createdAt: Date.now() - (values.length - r) * 1000
      });
    }
    return lessons.reverse();
  } finally {
    if (tempId) {
      try { DriveApp.getFileById(tempId).setTrashed(true); } catch (e) {}
    }
  }
}

function extractChildSentence_(text, kw) {
  if (!text || !kw) return "";
  const fold = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const k = fold(kw);
  const parts = String(text).split(/(?<=[.!?;\\n])\s+/);
  const hits = parts.filter(p => fold(p).indexOf(k) >= 0);
  return hits.length ? hits.join(" ") : (fold(text).indexOf(k) >= 0 ? text : "");
}
