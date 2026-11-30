"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface PendingRuleRequest {
  id: string;
  kind: "ADD_RULE" | "REMOVE_RULE";
  part: string | null;
  note: string | null;
}

const ROLE_OPTIONS = [
  { value: "read", label: "read (อ่านชีท)" },
  { value: "guide", label: "guide (เขียนสรุป)" },
  { value: "cheatsheet", label: "cheatsheet (ชีท 1 หน้า)" },
  { value: "questions", label: "questions (ออกข้อสอบ)" },
  { value: "answer_key", label: "answer_key (เฉลยชีท)" },
  { value: "review", label: "review (ตรวจรายงาน)" },
] as const;

/** ส่วน "กฎ" ในหน้า /factory: กฎที่เรียนรู้ต่อบทบาท + สั่งเพิ่ม/ลบ (Mac ทำตอน tick) */
export function RulesPanel({
  rules,
  pending,
}: {
  rules: Record<string, string[]>;
  pending: PendingRuleRequest[];
}) {
  const router = useRouter();
  const [role, setRole] = useState<string>("questions");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async (kind: "ADD_RULE" | "REMOVE_RULE", targetRole: string, ruleText: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/factory/rules", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, role: targetRole, text: ruleText }),
      });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) {
        toast.error(json?.error ?? "สั่งไม่สำเร็จ");
        return;
      }
      toast.success(kind === "ADD_RULE" ? "สั่งเพิ่มกฎแล้ว (รอ Mac)" : "สั่งลบกฎแล้ว (รอ Mac)");
      if (kind === "ADD_RULE") setText("");
      router.refresh();
    } catch {
      toast.error("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
    } finally {
      setBusy(false);
    }
  };

  const pendingAddFor = (r: string) =>
    pending.filter((p) => p.kind === "ADD_RULE" && p.part === r && p.note);
  const hasPendingRemove = (r: string, line: string) =>
    pending.some((p) => p.kind === "REMOVE_RULE" && p.part === r && p.note?.trim() === line.trim());

  const activeRoles = ROLE_OPTIONS.filter(
    (opt) => (rules[opt.value]?.length ?? 0) > 0 || pendingAddFor(opt.value).length > 0,
  );

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">กฎที่โรงงานเรียนรู้</h2>
      <Card className="rounded-3xl shadow-soft">
        <CardContent className="flex flex-col gap-4 p-4">
          {activeRoles.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีกฎเพิ่มเติม — เพิ่มเองหรืออนุมัติจากรายงานข้อผิด</p>
          ) : (
            <div className="flex flex-col gap-3">
              {activeRoles.map((opt) => {
                const lines = rules[opt.value] ?? [];
                const adds = pendingAddFor(opt.value).filter((a) => !lines.includes((a.note ?? "").trim()));
                return (
                  <div key={opt.value} className="flex flex-col gap-1.5">
                    <p className="text-xs font-semibold text-muted-foreground">{opt.label}</p>
                    <ul className="flex flex-col gap-1.5">
                      {lines.map((line) => {
                        const removing = hasPendingRemove(opt.value, line);
                        return (
                          <li key={line} className="flex items-start justify-between gap-2 rounded-2xl border px-3 py-2 text-sm">
                            <span className="min-w-0 break-words">{line}</span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              {removing && <Badge variant="secondary">รอ Mac (กำลังลบ)</Badge>}
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 rounded-xl text-muted-foreground"
                                disabled={busy || removing}
                                aria-label={`ลบกฎ ${line}`}
                                onClick={() => send("REMOVE_RULE", opt.value, line)}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden />
                              </Button>
                            </div>
                          </li>
                        );
                      })}
                      {adds.map((a) => (
                        <li key={a.id} className="flex items-start justify-between gap-2 rounded-2xl border border-dashed px-3 py-2 text-sm">
                          <span className="min-w-0 break-words">{a.note}</span>
                          <Badge variant="secondary" className="shrink-0">รอ Mac</Badge>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}

          <form
            className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center"
            onSubmit={(e) => {
              e.preventDefault();
              void send("ADD_RULE", role, text);
            }}
          >
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger className="w-full rounded-xl sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              value={text}
              maxLength={200}
              onChange={(e) => setText(e.target.value)}
              placeholder="กฎภาษาอังกฤษ 1 บรรทัด (10–200 ตัวอักษร)"
              className="min-w-0 flex-1 rounded-xl text-sm"
            />
            <Button type="submit" size="sm" className="rounded-xl sm:shrink-0" disabled={busy || !text.trim()}>
              <Plus className="mr-1 h-3.5 w-3.5" aria-hidden /> เพิ่มกฎ
            </Button>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
