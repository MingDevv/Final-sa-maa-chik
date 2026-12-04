import Link from "next/link";
import { CalendarDays, GraduationCap, NotebookPen, Play, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

/** คำนวณข้อความนับถอยหลังจากวันสอบ (จากฐานข้อมูล) */
export const examCountdownText = (examDate: Date | null): string | null => {
  if (!examDate) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exam = new Date(examDate);
  exam.setHours(0, 0, 0, 0);
  const days = Math.round((exam.getTime() - today.getTime()) / 86400000);
  if (days < 0) return "ผ่านการสอบมาแล้ว — ฝึกซ้ำได้เรื่อย ๆ";
  if (days === 0) return "สอบวันนี้! สู้ ๆ";
  if (days === 1) return "พรุ่งนี้สอบแล้ว!";
  return `อีก ${days} วันก็สอบแล้ว`;
};

/** ปกหน้าแรก — แดงไล่หลายเฉด + ลูกแก้วเรืองแสง (ลอยช้า ๆ ปิดเองถ้าตั้งค่าลดการเคลื่อนไหว) */
export function Hero({
  countdown,
  termName,
  subjectCount,
  primaryHref = "/subjects",
  primaryLabel = "เริ่มทำข้อสอบ",
  secondaryHref = "/subjects",
  secondaryLabel = "ชีตสรุปและชีท PDF",
}: {
  countdown: string | null;
  termName: string;
  subjectCount: number;
  primaryHref?: string;
  primaryLabel?: string;
  secondaryHref?: string;
  secondaryLabel?: string;
}) {
  return (
    <section
      className="hero-red relative overflow-hidden rounded-3xl px-6 py-10 text-white md:px-12 md:py-14"
      aria-label="ปกเว็บ"
    >
      {/* ลูกแก้วเรืองแสง + หมวกบัณฑิตจาง ๆ — ตกแต่งอย่างเดียว */}
      <span className="orb animate-float -right-16 -top-20 h-72 w-72 bg-[radial-gradient(circle_at_30%_30%,rgb(253_224_71/0.55),rgb(249_115_22/0.25)_45%,transparent_70%)]" aria-hidden />
      <span className="orb animate-float-slow -bottom-24 right-40 h-64 w-64 bg-[radial-gradient(circle_at_40%_40%,rgb(244_114_182/0.55),transparent_70%)]" aria-hidden />
      <span className="orb animate-float-slow left-[45%] top-8 h-24 w-24 bg-[radial-gradient(circle,rgb(255_255_255/0.35),transparent_70%)]" aria-hidden />
      <GraduationCap
        className="pointer-events-none absolute -bottom-10 -right-6 h-64 w-64 rotate-[-12deg] text-white/10 md:h-80 md:w-80"
        aria-hidden
      />
      <div className="relative flex max-w-2xl flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 backdrop-blur-sm">
            <CalendarDays className="h-4 w-4" aria-hidden />
            {termName}
          </span>
          {countdown && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-semibold text-[#9f1239]">
              <Sparkles className="h-4 w-4" aria-hidden />
              {countdown}
            </span>
          )}
        </div>

        <h1 className="text-4xl font-bold leading-[1.15] tracking-tight md:text-5xl">
          พร้อมพิชิต
          <span className="text-gradient-fire block pb-1">ข้อสอบปลายภาค ม.4</span>
        </h1>

        <p className="max-w-xl text-base leading-relaxed text-white/90 md:text-lg">
          อ่านชีตสรุป ทำแนวข้อสอบตามขอบเขตจริง แล้วให้ระบบชี้จุดที่ควรทบทวน —{" "}
          {subjectCount} วิชาในที่เดียว
        </p>

        <div className="mt-2 flex flex-wrap gap-3">
          <Button
            asChild
            size="lg"
            className="h-12 rounded-xl bg-white px-6 text-base font-semibold text-[#be123c] shadow-xl shadow-orange-900/30 transition-transform hover:-translate-y-0.5 hover:bg-white focus-visible:outline-white motion-reduce:hover:translate-y-0"
          >
            <Link href={primaryHref}>
              <Play className="mr-1.5 h-4 w-4" aria-hidden /> {primaryLabel}
            </Link>
          </Button>
          <Button
            asChild
            size="lg"
            className="h-12 rounded-xl border border-white/50 bg-white/5 px-6 text-base font-medium text-white hover:bg-white/15 focus-visible:outline-white"
          >
            <Link href={secondaryHref}>
              <NotebookPen className="mr-1.5 h-4 w-4" aria-hidden /> {secondaryLabel}
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
