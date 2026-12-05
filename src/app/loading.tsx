import { Loader2 } from "lucide-react";

/** แสดงทันทีระหว่างรอหน้าใหม่จากเซิร์ฟเวอร์ — ทำให้การกดเมนูไม่รู้สึกค้าง */
export default function Loading() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="กำลังโหลด">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden />
        กำลังโหลด…
      </div>

      <div className="h-44 animate-pulse rounded-3xl bg-muted/60 md:h-52" />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-20 animate-pulse rounded-2xl bg-muted/50" />
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="h-32 animate-pulse rounded-2xl bg-muted/40" />
        ))}
      </div>
    </div>
  );
}
