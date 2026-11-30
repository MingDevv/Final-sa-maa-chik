import { Badge } from "@/components/ui/badge";

/** ป้ายบอกทุกคนว่าส่วนนี้มีคนแจ้งว่าอาจผิดและโรงงานกำลังตรวจ */
export function FlaggedBadge({ className }: { className?: string }) {
  return (
    <Badge variant="outline" className={`h-auto whitespace-normal border-amber-500 text-amber-700 dark:text-amber-300 ${className ?? ""}`}>
      มีคนแจ้งว่าอาจผิด กำลังตรวจ
    </Badge>
  );
}
