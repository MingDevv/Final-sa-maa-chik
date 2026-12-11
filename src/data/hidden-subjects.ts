/**
 * วิชาที่ซ่อนจากหน้าเว็บในเทอมนี้ (1/2569)
 * เทอมนี้เปิดสอนเฉพาะชีววิทยา (ว32241) จึงซ่อนวิทยาศาสตร์ชีวภาพ (ว31103)
 *
 * ข้อมูลในฐานข้อมูลยังอยู่ครบ (ข้อสอบ ชีตสรุป ประวัติ) — ซ่อนแค่ไม่ให้แสดงบนเว็บ
 * เทอมหน้าจะเปิดใช้อีกครั้ง แค่เอารหัสออกจากรายการนี้
 */
export const HIDDEN_SUBJECT_CODES = ["ว31103"] as const;

export function isHiddenSubject(code: string): boolean {
  return (HIDDEN_SUBJECT_CODES as readonly string[]).includes(code);
}
