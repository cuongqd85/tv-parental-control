// AI Contextual Auto-Pilot & TV/Sports Exemption Helper — v11.0.0

export const DEFAULT_AUTO_CONTEXT_SLOTS = [
  {
    key: 'morning',
    label: '🌅 Buổi sáng',
    startMinutes: 6 * 60,
    endMinutes: 7 * 60 + 30,
    title: 'Sáng rồi con ơi, chuẩn bị đi học nhé!',
    message: 'Tắt máy đi đánh răng, rửa mặt, thay quần áo và ăn sáng chuẩn bị đi học đúng giờ con nhé!',
    enabled: true
  },
  {
    key: 'noon',
    label: '☀️ Buổi trưa',
    startMinutes: 11 * 60 + 30,
    endMinutes: 13 * 60 + 30,
    title: 'Nghỉ mắt ăn cơm trưa nào con!',
    message: 'Đến giờ ăn trưa và nghỉ mắt rồi — con tắt máy nghỉ ngơi một lát cho khỏe nhé!',
    enabled: true
  },
  {
    key: 'afternoon',
    label: '🌇 Buổi chiều',
    startMinutes: 17 * 60,
    endMinutes: 19 * 60,
    title: 'Chiều rồi, đi tắm rửa & chuẩn bị cơm tối!',
    message: 'Con dừng xem đi tắm rửa sạch sẽ, phụ bố mẹ nấu cơm chuẩn bị bữa tối cùng cả nhà nhé!',
    enabled: true
  },
  {
    key: 'evening',
    label: '🌙 Buổi tối',
    startMinutes: 19 * 60 + 30,
    endMinutes: 21 * 60 + 30,
    title: 'Buổi tối rồi, học bài & đi ngủ sớm nhé!',
    message: 'Con tắt máy vào bàn hoàn thành bài tập cô giao, soạn cặp ngày mai rồi đi ngủ sớm nhé!',
    enabled: true
  },
  {
    key: 'late_night',
    label: '🌃 Đêm khuya',
    startMinutes: 21 * 60 + 30,
    endMinutes: 6 * 60,
    title: 'Khuya rồi, tắt máy đi ngủ ngay con nhé!',
    message: 'Đã quá giờ đi ngủ — con tắt máy ngay để giữ sức khỏe và mai dậy sớm đi học nhé!',
    enabled: true
  }
];

export const DEFAULT_AUTO_CONTEXT = {
  enabled: true,
  exemptTvSports: true,
  kidsYoutubeOnlyAutoLock: true,
  exemptPackages: [],
  slots: DEFAULT_AUTO_CONTEXT_SLOTS
};

export function normalizeAutoContext(raw) {
  if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_AUTO_CONTEXT);
  const rawSlots = Array.isArray(raw.slots)
    ? raw.slots
    : raw.slots && typeof raw.slots === 'object'
      ? Object.values(raw.slots)
      : DEFAULT_AUTO_CONTEXT_SLOTS;
  const rawExempt = Array.isArray(raw.exemptPackages)
    ? raw.exemptPackages
    : raw.exemptPackages && typeof raw.exemptPackages === 'object'
      ? Object.values(raw.exemptPackages)
      : [];

  return {
    enabled: raw.enabled !== false,
    exemptTvSports: raw.exemptTvSports !== false,
    kidsYoutubeOnlyAutoLock: raw.kidsYoutubeOnlyAutoLock !== false,
    exemptPackages: rawExempt.filter(Boolean),
    slots: rawSlots.length > 0
      ? rawSlots.map((s, idx) => ({
          key: s.key || `slot_${idx}`,
          label: s.label || DEFAULT_AUTO_CONTEXT_SLOTS[idx]?.label || 'Khung giờ',
          startMinutes: Number.isFinite(Number(s.startMinutes)) ? Number(s.startMinutes) : 17 * 60,
          endMinutes: Number.isFinite(Number(s.endMinutes)) ? Number(s.endMinutes) : 19 * 60,
          title: String(s.title || ''),
          message: String(s.message || ''),
          enabled: s.enabled !== false
        }))
      : structuredClone(DEFAULT_AUTO_CONTEXT_SLOTS)
  };
}

export function getActiveContextSlotNow(cfg) {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const slots = cfg?.slots || DEFAULT_AUTO_CONTEXT_SLOTS;
  const match = slots.find((s) => {
    if (s.enabled === false) return false;
    if (s.startMinutes <= s.endMinutes) return nowMin >= s.startMinutes && nowMin < s.endMinutes;
    return nowMin >= s.startMinutes || nowMin < s.endMinutes;
  });
  return match || slots[0] || DEFAULT_AUTO_CONTEXT_SLOTS[0];
}
