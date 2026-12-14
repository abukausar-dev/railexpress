"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, ShieldCheck, UserCircle2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";
import { useToast } from "@/components/ToastProvider";
import { authClient, updateUserProfile } from "@/lib/authClient";
import { ChangePasswordFormSchema } from "@/types/auth";

export default function ProfilePage() {
  const router = useRouter();
  const { user, loading, refreshUser } = useAuth();
  const toast = useToast();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
    if (user) {
      setName(user.name);
      setPhone(user.phone ?? "");
    }
  }, [loading, user, router]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setSaving(true);

    try {
      const profileRes = await updateUserProfile({
        name: name.trim(),
        phone: phone.trim() ? phone.trim() : null,
      });

      if (!profileRes.success) {
        setError(profileRes.error.message);
        toast.error("Update failed", profileRes.error.message);
        return;
      }

      if (newPassword || currentPassword) {
        const parsedPwd = ChangePasswordFormSchema.safeParse({
          currentPassword,
          newPassword,
        });
        if (!parsedPwd.success) {
          const msg = parsedPwd.error.issues[0]?.message ?? "Check password fields.";
          setError(msg);
          toast.warning("Invalid password input", msg);
          return;
        }

        const { error: pwdError } = await authClient.changePassword({
          currentPassword: parsedPwd.data.currentPassword,
          newPassword: parsedPwd.data.newPassword,
          revokeOtherSessions: true,
        });
        if (pwdError) {
          const msg = pwdError.message ?? "Unable to update password.";
          setError(msg);
          toast.error("Password change failed", msg);
          return;
        }

        setCurrentPassword("");
        setNewPassword("");
      }

      await refreshUser();
      setMessage("Profile updated successfully.");
      toast.success("Profile updated", "Your account settings have been saved.");
    } catch {
      const msg = "Unable to reach the Express API server.";
      setError(msg);
      toast.error("Connection error", msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <Navbar />
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        {loading || !user ? (
          <div className="surface-card flex items-center justify-center gap-2 rounded-3xl p-10 text-sm text-slate-600 dark:text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
            Loading your profile...
          </div>
        ) : (
          <div className="surface-card rounded-3xl p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 pb-6 dark:border-white/10">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <UserCircle2 className="h-7 w-7" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    {user.name}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {user.email}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {user.emailVerified ? "Verified" : "Unverified"}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
                  {user.role}
                </span>
              </div>
            </div>

            <form onSubmit={handleSave} className="mt-6 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="rail-input"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+88017XXXXXXXX"
                    className="rail-input"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200/80 pt-5 dark:border-white/10">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Change Password
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Leave blank to keep your existing sign-in credentials (for Google-only accounts, use Forgot Password to set one).
                </p>

                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Current Password
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="rail-input"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      New Password
                    </label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="8+ chars with letters & numbers"
                      className="rail-input"
                    />
                  </div>
                </div>
              </div>

              {error && (
                <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  {error}
                </p>
              )}

              {message && (
                <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
                  {message}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Link
                  href="/"
                  className="text-xs font-semibold text-slate-600 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-white"
                >
                  ← Back to Search
                </Link>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-500 disabled:opacity-60 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
