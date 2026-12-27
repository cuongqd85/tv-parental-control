# 🛡️ TV Guard — PROJECT MANIFEST (Đọc File Này Đầu Tiên Khi Mở Phiên Mới)

> **Mục đích:** Giúp cả bạn lẫn AI nắm toàn bộ cấu trúc, phiên bản, đường dẫn chính chủ và quy tắc deploy chỉ trong **1 lần đọc (~10 giây)** — **không phải rà soát lại toàn bộ code và tuyệt đối không deploy nhầm thư mục cũ**.

---

## 1. Đường dẫn Chính Chủ (Single Source of Truth)

| Vai trò | Đường dẫn tuyệt đối | Ghi chú bắt buộc |
| :--- | :--- | :--- |
| **Workspace Code & Build (CHÍNH)** | `F:\Projects\tv-parental-control` | **CHỈ code, build và deploy tại đây!** |
| **Kho lưu trữ Google Drive (MIRROR)** | `G:\My Drive\Ca nhan\Antigravaty\tv-parental-control` | Chỉ dùng để đồng bộ đa máy qua `scripts/sync-workspace.ps1`. Không mở trực tiếp để build. |
| **Bản cũ trong `scratch` (ĐÃ KHÓA)** | `C:\Users\cuong\.gemini\antigravity\scratch\tv-parental-control` | **KHÔNG DÙNG / KHÔNG DEPLOY** (đã gỡ `.firebaserc` & khóa script deploy). |
| **Trung tâm ủng hộ (Support Hub)** | `https://github.com/cuongqd85/support-hub` | Live JSON: `https://cuongqd85.github.io/support-hub/support.config.json` (`ref=control-children`). |

---

## 2. Trạng thái Phiên bản Hiện tại

- **Web 4G PWA (`parent-web`):** `v9.9.0` (`tvguard-pwa-v23`, AI đa nhà cung cấp Groq/Gemini/OpenRouter tự dò model sống + kho Key dùng chung + cảnh báo hết quota & hướng dẫn tự thêm, đọc ảnh Zalo + tự dọn bài theo ngày đi học T2–T5/T6–CN + ngăn Bài cũ 7 ngày)
- **Android TV & Tablet Agent (`tv-agent`):** `v9.9.0-smart-guard` (`versionCode = 20`, hiển thị TV tương phản cao, hiện đầy đủ bài cô giao có tự động cuộn mượt, tự lọc hết hạn theo ngày thực tế, Lịch học thêm & Đồng phục)
- **GitHub Public & Landing Page:** `https://github.com/cuongqd85/tv-parental-control` • `https://cuongqd85.github.io/tv-parental-control/`
- **Firebase Project:** `tv-control-e1d8e` — Hosting: `https://tv-control-e1d8e.web.app` — RTDB Singapore (`asia-southeast1`, gói Spark 0đ)

---

## 3. Bản đồ File Nhanh (Không Cần Quét Toàn Bộ Project)

### A. Web 4G Phụ Huynh (`parent-web/src/`)
| File | Vai trò chính |
| :--- | :--- |
| `App.jsx` | State trung tâm, Firebase listeners nguyên tử (`serverTimestamp()`), topbar (`v9.7.0`, chuông `🔔`, nút `☕`), thanh 4 tab đáy |
| `components/ControlTab.jsx` | Tab **🏠 Điều khiển**: Trạng thái + 3 nút nhanh (`Khóa ngay`/`Giờ học`/`Khóa giải trí`), dòng tóm tắt **📚 Nhắc lịch học trên TV**, **Thời lượng ngày (`Tự do/30–120p`) + dòng gọn Ảnh/Lời Bố Mẹ**, **Khung giờ cấm (Mọi ngày / T2–6 & T7–CN / Từng ngày T2–CN + extraSlots)**, **Zalo / Facebook / Messenger 3 chế độ** |
| `components/StudyTab.jsx` + `utils/studyHelper.js` | Tab **📚 Học tập**: Quản lý số con tùy chọn (1, 2, 3, 4+ bé), chế độ TV **Hiện tất cả các bé / Xoay vòng từng bé**, lịch 3 mốc (**Hôm nay — không gạch bỏ việc quá giờ / Ngày mai + tự sinh đồ cần mang / Ngày kia**), **📷 Chụp ảnh TKB → AI Gemini Vision bóc tách**, **💬 Tách bài tập Zalo**, đồng bộ `family_quotas/{uid}/studyBoard` |
| `components/AppsScheduleTab.jsx` | Tab **📱 Ứng dụng**: Nhóm app theo danh mục, 3 chế độ cho Zalo/Facebook/Messenger, Tổng hạn mức chung TV+Tablet, Giờ học, Phiên mở tạm |
| `components/WarningFilterTab.jsx` | Tab **👨‍👩‍👧 Cảnh báo**: Đổi ảnh & lời Bố/Mẹ, Lọc YouTube Shorts/Kênh/Từ khóa, Nhật ký 50 video gần nhất |
| `components/SettingsTab.jsx` | Tab **⚙️ Cài đặt**: Thiết bị gia đình, Thông báo 2 máy Bố & Mẹ (`ntfy` + PWA), Mật khẩu + **🎲 Tạo nhanh PIN ngẫu nhiên**, Hồ sơ nhiều bé, Hệ sinh thái, Mục nâng cao thu gọn, **Hiển thị phiên bản & ngày giờ cập nhật** |
| `components/DonatePopup.jsx` | Đồng bộ sống từ `cuongqd85/support-hub` (VietQR VCB `UNGHO control-children`, Ko-fi `mrcqd85`, PayPal, GitHub Sponsors) |
| `components/EcosystemCard.jsx` | Liên kết chéo hệ sinh thái gia đình (`khoahoccungcon.pages.dev`) |
| `vite.config.js` | Tự động nhúng `__APP_VERSION__` (từ `package.json`) và `__BUILD_TIME__` (giờ Việt Nam) vào mỗi bản build |
| `public/sw.js` | Service Worker PWA (nhớ tăng `CACHE_NAME` mỗi khi phát hành Web mới) |

### B. Android TV & Tablet (`tv-agent/app/src/main/java/com/tvguard/parental/`)
| File | Vai trò chính |
| :--- | :--- |
| `data/Models.kt` & `PolicyRepository.kt` | Mô hình luật app (`safeChatCallOnly`, giới hạn ngày/cuối tuần), lịch cấm, khóa PIN/D-pad |
| `service/AppMonitorAccessibilityService.kt` | Khóa tức thì (chống Android 15 BAL), chặn Zalo Video/Khám phá/Game & Facebook Reels/Watch/Game khi bật `safeChatCallOnly` |
| `service/GuardForegroundService.kt` | Watchdog phục hồi Trợ năng 5s/lần (chống Lenovo ZUI kill), giám sát dự phòng `UsageStatsManager` |
| `remote/FirebaseCloudSync.kt` | Đồng bộ 2 chiều Firebase RTDB + `lastCommandAck` + lịch từng ngày T2–CN + lắng nghe OTA realtime |
| `util/OtaUpdateManager.kt` | Tự động kiểm tra bản mới qua Firebase RTDB và **GitHub Releases API** (chạy ngay cả ở chế độ Offline LAN/BYOC), tải & cài đặt 1 chạm |
| `remote/LocalControlServer.kt` | Server LAN nội bộ cổng `8787` |

### C. Công cụ Cài đặt, Tài liệu & Pháp lý
- `TVGuard-Setup.bat` + `setup-tool/`: Công cụ cài đặt 1-Click Windows (quét LAN/ADB, cài APK tự cấp quyền, 4 chế độ kết nối + QR offline)
- `scripts/build-community-apk.ps1`: Build 1 file APK bản sạch cộng đồng (tự cất tạm `firebase_config.json` & ảnh gia đình, kiểm tra rò rỉ trong APK rồi khôi phục bản cá nhân)
- `scripts/package-release.ps1`: Đóng gói bộ All-in-One ZIP (tự nhúng kèm APK cộng đồng vào `setup-tool/apk/`)
- `scripts/deploy-web-4g.ps1`: Script deploy **có chốt chặn kiểm tra đúng thư mục chính chủ**, build, deploy `hosting,database` và tự đồng bộ Drive
- `scripts/sync-workspace.ps1`: Đồng bộ 2 chiều `Local ↔ Drive` (bỏ qua `node_modules`/`.gradle`/`build`)
- `HUONG_DAN_TRUC_QUAN.md` + `docs/images/`: Bộ giới thiệu & hướng dẫn trực quan 5 ảnh đã ẩn thông tin riêng tư
- `.github/FUNDING.yml`, `LICENSE`, `PRIVACY_POLICY.md`, `locales/`

---

## 4. Quy trình 1 Lệnh Chuẩn (Chống Nhầm Phiên Bản)

- **Bắt đầu làm việc trên máy mới:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File "G:\My Drive\Ca nhan\Antigravaty\tv-parental-control\scripts\sync-workspace.ps1" -Mode pull
  ```
- **Deploy Web 4G + Rules & Tự đồng bộ lên Drive (CHỈ chạy script này):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File "F:\Projects\tv-parental-control\scripts\deploy-web-4g.ps1"
  ```
- **Mỗi lần sửa xong:** Chỉ cập nhật 3 dòng trong mục **2. Trạng thái Phiên bản** của file này + tăng `version` trong `parent-web/package.json` và `CACHE_NAME` trong `parent-web/public/sw.js`.
