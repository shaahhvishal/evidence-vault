import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const COLORS: Record<string, string> = {
  open: "bg-emerald-100 text-emerald-800 border-emerald-200",
  closed: "bg-gray-100 text-gray-600 border-gray-200",
  UPLOADING: "bg-yellow-100 text-yellow-800 border-yellow-200",
  READY: "bg-emerald-100 text-emerald-800 border-emerald-200",
  PROCESSING: "bg-blue-100 text-blue-800 border-blue-200",
  QUARANTINED: "bg-red-100 text-red-800 border-red-200",
  DELETED: "bg-gray-100 text-gray-600 border-gray-200",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant="outline"
      className={cn("rounded-full text-xs font-medium", COLORS[status] ?? "bg-gray-100 text-gray-600 border-gray-200")}
    >
      {status}
    </Badge>
  );
}
