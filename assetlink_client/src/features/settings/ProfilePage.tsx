"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Camera, KeyRound, LogOut, Shuffle } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert, Avatar, Badge, Button, Card, Field, Input, Select, Switch } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { passwordSchema } from "@/features/auth/schemas";
import { PasswordRules } from "@/features/auth/AuthLayout";
import { ROLE_DESCRIPTIONS, ROLE_PERMISSIONS } from "@/lib/permissions";
import type { Role } from "@/types";

const ROLES: Role[] = ["Organization Administrator", "Finance Director", "Asset Manager", "Accountant", "Auditor"];
const profileSchema = z.object({ firstName: z.string().trim().min(1, "Enter a first name"), lastName: z.string().trim().min(1, "Enter a last name"), title: z.string().trim().min(2, "Enter a job title"), department: z.string().trim().min(2, "Enter a department") });
const pwSchema = z.object({ current: z.string().min(1, "Enter your current password"), next: passwordSchema, confirm: z.string() }).refine((v) => v.next === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

export function ProfilePage() {
  const { user, role, state, actions, org } = useApp();
  const router = useRouter();
  const toast = useToast();
  const [photo, setPhoto] = useState<string | null>(null);
  const [reduce, setReduce] = useState(false);
  useEffect(() => { try { setReduce(localStorage.getItem("assetlink:reduce-motion") === "1"); setPhoto(localStorage.getItem(`assetlink:photo:${user.id}`)); } catch {} }, [user.id]);

  const p = useForm({ resolver: zodResolver(profileSchema), defaultValues: { firstName: user.firstName, lastName: user.lastName, title: user.title, department: user.department } });
  const pw = useForm({ resolver: zodResolver(pwSchema), defaultValues: { current: "", next: "", confirm: "" } });

  const saveProfile = p.handleSubmit(async (v) => { try { await actions.updateProfile(v); p.reset(v); toast.success("Profile saved"); } catch (error) { toast.error("Could not save profile", error instanceof Error ? error.message : undefined); } });
  const savePw = pw.handleSubmit(async (v) => {
    const res = await actions.changePassword(v.current, v.next);
    if (!res.ok) { pw.setError("current", { message: res.error }); return; }
    pw.reset(); toast.success("Password updated", "Use your new password next time you sign in.");
  });

  return (
    <div className="space-y-6">
      <PageHeader title="User Profile" description="Your account details and display preferences."
        actions={<Button variant="secondary" icon={<LogOut className="h-4 w-4" />} onClick={async () => { try { await actions.signOut(); toast.success("Signed out"); router.push("/sign-in"); } catch (error) { toast.error("Could not sign out", error instanceof Error ? error.message : undefined); } }}>Sign Out</Button>} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card>
            <form onSubmit={saveProfile} noValidate>
              <div className="p-6">
                <div className="flex items-center gap-5">
                  {photo ? <img src={photo} alt="Profile photo" className="h-20 w-20 rounded-full object-cover" /> : <Avatar name={`${user.firstName} ${user.lastName}`} size="xl" />}
                  <div>
                    <div className="text-[17px] font-semibold">{user.firstName} {user.lastName}</div>
                    <div className="text-[13px] text-ink-500">{user.title} · {org.name}</div>
                    <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-brand-600 hover:underline">
                      <Camera className="h-4 w-4" /> Change photo
                      <input type="file" accept="image/*" className="sr-only" onChange={(e) => {
                        const f = e.target.files?.[0]; if (!f) return;
                        if (f.size > 200_000) { toast.error("Photo is too large", "Use an image under 200 KB."); return; }
                        const r = new FileReader(); r.onload = () => { const url = String(r.result); setPhoto(url); try { localStorage.setItem(`assetlink:photo:${user.id}`, url); } catch {} toast.success("Photo updated"); }; r.readAsDataURL(f);
                      }} />
                    </label>
                  </div>
                </div>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <Field label="First name" htmlFor="p-first" error={p.formState.errors.firstName?.message} required><Input id="p-first" invalid={!!p.formState.errors.firstName} {...p.register("firstName")} /></Field>
                  <Field label="Last name" htmlFor="p-last" error={p.formState.errors.lastName?.message} required><Input id="p-last" invalid={!!p.formState.errors.lastName} {...p.register("lastName")} /></Field>
                  <Field label="Email address" htmlFor="p-email" hint="Contact your administrator to change your sign-in email."><Input id="p-email" value={user.email} readOnly /></Field>
                  <Field label="Job title" htmlFor="p-title" error={p.formState.errors.title?.message} required><Input id="p-title" invalid={!!p.formState.errors.title} {...p.register("title")} /></Field>
                  <Field label="Department" htmlFor="p-dept" error={p.formState.errors.department?.message} required><Input id="p-dept" invalid={!!p.formState.errors.department} {...p.register("department")} /></Field>
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-line px-6 py-4"><Button type="button" variant="ghost" disabled={!p.formState.isDirty} onClick={() => p.reset()}>Discard</Button><Button type="submit" disabled={!p.formState.isDirty} loading={p.formState.isSubmitting}>Save profile</Button></div>
            </form>
          </Card>
          <Card>
            <form onSubmit={savePw} noValidate>
              <div className="p-6">
                <div className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-brand-500" /><h2 className="text-[15px] font-semibold">Change password</h2></div>
                <div className="mt-5 grid gap-4 sm:grid-cols-3">
                  <Field label="Current password" htmlFor="pw-cur" error={pw.formState.errors.current?.message}><Input id="pw-cur" type="password" autoComplete="current-password" invalid={!!pw.formState.errors.current} {...pw.register("current")} /></Field>
                  <Field label="New password" htmlFor="pw-new" error={pw.formState.errors.next?.message}><Input id="pw-new" type="password" autoComplete="new-password" invalid={!!pw.formState.errors.next} {...pw.register("next")} /></Field>
                  <Field label="Confirm new password" htmlFor="pw-conf" error={pw.formState.errors.confirm?.message}><Input id="pw-conf" type="password" autoComplete="new-password" invalid={!!pw.formState.errors.confirm} {...pw.register("confirm")} /></Field>
                </div>
                <PasswordRules value={pw.watch("next") ?? ""} />
              </div>
              <div className="flex justify-end border-t border-line px-6 py-4"><Button type="submit" loading={pw.formState.isSubmitting}>Update password</Button></div>
            </form>
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="text-[15px] font-semibold">Role & access</h2>
            <div className="mt-3 flex items-center gap-2"><Badge tone="blue">{role}</Badge>{role !== user.role && <span className="text-[12px] text-ink-500">Previewing role (account role: {user.role})</span>}</div>
            <p className="mt-2 text-[13px] text-ink-500">{ROLE_DESCRIPTIONS[role]}</p>
            <ul className="mt-3 flex flex-wrap gap-1.5">{ROLE_PERMISSIONS[role].map((x) => <li key={x}><Badge>{x}</Badge></li>)}</ul>
            {!state.live && <div className="mt-4"><label className="label" htmlFor="pr-role"><Shuffle className="inline h-3.5 w-3.5 mr-1" />View as role</label><Select id="pr-role" value={role} onChange={(e) => { actions.setRole(e.target.value as Role); toast.info(`Now viewing as ${e.target.value}`); }}>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select></div>}
          </Card>
          <Card className="p-5 space-y-5">
            <h2 className="text-[15px] font-semibold">Display preferences</h2>
            <Switch label="Collapse sidebar" description="Show icons only in the navigation" checked={state.sidebarCollapsed} onChange={() => actions.toggleSidebar()} />
            <Switch label="Reduce motion" description="Minimize animations and transitions" checked={reduce} onChange={(v) => { setReduce(v); try { localStorage.setItem("assetlink:reduce-motion", v ? "1" : "0"); } catch {} document.documentElement.classList.toggle("reduce-motion", v); }} />
          </Card>
        </div>
      </div>
    </div>
  );
}
