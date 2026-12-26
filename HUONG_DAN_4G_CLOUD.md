# Hướng dẫn Vận hành & Triển khai TV Guard v8.0 (TV TCL + Tablet • 0 VNĐ)

Hệ thống **TV Guard v8.0** gồm **TV Agent** (Android TV TCL & Máy tính bảng Android) và **Parent Web PWA** (điều khiển từ xa qua 4G/5G), vận hành miễn phí 100% trên **Firebase Spark Plan** kết hợp **Telegram Bot** (tùy chọn).

---

## 1. Cấu hình Firebase (Spark Plan — 0 VNĐ/tháng)
1. Vào [Firebase Console](https://console.firebase.google.com) → chọn project `tv-control-e1d8e` (hoặc tạo project mới).
2. **Build → Authentication:**
   - Bật **Email/Password** (cho tài khoản phụ huynh trên Web 4G).
   - Bật **Anonymous** (cho TV/Tablet tự xác thực ngầm không cần gõ mật khẩu).
3. **Build → Realtime Database (Singapore `asia-southeast1`):**
   - Triển khai file bảo mật mới [firebase/database.rules.json](firebase/database.rules.json) (đã phân quyền chặt theo nhánh `state`/`config`/`commands`, khóa cứng quyền OTA `app_release/adminUid` và bắt buộc `https://`).
   - *Lưu ý:* Web Push chạy nền qua Cloud Functions (`functions/`) yêu cầu gói Blaze; nếu giữ gói **Spark 0 VNĐ**, dùng **PWA Foreground Push** + **Telegram Bot** hoàn toàn miễn phí!

---

## 2. Triển khai Parent Web 4G & Database Rules
Chạy script PowerShell từ thư mục dự án:
```powershell
.\scripts\deploy-web-4g.ps1
```
Script sẽ tự động build `parent-web/dist` (đã tích hợp icon PNG cho iPhone/Android PWA & hợp nhất 1 Service Worker `/sw.js`) và đẩy đồng thời cả **Hosting** lẫn **Realtime Database Rules** lên `https://tv-control-e1d8e.web.app`.

---

## 3. Cài đặt APK lên TV TCL & Tablet
- **TV TCL (qua ADB Wi-Fi):**
  ```powershell
  .\scripts\deploy-tcl.ps1 -TvIp 192.168.1.8
  ```
  Script tự ưu tiên cài bản `app-release.apk` (nhẹ ~1.8 MB, đã nén ProGuard), cấp đủ 4 quyền (Accessibility, Usage Stats, Overlay, NotificationListener cho MediaSession).
- **Máy tính bảng (Tablet):** Cài file `tv-agent\app\build\outputs\apk\release\app-release.apk`, mở app làm theo màn hình hướng dẫn 1 chạm (bật Trợ năng, Usage Stats, Overlay, Chống gỡ Device Admin, và Quyền thông báo lọc nội dung).
- **Cấu hình ký bản Release (bảo mật):** Mật khẩu keystore được tách ra file cục bộ `tv-agent/keystore.properties` (không đưa lên Git) hoặc truyền qua biến môi trường `TVGUARD_STORE_PASSWORD` / `TVGUARD_KEY_PASSWORD`.

---

## 4. Các nâng cấp mới trong v8.0.0-cinema-guard
- **Bảo mật (P0):**
  - Phân quyền RTDB theo nhánh con, xóa mã ghép nối 1 lần sau khi ghép thành công, tự động xóa `telegramBotToken` khỏi RTDB sau khi TV lưu cục bộ.
  - OTA bắt buộc `https://` + hỗ trợ xác minh toàn vẹn `SHA-256` trước khi cài APK.
  - Chống dò mã PIN/D-pad (sai 5 lần khóa 30s + gửi cảnh báo) trên TV/Tablet và Web LAN (khóa 60s + chặn `CORS *`).
- **Chống lách luật & Hiệu năng:**
  - Tự động tạm dừng đếm giờ & cảnh báo khi tắt màn hình (`ACTION_SCREEN_OFF`).
  - Mở rộng chống lách luật Trợ năng/Gỡ app cho cả **Android TV** và chống **Split-Screen / PiP** trên Tablet.
  - Sửa lỗi treo 5 giây khi gửi tiếng Việt lên Web LAN (`LocalControlServer`).
  - Đưa đồng bộ Cloud + SQLite ra background thread, giới hạn 50 sự kiện tải về và tự dọn sự kiện cũ trên RTDB.
- **Cảnh báo xem Video Cinema 2 cột — Tách riêng Bố & Mẹ:**
  - Hỗ trợ 2 hồ sơ riêng **Bố (`DAD`)** và **Mẹ (`MOM`)** hoặc **Luân phiên Bố ↔ Mẹ** (`ALTERNATE`), khung chân dung đứng 3:4, ảnh Bố hiện lời Bố nói, ảnh Mẹ hiện lời Mẹ nói.
  - 3 bảng màu dịu mắt & **tự động leo thang** (Lần 1: Tối ấm Hổ phách → Lần 2 / còn ≤ 5 phút: Đỏ rượu vang trầm; tùy chọn Kem ấm Ban ngày cho Tablet) kèm thanh tiến độ thời gian xem hôm nay.
