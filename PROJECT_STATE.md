# 📌 PROJECT STATE — TV Guard (TV Parental Control)

> File **Sổ Bàn Giao Sống** gắn liền thư mục dự án trên Google Drive & GitHub. Mọi máy tính và mọi tài khoản Antigravity đọc file này khi vào phiên và cập nhật lại khi chốt phiên — **không phụ thuộc lịch sử chat nội bộ, không cần bật máy cũ**.

- **Mã dự án (Repo):** `tv-parental-control`
- **Phiên bản hiện tại:** `v11.1.0` (`versionCode 24`, `11.1.0-smart-guard`)
- **Phân loại:** App / Gia đình & Android TV
- **GitHub:** https://github.com/cuongqd85/tv-parental-control (nhánh `main`, Release `v11.1.0`)
- **Web 4G PWA Live:** https://tv-control-e1d8e.web.app (`v11.1.0`, `tvguard-pwa-v27`)
- **Đường dẫn làm việc chính:** `F:\Projects\tv-parental-control`
- **Thư mục Google Drive:** `G:\My Drive\Ca nhan\Antigravaty\tv-parental-control`
- **Cập nhật lần cuối:** `2027-01-01 10:05:00 +07:00`
- **Ngữ cảnh chat gần nhất:** Đã hoàn thiện, kiểm thử tự động & phát hành chính thức **`TV Guard v11.1.0`**: (1) Sửa dứt điểm lỗi khóa TV tự tắt sau ~1s (`deviceForceLocked` + `PolicyEngine.shouldDismissLockScreen`), (2) Khôi phục & nâng cấp **Lọc khóa Shorts theo tự chọn** trên cả TV & Tablet + Trang Chính, (3) Sửa lỗi AI Ngữ cảnh ngoài khung giờ, (4) Nâng cấp toàn diện **Tab Học tập — tự động cập nhật Google Sheet (`.XLSX`) / Google Doc (`.DOCX`) không cần cài đặt** (Browser JSONP `headers=0` tự đồng bộ mỗi khi mở tab, lọc tên viết tắt tiếng Việt chống trùng, hỗ trợ nhiều cột video + bảo toàn link đính kèm/dấu `Đã xong`, dán nhanh giữ hyperlink & script `sync-extra-study-xlsx.mjs` đọc thẳng hyperlink `.XLSX`), (5) **15 JUnit test Android + 20 Node regression test + `deploy-web-4g.ps1` có chốt chặn test tự động**.

---

## 📥 Chỉ đạo mới từ Web / Điện thoại (Cloud Directives)
<!-- CLOUD_DIRECTIVES_START -->
_(Chưa có chỉ đạo mới từ Web Command Center — có thể thêm 24/7 tại https://khcc-social-pilot.cuongqd.workers.dev/#hub hoặc Telegram `/cmd tv-parental-control <nội dung>`)_
<!-- CLOUD_DIRECTIVES_END -->

---

## ✅ Đã hoàn thành (Completed)
- **v11.1.0 (01/01/2027 — Đã verify local & build APK sạch, chưa push/deploy):**
  - **Sửa lỗi Khóa TV tự tắt sau 1 giây (`PolicyEngine.kt`, `PolicyRepository.kt`, `LockOverlayActivity.kt`, `AppMonitorAccessibilityService.kt`, `FirebaseCloudSync.kt`, `LocalControlServer.kt`):**
    - Thêm cờ bền vững `device_force_locked` (`isDeviceForceLocked()` / `setDeviceForceLocked()`) được bật khi `LOCK_NOW` / `WARNING_AUTO_LOCK` và chỉ tắt khi phụ huynh mở khóa (`UNLOCK_NOW`, `CLEAN_UNLOCK`, hoặc nhập đúng PIN trên TV).
    - Trích xuất hàm thuần `PolicyEngine.shouldDismissLockScreen(...)`: chặn tuyệt đối việc các sự kiện phụ (`nowPlaying`, sync Firebase, `notifyChanged()`) tự đóng màn khóa.
    - Ngừng gọi `GLOBAL_ACTION_HOME` đồng bộ ngay trước `startActivity(LockOverlayActivity)` trên TV để launcher không đè mất màn khóa; pause toàn bộ âm thanh/video ngay khi khóa.
    - Tránh ghi bản ghi giả `"__DEVICE_SCREEN__"` vào SQLite `policies` khi mở khóa toàn màn hình.
  - **Khôi phục & nâng cấp Lọc khóa Shorts theo tự chọn (TV + Tablet + Web 4G):**
    - Mở rộng `ContentFilterConfig`: `shortMaxSeconds` (0–600s), `shortActionMode` (`LOCK_PIN` | `BACK_SKIP`), `shortTargetApps` (chọn từng app YouTube TV, YouTube, YT Kids, SmartTube/TizenTube, TikTok, Trình duyệt Web).
    - Mở khóa lớp bảo vệ UI Accessibility Shorts cho **cả TV lẫn Tablet** (trước đây bị `if (!isTabletDevice) return` bỏ qua trên TV); chặn TikTok kể cả khi `durationSec == 0`.
    - `WarningFilterTab.jsx`: hiện cảnh báo khi công tắc tổng đang tắt + tự bật khi chọn tùy chọn; thêm ô nhập số giây tự chọn, chọn chế độ `LOCK_PIN` / `BACK_SKIP`, chip chọn app, nút lưu đồng bộ cả nhà.
    - `ControlTab.jsx`: sửa `locked` tính cả `deviceForceLocked`; thêm thẻ bật/tắt nhanh **`🛡️ Lọc khóa Shorts theo tự chọn`** ngay trên Trang Chính kèm link `Tùy chỉnh →`.
  - **Sửa lỗi AI Ngữ cảnh (`PolicyEngine.evaluateAutoContextPure`):** Không còn rơi về nhắc `🌅 Buổi sáng` khi ngoài khung giờ bật; `triggerAutoLockNow()` tôn trọng miễn trừ TV/Thể thao & `kidsYoutubeOnlyAutoLock`.
  - **Nâng cấp Tab `📚 Học tập → 📝 Dặn dò Học thêm` (Cập nhật Google Sheet / `.XLSX` / Google Doc / `.DOCX`):**
    - `extraStudyHelper.js`: hỗ trợ phân tích link Sheet (`#gid=`), Google Doc (`?tab=`), Drive file; thêm bộ parser thuần JS cho bảng HTML (copy từ Sheet/Excel), TSV, CSV, GViz JSON và Google Doc (cả dạng bảng lẫn đoạn văn theo ngày/Unit); `mergeSyncedLessons()` gộp an toàn giữ nguyên dấu `✅ Đã xong` & ghi chú thủ công; `syncClassFromGoogleUrl()` chạy 3 tầng (Apps Script Web App → GViz/CSV công khai → Google Doc HTML/TXT công khai) kèm hướng dẫn thân thiện nếu file riêng tư.
    - `ExtraStudyPanel.jsx`: thêm nút **`🔄 Cập nhật`**, **`📋 Dán Sheet/Doc`** (hộp dán rich HTML giữ nguyên hyperlink + nhập file `.csv/.html/.txt` + xem trước live), **`📺 Chiếu TV`**, sửa lớp/link tại chỗ (`✏️`), đồng bộ tên bé từ TKB, sửa buổi học tại chỗ (`✏️`), và ô lưu URL Apps Script Web App (`.../exec`).
    - `scripts/google-apps-script/ExtraStudySync.gs` & `generatePersonalAppsScript()`: tự điền sẵn `FIREBASE_API_KEY` + `FIREBASE_EMAIL` (chỉ để trống mật khẩu cho an toàn), đọc danh sách lớp trực tiếp từ Firebase (`readLiveExtraStudy_`), hỗ trợ cả `readClassSpreadsheet_` (`.XLSX`/Sheet) và `readClassGoogleDoc_` (`.DOCX`/Doc), gộp bài giữ `done` & `manual` (`mergeLessons_`), sửa regex `extractChildSentence_`, và thêm `doGet(e)` cho đồng bộ tức thì 1 chạm trên điện thoại.
  - **Chốt chặn hồi quy vĩnh viễn (`PolicyEngineRegressionTest.kt`, `parent-web/tests/regression.test.mjs`, `scripts/verify-all.ps1`, `scripts/deploy-web-4g.ps1`):**
    - 15/15 Android JUnit tests PASS (`tests=15 failures=0 errors=0`).
    - 20/20 Node & Contract regression tests PASS (đã gắn chốt chặn tự chạy trước khi deploy Web 4G).
    - `ExtraStudySync.gs` kiểm tra cú pháp OK; thêm `scripts/sync-extra-study-xlsx.mjs` đọc trực tiếp hyperlink XML từ `.XLSX` (không hardcode dữ liệu riêng tư trong repo).
    - Web PWA `v11.1.0` (`sw.js`: `tvguard-pwa-v27`) hỗ trợ tự đồng bộ JSONP `headers=0` khi mở tab Học tập, nút `🔄 Tất cả`, lọc nhiều tên viết tắt tiếng Việt chống trùng.
    - APK Release sạch `release/v11.1.0/TVGuard-v11.1.0-community-release.apk` (`1.84 MB`, `versionCode 24`, SHA-256 `EC0D9A448938843D6BA6051C7740C8F1FF625AB6C91BBA694CC1AA4F5FB15F60`, đã kiểm toán 0 file cá nhân).
- **v11.0.0 (31/12/2026 — máy `DESKTOP-8KDA9M5` — Phát hành chính thức Web 4G + APK Release sạch + Auto-OTA):**
  - **Trang Chính tối giản 4 khối cốt lõi + 5 Tab đáy gọn (`ControlTab.jsx`, `App.jsx`):**
    1. **🤖 AI Tự động theo hoàn cảnh (`AutoContextConfig`, `autoContextHelper.js`, `WarningFilterTab.jsx`):** Nhắc theo khung giờ Sáng (đánh răng/quần áo), Trưa (nghỉ mắt), Chiều (tắm rửa/nấu cơm), Tối (học bài/ngủ sớm), Đêm khuya; **miễn trừ hoàn toàn App TV & Thể thao** (`Live TV`, `VTV Go`, `FPT Play`, `VieON`, `TV360`, `MyTV`, `K+`, `SportzX`, `Spotify`...) & nội dung Thời sự/Thể thao trên YouTube; **chỉ tự tắt khi đang mở YouTube/giải trí trẻ em**.
    2. **⛔ Khóa thiết bị đa máy:** Khóa đồng thời tất cả thiết bị (`LOCK_NOW` đa máy) hoặc chọn khóa riêng từng máy.
    3. **🔓 Mở khóa sạch (`CLEAN_UNLOCK` / `CANCEL_CLEAN_UNLOCK`, `PolicyRepository.isCleanUnlockActive()`):** Khi mở khóa sạch (`30p`/`1g`/`2g`/`Tự do`, cả nhà hoặc từng máy), **tắt hoàn toàn màn hình khóa PIN + cảnh báo Bố/Mẹ + bảng nhắc học tự động + lọc nội dung** (sửa dứt điểm lỗi cảnh báo/bảng học vẫn đè lên khi đã mở khóa).
    4. **⏱️ Tổng thời gian sử dụng Drill-down 3 tầng:** Đồng bộ trực tiếp trạng thái, thời gian, lịch sử xem & phiên mở (`appSessions`) của **toàn bộ thiết bị** → Tổng cả nhà → Ấn từng máy hiện thời gian từng app → Ấn từng app hiện danh sách video/kênh đã xem (+ nút `🚫 Chặn kênh`) hoặc các phiên mở trong ngày.
  - **Tab `📚 Học tập` — Bổ sung `📝 Dặn dò Học thêm` (`ExtraStudyPanel.jsx`, `extraStudyHelper.js`, `scripts/google-apps-script/ExtraStudySync.gs`):**
    - Quản lý riêng **từng cháu**, mỗi cháu gắn nhiều lớp với **link Google Sheet / Google Doc riêng đúng tab lớp (`gid`)** + từ khóa tên con (VD: `Lop_Tieng_Anh.XLSX` của `Thái Hà` / `Khôi`).
    - 2 góc nhìn khoa học: **Mới nhất lên đầu** (tự tô sáng câu nhận xét riêng của con + BTVN + nút Đã xong đồng bộ Bố/Mẹ) & **Kho Video & Tài liệu** theo bài học; mở xem trực tiếp trong **In-App Lightbox** (đóng lại không mất vị trí) + nút **`📺 Phát lên TV`** (`OPEN_STUDY_MEDIA`, miễn cảnh báo 30p).
    - Kèm sẵn **Google Apps Script 0 VNĐ** (`ExtraStudySync.gs` + nút **Copy Script đã điền sẵn** ngay trên Web): đọc xuyên qua cả file `.XLSX`/Sheet chỉ xem chia sẻ riêng email, giữ đủ hyperlink `Extra Materials`, tự đẩy Firebase & báo sớm qua `ntfy`.
  - **Bảng học tập trên TV Fit tĩnh 100% — Không chạy chữ (`StudyBoardOverlayManager.kt`):**
    - Xóa bỏ hoàn toàn cơ chế tự cuộn chạy chữ (`autoScrollRunnable`).
    - Tự co giãn cỡ chữ vừa khít khung hình TV + phân trang tĩnh `Trang 1/N` bằng phím `◀ / ▶`.
    - Cho phép phụ huynh chọn nội dung chiếu trên TV (`tvDisplay.contentScope`): **🏫 Chỉ lời nhắc cô trên trường & TKB** hoặc **📚 Thêm cả Dặn dò Học thêm** (tự ghép từ `family_quotas/{uid}/extraStudy`).
  - **Sửa lỗi & Dọn kỹ thuật:**
    - Sửa bug ghi đè `Bedtime` giữa `ControlTab` & `AppsScheduleTab` (gộp về 1 nguồn duy nhất trong `AppsScheduleTab` đủ lịch từng ngày T2–CN + khung phụ + lá chắn MXH).
    - Xóa trùng lặp tùy chọn Remote Dismiss (chỉ giữ duy nhất trong `Cài đặt → Mã PIN & Remote TV`), xóa file thừa `DpadBuilder.jsx`, và **che sạch 3 API key cũ** trong `.antigravity/LAST_CHAT_HANDOFF.md`.
  - **Đóng gói & Phát hành `v11.0.0`:**
    - Web 4G PWA `v11.0.0` (`63 modules`, `3.47s`, 0 lỗi) đã deploy live tại https://tv-control-e1d8e.web.app.
    - APK Release sạch `TVGuard-v11.0.0-community-release.apk` (`1.84 MB`, `versionCode 23`, SHA-256 `4c62f1e80bdab400e9a7f124d906d16533357128a9de25e3816a01eca28249c7`, đã audit 0 file cá nhân) đã phát hành tại GitHub Release `v11.0.0` và đẩy Auto-OTA lên Firebase RTDB `/app_release/latest`.
- **v10.1.0 (29/12/2026):** Thống nhất 1 mã PIN 4–6 số + Vòng tròn D-Pad PIN kín trên TV + Cài đặt rút gọn 4 mục.
- **v10.0.0 (28/12/2026):** Tắt thông báo bằng Remote TV (PIN / trực tiếp) + Song ngữ Việt–Anh + Video demo 9:16 VN/EN.

---

## 🚧 Đang làm dở (In Progress)
- Sạch hoàn toàn tại mốc phát hành chính thức **TV Guard `v11.1.0`** (Web 4G live + GitHub Release `v11.1.0` + Auto-OTA Firebase + GitHub `main` + Google Drive Mirror).

---

## 🎯 Bước tiếp theo (Next Actions)
- [ ] Cập nhật 1 chạm **`v11.1.0`** trên TV & Tablet qua Auto-OTA (bấm nút `⬆️ Cập nhật` trên Web 4G https://tv-control-e1d8e.web.app hoặc mở TV Guard trên TV/Tablet).
- [ ] Kiểm tra thực tế 2 tính năng vừa sửa: (1) bấm `Khóa toàn bộ` giữ màn khóa cho tới khi mở bằng PIN/Web, (2) thử `Lọc khóa Shorts theo tự chọn` (`LOCK_PIN` và `BACK_SKIP`).
- [ ] Xác nhận tên nhận xét & ghép nối ID 2 bé giữa tab `Dặn dò Học thêm` và tab `TKB` nếu muốn TV Study Board tự hiện chung cả học thêm.

---

## 🧠 Quyết định kỹ thuật & Lưu ý quan trọng (Decisions & Constraints)
- Luôn làm việc/build tại `F:\Projects\tv-parental-control`, sau đó chạy `scripts\sync-workspace.ps1 -Mode push` để mirror sang `G:\My Drive\Ca nhan\Antigravaty\tv-parental-control`.
- Không đưa file bí mật (`.env.local`, `secrets/`, `*.jks`, token, `.antigravity/`) lên GitHub.
- Không sử dụng bản cũ: `C:\Users\cuong\.gemini\antigravity\scratch\tv-parental-control`
