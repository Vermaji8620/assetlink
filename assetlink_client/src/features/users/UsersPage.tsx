"use client";

import { useMemo, useState } from "react";
import type { AppColumnDef } from "@/components/tables/DataTable";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Check, MoreHorizontal, Pencil, Search, Shuffle, UserCheck, UserPlus, UserX, Users } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert, Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, Dropdown, EmptyState, Field, Input, MenuItem, Modal, Select } from "@/components/ui";
import { DataTable } from "@/components/tables/DataTable";
import { useToast } from "@/components/feedback";
import { RequirePermission } from "@/features/system/SystemPages";
import { ROLE_DESCRIPTIONS, ROLE_PERMISSIONS } from "@/lib/permissions";
import { request } from "@/services/mockApi";
import { fmtRelative } from "@/utils/format";
import type { Role, User } from "@/types";

const ROLES: Role[] = ["Organization Administrator", "Finance Director", "Asset Manager", "Accountant", "Auditor"];
const schema = z.object({
  firstName: z.string().trim().min(1, "Enter a first name"),
  lastName: z.string().trim().min(1, "Enter a last name"),
  email: z.string().email("Enter a valid email"),
  role: z.enum(["Organization Administrator", "Finance Director", "Asset Manager", "Accountant", "Auditor"]),
  department: z.string().min(1, "Enter a department"),
  title: z.string().trim().min(2, "Enter a job title"),
});
type FormValues = z.infer<typeof schema>;

export function UsersPage() {
  return <RequirePermission perm="users:manage"><Users_ /></RequirePermission>;
}

function Users_() {
  const { state, org, user: me, role: myRole, actions } = useApp();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("");
  const [statusF, setStatusF] = useState("");
  const [modal, setModal] = useState<{ mode: "invite" | "edit"; user?: User } | null>(null);
  const [toggle, setToggle] = useState<User | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [previewInvite, setPreviewInvite] = useState<{ url: string; orgId: string } | null>(null);
  const previewInviteUrl = previewInvite?.orgId === org.id ? previewInvite.url : undefined;
  const users = state.users.filter((u) => u.orgIds.includes(org.id));
  const shown = users.filter((u) => (!q || `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(q.toLowerCase())) && (!roleF || u.role === roleF) && (!statusF || u.status === statusF));
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });

  const open = (mode: "invite" | "edit", u?: User) => {
    setFormErr(null);
    reset(u ? { firstName: u.firstName, lastName: u.lastName, email: u.email, role: u.role, department: u.department, title: u.title } : { firstName: "", lastName: "", email: "", role: "Accountant", department: org.departments[0] ?? "Finance", title: "" });
    setModal({ mode, user: u });
  };
  const submit = handleSubmit(async (v) => {
    if (modal?.mode === "invite") {
      const res = await request(() => actions.inviteUser(v));
      if (!res.ok) return setFormErr(res.error ?? "Unable to invite user.");
      if (res.previewInviteUrl) setPreviewInvite({ url: res.previewInviteUrl, orgId: org.id });
      else if (res.emailDelivered === false) toast.warning("Invitation saved", "Email delivery failed. Use Resend invitation to try again.");
      else toast.success("Invitation created", `${v.firstName} ${v.lastName} was invited as ${v.role}.`);
    } else if (modal?.user) {
      try { await actions.updateUser(modal.user.id, v); } catch (error) { return setFormErr(error instanceof Error ? error.message : "Unable to update member."); }
      toast.success("User updated", `${v.firstName} ${v.lastName}`);
    }
    setModal(null);
  });

  const columns = useMemo<AppColumnDef<User>[]>(() => [
    { id: "name", accessorFn: (u) => `${u.firstName} ${u.lastName}`, header: "Name", cell: (c) => <div className="flex items-center gap-3"><Avatar name={c.getValue() as string} size="sm" /><div><div className="font-medium text-ink-900">{c.getValue() as string}{c.row.original.id === me.id && <span className="ml-1.5 text-[12px] text-ink-500">(you)</span>}</div><div className="text-[12px] text-ink-500">{c.row.original.title}</div></div></div> },
    { accessorKey: "email", header: "Email" },
    { accessorKey: "role", header: "Role", cell: (c) => (
      <div onClick={(e) => e.stopPropagation()}>
        <Select aria-label={`Change role for ${c.row.original.firstName} ${c.row.original.lastName}`} className="h-8 text-[13px] min-w-[200px]" value={c.row.original.role}
          onChange={async (e) => { const role = e.target.value as Role; try { await actions.updateUser(c.row.original.id, { role }); toast.success("Role updated", `${c.row.original.firstName} ${c.row.original.lastName} is now ${e.target.value}.`); } catch (error) { toast.error("Could not update role", error instanceof Error ? error.message : undefined); } }}>
          {ROLES.map((r) => <option key={r}>{r}</option>)}
        </Select>
      </div>
    ) },
    { accessorKey: "department", header: "Department" },
    { accessorKey: "status", header: "Account Status", cell: (c) => <Badge dot tone={c.row.original.status === "Active" ? "green" : c.row.original.status === "Invited" ? "amber" : "neutral"}>{c.row.original.status}</Badge> },
    { accessorKey: "lastActive", header: "Last Active", cell: (c) => (c.row.original.status === "Invited" ? <span className="text-ink-500">Invitation pending</span> : fmtRelative(c.getValue() as string)) },
    { id: "actions", header: () => <span className="sr-only">Actions</span>, enableSorting: false, cell: (c) => {
      const u = c.row.original;
      return (
        <div className="flex justify-end">
          <Dropdown width="w-52" trigger={({ toggle: t }) => <button onClick={t} aria-label={`Actions for ${u.firstName} ${u.lastName}`} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-canvas hover:text-ink-900"><MoreHorizontal className="h-4 w-4" /></button>}>
            {(close) => (
              <>
                <MenuItem icon={<Pencil className="h-4 w-4" />} onClick={() => { close(); open("edit", u); }}>Edit user</MenuItem>
                {u.status === "Invited" && (state.live
                  ? <MenuItem icon={<UserCheck className="h-4 w-4" />} onClick={async () => {
                    close();
                    try {
                      const result = await actions.resendInvitation(u.id);
                      if (result.previewInviteUrl) setPreviewInvite({ url: result.previewInviteUrl, orgId: org.id });
                      else toast.success("Invitation resent");
                    } catch (error) {
                      toast.error("Could not resend invitation", error instanceof Error ? error.message : undefined);
                    }
                  }}>Resend invitation</MenuItem>
                  : <MenuItem icon={<UserCheck className="h-4 w-4" />} onClick={async () => { close(); await actions.updateUser(u.id, { status: "Active", lastActive: new Date().toISOString() }); toast.success("Invitation marked as accepted"); }}>Mark as accepted</MenuItem>)}
                {u.id !== me.id && u.status !== "Invited" && <MenuItem danger={u.status === "Active"} icon={u.status === "Active" ? <UserX className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />} onClick={() => { close(); setToggle(u); }}>{u.status === "Active" ? "Deactivate" : "Activate"}</MenuItem>}
              </>
            )}
          </Dropdown>
        </div>
      );
    } },
  ], [me.id, org.id, state.live]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-6">
      <PageHeader title="User Management" scene="park" description={`Manage people with access to ${org.name}.`} actions={<Button icon={<UserPlus className="h-4 w-4" />} onClick={() => open("invite")}>Invite User</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 px-4 py-3 border-b border-line">
          <div className="relative flex-1 min-w-[220px] max-w-sm"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400" /><Input aria-label="Search users" placeholder="Search name or email…" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="w-56"><Select aria-label="Filter by role" value={roleF} onChange={(e) => setRoleF(e.target.value)}><option value="">All roles</option>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select></div>
          <div className="w-44"><Select aria-label="Filter by status" value={statusF} onChange={(e) => setStatusF(e.target.value)}><option value="">All statuses</option><option>Active</option><option>Invited</option><option>Deactivated</option></Select></div>
        </div>
        <DataTable data={shown} columns={columns} getRowId={(u) => u.id} resetKey={`${q}${roleF}${statusF}`} caption="Users"
          empty={<EmptyState icon={<Users className="h-5 w-5" />} title="No users found" body="Adjust your search or invite a teammate." />} />
      </Card>

      {!state.live && <Card>
        <CardHeader title="Role previews" description="Preview AssetLink as each role to verify navigation and permissions before assigning access." />
        <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-5">
          {ROLES.map((r) => (
            <div key={r} className={`flex flex-col rounded-xl border p-4 ${r === myRole ? "border-brand-400 bg-brand-50/40" : "border-line"}`}>
              <div className="text-[14px] font-semibold">{r}</div>
              <p className="mt-1 text-[12.5px] text-ink-500 flex-1">{ROLE_DESCRIPTIONS[r]}</p>
              <div className="mt-2 text-[12px] text-ink-500">{ROLE_PERMISSIONS[r].length} permissions</div>
              <Button size="sm" className="mt-3" variant={r === myRole ? "subtle" : "secondary"} icon={r === myRole ? <Check className="h-3.5 w-3.5" /> : <Shuffle className="h-3.5 w-3.5" />} disabled={r === myRole}
                onClick={() => { actions.setRole(r); toast.info(`Now viewing as ${r}`, "Navigation and actions now reflect this role."); }}>{r === myRole ? "Current role" : "Switch to role"}</Button>
            </div>
          ))}
        </div>
      </Card>}

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.mode === "invite" ? "Invite User" : "Edit User"} description={modal?.mode === "invite" ? "They’ll appear as Invited until they accept." : undefined}
        footer={<><Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button><Button loading={isSubmitting} onClick={submit}>{modal?.mode === "invite" ? "Send invitation" : "Save changes"}</Button></>}>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
          {formErr && <div className="sm:col-span-2"><Alert tone="red">{formErr}</Alert></div>}
          <Field label="First name" htmlFor="u-first" error={errors.firstName?.message} required><Input id="u-first" readOnly={state.live && modal?.mode === "edit"} invalid={!!errors.firstName} {...register("firstName")} /></Field>
          <Field label="Last name" htmlFor="u-last" error={errors.lastName?.message} required><Input id="u-last" readOnly={state.live && modal?.mode === "edit"} invalid={!!errors.lastName} {...register("lastName")} /></Field>
          <Field label="Email" htmlFor="u-email" error={errors.email?.message} required className="sm:col-span-2"><Input id="u-email" type="email" readOnly={modal?.mode === "edit"} invalid={!!errors.email} {...register("email")} /></Field>
          <Field label="Role" htmlFor="u-role" required><Select id="u-role" {...register("role")}>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select></Field>
          <Field label="Department" htmlFor="u-dept" error={errors.department?.message} required><Input id="u-dept" list="u-depts" invalid={!!errors.department} {...register("department")} /><datalist id="u-depts">{["Finance", ...org.departments].map((d) => <option key={d} value={d} />)}</datalist></Field>
          <Field label="Job title" htmlFor="u-title" error={errors.title?.message} required className="sm:col-span-2"><Input id="u-title" invalid={!!errors.title} {...register("title")} /></Field>
        </form>
      </Modal>
      <Modal open={!!previewInviteUrl} onClose={() => setPreviewInvite(null)} title="Test invitation link"
        description="Open this link in a separate browser session as the test invitee."
        footer={<><Button variant="secondary" onClick={() => setPreviewInvite(null)}>Done</Button><Button onClick={async () => {
          if (!previewInviteUrl) return;
          try {
            await navigator.clipboard.writeText(previewInviteUrl);
            toast.success("Invitation link copied");
          } catch {
            toast.error("Could not copy automatically", "Select and copy the link from the field.");
          }
        }}>Copy link</Button></>}>
        <Field label="Invitation link" htmlFor="preview-invite-link">
          <Input id="preview-invite-link" readOnly value={previewInviteUrl ?? ""} onFocus={(event) => event.currentTarget.select()} />
        </Field>
      </Modal>
      <ConfirmDialog open={!!toggle} onClose={() => setToggle(null)} tone={toggle?.status === "Active" ? "danger" : "primary"}
        title={toggle?.status === "Active" ? "Deactivate user?" : "Activate user?"} confirmLabel={toggle?.status === "Active" ? "Deactivate" : "Activate"}
        body={toggle?.status === "Active" ? <>{toggle?.firstName} {toggle?.lastName} will lose access to this workspace.</> : <>{toggle?.firstName} {toggle?.lastName} will regain access.</>}
        onConfirm={async () => { if (!toggle) return; try { await actions.updateUser(toggle.id, { status: toggle.status === "Active" ? "Deactivated" : "Active" }); toast.success(toggle.status === "Active" ? "User deactivated" : "User activated"); setToggle(null); } catch (error) { toast.error("Could not update member", error instanceof Error ? error.message : undefined); } }} />
    </div>
  );
}
