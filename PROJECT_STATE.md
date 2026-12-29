# 📌 PROJECT STATE — TV Guard (TV Parental Control)

> File **Sổ Bàn Giao Sống** gắn liền thư mục dự án trên Google Drive & GitHub. Mọi máy tính và mọi tài khoản Antigravity đọc file này khi vào phiên và cập nhật lại khi chốt phiên — **không phụ thuộc lịch sử chat nội bộ, không cần bật máy cũ**.

- **Mã dự án (Repo):** `tv-parental-control`
- **Phiên bản hiện tại:** `v10.1.0`
- **Phân loại:** App / Gia đình & Android TV
- **GitHub:** https://github.com/cuongqd85/tv-parental-control (nhánh `main`)
- **Đường dẫn làm việc chính:** `F:\Projects\tv-parental-control`
- **Thư mục Google Drive:** `G:\My Drive\Ca nhan\Antigravaty\tv-parental-control`
- **Cập nhật lần cuối:** `2026-12-29 12:50:00 +07:00` bởi máy `DESKTOP-8KDA9M5`
- **Ngữ cảnh chat gần nhất:** Khôi phục và thống nhất nhập mã PIN kín dạng vòng tròn phím trên TV (`← 1 | ● 2 | 3 →`) cho cả màn hình khóa và overlay tắt thông báo; loại bỏ các chế độ đặt mật khẩu rườm rà (chỉ còn 1 mã PIN 4–6 số duy nhất); đơn giản hóa tối đa tab Cài đặt Web 4G & TV.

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
- Sạch hoàn toàn tại mốc phát hành chính thức **TV Guard `v10.1.0`** (Web 4G + GitHub Release + Auto-OTA Firebase + GitHub `main` + Google Drive Mirror).

---

## 🎯 Bước tiếp theo (Next Actions)
- [ ] Cập nhật 1 chạm `v10.1.0` trên TV & Tablet qua Auto-OTA (hoặc nút `⬆️ Cập nhật` trên Web 4G `https://tv-control-e1d8e.web.app`).

---

## 🧠 Quyết định kỹ thuật & Lưu ý quan trọng (Decisions & Constraints)
- Luôn chạy `git pull` trước khi sửa code nếu chuyển giữa nhiều máy; chờ biểu tượng Google Drive đồng bộ xong (dấu tích xanh) trước khi tắt máy.
- Không đưa file bí mật (`.env.local`, `secrets/`, `*.jks`, token) vào `PROJECT_STATE.md` hay GitHub.
- Không sử dụng bản cũ: `C:\Users\cuong\.gemini\antigravity\scratch\tv-parental-control`
