# 📌 PROJECT STATE — TV Guard (TV Parental Control)

> File **Sổ Bàn Giao Sống** gắn liền thư mục dự án trên Google Drive & GitHub. Mọi máy tính và mọi tài khoản Antigravity đọc file này khi vào phiên và cập nhật lại khi chốt phiên — **không phụ thuộc lịch sử chat nội bộ, không cần bật máy cũ**.

- **Mã dự án (Repo):** `tv-parental-control`
- **Phiên bản hiện tại:** `v11.0.0` (`versionCode 23`, `11.0.0-smart-guard`)
- **Phân loại:** App / Gia đình & Android TV
- **GitHub:** https://github.com/cuongqd85/tv-parental-control (nhánh `main`, Release `v11.0.0`)
- **Web 4G PWA Live:** https://tv-control-e1d8e.web.app
- **Đường dẫn làm việc chính:** `F:\Projects\tv-parental-control`
- **Thư mục Google Drive:** `G:\My Drive\Ca nhan\Antigravaty\tv-parental-control`
- **Cập nhật lần cuối:** `2026-12-31 16:30:00 +07:00` bởi máy `DESKTOP-8KDA9M5`
- **Ngữ cảnh chat gần nhất:** Đã triển khai hoàn chỉnh, đóng gói, phát hành live & đẩy Auto-OTA bản nâng cấp lớn **`TV Guard v11.0.0`**: 5 Tab tối giản, Trang Chính 4 khối cốt lõi (AI Ngữ cảnh Sáng/Chiều/Tối miễn trừ TV/Thể thao, Khóa toàn bộ/từng máy, Mở khóa sạch không cảnh báo, Drill-down Tổng thời gian 3 tầng), Dặn dò Học thêm quản lý riêng từng cháu + dán link Google Sheet/lớp riêng + Google Apps Script 0đ, và Bảng học tập TV Fit tĩnh 100% không chạy chữ có chọn chế độ hiển thị.

---

## 📥 Chỉ đạo mới từ Web / Điện thoại (Cloud Directives)
<!-- CLOUD_DIRECTIVES_START -->
_(Chưa có chỉ đạo mới từ Web Command Center — có thể thêm 24/7 tại https://khcc-social-pilot.cuongqd.workers.dev/#hub hoặc Telegram `/cmd tv-parental-control <nội dung>`)_
<!-- CLOUD_DIRECTIVES_END -->

---

## ✅ Đã hoàn thành (Completed)
- **v11.0.0 (31/12/2026 — máy `DESKTOP-8KDA9M5` — Phát hành chính thức Web 4G + APK Release sạch + Auto-OTA):**
  - **Trang Chính tối giản 4 khối cốt lõi + 5 Tab đáy gọn (`ControlTab.jsx`, `App.jsx`):**
    1. **🤖 AI Tự động theo hoàn cảnh (`AutoContextConfig`, `autoContextHelper.js`, `WarningFilterTab.jsx`):** Nhắc theo khung giờ Sáng (đánh răng/quần áo), Trưa (nghỉ mắt), Chiều (tắm rửa/nấu cơm), Tối (học bài/ngủ sớm), Đêm khuya; **miễn trừ hoàn toàn App TV & Thể thao** (`Live TV`, `VTV Go`, `FPT Play`, `VieON`, `TV360`, `MyTV`, `K+`, `SportzX`, `Spotify`...) & nội dung Thời sự/Thể thao trên YouTube; **chỉ tự tắt khi đang mở YouTube/giải trí trẻ em**.
    2. **⛔ Khóa thiết bị đa máy:** Khóa đồng thời tất cả thiết bị (`LOCK_NOW` đa máy) hoặc chọn khóa riêng từng máy.
    3. **🔓 Mở khóa sạch (`CLEAN_UNLOCK` / `CANCEL_CLEAN_UNLOCK`, `PolicyRepository.isCleanUnlockActive()`):** Khi mở khóa sạch (`30p`/`1g`/`2g`/`Tự do`, cả nhà hoặc từng máy), **tắt hoàn toàn màn hình khóa PIN + cảnh báo Bố/Mẹ + bảng nhắc học tự động + lọc nội dung** (sửa dứt điểm lỗi cảnh báo/bảng học vẫn đè lên khi đã mở khóa).
    4. **⏱️ Tổng thời gian sử dụng Drill-down 3 tầng:** Đồng bộ trực tiếp trạng thái, thời gian, lịch sử xem & phiên mở (`appSessions`) của **toàn bộ thiết bị** → Tổng cả nhà → Ấn từng máy hiện thời gian từng app → Ấn từng app hiện danh sách video/kênh đã xem (+ nút `🚫 Chặn kênh`) hoặc các phiên mở trong ngày.
  - **Tab `📚 Học tập` — Bổ sung `📝 Dặn dò Học thêm` (`ExtraStudyPanel.jsx`, `extraStudyHelper.js`, `scripts/google-apps-script/ExtraStudySync.gs`):**
    - Quản lý riêng **từng cháu**, mỗi cháu gắn nhiều lớp với **link Google Sheet / Google Doc riêng đúng tab lớp (`gid`)** + từ khóa tên con (VD: `Coral 2-6.XLSX` của `Thái Hà` / `Khôi`).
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
- Sạch hoàn toàn tại mốc phát hành chính thức **TV Guard `v11.0.0`** (Web 4G live + GitHub Release `v11.0.0` + Auto-OTA Firebase + GitHub `main` + Google Drive Mirror).

---

## 🎯 Bước tiếp theo (Next Actions)
- [ ] Cập nhật 1 chạm **`v11.0.0`** trên TV & Tablet qua Auto-OTA (bấm nút `⬆️ Cập nhật` trên Web 4G https://tv-control-e1d8e.web.app hoặc mở TV Guard trên TV/Tablet).
- [ ] Trong tab **`📚 Học tập → 📝 Dặn dò Học thêm`**: bấm **`⚙️ Lớp & Link Sheet`** dán link Google Sheet `Coral 2-6.XLSX` (đúng `gid`) cho từng bé → bấm **`🔗 Auto Sheet → 📋 Copy Script đã điền sẵn`** dán vào https://script.google.com và bấm Chạy `installTrigger` 1 lần để tự động đồng bộ bài mới & báo sớm 24/7 (0 VNĐ).
- [ ] Trải nghiệm thực tế trên điện thoại & TV (Mở khóa sạch, AI Ngữ cảnh miễn trừ TV/Thể thao, Drill-down 3 tầng, Bảng TV Fit tĩnh) để ghi nhận tinh chỉnh nhỏ cho `v11.1` (nếu có).

---

## 🧠 Quyết định kỹ thuật & Lưu ý quan trọng (Decisions & Constraints)
- Luôn làm việc/build tại `F:\Projects\tv-parental-control`, sau đó chạy `scripts\sync-workspace.ps1 -Mode push` để mirror sang `G:\My Drive\Ca nhan\Antigravaty\tv-parental-control`.
- Không đưa file bí mật (`.env.local`, `secrets/`, `*.jks`, token, `.antigravity/`) lên GitHub.
- Không sử dụng bản cũ: `C:\Users\cuong\.gemini\antigravity\scratch\tv-parental-control`
