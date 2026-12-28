# 📌 PROJECT STATE — TV Guard (TV Parental Control)

> File **Sổ Bàn Giao Sống** gắn liền thư mục dự án trên Google Drive & GitHub. Mọi máy tính và mọi tài khoản Antigravity đọc file này khi vào phiên và cập nhật lại khi chốt phiên — **không phụ thuộc lịch sử chat nội bộ, không cần bật máy cũ**.

- **Mã dự án (Repo):** `tv-parental-control`
- **Phiên bản hiện tại:** `v10.0.0`
- **Phân loại:** App / Gia đình & Android TV
- **GitHub:** https://github.com/cuongqd85/tv-parental-control (nhánh `main`)
- **Đường dẫn làm việc chính:** `F:\Projects\tv-parental-control`
- **Thư mục Google Drive:** `G:\My Drive\Ca nhan\Antigravaty\tv-parental-control`
- **Cập nhật lần cuối:** `2026-12-28 14:25:00 +07:00` bởi máy `DESKTOP-8KDA9M5`
- **Ngữ cảnh chat gần nhất:** Tắt thông báo bằng Remote TV (PIN / Cài trực tiếp), hỗ trợ song ngữ Việt–Anh (TV + Web + Landing), dựng mới 2 video demo 9:16 (VN + EN) và đồng bộ kế hoạch đăng tải KHCC.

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

---

## 🚧 Đang làm dở (In Progress)
- Đã deploy live Web 4G `v10.0.0` (`https://tv-control-e1d8e.web.app`), build & kiểm toán sạch APK Release `v10.0.0` (`1.83 MB`) + All-in-One Setup ZIP `v10.0.0` (`8.12 MB`), deploy Worker `khcc-social-pilot` (`https://khcc-social-pilot.cuongqd.workers.dev`), và đẩy mã nguồn + tag `v10.0.0` lên GitHub.

---

## 🎯 Bước tiếp theo (Next Actions)
- [ ] Đính kèm `TVGuard-v10.0.0-community-release.apk` & `TVGuard-AllInOne-Setup-v10.0.0.zip` vào GitHub Release `v10.0.0` và chạy `scripts/publish-ota.ps1` để kích hoạt Auto-OTA trên TV/Tablet.
- [ ] Theo dõi lịch đăng tự động 2 video mới (`DEMO_TV_Guard_walkthrough_9x16.mp4` VN & `DEMO_TV_Guard_walkthrough_9x16_EN.mp4` EN) trên KHCC Social Pilot & hàng đợi `G:\My Drive\KHCC_Publish_Queue\`.

---

## 🧠 Quyết định kỹ thuật & Lưu ý quan trọng (Decisions & Constraints)
- Luôn chạy `git pull` trước khi sửa code nếu chuyển giữa nhiều máy; chờ biểu tượng Google Drive đồng bộ xong (dấu tích xanh) trước khi tắt máy.
- Không đưa file bí mật (`.env.local`, `secrets/`, `*.jks`, token) vào `PROJECT_STATE.md` hay GitHub.
- Không sử dụng bản cũ: `C:\Users\cuong\.gemini\antigravity\scratch\tv-parental-control`
