"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, ArrowRight, Eye, EyeOff, MailCheck, PlayCircle, Shield, Briefcase, Calculator, ClipboardList, Search as SearchIcon } from "@/components/icons";
import { AuthSplit, PasswordRules } from "./AuthLayout";
import { resetSchema, signInSchema, signUpSchema } from "./schemas";
import { Alert, Button, Checkbox, Field, Input } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { useStore } from "@/context/AppStore";
import { DEMO_EMAIL, DEMO_PASSWORD } from "@/data/seed";
import { accountApi } from "@/services/accountApi";
import { ROLE_DESCRIPTIONS } from "@/lib/permissions";
import type { Role } from "@/types";

function PasswordInput({ id, invalid, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={id} type={show ? "text" : "password"} invalid={invalid} className="pr-10" {...rest} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}
        className="absolute right-2 top-1/2 -translate-y-1/2 grid h-7 w-7 place-items-center rounded-full text-ink-400 hover:text-ink-900">
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function useRedirectIfSignedIn(target = "/dashboard") {
  const { state } = useStore();
  const router = useRouter();
  useEffect(() => { if (state.session) router.replace(state.session.orgId ? target : "/onboarding"); }, [state.session, router, target]);
}

// ---------------- Sign In ----------------
export function SignInPage() {
  const { actions, state } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const requested = params.get("next") ?? "";
  const next = /^\/(?![\/\\])[^\\\s]*$/.test(requested) ? requested : "/dashboard";
  useRedirectIfSignedIn(next);
  const { register, handleSubmit, formState: { errors, isSubmitting }, setValue, watch } = useForm({
    resolver: zodResolver(signInSchema), defaultValues: { email: "", password: "", remember: true },
  });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    const res = await actions.signIn(v.email, v.password, v.remember);
    if (res.ok) { toast.success("Signed in", "Welcome back to AssetLink."); router.replace(res.onboarding ? "/onboarding" : next); }
    else if (res.error === "verify") router.push("/verify-email");
    else setError(res.error);
  });

  return (
    <AuthSplit>
      <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Welcome back to AssetLink</h1>
      <p className="mt-2 text-[14.5px] text-ink-500">Manage your capital assets, simplify financial reporting, and stay audit-ready.</p>
      {(error || state.authUnavailable) && <div className="mt-6"><Alert tone="red">{error ?? "The account service could not be reached. You can still explore the demo."}</Alert></div>}
      <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
        <Field label="Email address" htmlFor="email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" placeholder="you@organization.gov" invalid={!!errors.email} {...register("email")} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password?.message}>
          <PasswordInput id="password" autoComplete="current-password" placeholder="Enter your password" invalid={!!errors.password} {...register("password")} />
        </Field>
        <div className="flex items-center justify-between">
          <Checkbox label="Remember me" checked={watch("remember")} onChange={(v) => setValue("remember", v)} />
          <Link href="/forgot-password" className="text-[13.5px] font-medium text-brand-600 hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Sign In</Button>
      </form>
      <div className="my-6 flex items-center gap-3 text-[12px] text-ink-400"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
      <Button variant="secondary" size="lg" className="w-full" icon={<PlayCircle className="h-4 w-4 text-brand-500" />} loading={demoLoading}
        onClick={async () => { setDemoLoading(true); try { await actions.demoSignIn(); router.replace(next); } catch (error) { setError(errorText(error)); } finally { setDemoLoading(false); } }}>
        Explore AssetLink
      </Button>
      <div className="mt-5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-[13px] text-ink-700">
        <div className="font-medium text-ink-900">Demo workspace access</div>
        <div className="mt-1 tabular">Email: <span className="font-medium">{DEMO_EMAIL}</span> · Password: <span className="font-medium">{DEMO_PASSWORD}</span></div>
        <button type="button" className="mt-1.5 text-[12.5px] font-medium text-brand-600 hover:underline" onClick={() => { setValue("email", DEMO_EMAIL); setValue("password", DEMO_PASSWORD); }}>Use these credentials</button>
        <span aria-hidden className="mx-2 text-ink-300">·</span>
        <Link href="/explore" className="text-[12.5px] font-medium text-brand-600 hover:underline">Sign in with a specific role</Link>
      </div>
      <p className="mt-6 text-center text-[13.5px] text-ink-500">New to AssetLink? <Link href="/sign-up" className="font-medium text-brand-600 hover:underline">Create an account</Link></p>
    </AuthSplit>
  );
}

// ---------------- Create Account ----------------
export function SignUpPage() {
  const { actions } = useStore();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  useRedirectIfSignedIn();
  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(signUpSchema), defaultValues: { firstName: "", lastName: "", email: "", orgName: "", password: "", confirm: "", terms: false as unknown as true },
  });
  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    const res = await actions.register(v);
    if (!res.ok) setError(res.error ?? "Unable to create account.");
    else router.push("/verify-email");
  });
  return (
    <AuthSplit wide>
      <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Create your AssetLink account</h1>
      <p className="mt-2 text-[14.5px] text-ink-500">Set up a workspace for your finance team in a few minutes.</p>
      {error && <div className="mt-6"><Alert tone="red">{error}</Alert></div>}
      <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="First name" htmlFor="firstName" error={errors.firstName?.message} required><Input id="firstName" autoComplete="given-name" invalid={!!errors.firstName} {...register("firstName")} /></Field>
          <Field label="Last name" htmlFor="lastName" error={errors.lastName?.message} required><Input id="lastName" autoComplete="family-name" invalid={!!errors.lastName} {...register("lastName")} /></Field>
        </div>
        <Field label="Work email" htmlFor="email" error={errors.email?.message} required><Input id="email" type="email" autoComplete="email" placeholder="name@agency.gov" invalid={!!errors.email} {...register("email")} /></Field>
        <Field label="Organization name" htmlFor="orgName" error={errors.orgName?.message} required><Input id="orgName" placeholder="e.g., Village of Westfield" invalid={!!errors.orgName} {...register("orgName")} /></Field>
        <Field label="Password" htmlFor="password" error={errors.password?.message} required>
          <PasswordInput id="password" autoComplete="new-password" invalid={!!errors.password} {...register("password")} />
          <PasswordRules value={watch("password") ?? ""} />
        </Field>
        <Field label="Confirm password" htmlFor="confirm" error={errors.confirm?.message} required><PasswordInput id="confirm" autoComplete="new-password" invalid={!!errors.confirm} {...register("confirm")} /></Field>
        <div>
          <Checkbox checked={!!watch("terms")} onChange={(v) => setValue("terms", v as true, { shouldValidate: true })}
            label={<>I agree to the <span className="font-medium text-brand-600">Terms of Service</span> and <span className="font-medium text-brand-600">Privacy Policy</span></>} />
          {errors.terms && <p role="alert" className="mt-1.5 text-[12.5px] text-danger-700">{errors.terms.message}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Create Account</Button>
      </form>
      <p className="mt-6 text-center text-[13.5px] text-ink-500">Already have an account? <Link href="/sign-in" className="font-medium text-brand-600 hover:underline">Sign in</Link></p>
    </AuthSplit>
  );
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "The request failed. Try again.";
}

function useEmailToken() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    setToken(new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "");
  }, []);
  return token;
}

export function VerifyEmailPage() {
  const { actions } = useStore();
  const router = useRouter();
  const token = useEmailToken();
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <AuthSplit>
      <div className="grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-500"><MailCheck className="h-6 w-6" /></div>
      <h1 className="mt-5 text-2xl font-semibold">{token ? "Verify your email" : "Check your inbox"}</h1>
      <p className="mt-2 text-sm text-ink-500">{token ? "Enter the password you chose at sign-up." : "Open the verification link sent to your email. You can request another link below."}</p>
      {error && <div className="mt-4"><Alert tone="red">{error}</Alert></div>}
      {sent && <div className="mt-4"><Alert tone="green">If this address has a pending account, a new link was requested.</Alert></div>}
      <form className="mt-6 space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        setError(""); setSent(false); setBusy(true);
        try {
          if (token) {
            await actions.verifyEmail(token, password);
            router.replace("/onboarding");
          } else {
            await accountApi("/auth/verification/resend", { email });
            setSent(true);
          }
        } catch (error) { setError(errorText(error)); } finally { setBusy(false); }
      }}>
        {token ? <Field label="Password" htmlFor="verify-password"><PasswordInput id="verify-password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
          : <Field label="Email address" htmlFor="verify-email"><Input id="verify-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>}
        <Button type="submit" loading={busy}>{token ? "Verify email address" : "Resend verification email"}</Button>
      </form>
      {token && <a className="mt-4 block text-sm text-brand-600" href="/verify-email">Request a new link</a>}
      <Link className="mt-4 block text-sm text-brand-600" href="/sign-in">Return to sign in</Link>
    </AuthSplit>
  );
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.string().email("Enter a valid email address") })) });
  const onSubmit = handleSubmit(async ({ email }) => {
    setError("");
    try { await accountApi("/auth/forgot-password", { email }); setSent(true); }
    catch (error) { setError(errorText(error)); }
  });
  return (
    <AuthSplit>
      <Link href="/sign-in" className="inline-flex items-center gap-1.5 text-sm text-ink-500"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link>
      <h1 className="mt-6 text-2xl font-semibold">{sent ? "Check your inbox" : "Reset your password"}</h1>
      {error && <div className="mt-4"><Alert tone="red">{error}</Alert></div>}
      {sent ? <p className="mt-3 text-sm text-ink-500">If the address belongs to a verified account, check for a password reset link.</p> : (
        <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
          <Field label="Email address" htmlFor="email" error={errors.email?.message}><Input id="email" type="email" autoComplete="email" {...register("email")} /></Field>
          <Button type="submit" size="lg" loading={isSubmitting}>Request reset link</Button>
        </form>
      )}
    </AuthSplit>
  );
}

export function ResetPasswordPage() {
  const { actions } = useStore();
  const router = useRouter();
  const toast = useToast();
  const token = useEmailToken();
  const [error, setError] = useState("");
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(resetSchema) });
  const onSubmit = handleSubmit(async ({ password }) => {
    setError("");
    try {
      if (!token) return;
      await actions.resetPassword(token, password);
      toast.success("Password updated", "Sign in with your new password.");
      router.replace("/sign-in");
    } catch (error) { setError(errorText(error)); }
  });
  return (
    <AuthSplit>
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      {error && <div className="mt-4"><Alert tone="red">{error}</Alert></div>}
      {token ? (
        <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
          <Field label="New password" htmlFor="password" error={errors.password?.message}>
            <PasswordInput id="password" autoComplete="new-password" {...register("password")} />
            <PasswordRules value={watch("password") ?? ""} />
          </Field>
          <Field label="Confirm new password" htmlFor="confirm" error={errors.confirm?.message}><PasswordInput id="confirm" autoComplete="new-password" {...register("confirm")} /></Field>
          <Button type="submit" size="lg" loading={isSubmitting}>Update password</Button>
        </form>
      ) : null}
      <Link className="mt-5 block text-sm text-brand-600" href="/forgot-password">Request a new link</Link>
    </AuthSplit>
  );
}

export function AcceptInvitationPage() {
  const { state, actions } = useStore();
  const router = useRouter();
  const token = useEmailToken();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <AuthSplit>
      <h1 className="text-2xl font-semibold">Accept your workspace invitation</h1>
      {error && <div className="mt-4"><Alert tone="red">{error}</Alert></div>}
      {token ? <form className="mt-6 space-y-4" onSubmit={async (event) => {
        event.preventDefault();
        setError(""); setBusy(true);
        try { await actions.acceptInvitation(token, password); router.replace("/dashboard"); }
        catch (error) { setError(errorText(error)); } finally { setBusy(false); }
      }}>
        {!state.live && <>
          <Field label="Create a password" htmlFor="invite-password"><PasswordInput id="invite-password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
          <PasswordRules value={password} />
          <p className="text-sm text-ink-500">Already have an account? Sign in with the invited address, then reopen the email link.</p>
          <Link href="/sign-in" className="text-sm text-brand-600">Sign in</Link>
        </>}
        <Button type="submit" loading={busy}>Accept invitation</Button>
        {state.live && <Button type="button" variant="secondary" disabled={busy} onClick={async () => {
          try { await actions.signOut(); router.replace("/sign-in"); }
          catch (error) { setError(errorText(error)); }
        }}>Sign in as a different user</Button>}
      </form> : <p className="mt-4 text-sm text-ink-500">Open the invitation link from your email.</p>}
    </AuthSplit>
  );
}

// ---------------- Demo Access ----------------
const DEMO_ROLES: { role: Role; icon: typeof Shield }[] = [
  { role: "Finance Director", icon: Briefcase },
  { role: "Asset Manager", icon: ClipboardList },
  { role: "Accountant", icon: Calculator },
  { role: "Auditor", icon: SearchIcon },
  { role: "Organization Administrator", icon: Shield },
];
export function DemoAccessPage() {
  const { actions } = useStore();
  const router = useRouter();
  const [loading, setLoading] = useState<Role | null>(null);
  const [error, setError] = useState('');
  return (
    <AuthSplit wide>
      <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Choose how to sign in</h1>
      <p className="mt-2 text-[14.5px] text-ink-500">Open the City of Brookfield — Finance Department workspace with the permissions of a specific role. You can change this later from the account menu.</p>
      {error && <div className="mt-4"><Alert tone="red">{error}</Alert></div>}
      <ul className="mt-7 space-y-2.5">
        {DEMO_ROLES.map(({ role, icon: Icon }) => (
          <li key={role}>
            <button disabled={!!loading} onClick={async () => { setLoading(role); try { await actions.demoSignIn(role); router.replace("/dashboard"); } catch (error) { setError(errorText(error)); } finally { setLoading(null); } }}
              className="group flex w-full items-center gap-4 rounded-xl border border-line bg-surface px-4 py-3.5 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/40 disabled:opacity-60">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-brand-50 text-brand-600"><Icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-ink-900">{role}</span>
                <span className="block text-[12.5px] text-ink-500">{ROLE_DESCRIPTIONS[role]}</span>
              </span>
              {loading === role ? <span className="h-4 w-4 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" /> : <ArrowRight className="h-4 w-4 text-ink-400 group-hover:text-brand-500" />}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[13px] text-ink-500">Each option signs in as Sarah Mitchell with that role’s permissions. Setting up a new organization? <Link href="/sign-up" className="font-medium text-brand-600 hover:underline">Create an account</Link>.</p>
    </AuthSplit>
  );
}
