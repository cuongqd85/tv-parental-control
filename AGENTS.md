# AGENTS — TV Guard (TV Parental Control)

<!-- ANTI_CONTINUITY_START -->
## 🔄 Quy tắc bàn giao đa máy & đa tài khoản (Antigravity Continuity)
- **Khi bắt đầu phiên làm việc mới:** Luôn đọc `PROJECT_STATE.md` (và `.antigravity/LAST_CHAT_HANDOFF.md` nếu có) trước khi chỉnh sửa mã nguồn. Ưu tiên xử lý mục **`Chỉ đạo mới từ Web / Điện thoại (Cloud Directives)`** và **`Bước tiếp theo (Next Actions)`**.
- **Khi hoàn thành mốc công việc hoặc người dùng nói "chốt phiên" / "bàn giao":** Cập nhật trực tiếp `PROJECT_STATE.md` (Đã làm xong, Đang làm dở, Quyết định kỹ thuật, Bước tiếp theo) kèm ngày giờ và tên máy để mọi máy tính/tài khoản khác mở lên là làm tiếp ngay mà không cần máy cũ bật.
- **Trung tâm điều khiển Web 24/7:** `https://khcc-social-pilot.cuongqd.workers.dev/#hub`
<!-- ANTI_CONTINUITY_END -->

## 📌 Quy tắc kỹ thuật cốt lõi (TV Guard)
- **Định dạng Gemini Key (`AQ.`):** Google AI Studio hiện chỉ cấp key **`AQ.`** (`AIza...` đã lỗi thời). Mọi UI, placeholder, hướng dẫn và thông báo đều ghi **`AQ....`**; luôn gọi Gemini REST bằng header **`x-goog-api-key`** (không dùng `?key=` trên URL) và fail-fast + cache bỏ qua trong phiên khi gặp `401`/`403`.
- **Groq & OpenRouter động:** Luôn tự dò model chat qua `GET /openai/v1/models` (không hardcode `llama-3.3-70b-versatile` / `llama-3.1-8b-instant`), dùng `whisper-large-v3-turbo` cho nghe âm thanh thật miễn phí trong WebView, và tự dò model Vision `:free` trên OpenRouter.
- **Android WebView Micro & Camera:** Giữ đủ `RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS` trong `AndroidManifest.xml`, không mở đồng thời `SpeechRecognition` với `MediaRecorder` trong WebView (`/; wv\)/i`), và không khai báo quyền `CAMERA` khi gọi Camera hệ thống qua `MediaStore.ACTION_IMAGE_CAPTURE` + `FileProvider`.
- **Cô lập rủi ro & Bảo mật cộng đồng:** Tính năng học tập/AI là tiện ích mở rộng tùy chọn (opt-in) — không làm xáo trộn các module lõi khóa/cảnh báo/lọc nội dung đã ổn định (`ControlTab`, `WarningFilterTab`, `AppsScheduleTab`, `SettingsTab`, `LockOverlayActivity`, `PolicyRepository`, `AppMonitorAccessibilityService`, `FirebaseCloudSync`). Tuyệt đối không đưa tên thật học sinh, Google Sheet ID riêng, UID, email hoặc API key lên Git repo công khai hay `kid_study_hubs`.
