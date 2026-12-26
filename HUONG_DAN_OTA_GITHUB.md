# Hướng dẫn tự động cập nhật OTA miễn phí bằng GitHub Releases (2 phút)

Vì Firebase Hosting gói miễn phí (Spark 0đ) không cho tải lên file `.apk`, bạn dùng **GitHub Releases** (hoàn toàn miễn phí, băng thông không giới hạn, HTTPS chuẩn, không cần thẻ ngân hàng) để lưu file APK.

Sau khi làm xong 1 lần, từ các bản sau bạn **không cần cắm ADB / máy tính vào TV hay Tablet nữa**:
- **Điện thoại (Web 4G)**: tự động cập nhật giao diện mới mỗi khi mở app.
- **TV TCL & Tablet Xiaoxin Pad**: tự phát hiện bản mới ngay khi mở app (hoặc bạn bấm 1 chạm **`⬆️ Cập nhật ngay`** ngay trên điện thoại 4G).

---

## Bước 1: Tạo kho chứa APK miễn phí (chỉ làm 1 lần)

1. Đăng nhập [github.com](https://github.com) → bấm dấu **`+`** góc trên phải → **New repository**.
2. Đặt tên kho, ví dụ: `tv-guard-releases`.
3. Chọn **Public** *(bắt buộc Public để TV và Tablet tải APK trực tiếp không cần đăng nhập; kho này chỉ chứa file APK đã biên dịch, hoàn toàn không chứa mật khẩu hay mã nguồn bí mật)*.
4. Bấm **Create repository**.

---

## Bước 2: Tải file APK mỗi khi có bản mới (30 giây)

1. Trong kho `tv-guard-releases`, bấm mục **Releases** (cột phải) → **Create a new release** (hoặc **Draft a new release**).
2. Điền:
   - **Tag**: `v9.3.0` *(trùng tên phiên bản)*
   - **Release title**: `TV Guard v9.3.0`
3. Kéo thả file APK vào ô **Attach binaries**:
   - `release\v9.3.0\TVGuard-v9.3.0-release.apk`
4. Bấm **Publish release**.
5. Chuột phải vào file `TVGuard-v9.3.0-release.apk` vừa đăng → **Copy link address** (link có dạng `https://github.com/<tên-của-bạn>/tv-guard-releases/releases/download/v9.3.0/TVGuard-v9.3.0-release.apk`).

---

## Bước 3: Phát hành OTA xuống toàn bộ TV & Tablet (10 giây)

Chọn **1 trong 2 cách**:

### Cách A — Chạy 1 dòng lệnh tự tính SHA-256 & phát hành (Khuyên dùng)
```powershell
powershell -ExecutionPolicy Bypass -File "F:\Projects\tv-parental-control\scripts\publish-ota.ps1" `
  -ApkUrl "https://github.com/<TEN_GITHUB>/tv-guard-releases/releases/download/v9.3.0/TVGuard-v9.3.0-release.apk" `
  -Changelog "Tu dong kiem tra OTA, day cap nhat 1 cham tu dien thoai"
```
*(Nếu đã cài GitHub CLI `gh`, chỉ cần truyền `-GithubRepo "<TEN_GITHUB>/tv-guard-releases"` — script tự upload APK lên GitHub Releases + tính SHA-256 + đẩy lên Firebase trong 1 lệnh!)*

### Cách B — Nhập trực tiếp trên điện thoại 4G
1. Mở [https://tv-control-e1d8e.web.app](https://tv-control-e1d8e.web.app) → tab **⚙️ Cài đặt** → mở **🛠️ Cài đặt nâng cao & Kỹ thuật** → mục **⬆️ Phát hành OTA APK**.
2. Dán **Link APK HTTPS** từ GitHub Releases + mã **SHA-256** (từ file `HANDOFF_SUMMARY.md`) → bấm **🚀 Phát hành**.

---

## Cách cập nhật trên TV & Tablet sau khi phát hành

- **Từ điện thoại 4G**: Mở tab **🏠 Điều khiển** → thấy thẻ xanh **`⬆️ Có bản mới v...`** → bấm **`⬆️ Cập nhật ngay`**.
- **Hoặc trực tiếp trên TV / Tablet**: Mở app **TV Guard** → tự hiện hộp thoại có bản mới → bấm **Cập nhật ngay**.
- TV/Tablet tự tải APK, kiểm tra chữ ký **SHA-256** chống giả mạo, rồi hiện cửa sổ **Cập nhật** của Android — chỉ cần bấm **Cập nhật** 1 lần là xong (lần đầu Android hỏi quyền *Cài đặt ứng dụng không xác định* cho TV Guard thì gạt bật 1 lần duy nhất).
