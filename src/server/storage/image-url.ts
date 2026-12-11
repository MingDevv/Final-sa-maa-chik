import { getStorage } from "@/server/storage";

/**
 * แปลง imageKey เป็น URL ที่ใช้แสดงได้
 * - key ที่ขึ้นต้นด้วย "public/" คือไฟล์ที่แพ็กมากับเว็บ (เช่น public/quiz-figs/x.svg) → เสิร์ฟตรงจาก /public
 * - key อื่นใช้ storage provider ตามที่ตั้งไว้ (local หรือ S3)
 */
export function resolveImageUrl(imageKey: string | null | undefined): string | null {
  if (!imageKey) return null;
  if (imageKey.startsWith("public/")) return "/" + imageKey.slice("public/".length);
  return getStorage().getUrl(imageKey);
}
