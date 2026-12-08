// test-pdfnative.mjs
import { registerFonts, loadFontData, buildDocumentPDFBytes } from 'pdfnative';
import fs from 'fs';

// 1. تسجيل الخط العربي (تحميل كسول)
registerFonts({
  ar: () => import('pdfnative/fonts/noto-arabic-data.js'),
});

// 2. تحميل بيانات الخط العربي
const arabicFont = await loadFontData('ar');

if (!arabicFont) {
  console.error('❌ فشل تحميل الخط العربي');
  process.exit(1);
}

// 3. بناء المستند مع تمرير الخط في fontEntries
const pdfBytes = buildDocumentPDFBytes({
  title: 'اختبار عربي',
  blocks: [
    { type: 'heading', text: 'شركة توب فارما', level: 1 },
    { type: 'paragraph', text: 'هذا اختبار للنص العربي في pdfnative' },
  ],
  // ✅ هذا هو المفتاح: تمرير الخط مع lang: 'ar'
  fontEntries: [
    { fontData: arabicFont, fontRef: '/F3', lang: 'ar' },
  ],
});

fs.writeFileSync('test-output.pdf', pdfBytes);
console.log('✅ نجح! حجم الملف:', pdfBytes.length, 'بايت');
console.log('📁 تم حفظ الملف: test-output.pdf');