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
import { examCountdownText } from "@/components/dashboard/hero";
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
    <div className="flex flex-col gap-14 md:gap-20">
      {/* ฮีโร่แบบหน้าแนะนำ — คนละหน้าตากับแดชบอร์ดใน /home */}
      <section className="relative grid items-center gap-10 pt-4 md:pt-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 font-medium text-primary">
              <Sparkles className="h-4 w-4" aria-hidden />
              FINAL EXAM PREP · ม.4
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-muted-foreground">
              {termName}
              {countdown ? ` · ${countdown}` : ""}
            </span>
          </div>

          <h1 className="text-4xl font-bold leading-[1.15] tracking-tight md:text-5xl lg:text-6xl">
            ติวให้ตรงจุด
            <span className="text-gradient-red mt-1 block pb-1">ก่อนวันสอบ</span>
          </h1>

          <p className="max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
            ชีตสรุปพร้อมสูตร แนวข้อสอบตามขอบเขตจริง และระบบทบทวนที่จำได้จริง —
            ครบทุกวิชาในที่เดียว ไม่ต้องไล่หารวมเอง
          </p>

          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-12 rounded-xl px-6 text-base">
              <Link href="/home">
                <Play className="mr-1.5 h-4 w-4" aria-hidden /> เริ่มติวฟรี
              </Link>
            </Button>
            <Button asChild size="lg" variant="secondary" className="h-12 rounded-xl px-6 text-base">
              <Link href="#subjects">
                <BookOpen className="mr-1.5 h-4 w-4" aria-hidden /> ดูวิชาที่เปิดติว
              </Link>
            </Button>
          </div>

          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
            {["ไม่ต้องสมัครสมาชิก", "ใช้ได้บนมือถือ", "มีเฉลยทุกข้อ"].map((item) => (
              <li key={item} className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </div>

        {/* ตัวอย่างหน้าจอทำข้อสอบ — ตกแต่งอย่างเดียว ไม่ใช่ข้อมูลจริง */}
        <div className="relative mx-auto w-full max-w-md lg:max-w-none" aria-hidden>
          <span className="absolute inset-2 rounded-full bg-[radial-gradient(circle,rgb(251_113_133/0.28),transparent_65%)] blur-2xl" />
          <div className="relative rounded-[2rem] border bg-card p-5 shadow-soft-lg sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="brand-tile flex h-8 w-8 items-center justify-center rounded-lg">
                  <GraduationCap className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold leading-tight">ค31101 · คณิตศาสตร์</p>
                  <p className="text-xs text-muted-foreground">แนวข้อสอบปลายภาค</p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-primary">
                ข้อ 7/20
              </span>
            </div>

            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full w-[35%] rounded-full bg-primary" />
            </div>

            <p className="mt-5 text-sm font-medium leading-relaxed">
              ข้อใดคือคำตอบของสมการ x² − 5x + 6 = 0
            </p>

            <div className="mt-3 flex flex-col gap-2">
              {["x = 2 หรือ 3", "x = −2 หรือ −3", "x = 1 หรือ 6", "x = −1 หรือ −6"].map(
                (choice, index) => (
                  <div
                    key={choice}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm ${
                      index === 0
                        ? "border-primary/60 bg-secondary font-medium text-primary"
                        : "bg-background text-foreground/80"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        index === 0 ? "border-primary bg-primary" : "border-muted-foreground/40"
                      }`}
                    >
                      {index === 0 && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </span>
                    {choice}
                  </div>
                ),
              )}
            </div>

            <div className="mt-4 flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Timer className="h-3.5 w-3.5" aria-hidden /> เหลือเวลา 12:40
              </span>
              <span className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-white">
                ข้อถัดไป <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </span>
            </div>
          </div>

          <div className="absolute -bottom-3 left-4 hidden items-center gap-1.5 rounded-2xl border bg-card px-3 py-2 text-xs font-semibold shadow-soft sm:flex">
            <TrendingUpIcon />
            ตอบถูก 18/20
          </div>
          <div className="absolute -bottom-3 -right-2 hidden items-center gap-1.5 rounded-2xl border bg-card px-3 py-2 text-xs font-semibold shadow-soft sm:-right-4 sm:flex">
            🔥 7 วันติด
          </div>
        </div>
      </section>

      {/* ข้อมูลสั้น ๆ */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="ข้อมูลเว็บ">
        <Fact icon={<GraduationCap className="h-4 w-4" aria-hidden />} value={`${subjects.length} วิชา`} label="ครบทุกวิชาสอบ" />
        <Fact icon={<NotebookPen className="h-4 w-4" aria-hidden />} value={`${totalSets} ชุด`} label="ชุดข้อสอบพร้อมเฉลย" />
        <Fact icon={<Sparkles className="h-4 w-4" aria-hidden />} value="ฟรี" label="ไม่ต้องสมัคร" />
        <Fact icon={<Timer className="h-4 w-4" aria-hidden />} value="ทุกอุปกรณ์" label="มือถือก็ใช้ได้" />
      </section>

      {/* 3 ขั้นตอน */}
      <section id="steps" aria-labelledby="steps-heading" className="flex scroll-mt-24 flex-col gap-5">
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

      {/* ชุดติวสำเร็จรูป */}
      <section id="featured" aria-labelledby="featured-heading" className="scroll-mt-24">
        <div className="relative overflow-hidden rounded-3xl border border-primary/20 bg-card p-6 shadow-soft md:p-8">
          <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-emerald-500 to-sky-500" aria-hidden />
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-2">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700">
                <Sparkles className="h-3.5 w-3.5" aria-hidden /> ชุดติวสำเร็จรูป · เปิดได้ทันที
              </span>
              <h2 id="featured-heading" className="text-xl font-bold tracking-tight md:text-2xl">
                ชีววิทยา 2 บทที่ 1 · 77 ข้อ + แฟลชการ์ด 40 ใบ
              </h2>
              <p className="max-w-2xl text-sm text-muted-foreground">
                สรุปครบ 15 หัวข้อตามแนวข้อสอบเก็บคะแนน พร้อมแผนภาพโครโมโซม การแปลรหัส และโจทย์วิเคราะห์ลำดับเบส
              </p>
            </div>
            <a
              href="/bio2"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft transition-opacity hover:opacity-90"
            >
              เปิดชุดติว Bio 2 <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
          </div>
        </div>
      </section>

      {/* วิชาที่มี */}
      {subjects.length > 0 && (
        <section id="subjects" aria-labelledby="subjects-heading" className="flex scroll-mt-24 flex-col gap-5">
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

function TrendingUpIcon() {
  return (
    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-secondary text-primary">
      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
        <path d="M4 17l5-5 4 3 7-8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
