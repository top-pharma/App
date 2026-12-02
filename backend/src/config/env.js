/**
 * @file env.js
 * @description
 * تحميل والتحقق من كل متغيرات البيئة في مكان واحد.
 *
 * ✅ v24.1 (2026-11-30) — إصلاح ESM:
 * - استبدال require('node:fs') بـ import fs (كان يفشل صامتاً في nodemon)
 * - دعم البيئات المتعددة: development / production / test
 * - ترتيب أولوية التحميل: .env.local > .env.[mode] > .env
 * - تحقق صارم من أسرار JWT (64 حرفاً على الأقل)
 * - حماية من تشغيل production بأسرار placeholder
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// ─────────────────────────────────────────────────────────────
// 1) تحديد مسار جذر الـ backend بشكل مستقل عن cwd
// ─────────────────────────────────────────────────────────────
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(__dirname, '../..');

// ─────────────────────────────────────────────────────────────
// 2) تحديد الوضع (mode) — من process.env.NODE_ENV فقط
//    (لا نخمّن أبداً — الافتراضي 'development' آمن للتطوير)
// ─────────────────────────────────────────────────────────────
const MODE = process.env.NODE_ENV || 'development';

const ENV_FILE_BY_MODE = {
  development: '.env.development',
  production: '.env.production',
  test: '.env.test',
};

const modeFile = ENV_FILE_BY_MODE[MODE];
const modePath = modeFile ? path.join(BACKEND_ROOT, modeFile) : null;
const localPath = path.join(BACKEND_ROOT, '.env.local');
const basePath = path.join(BACKEND_ROOT, '.env');

// ─────────────────────────────────────────────────────────────
// 3) تحميل الملفات بالترتيب (الأولوية: .env.local > mode > .env)
//    - ملف الـ mode يُحمَّل أولاً (override: false)
//    - ثم .env.local بـ override: true ليتجاوز الكل
//    - ثم .env كـ fallback إن لم يوجد mode file
// ─────────────────────────────────────────────────────────────
const loadedFiles = [];

if (modePath && fs.existsSync(modePath)) {
  dotenv.config({ path: modePath, override: false });
  loadedFiles.push(path.basename(modePath));
} else if (fs.existsSync(basePath)) {
  dotenv.config({ path: basePath, override: false });
  loadedFiles.push('.env');
}

if (fs.existsSync(localPath)) {
  dotenv.config({ path: localPath, override: true });
  loadedFiles.push('.env.local');
}

// ─────────────────────────────────────────────────────────────
// 4) المخطط (Schema)
// ─────────────────────────────────────────────────────────────
const PLACEHOLDER_PATTERNS = [
  /^CHANGE_ME/i,
  /^change_me/i,
  /^your[_-]?secret/i,
  /^placeholder/i,
  /^<.*>$/,
  /_PLACEHOLDER_/i,
];

const isPlaceholder = (value) =>
  typeof value === 'string' && PLACEHOLDER_PATTERNS.some((re) => re.test(value));

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    API_PREFIX: z.string().startsWith('/').default('/api'),

    MONGODB_URI: z
      .string()
      .min(1, 'MONGODB_URI مطلوب. راجع .env.example.')
      .refine(
        (value) => value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'),
        'MONGODB_URI يجب أن يبدأ بـ mongodb:// أو mongodb+srv://'
      ),

    JWT_ACCESS_SECRET: z
      .string()
      .min(64, 'QNK6S7jYKF4NlzeIMJniDImjmP6ge03ruxP4YJlCJ8FAfDmpNTa42tF4YAKfHWn2')
      .refine((v) => !isPlaceholder(v), 'JWT_ACCESS_SECRET لا يزال placeholder. ولّد سراً حقيقياً.'),
    JWT_REFRESH_SECRET: z
      .string()
      .min(64, 'cOm87S8pWMaywCQMlPbfoqHFRw3jv8ZVK9jeqO1NKXmp6rMGJNb7rO2FwjOJdptH')
      .refine((v) => !isPlaceholder(v), 'JWT_REFRESH_SECRET لا يزال placeholder. ولّد سراً حقيقياً.'),
    JWT_ACCESS_EXPIRES_IN: z.string().default('8h'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),

    BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),

    CORS_ORIGIN: z
      .string()
      .min(1, 'CORS_ORIGIN مطلوب.')
      .default('http://localhost:5173')
      .transform((value) =>
        value.split(',').map((origin) => origin.trim()).filter(Boolean)
      ),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(100),

    EMAIL_HOST: z.string().default('smtp.ethereal.email'),
    EMAIL_PORT: z.coerce.number().int().positive().default(587),
    EMAIL_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    EMAIL_USER: z.string().default(''),
    EMAIL_PASS: z.string().default(''),
    EMAIL_FROM: z.string().default('Pharma System <noreply@pharma-system.local>'),

    FRONTEND_URL: z.string().url().default('http://localhost'),

    SESSION_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().positive().default(30),
    AUDIT_LOG_TTL_DAYS: z.coerce.number().int().positive().default(365),
    BACKUP_DIR: z.string().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (/Top-Pharma-dev/i.test(data.MONGODB_URI)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['MONGODB_URI'],
          message: 'MONGODB_URI يشير إلى قاعدة تطوير (Top-Pharma-dev) في وضع production!',
        });
      }

      const hasNonLocal = data.CORS_ORIGIN.some(
        (o) => !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(o)
      );
      if (!hasNonLocal) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGIN'],
          message: 'CORS_ORIGIN في الإنتاج يجب أن يحتوي على IP السيرفر (وليس localhost فقط).',
        });
      }

      if (/ethereal/i.test(data.EMAIL_HOST) && (data.EMAIL_USER || data.EMAIL_PASS)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['EMAIL_HOST'],
          message: 'EMAIL_HOST يشير إلى Ethereal مع بيانات اعتماد في الإنتاج. استخدم SMTP حقيقي.',
        });
      }
    }

    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET يجب أن يختلف عن JWT_ACCESS_SECRET.',
      });
    }
  });

// ─────────────────────────────────────────────────────────────
// 5) التحقق
// ─────────────────────────────────────────────────────────────
const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => ` - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');

  console.error(
    `❌ فشل التحقق (mode=${MODE}, files=${loadedFiles.join(', ') || 'none'}):\n${issues}`
  );
  process.exit(1);
}

// ─────────────────────────────────────────────────────────────
// 6) التصدير
// ─────────────────────────────────────────────────────────────
export const env = Object.freeze(parsed.data);
export const isProduction = () => env.NODE_ENV === 'production';
export const isDevelopment = () => env.NODE_ENV === 'development';
export const isTest = () => env.NODE_ENV === 'test';

export const envMeta = Object.freeze({
  mode: MODE,
  loadedFiles,
  backendRoot: BACKEND_ROOT,
});

export default env;