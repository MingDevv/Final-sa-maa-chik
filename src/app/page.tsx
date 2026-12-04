import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  GraduationCap,
  ListChecks,
  NotebookPen,
  Play,
  Sparkles,
  Timer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Hero, examCountdownText } from "@/components/dashboard/hero";
import { subjectService } from "@/server/services/subject-service";
import { db } from "@/lib/db";
import { localizedToString } from "@/lib/types";

export const dynamic = "force-dynamic";

/** หน้าแนะนำเว็บ (ก่อนเข้าใช้งาน) — ถ้า DB ยังไม่พร้อมก็ยังเปิดหน้าได้ */
async function loadLanding() {
  try {
    const [subjects, term] = await Promise.all([
      subjectService.listSubjects(),
      db.examTerm.findFirst({ where: { status: "ACTIVE" } }).catch(() => null),
    ]);
    return {
      subjects,
      totalSets: subjects.reduce((sum, s) => sum + s.questionSetCount, 0),
      termName: term ? localizedToString(term.name) : "สอบปลายภาค 1/2569",
      countdown: examCountdownText(term?.examDate ?? null),
    };
  } catch {
    return {
      subjects: [],
      totalSets: 0,
      termName: "สอบปลายภาค 1/2569",
      countdown: null,
    };
  }
}

const STEPS = [
  {
    icon: BookOpen,
    title: "อ่านชีตสรุป",
    description: "ชีตสรุปพร้อมสูตรครบ และชีท PDF ของทุกวิชา — เปิดอ่านได้ทันที ไม่ต้องโหลด",
    href: "/subjects",
    cta: "เลือกวิชาอ่าน",
  },
  {
    icon: ListChecks,
    title: "ทำแนวข้อสอบ",
    description: "ชุดข้อสอบตามขอบเขตจริง พร้อมเฉลย จับเวลา และบันทึกคะแนนให้อัตโนมัติ",
    href: "/subjects",
    cta: "เริ่มทำข้อสอบ",
  },
  {
    icon: BrainCircuit,
    title: "ทบทวนจุดอ่อน",
    description: "ระบบชี้ข้อที่พลาด และนัดทบทวนซ้ำแบบเว้นระยะ 1 → 3 → 7 → 14 → 30 วัน",
    href: "/review",
    cta: "ดูคิวทบทวน",
  },
] as const;

export default async function LandingPage() {
  const { subjects, totalSets, termName, countdown } = await loadLanding();

  return (
    <div className="flex flex-col gap-12">
      <Hero
        countdown={countdown}
        termName={termName}
        subjectCount={subjects.length}
        primaryHref="/home"
        primaryLabel="เข้าใช้งาน"
        secondaryHref="/subjects"
        secondaryLabel="ดูวิชาทั้งหมด"
      />

      {/* ข้อมูลสั้น ๆ ใต้ปก */}
      <section
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        aria-label="ข้อมูลเว็บ"
      >
        <Fact icon={<GraduationCap className="h-4 w-4" aria-hidden />} value={`${subjects.length} วิชา`} label="ครบทุกวิชาสอบ" />
        <Fact icon={<NotebookPen className="h-4 w-4" aria-hidden />} value={`${totalSets} ชุด`} label="ชุดข้อสอบพร้อมเฉลย" />
        <Fact icon={<Sparkles className="h-4 w-4" aria-hidden />} value="ฟรี" label="ไม่ต้องสมัคร" />
        <Fact icon={<Timer className="h-4 w-4" aria-hidden />} value="ทุกอุปกรณ์" label="มือถือก็ใช้ได้" />
      </section>

      {/* 3 ขั้นตอน */}
      <section aria-labelledby="steps-heading" className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h2 id="steps-heading" className="text-2xl font-bold tracking-tight md:text-3xl">
            เริ่มติวใน <span className="text-gradient-red">3 ขั้นตอน</span>
          </h2>
          <p className="text-sm text-muted-foreground md:text-base">
            ไม่ต้องรู้จะเริ่มตรงไหน — อ่าน ทำ แล้วทบทวนตามที่ระบบแนะนำ
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <Link
              key={step.title}
              href={step.href}
              className="lift group focus-visible:outline-2 focus-visible:outline-ring"
            >
              <Card className="glass h-full rounded-3xl shadow-none transition-shadow hover:shadow-soft-lg">
                <CardContent className="flex h-full flex-col gap-3 p-5">
                  <div className="flex items-center justify-between">
                    <span className="brand-tile flex h-11 w-11 items-center justify-center rounded-2xl shadow-soft">
                      <step.icon className="h-5 w-5" aria-hidden />
                    </span>
                    <span className="text-3xl font-bold text-primary/15" aria-hidden>
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold">{step.title}</h3>
                  <p className="flex-1 text-sm leading-relaxed text-muted-foreground">
                    {step.description}
                  </p>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
                    {step.cta}
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* วิชาที่มี */}
      {subjects.length > 0 && (
        <section aria-labelledby="subjects-heading" className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h2 id="subjects-heading" className="text-2xl font-bold tracking-tight md:text-3xl">
                วิชาที่เปิดติว
              </h2>
              <p className="text-sm text-muted-foreground">เลือกวิชาที่จะสอบ แล้วเริ่มได้เลย</p>
            </div>
            <Link
              href="/subjects"
              className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline"
            >
              ดูทั้งหมด <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {subjects.map((s) => (
              <Link
                key={s.id}
                href={`/subjects/${encodeURIComponent(s.code)}`}
                className="lift rounded-2xl border bg-card/70 p-4 transition-colors hover:border-primary/40 hover:bg-card focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={`เข้าวิชา ${s.code} ${s.name}`}
              >
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: s.color }}
                  aria-hidden
                >
                  <BookOpen className="h-4 w-4" />
                </span>
                <p className="mt-3 line-clamp-2 text-sm font-semibold leading-snug">{s.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {s.code} · {s.questionSetCount} ชุด
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* จุดเด่นสั้น ๆ */}
      <section aria-label="จุดเด่น" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { title: "ไม่ต้องสมัคร", detail: "เข้าใช้ได้ทันที ความคืบหน้าเก็บให้อัตโนมัติ" },
          { title: "ตรงขอบเขตสอบ", detail: "โจทย์เรียบเรียงตามหัวข้อที่ประกาศในแนวข้อสอบ" },
          { title: "จำได้จริง", detail: "ทบทวนซ้ำเฉพาะข้อที่พลาด ไม่เสียเวลาทวนทั้งเล่ม" },
        ].map((item) => (
          <div key={item.title} className="flex items-start gap-2.5 rounded-2xl bg-card/60 p-4">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
            <div>
              <p className="text-sm font-semibold">{item.title}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{item.detail}</p>
            </div>
          </div>
        ))}
      </section>

      {/* ปิดท้าย */}
      <section className="cta-fire relative overflow-hidden rounded-3xl p-6 text-white md:p-10" aria-label="เริ่มใช้งาน">
        <span className="orb -right-12 -top-16 h-56 w-56 bg-[radial-gradient(circle,rgb(253_224_71/0.45),transparent_70%)]" aria-hidden />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium text-white/85">สอบใกล้เข้ามาทุกวัน</p>
            <h2 className="text-2xl font-bold md:text-3xl">เริ่มติววันนี้ พรุ่งนี้สบายกว่า</h2>
            <p className="text-sm text-white/90">อ่านชีตสรุป ทำข้อสอบ แล้วให้ระบบช่วยจำ — ครบในที่เดียว</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              asChild
              size="lg"
              className="h-12 rounded-xl bg-white px-6 font-semibold text-[#be123c] hover:bg-white"
            >
              <Link href="/home">
                <Play className="mr-1.5 h-4 w-4" aria-hidden /> เข้าใช้งาน
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              className="h-12 rounded-xl border border-white/50 bg-white/5 px-6 font-medium text-white hover:bg-white/15"
            >
              <Link href="/subjects">
                <BookOpen className="mr-1.5 h-4 w-4" aria-hidden /> ดูวิชาทั้งหมด
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

function Fact({
  icon,
  value,
  label,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
}) {
  return (
    <div className="glass flex items-center gap-3 rounded-2xl border p-3.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
        {icon}
      </span>
      <div>
        <p className="text-base font-bold leading-tight">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}
