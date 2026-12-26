# TV Guard — Tóm tắt Bàn giao Đa Máy tính (Handoff Summary)

> ⚡ **Đọc nhanh trong 10 giây:** Xem bản đồ file, chốt chặn chống deploy nhầm và lệnh 1 chạm tại **[`PROJECT_MANIFEST.md`](./PROJECT_MANIFEST.md)** trước khi bắt đầu bất kỳ phiên làm việc mới nào!

- **Phiên bản hiện tại:** Web 4G **`v9.7.0`** (`tvguard-pwa-v19`, tự hiển thị ngày giờ build) • Android APK **`v9.7.0-smart-guard`** (`versionCode = 17`, bản sạch cộng đồng + Auto-OTA GitHub Releases)
- **Cập nhật lần cuối:** 2026-12-26
- **Firebase Project:** `tv-control-e1d8e` (`https://tv-control-e1d8e.web.app`, RTDB Singapore `asia-southeast1`, gói Spark 0 VNĐ)
- **Support Hub (Single Source of Truth):** `https://cuongqd85.github.io/support-hub?ref=control-children`

---

## 0. Nâng cấp bản Web & Android v9.7.0 (`tvguard-pwa-v19` • `versionCode = 17`)
- **Build 1 file APK bản sạch cộng đồng (`TVGuard-v9.7.0-community-release.apk`) & Tự động cập nhật (Auto-OTA GitHub Releases):**
  - `scripts/build-community-apk.ps1` tự động cất tạm `firebase_config.json` và 2 ảnh chân dung Bố/Mẹ cá nhân trước khi build `assembleRelease`, tự kiểm tra nội dung file ZIP bên trong APK (đảm bảo 0% dữ liệu riêng tư), rồi khôi phục nguyên vẹn thư mục cá nhân cục bộ.
  - `OtaUpdateManager.kt` tự động gọi **GitHub Releases API** (`cuongqd85/tv-parental-control/releases/latest`) làm nguồn Auto-OTA dự phòng/độc lập. Bất cứ khi nào mở app TV Guard trên TV/Tablet (kể cả chế độ Offline LAN hoặc tự dùng Cloud riêng), nếu GitHub có bản Release mới hơn, hộp thoại **Cập nhật 1 chạm** tự hiện ra để tải & cài đặt ngay.
  - Bổ sung lưu trữ & đánh giá lịch cấm **từng ngày Thứ 2 → Chủ nhật (`CUSTOM_DAYS`)** bản địa trong Android (`Models.kt`, `PolicyRepository.kt`, `FirebaseCloudSync.kt`).
  - Đóng gói sẵn APK sạch vào bộ `TVGuard-AllInOne-Setup-v9.7.0.zip` và xuất bản song song lên GitHub Release + Trang giới thiệu GitHub Pages (`https://cuongqd85.github.io/tv-parental-control/`).
- **Đưa tính năng chính lên đầu & tối giản trang `🏠 Điều khiển`:** Nhóm Trạng thái + 3 nút nhanh lên đầu, gộp dòng gọn **`💌 Kèm ảnh & lời Bố/Mẹ khi hết giờ`** ngay dưới thẻ Thời lượng xem ngày (`🔓 Tự do | 30p | 45p | 60p | 90p | 120p`) thay vì tách khối to gây rối mắt.
- **Mở rộng chế độ 3 nút cho Facebook (giống hệt Zalo & Messenger):** `✅ Tự do` | `💬 Chặn Reels/Video` (hoặc `💬 Chỉ Nhắn & Gọi`) | `⛔ Khóa hẳn` trên cả `ControlTab` và `AppsScheduleTab`.
- **Khung giờ cấm từng ngày (Thứ 2 → Chủ nhật):** Hỗ trợ đủ 3 chế độ (`Mọi ngày` / `T2–6 & T7–CN` / `Từng ngày`) song song với `extraSlots`.
- **Hiển thị phiên bản & ngày giờ cập nhật tự động:** Nhúng tự động từ `vite.config.js` (`__APP_VERSION__` + `__BUILD_TIME__` theo giờ Việt Nam) trên thanh tiêu đề & chân trang Cài đặt; thêm nút **`🎲 Tạo nhanh PIN ngẫu nhiên`**.
- **Đồng bộ 100% với `cuongqd85/support-hub`:** Cập nhật `DonatePopup.jsx` + `.github/FUNDING.yml` + `TVGuard-Setup.bat` lấy cấu hình sống từ `support.config.json`.
- **Chốt chặn chống deploy nhầm:** Khóa thư mục bản cũ trong `scratch` và thêm kiểm tra an toàn vào `scripts/deploy-web-4g.ps1` (tự build → deploy `hosting,database` → tự đồng bộ Google Drive).

---

## 1. Những nâng cấp trọng tâm trong bản v9.6.0-smart-guard (`versionCode = 16`)
- **Sửa triệt để lỗi Tablet đóng mở lại Facebook vẫn vào được (Android 15 + Lenovo ZUI):**
  - Thêm `android:excludeFromRecents="true"` cho `MainActivity` để trình dọn RAM `ZuiMemoryCleaner_Recents` không force-stop TV Guard và không xóa quyền Trợ năng khi dọn Đa nhiệm.
  - Bổ sung quyền `WRITE_SECURE_SETTINGS` + **Watchdog tự phục hồi Trợ năng (5 giây/lần)** & **giám sát dự phòng `UsageStatsManager` (1 giây/lần)** trong `GuardForegroundService.kt`.
  - Giữ vòng lặp `ticker` retry + `GLOBAL_ACTION_HOME` trong `AppMonitorAccessibilityService.kt` để Android 15 BAL không bao giờ làm lọt app bị khóa.
- **Tách riêng 3 chế độ cho Zalo & Messenger (`✅ Tự do` / `💬 Chỉ Nhắn & Gọi` / `⛔ Khóa hẳn`):**
  - Thêm trường `safeChatCallOnly` (`DB_VERSION = 5`) đồng bộ 2 chiều giữa Android và Web 4G (`tvguard-pwa-v15`), đặt ngay trên thẻ Zalo ở trang chủ `🏠 Điều khiển` và thẻ Zalo/Messenger trong `📱 Ứng dụng`.
  - Ở chế độ **`💬 Chỉ Nhắn & Gọi`**: cho phép mở Zalo, nhắn tin, gọi thoại & gọi video bình thường (kể cả trong Giờ học / hết giờ chung / khi chặn nhóm MXH), đồng thời tự động chặn **Zalo Video, Khám phá, Nhật ký, Mini App & Game** và bật ngược về tab **Tin nhắn** mà không bao giờ khóa mất chức năng nhắn tin & gọi điện.
- **APK v9.6.0 (1.92 MB):** `release/v9.6.0/TVGuard-v9.6.0-release.apk` (`SHA-256`: `4df7605216428acd8953212e6777255996e7ff7be9119dc566cfbdb6fd9eec0d`).

## 1a. Nâng cấp bản v9.5.0-smart-guard (`versionCode = 15`)
- **Tách biệt hoàn toàn Hiện ảnh/lời Bố Mẹ (Nhắc nhở) ↔ Khóa máy / Khóa app (không chồng chéo):**
  - **Loại trừ lẫn nhau ở tầng cửa sổ:** Khi màn hình khóa PIN (`LockOverlayActivity`) mở lên, mọi overlay ảnh Bố/Mẹ tự động tắt và hủy timer tự khóa; ngược lại, khi máy đang ở màn hình khóa PIN thì không vẽ đè ảnh Bố/Mẹ lên trên.
  - **Mặc định tách riêng (`autoLockAfterSeconds = 0`):** Nút **Hiện Bố ngay / Hiện Mẹ ngay** chỉ là lời nhắc trực quan, không tự động khóa cứng app sau 60 giây trừ khi phụ huynh chủ động bật tùy chọn tự khóa trong Cài đặt cảnh báo.
  - **Hủy timer tự khóa an toàn:** Mọi hành động đóng lời nhắc (nút trên màn hình, phím Back, hay nút từ xa trên điện thoại) đều hủy triệt để `cancelPendingAutoLock()` (vá lỗi trước đây dù bé đã bấm tắt vẫn bị khóa bất ngờ sau 60 giây).
- **Thêm chức năng Tắt lời Bố/Mẹ mà vẫn tiếp tục chạy app đang mở:**
  - Trên **TV & Tablet**: Nút **`▶ Tắt lời Bố/Mẹ & tiếp tục`** luôn mở khóa sau thời gian đọc ngắn (hỗ trợ cả `0s` tắt ngay) — đóng bảng ảnh Bố/Mẹ mà **giữ nguyên app đang chạy bên dưới, không văng về Home**, đồng thời tự động phát tiếp video/nhạc (`MediaContentMonitorService.resumePausedVideo()` + `KEYCODE_MEDIA_PLAY`) nếu TV Guard đã tự tạm dừng trước đó. Nút **`🏠 Tắt app đi học bài`** tách riêng cho trường hợp muốn tắt về màn hình chính.
  - Trên **Web 4G điện thoại (`tvguard-pwa-v14`)**: Bổ sung nút **`▶ Tắt lời Bố/Mẹ & tiếp tục chạy app`** (`DISMISS_VIDEO_WARNING` với `resumeApp: true, goHome: false`) và nút phụ **`🏠 Về Home`** khi đang hiện cảnh báo.
- **Tự động hóa Setup Trợ năng Tablet (Android 13/14 Restricted Settings):**
  - Thêm bộ cài 1 chạm `scripts/setup-tablet.ps1` + `release/v9.5.0/CAI_DAT_NHANH_TABLET.bat`: tự dò Tablet qua USB / Wireless Debugging mDNS, cài APK v9.5.0, mở khóa `ACCESS_RESTRICTED_SETTINGS` (Android 13/14), bật `AppMonitorAccessibilityService`, `Overlay`, `Usage Stats`, `NotificationListener`, và đưa vào Doze Whitelist.
  - Bổ sung cơ chế fallback cho lệnh `LOCK_NOW` trên thiết bị lỡ bị tắt Trợ năng + hướng dẫn trực tiếp trong `OnboardingActivity`.
- **Các lỗi kiểm toán đã vá trong v9.5.0:**
  - Vá lỗi lưu khung giờ ngủ ở tab `AppsScheduleTab` làm mất danh sách `extraSlots` (khung giờ cấm bổ sung).
  - Vá lỗi thông báo mở app / xin thêm giờ trên Tablet vẫn ghi cứng `"TV"` thay vì tên thiết bị thực tế.
  - Dùng `ContextCompat.registerReceiver(..., RECEIVER_EXPORTED)` trong `GuardForegroundService` để an toàn tuyệt đối trên Android 14 (`targetSdk = 34`).
  - Chuẩn hóa CORS header và thêm endpoint `/api/warning/dismiss` trong `LocalControlServer`.
- **APK v9.5.0 (1.92 MB):** `release/v9.5.0/TVGuard-v9.5.0-release.apk` (`SHA-256`: `350c37737687f604b5d7a82b86285cb6b196da8ded50e5af1629a345574bce26`).

## 1b. Lịch sử nâng cấp v9.0.0 – v9.4.0
- **Sửa dứt điểm lỗi điều khiển điện thoại ↔ TV & Tablet (P0):**
  - **Sửa Race Condition `updatedAt`:** Toàn bộ lệnh lưu cấu hình trên `parent-web` nay ghi nguyên tử 1 lần (`update()` multi-path), đồng thời `FirebaseCloudSync.kt` kiểm tra fingerprint thay đổi thực tế theo nhánh — hết tình trạng TV/Tablet bỏ qua ảnh Bố/Mẹ hoặc luật mới lưu.
  - **Hiển thị xuyên nền bất chấp Android 10–14 BAL (`WarningOverlayManager.kt`):** Khi thiết bị có quyền Hiển thị đè (`Overlay`), cảnh báo Cinema 2 cột Bố/Mẹ được vẽ trực tiếp bằng `WindowManager` (`TYPE_APPLICATION_OVERLAY`), không bao giờ bị hệ điều hành chặn ngầm trên Tablet/TV; fallback qua `AccessibilityService`.
  - **Phản hồi thực thi thật (`lastCommandAck`):** TV & Tablet gửi xác nhận thành công hoặc báo thiếu quyền cụ thể về lại điện thoại ngay lập tức.
  - **Tạm dừng âm thanh/video toàn thiết bị:** Mở rộng `MediaContentMonitorService.pauseActiveVideo()` cho mọi app đang phát + fallback `KEYCODE_MEDIA_PAUSE`.
- **Cảnh báo Toàn bộ TV / Tablet + Nhắc con ngay 1 chạm:**
  - Bộ đếm độc lập chạy khi màn hình sáng, hỗ trợ 3 phạm vi: **🌐 Toàn bộ TV/Tablet (Mặc định)** (đếm mọi app, Game, Web, IPTV, Live TV/Home — tùy chọn miễn trừ app 📚 Học tập), **🎮 Mọi app Giải trí**, và **🎬 Chỉ app Video**.
  - Nút **📣 Nhắc con ngay** trên trang chủ điện thoại: chọn nhanh Bố/Mẹ + câu mẫu (*Ra ăn cơm*, *Đi học bài*, *Nghỉ mắt*, *Đi ngủ ngay*) hoặc tự gõ → bung ảnh Bố/Mẹ trực tiếp lên TV/Tablet ngay lập tức.
  - **Ảnh Bố/Mẹ dùng chung cả nhà (`family_quotas/{uid}/parentPhotos`):** Tải ảnh 1 lần tự đồng bộ cho cả TV & Tablet.
  - Nút **⛔ Khóa máy ngay** khóa được cả khi đang ở màn hình Home (`__DEVICE_SCREEN__`).
  - Nút **👁️ Thử cảnh báo Bố/Mẹ** trực tiếp ngay trên app TV/Tablet (`MainActivity`).
- **Tái cấu trúc giao diện Web 4G gọn đẹp (từ 6 tab rối → 4 tab di động):**
  - Tách `App.jsx` (3.856 dòng) thành các module gọn sạch: `ControlTab`, `AppsScheduleTab`, `WarningFilterTab`, `SettingsTab`, `AppDetailModal`, `WeeklyStatsPanel`, `DpadBuilder`, `utils/helpers.js`.
  - Thanh chuyển thiết bị dạng nút gạt 1 chạm (`📺 TV` / `📱 Tablet`) + Bottom Navigation 4 tab (`🏠 Điều khiển`, `📱 Ứng dụng`, `👨‍👩‍👧 Cảnh báo`, `⚙️ Cài đặt`).
  - Thu gọn toàn bộ thông số kỹ thuật (Nhật ký sự kiện, Telegram Bot, FCM VAPID, Phát hành OTA) vào mục `🛠️ Cài đặt nâng cao` đóng mặc định.
- **Cập nhật v9.4.0-smart-guard (`versionCode = 14`):**
  - **Thông báo mở TV & Tablet cho cả 2 máy Bố & Mẹ (chung 1 tài khoản):**
    - Web 4G lắng nghe **đồng thời toàn bộ thiết bị** trong gia đình (`TV` + `Tablet`), bổ sung chuông **`🔔`** đếm thông báo chưa đọc trên thanh tiêu đề (bấm để xem danh sách các lần mở máy & chuyển nhanh sang thiết bị đó) và dòng báo lần mở gần nhất ngay trên tab `🏠 Điều khiển` (`tvguard-pwa-v13`).
    - Android agent bắt chính xác `ACTION_SCREEN_ON`, `ACTION_USER_PRESENT` (mở khóa Tablet), `ACTION_BOOT_COMPLETED` (khởi động TV), hàng đợi sự kiện chờ kết nối mạng (`pendingEvents`), dùng đúng tên thiết bị thân thiện (`TV Phòng Khách`, `Tablet Xiaoxin Pad`).
    - Hỗ trợ đẩy thông báo **nền 0đ ngay cả khi khóa màn hình / tắt trình duyệt cho cả điện thoại Bố và Mẹ** qua kênh gia đình **`ntfy.sh`** (chỉ nhập 1 mã kênh trên app `ntfy` miễn phí CH Play / App Store) hoặc **Telegram nhóm chung 2 vợ chồng** — lưu 1 lần tự đồng bộ xuống cả TV & Tablet.
  - **APK v9.4.0 (1.92 MB):** `release/v9.4.0/TVGuard-v9.4.0-release.apk` (`SHA-256`: `aaf17be891f1b271e7951af8af8f2de00be224ec0cca7534902b7c6c94e76a17`).
- **Cập nhật v9.3.0-smart-guard (`versionCode = 13`):**
  - **Web 4G trên điện thoại tự động cập nhật giao diện (`tvguard-pwa-v12`):** Service Worker tự kiểm tra bản mới mỗi lần mở/quay lại app (`visibilitychange`) và tự reload gọn khi bản mới kích hoạt; bổ sung banner **`⬆️ Có bản mới — Cập nhật ngay`** 1 chạm ngay đầu trang `🏠 Điều khiển` và nút `⬆️ Đẩy cài ngay` trong Cài đặt.
  - **TV & Tablet kiểm tra OTA ngay khi mở app + hỗ trợ lệnh đẩy từ xa (`INSTALL_UPDATE`):** Bỏ giới hạn chờ 24 giờ trong `MainActivity`, bổ sung lắng nghe realtime `/app_release/latest` trong `FirebaseCloudSync.kt` và hàm `downloadAndInstallFromBackground()` trong `OtaUpdateManager.kt` (tải qua `DownloadManager`, xác thực `SHA-256`, mở trình cập nhật Android kèm phản hồi `lastCommandAck`).
  - **Bộ công cụ & Hướng dẫn OTA miễn phí qua GitHub Releases:** Bổ sung `scripts/publish-ota.ps1` (tự đọc version, tính SHA-256, tùy chọn upload qua `gh` CLI và đẩy `/app_release/latest`) và tài liệu 2 phút `HUONG_DAN_OTA_GITHUB.md`.
  - **APK v9.3.0 (1.92 MB):** `release/v9.3.0/TVGuard-v9.3.0-release.apk` (`SHA-256`: `4967c75de41fa7ff052745047bfd58bb07fe72ab0feeaa302793996e17bf37bc`).
- **Cập nhật v9.2.0-smart-guard:**
  - Sửa triệt để lỗi mở khóa trên Tablet nhảy vào màn hình Setup TV Guard (tách `taskAffinity=""` + `singleInstance` cho `LockOverlayActivity` & tự về màn hình Home).
  - **Tự động khóa TV/Tablet sau 1 phút cảnh báo** (mặc định 60 giây, chỉnh được `Tắt / 30s / 1p / 2p / 5p`; bấm `✕ Tắt cảnh báo` trên điện thoại sẽ hủy luôn bộ đếm tự khóa).
  - **Chế độ 💬 An toàn Zalo, Messenger & Facebook:** Cho nhắn tin & gọi điện/video call (bảo vệ tuyệt đối cuộc gọi qua `MODE_IN_COMMUNICATION`), tự động chặn Zalo Video, Reels, Watch & Game tích hợp.
  - Đưa **⏱️ Số phút xem/ngày (toàn thiết bị)** và **🌙 Khung giờ cấm (hỗ trợ nhiều khung trong ngày)** lên thẳng trang **`🏠 Điều khiển`** trên điện thoại + thiết kế lại màn hình **`MainActivity`** trên TV & Tablet với 4 thẻ điều khiển nhanh và ẩn tên gói kỹ thuật.
- **Cập nhật v9.1.0-smart-guard:**
  - Thêm nút **✕ Tắt cảnh báo từ xa** (`DISMISS_VIDEO_WARNING`) + đồng bộ trạng thái `warningVisible` trực tiếp từ TV/Tablet lên điện thoại.
  - Đơn giản hóa trang `🏠 Điều khiển`: 2 nút **1 chạm trực tiếp** (`Hiện Bố ngay` / `Hiện Mẹ ngay`, dùng ngay ảnh & lời đã cấu hình, không mở form rườm rà) + công tắc **Bật/Tắt nhanh nhắc định kỳ** + 3 nút khóa thông minh + giao diện 1 tay gọn đẹp.
  - Chuyển cấu hình Gradle sang Groovy chuẩn (`settings.gradle`, `build.gradle`, `app/build.gradle`) tránh lỗi cache Kotlin-DSL.
  - **APK v9.1.0 (1.91 MB):** `release/v9.1.0/TVGuard-v9.1.0-release.apk` (`SHA-256`: `27c2812fc6dffd064c45d035c10622a9789ea2b14ddd6231474dd9ce1c045323`).
- **Thành phẩm đã build & deploy sẵn:**
  - **Web 4G + RTDB Rules:** Đã triển khai trực tiếp lên https://tv-control-e1d8e.web.app (PWA cache `tvguard-pwa-v9`).
  - **APK Android TV & Tablet:** `release/v9.0.0/TVGuard-v9.0.0-release.apk` (**1.91 MB**, ký chính thức, nhúng sẵn ảnh Bố/Mẹ mặc định).
  - **SHA-256:** `4b538b7cce368779c0eac657432b1ac9008bd0475d7ab8b2d88b5067306eed86`

---

## 2. Quy trình cài đặt lên TV & Tablet (~30 giây)
1. **Cài lên TV TCL (1-Click trên máy tính cùng Wi-Fi):**
   - Mở `release\v9.0.0\` → **nhấp đúp `CAI_DAT_NHANH_O_NHA.bat`** → bấm `Enter` (IP mặc định `192.168.1.8`, tự cài `TVGuard-v9.0.0-release.apk` và cấp đủ quyền).
2. **Cài lên Máy tính bảng (Tablet):**
   - Mở ứng dụng **Google Drive** trên Tablet → `Ca nhan/Antigravaty/tv-parental-control/release/v9.0.0/` → chạm **`TVGuard-v9.0.0-release.apk`** → **Cài đặt / Cập nhật**.
   - Mở TV Guard trên Tablet, kiểm tra 2 quyền quan trọng đều **BẬT**: **Trợ năng (Accessibility)** và **Hiển thị đè (Overlay)** (bấm nút `👁️ Thử cảnh báo Bố/Mẹ` ngay trên Tablet để kiểm chứng).
3. **Kiểm tra trên điện thoại (4G/Wi-Fi):**
   - Mở https://tv-control-e1d8e.web.app (kéo xuống làm mới 1 lần để nhận giao diện v9) → bấm **📣 Nhắc con ngay** ở tab **🏠 Điều khiển** hoặc vào tab **👨‍👩‍👧 Cảnh báo** bấm **👨 Thử Bố / 👩 Thử Mẹ**.

---

## 3. Quy trình làm việc tối ưu & đồng bộ đa máy tính
- **Nguyên tắc vàng:** **KHÔNG mở trực tiếp thư mục `G:\My Drive\...` làm workspace để build**, vì Google Drive ảo dễ gây chậm, lỗi lock file (`EBADF`) và đồng bộ nhầm hàng chục nghìn file `node_modules` / `.gradle` / `build`.
- **Cấu trúc tối ưu:**
  - **Google Drive (`G:\My Drive\Ca nhan\Antigravaty\tv-parental-control`)** = Kho lưu trữ sạch (chỉ chứa mã nguồn, `release/`, `parent-web/dist`, `keystore.properties`, `release.keystore`).
  - **Ổ cục bộ nhanh (`F:\Projects\tv-parental-control` hoặc `C:\Dev\tv-parental-control`)** = **Active Workspace** để mở trong Antigravity, chỉnh code, chạy Vite & Gradle cực nhanh.
- **Lệnh đồng bộ giữa các máy (đã sửa lỗi PowerShell 5.1):**
  - Khi sang máy mới / trước khi code:
    ```powershell
    powershell -ExecutionPolicy Bypass -File "G:\My Drive\Ca nhan\Antigravaty\tv-parental-control\scripts\sync-workspace.ps1" -Mode pull
    ```
  - Sau khi code & build xong:
    ```powershell
    powershell -ExecutionPolicy Bypass -File "F:\Projects\tv-parental-control\scripts\sync-workspace.ps1" -Mode push
    ```
    *(Thêm `-CleanLocal` nếu muốn xóa bản cục bộ sau khi đẩy lên Drive xong.)*
