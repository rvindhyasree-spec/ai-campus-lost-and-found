"use client";

import { useMemo, useState } from "react";
import { Calendar, MapPin, Search, Sparkles, Tag } from "lucide-react";
import { CAMPUS_ZONES, ITEM_CATEGORIES } from "@/lib/constants";
import type { PublicItem } from "@/lib/types";
import { ItemStatusBadge, TypeBadge } from "./StatusBadge";

interface BrowseFeedProps {
  initialItems: PublicItem[];
}

export function BrowseFeed({ initialItems }: BrowseFeedProps) {
  const [typeFilter, setTypeFilter] = useState<"all" | "lost" | "found">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [zoneFilter, setZoneFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return initialItems.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter)
        return false;
      if (zoneFilter !== "all" && item.campus_zone !== zoneFilter) return false;
      if (q) {
        const haystack =
          `${item.title} ${item.description} ${item.category} ${item.campus_zone}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [initialItems, typeFilter, categoryFilter, zoneFilter, searchQuery]);

  return (
    <div className="space-y-6">
      <div
        role="search"
        aria-label="Filter campus items"
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="relative">
          <label htmlFor="browse-search" className="sr-only">
            Search items by title or description
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500"
            aria-hidden="true"
          />
          <input
            id="browse-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search title or description..."
            className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div>
          <label htmlFor="browse-type" className="sr-only">
            Filter by report type
          </label>
          <select
            id="browse-type"
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as "all" | "lost" | "found")
            }
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="all">All Types (Lost &amp; Found)</option>
            <option value="lost">Lost Only</option>
            <option value="found">Found Only</option>
          </select>
        </div>

        <div>
          <label htmlFor="browse-category" className="sr-only">
            Filter by category
          </label>
          <select
            id="browse-category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="all">All Categories</option>
            {ITEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="browse-zone" className="sr-only">
            Filter by campus zone
          </label>
          <select
            id="browse-zone"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="all">All Campus Zones</option>
            {CAMPUS_ZONES.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="text-xs font-medium text-slate-600" aria-live="polite">
        Showing {filteredItems.length} of {initialItems.length} active report
        {initialItems.length === 1 ? "" : "s"}
      </p>

      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-600">
          No active reports match your current filters.
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredItems.map((item) => (
            <article
              key={item.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              <div className="aspect-[16/10] w-full bg-slate-100">
                {item.signed_image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.signed_image_url}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-slate-600">
                    Photo unavailable
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col justify-between space-y-4 p-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <TypeBadge type={item.type} />
                    <ItemStatusBadge status={item.status} />
                  </div>

                  <h2 className="text-base font-semibold text-slate-900">
                    {item.title}
                  </h2>

                  <p className="line-clamp-2 text-sm text-slate-600">
                    {item.description}
                  </p>

                  {item.ai_attributes && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                        <Sparkles className="h-3 w-3" />
                        {item.ai_attributes.mainColor}
                      </span>
                      {item.ai_attributes.brand && (
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {item.ai_attributes.brand}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5" />
                    <span>{item.category}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{item.campus_zone}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>
                      Reported {new Date(item.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
