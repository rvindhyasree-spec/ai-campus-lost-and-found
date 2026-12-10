import type { ItemStatus, ItemType, MatchStatus } from "@/lib/types";

export function TypeBadge({ type }: { type: ItemType }) {
  if (type === "lost") {
    return (
      <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/20">
        Lost
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
      Found
    </span>
  );
}

export function ItemStatusBadge({ status }: { status: ItemStatus }) {
  const styles: Record<ItemStatus, string> = {
    open: "bg-sky-50 text-sky-700 ring-sky-600/20",
    matched: "bg-amber-50 text-amber-800 ring-amber-600/20",
    closed: "bg-slate-100 text-slate-700 ring-slate-500/20",
  };
  const labels: Record<ItemStatus, string> = {
    open: "Open",
    matched: "Matched",
    closed: "Closed",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

export function MatchStatusBadge({ status }: { status: MatchStatus }) {
  const styles: Record<MatchStatus, string> = {
    pending_verification: "bg-amber-50 text-amber-800 ring-amber-600/20",
    approved: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    rejected: "bg-rose-50 text-rose-700 ring-rose-600/20",
    closed: "bg-slate-100 text-slate-700 ring-slate-500/20",
  };
  const labels: Record<MatchStatus, string> = {
    pending_verification: "Pending Verification",
    approved: "Verified — Pickup Ready",
    rejected: "Verification Rejected",
    closed: "Closed (Returned)",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}
