"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import type { NotificationRecord } from "@/lib/types";

export function NotificationsClient({
  initialNotifications,
}: {
  initialNotifications: NotificationRecord[];
}) {
  const router = useRouter();
  const [notifications, setNotifications] = useState(initialNotifications);
  const [markingAll, setMarkingAll] = useState(false);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  async function markAllRead() {
    setMarkingAll(true);
    try {
      const res = await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        router.refresh();
      }
    } finally {
      setMarkingAll(false);
    }
  }

  function renderIcon(type: NotificationRecord["type"]) {
    switch (type) {
      case "match_found":
        return <Sparkles className="h-5 w-5 text-indigo-600" />;
      case "verification_approved":
        return <CheckCircle2 className="h-5 w-5 text-emerald-600" />;
      case "verification_rejected":
        return <ShieldAlert className="h-5 w-5 text-rose-600" />;
      case "pickup_confirmed":
        return <CheckCheck className="h-5 w-5 text-emerald-700" />;
      default:
        return <Bell className="h-5 w-5 text-slate-500" />;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          <p className="mt-1 text-sm text-slate-600">
            Updates on AI matches, verification results, and completed pickup
            handoffs.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            disabled={markingAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read ({unreadCount})
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
          No notifications yet.
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`flex items-start gap-4 rounded-2xl border p-4 shadow-sm ${
                n.is_read
                  ? "border-slate-200 bg-white"
                  : "border-indigo-200 bg-indigo-50/40"
              }`}
            >
              <div className="mt-0.5 shrink-0">{renderIcon(n.type)}</div>
              <div className="flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">
                    {n.title}
                  </h2>
                  <span className="text-xs text-slate-500">
                    {new Date(n.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="text-sm text-slate-600">{n.message}</p>
                {n.match_id && (
                  <Link
                    href={`/verification/${n.match_id}`}
                    className="inline-block pt-1 text-xs font-semibold text-indigo-600 hover:underline"
                  >
                    Open Match &rarr;
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
