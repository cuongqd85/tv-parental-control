# 📌 PROJECT STATE — TV Guard (TV Parental Control)

> File **Sổ Bàn Giao Sống** gắn liền thư mục dự án trên Google Drive & GitHub. Mọi máy tính và mọi tài khoản Antigravity đọc file này khi vào phiên và cập nhật lại khi chốt phiên — **không phụ thuộc lịch sử chat nội bộ, không cần bật máy cũ**.

- **Mã dự án (Repo):** `tv-parental-control`
- **Phiên bản hiện tại:** `v10.1.0`
- **Phân loại:** App / Gia đình & Android TV
- **GitHub:** https://github.com/cuongqd85/tv-parental-control (nhánh `main`)
- **Đường dẫn làm việc chính:** `F:\Projects\tv-parental-control`
- **Thư mục Google Drive:** `G:\My Drive\Ca nhan\Antigravaty\tv-parental-control`
- **Cập nhật lần cuối:** `2026-12-31 15:10:00 +07:00` bởi máy `DESKTOP-8KDA9M5`
- **Ngữ cảnh chat gần nhất:** Đã rà soát toàn diện kiến trúc v10.1.0, chạy thử bản mẫu tương tác `v11.0` và **chốt đặc tả triển khai `TV Guard v11.0`** (5 Tab gọn, Màn hình Chính tối giản 4 khối, AI Ngữ cảnh Sáng/Chiều/Tối + Miễn trừ TV/Thể thao, Mở khóa sạch không cảnh báo, Drill-down Tổng thời gian 3 tầng, Dặn dò Học thêm theo từng cháu dùng Google Apps Script đẩy vào Firebase, Bảng TV Fit tĩnh không chạy chữ kèm chọn chế độ hiện trên TV).

---

## 📥 Chỉ đạo mới từ Web / Điện thoại (Cloud Directives)
<!-- CLOUD_DIRECTIVES_START -->
_(Chưa có chỉ đạo mới từ Web Command Center — có thể thêm 24/7 tại https://khcc-social-pilot.cuongqd.workers.dev/#hub hoặc Telegram `/cmd tv-parental-control <nội dung>`)_
<!-- CLOUD_DIRECTIVES_END -->

---

## ✅ Đã hoàn thành (Completed)
- Phát hành cộng đồng sạch v9.7.0 (APK + Web 4G PWA trên Firebase tv-control-e1d8e.web.app), Auto-OTA GitHub Releases, lịch cấm từng ngày T2–CN, khóa Zalo/FB chế độ chỉ Nhắn & Gọi, đồng bộ DonatePopup từ support-hub.
- **v9.9.1 (27/12/2026 — commit `22dad6c`):** Bổ sung `StudyTab.jsx`, `studyHelper.js`, `StudyBoardOverlayManager.kt`, cập nhật `FirebaseCloudSync.kt` / `GuardForegroundService.kt` / `PolicyRepository.kt` và đồng bộ quy tắc bàn giao `PROJECT_STATE.md` + `AGENTS.md`.
- **v10.0.0 (28/12/2026 — máy `DESKTOP-8KDA9M5`):**
  - **Tắt thông báo trên điều khiển TV (`OverlayPinPromptHelper.kt`, `WarningOverlayManager.kt`, `VideoWarningActivity.kt`, `StudyBoardOverlayManager.kt`, `MainActivity.kt`):** Sửa lỗi phím `BACK` bị nuốt focus trên overlay TV; thêm 2 chế độ tắt thông báo bằng Remote TV (`PIN_REQUIRED`: hiện ô nhập mã PIN/D-pad phụ huynh trực tiếp trên overlay TV, và `REMOTE_DIRECT`: tắt trực tiếp bằng `BACK`/`OK`), cho phép cài đặt trực tiếp ngay trên TV (`MainActivity`) hoặc đồng bộ 2 chiều từ Web 4G (`WarningFilterTab`, `StudyTab`, `SettingsTab`).
  - **Song ngữ Việt–Anh (`TvStrings.kt`, `res/values-en/strings.xml`, `parent-web/src/i18n.jsx`, `docs/index.html`):** Nút chuyển nhanh `VI / EN` trên Topbar & Cài đặt Web 4G tự đồng bộ ngôn ngữ xuống TV; hỗ trợ chọn ngôn ngữ trực tiếp trên TV (`Tự động / Tiếng Việt / English`); trang giới thiệu `docs/index.html` song ngữ Việt–Anh v10.0.0.
  - **Kiểm thử build:** `parent-web` (`vite build` v10.0.0) và `tv-agent` (`Gradle 9.6.0 assembleDebug`, `versionCode 21`, `10.0.0-smart-guard`) đều build thành công 0 lỗi.
  - **Video & Đồng bộ kế hoạch đăng tải KHCC:** Cập nhật `software_demo_specs.json`, dựng & qua Quality Gate 2 video 9:16 mới (`DEMO_TV_Guard_walkthrough_9x16.mp4` VN `57.97s` + `DEMO_TV_Guard_walkthrough_9x16_EN.mp4` EN `48.33s`) nhấn mạnh Quản lý con cái, Tự động lên TKB AI & Lời dặn thầy cô Zalo; đồng bộ vào `G:\My Drive\KHCC_Publish_Queue\`, `khoahoc_cung_con/data/software_demo_social_packs.json`, `data/publishing_queue.json`, `tracks/04_tiktok/ready_to_post/`, `release/v10.0.0/`, và cập nhật `social_pilot/src/{seed_data,growth_data,hub_seed}.js`.

- **v10.1.0 (29/12/2026 — máy `DESKTOP-8KDA9M5`):**
  - **Khôi phục & thống nhất Vòng tròn D-Pad PIN kín trên TV (`OverlayPinPromptHelper.kt`, `LockOverlayActivity.kt`, `PolicyRepository.kt`, `Models.kt`):**
    - Khôi phục đầy đủ giao diện nhập số dạng phím vòng tròn (`↑↓ đổi hàng` • `← 1 | ● 2 | 3 →`, `← 4 | ● 5 | 6 →`, `← 7 | ● 8 | 9 →`, `● 0`, không sáng ô số chống nhìn lén) ngay trong `OverlayPinPromptHelper.kt` (khi tắt cảnh báo Bố/Mẹ và Bảng Học tập trên TV bằng Remote) và mở thẳng trên `LockOverlayActivity.kt` (không bắt nhập chuỗi mũi tên lớp 1 nữa).
    - Tối ưu thống nhất chỉ còn **1 kiểu mật khẩu duy nhất: Mã PIN 4–6 chữ số** (`AuthMode.PIN_ONLY`, `stealthPinEnabled = true`); xóa toàn bộ 4 chế độ chọn mật khẩu phức tạp & bàn phím tự ghi chuỗi mũi tên khỏi `SettingsTab.jsx`, `AppDetailModal.jsx`, `MainActivity.kt`, `dialog_password_setup.xml` và `dashboard.html` (vẫn giữ tương thích ngược nếu máy cũ từng để `DPAD_ONLY`).
  - **Đơn giản hóa tối đa phần Cài đặt (`SettingsTab.jsx`):** Rút gọn từ 5 nhóm / 10 mục + 4 form kỹ thuật xuống chỉ còn **1 thẻ gọn 4 mục cốt lõi** (`Thiết bị gia đình`, `Mã PIN & Remote TV`, `Báo khi con mở máy`, `Đăng xuất`), loại bỏ các mục trùng lặp với Topbar (Ngôn ngữ, Ủng hộ) và ẩn kín các công cụ phụ (Nhật ký, Hồ sơ, Telegram/FCM/OTA) sau nút nhỏ `Mở rộng & Nhật ký ▾` ở chân trang.
  - **Phát hành chính thức `v10.1.0`:**
    - Web 4G PWA `v10.1.0` đã deploy lên Firebase Hosting (`https://tv-control-e1d8e.web.app`).
    - APK Release sạch `TVGuard-v10.1.0-community-release.apk` (`1.83 MB`, `versionCode 22`, SHA-256 `c4bc6f81c4d6398f34302706f1a2526d25cd6c2f9b8097d88e36487c19205bc3`, đã audit 0 file cá nhân) đã phát hành tại GitHub Release `v10.1.0` và đẩy Auto-OTA lên Firebase RTDB `/app_release/latest`.

---

## 🚧 Đang làm dở (In Progress)
- **Đã chốt thiết kế & đặc tả `TV Guard v11.0` (31/12/2026 — máy `DESKTOP-8KDA9M5`):**
  - Chốt **bố cục 5 Tab đáy gọn:** `🏠 Chính` · `📚 Học tập` *(mục 1: Dặn dò Học thêm, mục 2: TKB & Bảng TV)* · `📱 Ứng dụng` · `🤖 AI & Lọc` · `⚙️ Cài đặt`.
  - **Trang Chính tối giản 4 khối cốt lõi + dải phụ:**
    1. `🤖 AI Tự động theo hoàn cảnh`: Sáng (đánh răng/quần áo), Chiều (tắm rửa/nấu cơm), Tối (học bài/đi ngủ sớm); **miễn trừ hoàn toàn app TV/Thể thao/Người lớn** (`Live TV`, `VTV Go`, `FPT Play`, `VieON`, `TV360`, `MyTV`, `SportzX`...) & video Thời sự/Thể thao trên YouTube; **chỉ tự tắt khi đang xem YouTube/nội dung trẻ em**.
    2. `⛔ Khóa thiết bị`: Khóa toàn bộ tất cả máy hoặc chọn khóa từng máy.
    3. `🔓 Mở khóa sạch`: Khi mở khóa (`30p`/`1g`/`2g`/`Tự do`, cả nhà hoặc từng máy) **không hiện cảnh báo Bố/Mẹ, không hiện bảng nhắc học, không lọc chặn** (bổ sung `silentUnlockUntilMs` trong `PolicyRepository.kt`, `AppMonitorAccessibilityService.kt`, `GuardForegroundService.kt`).
    4. `⏱️ Tổng thời gian sử dụng (Drill-down 3 tầng)`: Tổng cả nhà hôm nay → Ấn vào từng máy hiện thời gian từng ứng dụng → Ấn vào từng ứng dụng hiện nội dung cụ thể (video + kênh + giờ xem + nút Chặn kênh cho YouTube/TikTok; các phiên mở app trong ngày cho Game/app khác).
  - **Tab `📚 Học tập` → Mục 1 `📝 Dặn dò Học thêm` (Hướng cá nhân 0 VNĐ: Google Apps Script đẩy thẳng vào Firebase gia đình):**
    - Quản lý riêng cho **từng cháu**; **cho phép dán link Google Sheet / Google Doc riêng của từng cháu theo từng lớp (đúng `sheet`/`gid`)** + từ khóa tên con (VD: `Coral 2-6.XLSX` của `Thái Hà`, `Khôi`).
    - Tự động đọc dòng mới nhất lên đầu, giữ nguyên toàn bộ hyperlink ảnh/video/PDF trong cột `Extra Materials`, highlight câu nhận xét có tên con, gom **Kho Video & Tài liệu theo cây `Unit → Week → Lesson`**, xem trực tiếp trong Lightbox (đóng lại không mất vị trí) + nút `📺 Phát lên TV`, và báo sớm về điện thoại khi cô đăng bài mới.
  - **Hiển thị lời dặn trên TV (`StudyBoardOverlayManager.kt`):**
    - **Fit tĩnh 100%, bỏ hoàn toàn cơ chế tự cuộn chạy chữ (`autoScrollRunnable`)**, tự co giãn cỡ chữ & phân trang tĩnh `Trang 1/2` bằng phím `←/→`.
    - **Cho phép chọn nội dung hiển thị trên TV:** (a) *Chỉ hiện lời nhắc của cô trên trường & Thời khóa biểu*, hoặc (b) *Hiện cả lời nhắc trên trường + Thời khóa biểu + Dặn dò Học thêm*.
  - **Sửa lỗi kỹ thuật cần làm kèm:** Sửa bug ghi đè `Bedtime` giữa `ControlTab` & `AppsScheduleTab` (gộp về 1 chỗ duy nhất), gộp tùy chọn Remote Dismiss về duy nhất `Cài đặt`, xóa `DpadBuilder.jsx` dư, và **xóa/che 3 API key cũ bị lộ trong `.antigravity/LAST_CHAT_HANDOFF.md`**.

---

## 🎯 Bước tiếp theo (Next Actions)
- [ ] **Đợt 1 (`TV Guard v11.0` cốt lõi — làm tại `F:\Projects\tv-parental-control`):**
  - Thiết kế lại `ControlTab.jsx` & `App.jsx` (5 Tab đáy gọn, đồng bộ trạng thái tất cả thiết bị cho Drill-down 3 tầng, Khóa toàn bộ/từng máy, Mở khóa sạch, AI Tự động theo hoàn cảnh).
  - Nâng cấp `tv-agent`: `silentUnlockUntilMs` (Mở khóa sạch), bộ máy AI Ngữ cảnh Sáng/Chiều/Tối + Miễn trừ TV/Thể thao + Nhận diện YouTube trẻ em, và viết lại `StudyBoardOverlayManager.kt` dạng **Fit tĩnh 100% không chạy chữ** có tùy chọn *Chỉ trường + TKB* hoặc *Kèm Học thêm*.
  - Sửa bug ghi đè `Bedtime`, dọn mã thừa & che 3 key cũ trong `.antigravity/LAST_CHAT_HANDOFF.md`.
- [ ] **Đợt 2 (`Dặn dò Học thêm` tự động từ Google Sheet/Doc theo từng cháu):**
  - Viết script **Google Apps Script** (0 VNĐ, đọc được cả file `.XLSX`/Sheet/Doc chia sẻ riêng qua email + giữ nguyên hyperlink `Extra Materials`) tự quét 15–30 phút/lần đẩy vào Firebase `family_quotas/{uid}/extraStudy` và gửi cảnh báo khi có bài mới.
  - Xây dựng giao diện **Dặn dò Học thêm** trong `StudyTab.jsx` (quản lý từng cháu + dán link Sheet/lớp riêng, mới nhất lên đầu, highlight tên con, Kho Video theo Unit + Lightbox xem tại chỗ + Phát lên TV).
- [ ] Build, kiểm thử, deploy Web 4G Firebase + APK Release `v11.0.0` + Auto-OTA + chạy `scripts\sync-workspace.ps1 -Mode push` mirror sang Drive.

---

## 🧠 Quyết định kỹ thuật & Lưu ý quan trọng (Decisions & Constraints)
- Luôn chạy `git pull` trước khi sửa code nếu chuyển giữa nhiều máy; chờ biểu tượng Google Drive đồng bộ xong (dấu tích xanh) trước khi tắt máy.
- Không đưa file bí mật (`.env.local`, `secrets/`, `*.jks`, token) vào `PROJECT_STATE.md` hay GitHub.
- Không sử dụng bản cũ: `C:\Users\cuong\.gemini\antigravity\scratch\tv-parental-control`
