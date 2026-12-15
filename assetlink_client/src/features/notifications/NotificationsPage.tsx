"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellOff, Calculator, Check, CheckCheck, FileBarChart, HandCoins, Archive, Landmark, ShieldCheck } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, Card, CardHeader, EmptyState, Switch, Tabs } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { cn, fmtDateTime, fmtRelative } from "@/utils/format";
import type { AppNotification } from "@/types";

const ICON: Record<AppNotification["category"], typeof Bell> = { Depreciation: Calculator, Infrastructure: Landmark, Grants: HandCoins, Dispositions: Archive, Reports: FileBarChart, Compliance: ShieldCheck };
type Filter = "all" | "unread" | AppNotification["category"];

export function NotificationsPage() {
  const { data, state, actions } = useApp();
  const router = useRouter();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const list = data.notifications.filter((n) => filter === "all" || (filter === "unread" ? !n.read : n.category === filter)).sort((a, b) => b.date.localeCompare(a.date));
  const unread = data.notifications.filter((n) => !n.read).length;
  const prefs = state.notificationPrefs;
  const cats: AppNotification["category"][] = ["Depreciation", "Infrastructure", "Grants", "Dispositions", "Reports", "Compliance"];

  return (
    <div>
      <PageHeader title="Notifications" scene="water" description="Reminders and updates about depreciation, infrastructure, grants, dispositions and reports."
        actions={<Button variant="secondary" icon={<CheckCheck className="h-4 w-4" />} disabled={!unread} onClick={() => { actions.markAllRead(); toast.success("All notifications marked as read"); }}>Mark all as read</Button>} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <Tabs className="px-4" value={filter} onChange={setFilter} tabs={[{ value: "all", label: "All", count: data.notifications.length }, { value: "unread", label: "Unread", count: unread }, ...cats.map((c) => ({ value: c as Filter, label: c }))]} />
          {list.length ? (
            <ul className="divide-y divide-line">
              {list.map((n) => {
                const Icon = ICON[n.category];
                return (
                  <li key={n.id} className={cn("flex gap-4 px-5 py-4", !n.read && "bg-brand-50/30")}>
                    <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", n.read ? "bg-canvas text-ink-500" : "bg-brand-50 text-brand-600")}><Icon className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn("text-[14px]", n.read ? "text-ink-700" : "font-semibold text-ink-900")}>{n.title}</span>
                        {!n.read && <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-white">New</span>}
                      </div>
                      <p className="text-[13px] text-ink-500 mt-0.5">{n.body}</p>
                      <div className="text-[12px] text-ink-400 mt-1" title={fmtDateTime(n.date)}>{n.category} · {fmtRelative(n.date)}</div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                      {n.href && <Button size="sm" variant="secondary" onClick={() => { actions.markRead(n.id); router.push(n.href!); }}>View record</Button>}
                      {!n.read && <Button size="sm" variant="ghost" icon={<Check className="h-3.5 w-3.5" />} onClick={() => actions.markRead(n.id)}>Mark as read</Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState icon={<BellOff className="h-5 w-5" />} title={filter === "unread" ? "You’re all caught up" : "No notifications"} body="New reminders and updates will appear here." />}
        </Card>
        <Card className="h-fit">
          <CardHeader title="Notification preferences" description="Saved in this browser" />
          <div className="space-y-5 p-5">
            <Switch label="Depreciation reminders" description="Monthly runs and pending calculations" checked={prefs.depreciation} onChange={(v) => { actions.setNotificationPrefs({ ...prefs, depreciation: v }); toast.success("Preferences saved"); }} />
            <Switch label="Compliance review reminders" description="Review items, assessments and dispositions" checked={prefs.compliance} onChange={(v) => { actions.setNotificationPrefs({ ...prefs, compliance: v }); toast.success("Preferences saved"); }} />
            <Switch label="Grant restriction reminders" description="Grant-funded assets and review dates" checked={prefs.grants} onChange={(v) => { actions.setNotificationPrefs({ ...prefs, grants: v }); toast.success("Preferences saved"); }} />
            <Switch label="Report notifications" description="When reports are generated" checked={prefs.reports} onChange={(v) => { actions.setNotificationPrefs({ ...prefs, reports: v }); toast.success("Preferences saved"); }} />
            <div className="border-t border-line pt-5"><Switch label="Email digest" description="Weekly summary of open items" checked={prefs.email} onChange={(v) => { actions.setNotificationPrefs({ ...prefs, email: v }); toast.success("Preferences saved"); }} /></div>
          </div>
        </Card>
      </div>
    </div>
  );
}
