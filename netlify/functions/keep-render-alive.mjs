/**
 * @file keep-render-alive.mjs
 * @description
 * Netlify Scheduled Function — إبقاء Render مستيقظاً خلال ساعات العمل.
 *
 * ✅ v1.0 (2026-11-21)
 *
 * - كل 10 دقائق (أقل من مهلة النوم 15 دقيقة + هامش أمان 5 دقائق).
 * - يعمل فقط 06:00–22:00 السودان (UTC+2) = 04:00–20:00 UTC.
 * - خارج الساعات: يتخطى الـ Ping (لا يستهلك حصة Render).
 * - الرابط الفعلي: https://app-1-g1vm.onrender.com/api/
 *
 * ⚠️ ملاحظة:
 * - الـ /api/ root يُرجع 404 لأن كل المسارات تحت /api/<resource>.
 *   الـ 404 مقبول تماماً — الهدف هو إيقاظ السيرفر، لا الحصول على 200.
 * - إذا أُنشئ /api/health لاحقاً → غيّر الرابط إليه (أنظف + 200).
 */

export default async () => {
  const RENDER_URL = 'https://app-1-g1vm.onrender.com/api/';

  const now = new Date();
  const utcHour = now.getUTCHours();

  // 06:00–22:00 السودان (UTC+2) = 04:00–20:00 UTC
  const isWorkHours = utcHour >= 4 && utcHour < 20;

  if (!isWorkHours) {
    console.log(`⏸ خارج ساعات العمل (UTC ${utcHour}:00) — تخطي الـ Ping`);
    return new Response('Skipped (off-hours)', { status: 200 });
  }

  try {
    const response = await fetch(RENDER_URL, {
      method: 'GET',
      headers: { 'User-Agent': 'netlify-keep-alive/1.0' },
    });
    console.log(`✅ Pinged Render: ${response.status} at ${now.toISOString()}`);
    return new Response('OK', { status: 200 });
  } catch (error) {
    console.error('❌ Ping failed:', error.message);
    return new Response('Error', { status: 500 });
  }
};

export const config = {
  schedule: '*/10 * * * *',
};