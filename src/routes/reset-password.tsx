import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { AuthLayout, Field, inputClass } from "@/components/AuthLayout";
import { Icon } from "@/components/Icon";
import { supabase } from "@/lib/supabase";
import { toast } from "sonner";

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
  head: () => ({
    meta: [
      { title: "Reset Password | IEEE Student Ambassador Programme" },
      { name: "description", content: "Set a new password for your IEEE Ambassador Portal account." },
    ],
  }),
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [done, setDone] = useState(false);

  // Supabase sends the recovery token as a hash fragment.
  // onAuthStateChange fires a PASSWORD_RECOVERY event when it detects the token.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setSessionReady(true);
      }
    });
    // Also check if we already have an active recovery session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) setSessionReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (password.length < 8) {
      setErrorMsg("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords don't match.");
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSubmitting(false);

    if (error) {
      setErrorMsg(error.message);
    } else {
      setDone(true);
      toast.success("Password updated! You can now log in with your new password.");
      setTimeout(() => navigate({ to: "/login" }), 2500);
    }
  };

  if (done) {
    return (
      <AuthLayout>
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-secondary-container flex items-center justify-center mx-auto mb-4">
            <Icon name="check_circle" className="text-secondary text-[36px]" />
          </div>
          <h1 className="text-headline-lg text-on-surface mb-2">Password Updated!</h1>
          <p className="text-body-md text-on-surface-variant">
            Your password has been changed. Redirecting you to login…
          </p>
        </div>
      </AuthLayout>
    );
  }

  if (!sessionReady) {
    return (
      <AuthLayout>
        <div className="text-center">
          <Icon name="progress_activity" className="animate-spin text-primary text-[40px] mx-auto mb-4" />
          <h1 className="text-headline-md text-on-surface mb-2">Verifying link…</h1>
          <p className="text-body-md text-on-surface-variant">
            Please wait while we verify your reset link. This may take a moment.
          </p>
          <p className="text-body-sm text-on-surface-variant mt-4 opacity-70">
            If nothing happens, the link may have expired. <br />
            <button
              onClick={() => navigate({ to: "/login" })}
              className="text-primary hover:underline font-label-sm"
            >
              Return to login
            </button>
          </p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <div className="mb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 bg-surface-container rounded-full mb-4">
          <Icon name="lock_reset" className="text-primary text-[14px]" />
          <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-widest">
            IEEE SB SJCET
          </span>
        </div>
        <h1 className="text-headline-lg text-on-surface mb-2">Set New Password</h1>
        <p className="text-body-md text-on-surface-variant">
          Choose a strong password for your ambassador account.
        </p>
      </div>

      {errorMsg && (
        <div className="bg-error-container text-on-error-container rounded-lg p-3 mb-4 flex items-start gap-2 text-body-sm">
          <Icon name="error" className="shrink-0 mt-0.5 text-[18px]" />
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleReset} className="space-y-4">
        <Field id="new-password" label="New Password" icon="lock">
          <div className="relative">
            <input
              id="new-password"
              className={`${inputClass} pr-12`}
              placeholder="Min. 8 characters"
              required
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
            />
            <button
              type="button"
              aria-label="Toggle password visibility"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-on-surface-variant/60 hover:text-on-surface rounded-full hover:bg-surface-container transition-colors"
            >
              <Icon name={showPassword ? "visibility_off" : "visibility"} className="text-[20px]" />
            </button>
          </div>
        </Field>

        <Field id="confirm-password" label="Confirm Password" icon="lock_check">
          <input
            id="confirm-password"
            className={inputClass}
            placeholder="Re-enter your password"
            required
            type={showPassword ? "text" : "password"}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </Field>

        {/* Password strength hint */}
        {password && (
          <div className="flex gap-1 mt-1">
            {[1, 2, 3, 4].map((i) => {
              const strength = Math.min(
                Math.floor(
                  (password.length >= 8 ? 1 : 0) +
                  (/[A-Z]/.test(password) ? 1 : 0) +
                  (/[0-9]/.test(password) ? 1 : 0) +
                  (/[^A-Za-z0-9]/.test(password) ? 1 : 0),
                ),
                4,
              );
              return (
                <div
                  key={i}
                  className={`h-1.5 flex-1 rounded-full transition-colors ${
                    i <= strength
                      ? strength <= 1 ? "bg-error" : strength <= 2 ? "bg-tertiary" : "bg-secondary"
                      : "bg-surface-container-highest"
                  }`}
                />
              );
            })}
          </div>
        )}

        <div className="pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-primary text-on-primary font-label-md text-label-md py-3 px-6 rounded-lg shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 disabled:opacity-75"
          >
            {submitting && <Icon name="progress_activity" className="animate-spin text-[20px]" />}
            {submitting ? "Updating…" : "Update Password"}
          </button>
        </div>
      </form>
    </AuthLayout>
  );
}
