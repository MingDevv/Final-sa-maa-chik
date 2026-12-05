"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock3,
  FileUp,
  Gauge,
  Loader2,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export type UploadSubject = { code: string; name: string };
export type UploadRowDto = {
  id: string;
  folderName: string;
  subjectCode: string;
  chapter: string;
  sheetTitle: string;
  note: string | null;
  status: string;
  fileCount: number;
  totalBytes: number;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
};
type HeartbeatDto = {
  online: boolean;
  lastSeen: string | null;
  quota: { "5h"?: number; weekly?: number; quotaOk?: boolean } | null;
};

const MAX_FILES = 12;
const MAX_BYTES = 12_000_000;
const MAX_FILE_BYTES = 2_800_000;

const STATUS: Record<string, { label: string; className: string }> = {
  DRAFT: { label: "กำลังอัปโหลด", className: "bg-stone-500/15 text-stone-300" },
  PENDING: { label: "รอ Mac หยิบ", className: "bg-sky-400/15 text-sky-300" },
  CLAIMED: { label: "Mac กำลังรับไฟล์", className: "bg-amber-400/15 text-amber-300" },
  DONE: { label: "เข้าโรงงานแล้ว", className: "bg-emerald-400/15 text-emerald-300" },
  ERROR: { label: "ผิดพลาด", className: "bg-rose-400/15 text-rose-300" },
};

const pct = (v?: number) => (typeof v === "number" ? Math.round(v * 100) : null);
const mb = (n: number) => `${(n / 1_000_000).toFixed(1)} MB`;

function ago(iso: string | null) {
  if (!iso) return "ไม่เคย";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "เมื่อกี้";
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} ชม.ที่แล้ว` : `${Math.round(h / 24)} วันที่แล้ว`;
}

/** ย่อรูปจากมือถือก่อนส่ง (ลดขนาดคำขอให้อยู่ใต้ลิมิต Vercel) — PDF/HEIC ส่งตามเดิม */
async function prepare(file: File): Promise<{ blob: Blob; name: string; mime: string }> {
  const passthrough = { blob: file, name: file.name, mime: file.type || "application/octet-stream" };
  if (!file.type.startsWith("image/") || file.type === "image/heic" || file.type === "image/heif") return passthrough;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1_400_000) return passthrough;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return passthrough;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) return passthrough;
    return { blob, name: file.name.replace(/\.[^.]+$/, "") + ".jpg", mime: "image/jpeg" };
  } catch {
    return passthrough;
  }
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error("อ่านไฟล์ไม่สำเร็จ"));
    reader.readAsDataURL(blob);
  });

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.ok) throw new Error(json.error ?? "ส่งไม่สำเร็จ");
  return json.data as T;
}

type Picked = { key: string; blob: Blob; name: string; mime: string; preview: string | null; size: number };

export function UploadForm({
  subjects,
  uploads,
  heartbeat,
}: {
  subjects: UploadSubject[];
  uploads: UploadRowDto[];
  heartbeat: HeartbeatDto;
}) {
  const router = useRouter();
  const [subjectCode, setSubjectCode] = useState(subjects[0]?.code ?? "");
  const [chapter, setChapter] = useState("");
  const [sheetTitle, setSheetTitle] = useState("");
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<Picked[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const totalBytes = useMemo(() => picked.reduce((sum, p) => sum + p.size, 0), [picked]);

  useEffect(() => {
    const t = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(t);
  }, [router]);

  const addFiles = useCallback(
    async (list: FileList | null) => {
      if (!list?.length) return;
      setPreparing(true);
      try {
        const next: Picked[] = [];
        for (const file of Array.from(list)) {
          if (picked.length + next.length >= MAX_FILES) {
            toast.error(`แนบได้ไม่เกิน ${MAX_FILES} ไฟล์ต่อชุด`);
            break;
          }
          const out = await prepare(file);
          if (out.blob.size > MAX_FILE_BYTES) {
            toast.error(`${file.name} ใหญ่เกิน 2.8 MB — ตั้งกล้องเป็น JPEG หรือแยกไฟล์`);
            continue;
          }
          next.push({
            key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
            blob: out.blob,
            name: out.name,
            mime: out.mime,
            preview: out.mime.startsWith("image/") ? URL.createObjectURL(out.blob) : null,
            size: out.blob.size,
          });
        }
        const merged = [...picked, ...next];
        if (merged.reduce((s, p) => s + p.size, 0) > MAX_BYTES) {
          toast.error("รวมไฟล์เกิน 12 MB — แยกเป็นหลายชุด");
          next.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
          return;
        }
        setPicked(merged);
      } finally {
        setPreparing(false);
        if (fileRef.current) fileRef.current.value = "";
        if (cameraRef.current) cameraRef.current.value = "";
      }
    },
    [picked],
  );

  const remove = (key: string) => {
    setPicked((prev) => {
      const found = prev.find((p) => p.key === key);
      if (found?.preview) URL.revokeObjectURL(found.preview);
      return prev.filter((p) => p.key !== key);
    });
  };

  const submit = async () => {
    if (!subjectCode || !chapter.trim()) {
      toast.error("เลือกวิชาและใส่ชื่อบทก่อน");
      return;
    }
    if (!picked.length) {
      toast.error("แนบไฟล์อย่างน้อย 1 ไฟล์");
      return;
    }
    setBusy(true);
    setProgress({ done: 0, total: picked.length });
    let uploadId: string | null = null;
    try {
      const created = await postJson<{ id: string; folderName: string }>("/api/factory/uploads", {
        subjectCode,
        chapter,
        sheetTitle: sheetTitle.trim() || undefined,
        note: note.trim() || undefined,
      });
      uploadId = created.id;
      for (let i = 0; i < picked.length; i++) {
        await postJson(`/api/factory/uploads/${created.id}/files`, {
          name: picked[i].name,
          mime: picked[i].mime,
          data: await toBase64(picked[i].blob),
        });
        setProgress({ done: i + 1, total: picked.length });
      }
      await postJson(`/api/factory/uploads/${created.id}/complete`, {});
      toast.success(`ส่งเข้าโรงงานแล้ว (${created.folderName}) — Mac จะเริ่มผลิตในรอบถัดไป`);
      picked.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
      setPicked([]);
      setChapter("");
      setSheetTitle("");
      setNote("");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ส่งไม่สำเร็จ");
      if (uploadId) await fetch(`/api/factory/uploads/${uploadId}`, { method: "DELETE" }).catch(() => {});
    } finally {
      setBusy(false);
      setProgress({ done: 0, total: 0 });
    }
  };

  const q5 = pct(heartbeat.quota?.["5h"]);
  const qw = pct(heartbeat.quota?.weekly);

  return (
    <div className="flex flex-col gap-4">
      {/* โควตา + สถานะ Mac */}
      <div className="grid gap-2.5 sm:grid-cols-3">
        {[
          { label: "โควตา 5 ชม.", value: q5, icon: Clock3 },
          { label: "โควตาสัปดาห์", value: qw, icon: Gauge },
        ].map((q) => (
          <div key={q.label} className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
            <div className="flex items-center gap-2 text-xs text-stone-400">
              <q.icon className="h-3.5 w-3.5" aria-hidden /> {q.label}
            </div>
            <p className="mt-1 text-2xl font-bold">{q.value == null ? "—" : `${q.value}%`}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full ${q.value != null && q.value < 20 ? "bg-rose-400" : "bg-emerald-400"}`}
                style={{ width: `${q.value ?? 0}%` }}
              />
            </div>
          </div>
        ))}
        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center gap-2 text-xs text-stone-400">
            <span className={`h-1.5 w-1.5 rounded-full ${heartbeat.online ? "bg-emerald-400" : "bg-stone-500"}`} />
            {heartbeat.online ? "Mac ออนไลน์" : "Mac ออฟไลน์"}
          </div>
          <p className="mt-1 text-sm font-semibold">{heartbeat.online ? "พร้อมรับงาน" : "รอ Mac กลับมา"}</p>
          <p className="mt-1 text-xs text-stone-400">เห็นล่าสุด {ago(heartbeat.lastSeen)}</p>
        </div>
      </div>

      <Card className="rounded-3xl border-white/10 bg-white/[0.03] shadow-soft">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">ส่งงานเข้าโรงงาน</CardTitle>
          <p className="text-xs text-muted-foreground">ถ่าย/แนบชีท → ใส่บท → ส่ง Mac ผลิตเป็น สรุป · ชีท 1 หน้า · เฉลย · ข้อสอบ</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>วิชา</Label>
              <Select value={subjectCode} onValueChange={setSubjectCode}>
                <SelectTrigger className="rounded-2xl"><SelectValue placeholder="เลือกวิชา" /></SelectTrigger>
                <SelectContent>
                  {subjects.map((s) => (
                    <SelectItem key={s.code} value={s.code}>{s.code} · {s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="chapter">บท / หัวข้อ</Label>
              <Input
                id="chapter"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="เช่น บทที่ 3 ฟังก์ชัน"
                className="rounded-2xl"
              />
            </div>
            <div>
              <Label htmlFor="sheet">ชื่อแผ่น / ชุด (ไม่ใส่ก็ได้)</Label>
              <Input
                id="sheet"
                value={sheetTitle}
                onChange={(e) => setSheetTitle(e.target.value)}
                placeholder="เช่น ใบงาน 2"
                className="rounded-2xl"
              />
            </div>
            <div>
              <Label htmlFor="note">เนื้อหา/จุดเน้น (ไม่ใส่ก็ได้)</Label>
              <Input
                id="note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น เน้นโจทย์คำนวณ 2 ขั้น"
                className="rounded-2xl"
              />
            </div>
          </div>

          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="รายละเอียดเพิ่มเติมถึงคนผลิต เช่น ขอบเขตที่สอบ / จุดที่เคยผิด"
            className="rounded-2xl"
            rows={3}
          />

          {/* แนบไฟล์ */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void addFiles(e.dataTransfer.files);
            }}
            className="rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" className="rounded-2xl" onClick={() => cameraRef.current?.click()}>
                <Camera className="mr-1 h-4 w-4" aria-hidden /> ถ่ายรูป
              </Button>
              <Button type="button" variant="outline" className="rounded-2xl" onClick={() => fileRef.current?.click()}>
                <FileUp className="mr-1 h-4 w-4" aria-hidden /> เลือกไฟล์
              </Button>
              <span className="text-xs text-muted-foreground">
                jpg / png / heic / pdf · ไม่เกิน {MAX_FILES} ไฟล์, รวม 12 MB (รูปถูกย่อให้อัตโนมัติ)
              </span>
            </div>
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => void addFiles(e.target.files)}
            />
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => void addFiles(e.target.files)}
            />

            {preparing && (
              <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> กำลังย่อรูป...
              </p>
            )}

            {picked.length > 0 && (
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {picked.map((p) => (
                  <li key={p.key} className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/20">
                    {p.preview ? (
                      // eslint-disable-next-line @next/next/no-img-element -- preview จาก blob ในเครื่อง
                      <img src={p.preview} alt={p.name} className="h-24 w-full object-cover" />
                    ) : (
                      <div className="flex h-24 items-center justify-center text-xs text-stone-400">PDF</div>
                    )}
                    <button
                      type="button"
                      onClick={() => remove(p.key)}
                      aria-label={`เอา ${p.name} ออก`}
                      className="absolute right-1 top-1 rounded-full bg-black/70 p-1 text-white"
                    >
                      <X className="h-3 w-3" aria-hidden />
                    </button>
                    <p className="truncate px-2 py-1 text-[11px] text-stone-400">{p.name}</p>
                  </li>
                ))}
              </ul>
            )}
            {picked.length > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">{picked.length} ไฟล์ · {mb(totalBytes)}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {busy && progress.total > 0 ? `กำลังส่ง ${progress.done}/${progress.total}` : "Mac จะเริ่มผลิตในรอบถัดไป (ไม่เกิน ~3 นาที)"}
            </p>
            <Button onClick={submit} disabled={busy || preparing || !picked.length || !chapter.trim()} className="rounded-2xl">
              {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden /> : <Send className="mr-1 h-4 w-4" aria-hidden />}
              {busy ? "กำลังส่ง..." : "ส่งเข้าโรงงาน"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ประวัติการส่ง */}
      <Card className="rounded-3xl border-white/10 bg-white/[0.03] shadow-soft">
        <CardHeader className="flex-row items-center justify-between pb-2">
          <CardTitle className="text-base">ส่งล่าสุด</CardTitle>
          <Button variant="ghost" size="sm" className="rounded-xl" onClick={() => router.refresh()}>
            <RefreshCw className="mr-1 h-3.5 w-3.5" aria-hidden /> รีเฟรช
          </Button>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {uploads.length === 0 && <p className="text-sm text-muted-foreground">ยังไม่มีงานที่ส่งจากหน้าเว็บ</p>}
          {uploads.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/20 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{u.folderName}</p>
                <p className="text-xs text-muted-foreground">
                  {u.fileCount} ไฟล์ · {mb(u.totalBytes)} · {ago(u.createdAt)}
                  {u.note ? ` · ${u.note}` : ""}
                </p>
                {u.error && <p className="mt-1 text-xs text-rose-300">{u.error}</p>}
              </div>
              <div className="flex items-center gap-2">
                <Badge className={`rounded-full ${STATUS[u.status]?.className ?? ""}`}>{STATUS[u.status]?.label ?? u.status}</Badge>
                {u.status === "DONE" && <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden />}
                {u.status === "ERROR" && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      onClick={async () => {
                        await fetch(`/api/factory/uploads/${u.id}`, {
                          method: "PATCH",
                          headers: { "content-type": "application/json" },
                          body: JSON.stringify({ action: "retry" }),
                        });
                        router.refresh();
                      }}
                    >
                      ลองใหม่
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-xl"
                      aria-label="ลบชุดที่ผิดพลาด"
                      onClick={async () => {
                        await fetch(`/api/factory/uploads/${u.id}`, { method: "DELETE" });
                        router.refresh();
                      }}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
          {uploads.some((u) => u.status === "ERROR") && (
            <p className="flex items-center gap-1.5 text-xs text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> ชุดที่ผิดพลาดยังเก็บไฟล์ไว้ กด “ลองใหม่” ได้โดยไม่ต้องส่งซ้ำ
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
