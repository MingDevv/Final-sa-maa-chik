import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminCookieValue } from "@/server/api-helpers";

/** ผู้ชมหน้านี้เป็นแอดมินไหม (Server Component) — ใช้ cookie เดียวกับหน้า /admin */
export const isAdminViewer = async (): Promise<boolean> => {
  const expected = adminCookieValue();
  if (!expected) return false;
  const store = await cookies();
  return store.get(ADMIN_COOKIE)?.value === expected;
};
