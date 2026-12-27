# 📌 PROJECT STATE — TV Guard (TV Parental Control)

> File **Sổ Bàn Giao Sống** gắn liền thư mục dự án trên Google Drive & GitHub. Mọi máy tính và mọi tài khoản Antigravity đọc file này khi vào phiên và cập nhật lại khi chốt phiên — **không phụ thuộc lịch sử chat nội bộ, không cần bật máy cũ**.

- **Mã dự án (Repo):** `tv-parental-control`
- **Phiên bản hiện tại:** `v9.9.1`
- **Phân loại:** App / Gia đình & Android TV
- **GitHub:** https://github.com/cuongqd85/tv-parental-control (nhánh `main`, commit `22dad6c`)
- **Đường dẫn làm việc chính:** `F:\Projects\tv-parental-control`
- **Thư mục Google Drive:** `G:\My Drive\Ca nhan\Antigravaty\tv-parental-control`
- **Cập nhật lần cuối:** `2026-12-28 06:40:00 +07:00` bởi máy `DESKTOP-P8KVU5O`
- **Ngữ cảnh chat gần nhất:** Phiên gần nhất: **Đánh Giá Tính Năng App E-Tivi** (`2026-12-27 08:04`, máy `DESKTOP-P8KVU5O`, 11 bước) — xem chi tiết tại `.antigravity/LAST_CHAT_HANDOFF.md`.

---

## 📥 Chỉ đạo mới từ Web / Điện thoại (Cloud Directives)
<!-- CLOUD_DIRECTIVES_START -->
_(Chưa có chỉ đạo mới từ Web Command Center — có thể thêm 24/7 tại https://khcc-social-pilot.cuongqd.workers.dev/#hub hoặc Telegram `/cmd tv-parental-control <nội dung>`)_
<!-- CLOUD_DIRECTIVES_END -->

---

## ✅ Đã hoàn thành (Completed)
- Phát hành cộng đồng sạch v9.7.0 (APK + Web 4G PWA trên Firebase tv-control-e1d8e.web.app), Auto-OTA GitHub Releases, lịch cấm từng ngày T2–CN, khóa Zalo/FB chế độ chỉ Nhắn & Gọi, đồng bộ DonatePopup từ support-hub.
- **v9.9.1 (27/12/2026 — commit `22dad6c`):** Bổ sung `StudyTab.jsx`, `studyHelper.js`, `StudyBoardOverlayManager.kt`, cập nhật `FirebaseCloudSync.kt` / `GuardForegroundService.kt` / `PolicyRepository.kt` và đồng bộ quy tắc bàn giao `PROJECT_STATE.md` + `AGENTS.md`.

---

## 🚧 Đang làm dở (In Progress)
- Hiện sạch thay đổi theo mốc đóng gói `CP-2026-12-28-01` (sẵn sàng tiếp tục triển khai).

---

## 🎯 Bước tiếp theo (Next Actions)
- [ ] Tiếp tục phát triển/build/deploy DUY NHẤT tại F:\Projects\tv-parental-control (hoặc clone mới từ GitHub trên máy khác); sau khi build dùng scripts/sync-workspace.ps1 để cập nhật bản mirror trên Drive.

---

## 🧠 Quyết định kỹ thuật & Lưu ý quan trọng (Decisions & Constraints)
- Luôn chạy `git pull` trước khi sửa code nếu chuyển giữa nhiều máy; chờ biểu tượng Google Drive đồng bộ xong (dấu tích xanh) trước khi tắt máy.
- Không đưa file bí mật (`.env.local`, `secrets/`, `*.jks`, token) vào `PROJECT_STATE.md` hay GitHub.
- Không sử dụng bản cũ: `C:\Users\cuong\.gemini\antigravity\scratch\tv-parental-control`
