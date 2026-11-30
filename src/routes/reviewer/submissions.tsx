import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { ReviewerShell } from "@/components/ReviewerShell";
import { ReviewerGuard } from "@/components/AuthGuard";
import { Icon } from "@/components/Icon";
import {
  useReviewerAllAssignments,
  useSubmitReview,
  useReviewerReject,
} from "@/hooks/use-profiles";
import { useReviewerTasksWithCounts } from "@/hooks/use-tasks";
import { DEPT_MAP } from "@/lib/constants";
import { toast } from "sonner";
import { format } from "date-fns";
import { cn, formatTaskLabel, formatTaskNumber } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/reviewer/submissions")({
  component: ReviewerSubmissionsPage,
  head: () => ({
    meta: [{ title: "Submissions | Reviewer | IEEE Ambassador Portal" }],
  }),
});

function ReviewerSubmissionsPage() {
  return (
    <ReviewerGuard>
      <ReviewerSubmissionsInner />
    </ReviewerGuard>
  );
}

type Tab = "tasks" | "claimed" | "pending" | "reviewed";

const CATEGORY_LABELS: Record<string, string> = {
  event_organization: "Event",
  content_creation: "Content",
  mentorship: "Mentorship",
  outreach: "Outreach",
};

const CATEGORY_STYLES: Record<string, string> = {
  event_organization: "text-primary bg-primary-fixed",
  content_creation: "text-on-secondary-container bg-secondary-container",
  mentorship: "text-on-surface-variant bg-surface-container",
  outreach: "text-primary bg-primary/10",
};

function AvatarCircle({ name, url, size = "md" }: { name: string; url?: string | null; size?: "sm" | "md" }) {
  const initials = (name || "?").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const cls = size === "sm" ? "w-7 h-7 text-[10px]" : "w-10 h-10 font-label-sm";
  return url ? (
    <img alt={name} className={`${cls} rounded-full object-cover shrink-0`} src={url} />
  ) : (
    <div className={`${cls} rounded-full bg-primary-fixed flex items-center justify-center text-primary font-bold shrink-0`}>
      {initials}
    </div>
  );
}

function EmptyState({ icon, title, sub }: { icon: string; title: string; sub: string }) {
  return (
    <div className="text-center py-16 text-on-surface-variant">
      <Icon name={icon} className="text-[64px] opacity-20 mb-4" />
      <p className="text-headline-md">{title}</p>
      <p className="text-body-md mt-2 opacity-70">{sub}</p>
    </div>
  );
}

function ReviewerSubmissionsInner() {
  const { user } = useAuth();
  const { data: tasks, isLoading: tasksLoading } = useReviewerTasksWithCounts();
  const { data: allAssignments, isLoading: assignLoading } = useReviewerAllAssignments();
  const submitReview = useSubmitReview();
  const rejectSubmission = useReviewerReject();

  const [activeTab, setActiveTab] = useState<Tab>("tasks");
  const [expandedTask, setExpandedTask] = useState<string | null>(null);
  const [selected, setSelected] = useState<any | null>(null);
  const [remarks, setRemarks] = useState("");
  const [suggestedPoints, setSuggestedPoints] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [rejectMode, setRejectMode] = useState(false);

  // Group assignments by status
  const { claimed, pending, reviewed } = useMemo(() => {
    const a = allAssignments ?? [];
    return {
      claimed: a.filter((x) => x.status === "claimed"),
      pending: a.filter((x) => x.status === "submitted"),
      reviewed: a.filter((x) =>
        x.status === "reviewer_approved" || x.status === "reverted" || x.status === "rejected" || x.status === "approved"
      ),
    };
  }, [allAssignments]);

  // Assignments per task (for task detail expand)
  const assignmentsByTask = useMemo(() => {
    const map: Record<string, any[]> = {};
    for (const a of allAssignments ?? []) {
      if (!map[a.task_id]) map[a.task_id] = [];
      map[a.task_id]!.push(a);
    }
    return map;
  }, [allAssignments]);

  const handleSubmitReview = async () => {
    if (!selected || !remarks.trim()) return;
    setSubmitting(true);
    try {
      await submitReview.mutateAsync({
        assignmentId: selected.id,
        reviewerRemarks: remarks,
        reviewerPointsSuggested: parseInt(suggestedPoints, 10) || selected.task?.points_reward || 0,
      });
      toast.success("Review submitted to admin for final approval.");
      closeModal();
    } catch (err: any) {
      toast.error(err.message || "Failed to submit review");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!selected || !remarks.trim()) return;
    setSubmitting(true);
    try {
      await rejectSubmission.mutateAsync({
        assignmentId: selected.id,
        reviewerRemarks: remarks,
      });
      toast.success("Submission rejected. Ambassador can revise and re-submit.");
      closeModal();
    } catch (err: any) {
      toast.error(err.message || "Failed to reject submission");
    } finally {
      setSubmitting(false);
    }
  };

  const closeModal = () => {
    setSelected(null);
    setRemarks("");
    setSuggestedPoints("");
    setRejectMode(false);
  };

  const openReview = (s: any) => {
    setSelected(s);
    setSuggestedPoints(String(s.task?.points_reward || 0));
    setRemarks("");
    setRejectMode(false);
  };

  const TABS: { id: Tab; label: string; icon: string; count?: number }[] = [
    { id: "tasks", label: "Tasks", icon: "assignment" },
    { id: "claimed", label: "Claimed", icon: "person_pin", count: claimed.length },
    { id: "pending", label: "Pending Review", icon: "rate_review", count: pending.length },
    { id: "reviewed", label: "Reviewed", icon: "task_alt", count: reviewed.length },
  ];

  const isLoading = tasksLoading || assignLoading;

  return (
    <ReviewerShell title="Task Submissions">
      <div className="flex flex-col gap-4">
        <header className="flex flex-col gap-1">
          <h1 className="text-headline-lg-mobile lg:text-headline-lg text-on-surface">Dashboard</h1>
          <p className="text-body-md text-on-surface-variant">
            Full overview of tasks, claimants, and submissions for your review.
          </p>
        </header>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-outline-variant/50 overflow-x-auto pb-0 -mb-px [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={cn(
                "flex items-center gap-1.5 px-4 py-3 font-label-md text-label-md transition-colors whitespace-nowrap border-b-2 -mb-px",
                activeTab === t.id
                  ? "text-primary border-primary"
                  : "text-on-surface-variant border-transparent hover:text-on-surface",
              )}
            >
              <Icon name={t.icon} className="text-[18px]" />
              {t.label}
              {t.count != null && t.count > 0 && (
                <span className={cn(
                  "px-1.5 py-0.5 rounded-full text-[10px] font-bold",
                  t.id === "pending" ? "bg-error text-on-error" : "bg-surface-container text-on-surface-variant",
                )}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* TASKS tab */}
        {activeTab === "tasks" && (
          isLoading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3].map((i) => <div key={i} className="h-24 bg-surface-container rounded-xl" />)}
            </div>
          ) : !tasks || tasks.length === 0 ? (
            <EmptyState icon="assignment" title="No tasks found" sub="No tasks have been created yet." />
          ) : (
            <div className="flex flex-col gap-3">
              {tasks.map((t: any) => {
                const taskAssignments = assignmentsByTask[t.id] ?? [];
                const isExpanded = expandedTask === t.id;
                return (
                  <div
                    key={t.id}
                    className="bg-surface-container-lowest rounded-xl border border-outline-variant/50 shadow-sm overflow-hidden"
                  >
                    {/* Task header row */}
                    <button
                      onClick={() => setExpandedTask(isExpanded ? null : t.id)}
                      className="w-full flex items-start sm:items-center gap-3 px-4 py-4 text-left hover:bg-surface-container/50 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          {formatTaskNumber(t.task_number) && (
                            <span className="font-label-sm text-[10px] font-bold px-2 py-0.5 rounded bg-surface-container text-on-surface">
                              {formatTaskNumber(t.task_number)}
                            </span>
                          )}
                          <span className={`font-label-sm text-[10px] px-2 py-0.5 rounded ${CATEGORY_STYLES[t.category] || "bg-surface-container text-on-surface-variant"}`}>
                            {CATEGORY_LABELS[t.category] || t.category}
                          </span>
                          {t.due_date && (
                            <span className="font-label-sm text-[10px] text-on-surface-variant">
                              Due {format(new Date(t.due_date), "MMM d")}
                            </span>
                          )}
                        </div>
                        <p className="text-body-md font-semibold text-on-surface leading-snug">{t.title}</p>
                        <p className="text-body-sm text-on-surface-variant line-clamp-1 mt-0.5">{t.description}</p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {/* Mini stat pills */}
                        <div className="hidden sm:flex gap-2">
                          <span className="flex items-center gap-1 text-[11px] bg-surface-container text-on-surface-variant px-2 py-1 rounded-full">
                            <Icon name="person" className="text-[14px]" />
                            {t.claimed_count} claimed
                          </span>
                          <span className={cn(
                            "flex items-center gap-1 text-[11px] px-2 py-1 rounded-full",
                            t.submitted_count > 0
                              ? "bg-error/10 text-error"
                              : "bg-surface-container text-on-surface-variant",
                          )}>
                            <Icon name="rate_review" className="text-[14px]" />
                            {t.submitted_count} pending
                          </span>
                          <span className="flex items-center gap-1 text-[11px] bg-secondary/10 text-secondary px-2 py-1 rounded-full">
                            <Icon name="check_circle" className="text-[14px]" />
                            {t.approved_count} done
                          </span>
                        </div>
                        <span className="font-label-md text-label-md font-bold text-primary whitespace-nowrap">
                          +{t.points_reward} pts
                        </span>
                        <Icon
                          name={isExpanded ? "expand_less" : "expand_more"}
                          className="text-on-surface-variant"
                        />
                      </div>
                    </button>

                    {/* Expanded: assignment list */}
                    {isExpanded && (
                      <div className="border-t border-outline-variant/40">
                        {taskAssignments.length === 0 ? (
                          <p className="text-body-sm text-on-surface-variant px-4 py-4">No one has claimed this task yet.</p>
                        ) : (
                          taskAssignments.map((a: any) => (
                            <div
                              key={a.id}
                              className="flex items-center gap-3 px-4 py-3 border-b border-outline-variant/30 last:border-0 hover:bg-surface-container/30 transition-colors"
                            >
                              <AvatarCircle name={a.user?.full_name || "?"} url={a.user?.avatar_url} size="sm" />
                              <div className="flex-1 min-w-0">
                                <p className="text-body-sm font-semibold text-on-surface truncate">{a.user?.full_name}</p>
                                <p className="font-label-sm text-[10px] text-on-surface-variant">
                                  {DEPT_MAP[a.user?.department] || a.user?.department}
                                  {a.user?.semester ? ` · Sem ${a.user?.semester}` : ""}
                                </p>
                              </div>
                              <AssignmentStatusBadge status={a.status} />
                              {a.status === "submitted" && (
                                <button
                                  onClick={() => openReview(a)}
                                  className="px-3 py-1.5 bg-primary text-on-primary font-label-sm text-[11px] rounded-lg hover:shadow-md transition-all"
                                >
                                  Review
                                </button>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* CLAIMED tab */}
        {activeTab === "claimed" && (
          assignLoading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3].map((i) => <div key={i} className="h-16 bg-surface-container rounded-xl" />)}
            </div>
          ) : claimed.length === 0 ? (
            <EmptyState icon="person_pin" title="No one has claimed a task" sub="Ambassadors haven't claimed any tasks yet." />
          ) : (
            <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/50 overflow-hidden shadow-sm">
              {claimed.map((a: any) => (
                <div
                  key={a.id}
                  className="flex items-center gap-3 px-4 py-3 border-b border-outline-variant/40 last:border-0"
                >
                  <AvatarCircle name={a.user?.full_name || "?"} url={a.user?.avatar_url} />
                  <div className="flex-1 min-w-0">
                    <p className="text-body-sm font-semibold text-on-surface">{a.user?.full_name}</p>
                    <p className="font-label-sm text-[10px] text-on-surface-variant">
                      {DEPT_MAP[a.user?.department] || a.user?.department}
                      {a.user?.ambassador_id ? ` · ${a.user?.ambassador_id}` : ""}
                    </p>
                    <p className="text-body-sm text-on-surface-variant mt-0.5 truncate">{formatTaskLabel(a.task)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-label-sm text-[10px] text-on-surface-variant">Claimed</span>
                    <p className="font-label-sm text-[11px] text-on-surface-variant">
                      {a.claimed_at ? format(new Date(a.claimed_at), "MMM d") : "—"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* PENDING REVIEW tab */}
        {activeTab === "pending" && (
          assignLoading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3].map((i) => <div key={i} className="h-24 bg-surface-container rounded-xl" />)}
            </div>
          ) : pending.length === 0 ? (
            <EmptyState icon="task_alt" title="No pending submissions" sub="All submissions in your queue are reviewed." />
          ) : (
            <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/50 overflow-hidden shadow-sm">
              {pending.map((s: any) => (
                <button
                  key={s.id}
                  onClick={() => openReview(s)}
                  className="w-full flex items-start sm:items-center gap-3 px-4 py-4 border-b border-outline-variant/40 last:border-0 hover:bg-surface-container/50 transition-colors text-left"
                >
                  <AvatarCircle name={s.user?.full_name || "?"} url={s.user?.avatar_url} />
                  <div className="flex flex-col min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                      <span className="font-label-md text-label-md text-on-surface font-semibold">{s.user?.full_name}</span>
                      <span className="font-label-sm text-[10px] text-on-surface-variant">
                        {DEPT_MAP[s.user?.department] || s.user?.department}
                      </span>
                    </div>
                    <span className="text-body-sm text-on-surface font-medium">{formatTaskLabel(s.task)}</span>
                    <span className="text-body-sm text-on-surface-variant truncate mt-0.5">{s.proof_text}</span>
                    <span className="text-[11px] text-on-surface-variant/50 mt-1">
                      Submitted: {s.submitted_at ? format(new Date(s.submitted_at), "MMM d, yyyy") : "—"}
                    </span>
                  </div>
                  <div className="hidden sm:flex flex-col items-end shrink-0">
                    <span className="text-headline-md text-primary font-bold">{s.task?.points_reward}</span>
                    <span className="font-label-sm text-[10px] text-on-surface-variant">max pts</span>
                  </div>
                  <Icon name="chevron_right" className="text-outline shrink-0" />
                </button>
              ))}
            </div>
          )
        )}

        {/* REVIEWED tab */}
        {activeTab === "reviewed" && (
          assignLoading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3].map((i) => <div key={i} className="h-16 bg-surface-container rounded-xl" />)}
            </div>
          ) : reviewed.length === 0 ? (
            <EmptyState icon="history" title="No reviewed submissions yet" sub="Submissions you approve or reject will appear here." />
          ) : (
            <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/50 overflow-hidden shadow-sm">
              {reviewed.map((a: any) => (
                <div
                  key={a.id}
                  className="flex items-center gap-3 px-4 py-3 border-b border-outline-variant/40 last:border-0"
                >
                  <AvatarCircle name={a.user?.full_name || "?"} url={a.user?.avatar_url} />
                  <div className="flex-1 min-w-0">
                    <p className="text-body-sm font-semibold text-on-surface">{a.user?.full_name}</p>
                    <p className="text-body-sm text-on-surface-variant truncate">{formatTaskLabel(a.task)}</p>
                    {a.reviewer_remarks && (
                      <p className="font-label-sm text-[10px] text-on-surface-variant/70 truncate mt-0.5 italic">
                        "{a.reviewer_remarks}"
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <AssignmentStatusBadge status={a.status} />
                    {a.reviewer_points_suggested != null && a.status === "reviewer_approved" && (
                      <span className="font-label-sm text-[10px] text-secondary">
                        Suggested {a.reviewer_points_suggested} pts
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>

      {/* Review modal (Pending Review tab) */}
      {selected && (
        <div className="fixed inset-0 bg-on-surface/50 z-[100] flex items-start sm:items-center justify-center px-4 py-8 overflow-y-auto">
          <div className="bg-surface rounded-2xl p-5 sm:p-6 max-w-lg w-full shadow-2xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-headline-md text-on-surface">Review Submission</h3>
              <button onClick={closeModal} className="p-2 hover:bg-surface-container rounded-lg">
                <Icon name="close" />
              </button>
            </div>

            <div className="bg-surface-container rounded-lg p-3 mb-4 space-y-2">
              <div className="flex items-center gap-2">
                <Icon name="person" className="text-on-surface-variant text-[18px]" />
                <span className="text-body-md text-on-surface font-semibold">{selected.user?.full_name}</span>
                <span className="font-label-sm text-[10px] text-on-surface-variant">{selected.user?.ambassador_id}</span>
              </div>
              <div>
                <p className="font-label-md text-label-md text-on-surface font-semibold">{formatTaskLabel(selected.task)}</p>
                <p className="text-body-sm text-on-surface-variant">{selected.task?.description}</p>
              </div>
              <div className="border-t border-outline-variant/50 pt-2">
                <p className="font-label-sm text-label-sm text-on-surface-variant mb-1">Proof Submitted</p>
                <p className="text-body-sm text-on-surface whitespace-pre-line">{selected.proof_text || "—"}</p>
              </div>
            </div>

            {/* Approve/Reject toggle */}
            <div className="flex gap-2 mb-4 bg-surface-container rounded-xl p-1">
              <button
                onClick={() => setRejectMode(false)}
                className={cn(
                  "flex-1 px-4 py-2 rounded-lg font-label-md text-label-md transition-all",
                  !rejectMode
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-surface-variant hover:text-on-surface",
                )}
              >
                Approve & Forward
              </button>
              <button
                onClick={() => setRejectMode(true)}
                className={cn(
                  "flex-1 px-4 py-2 rounded-lg font-label-md text-label-md transition-all",
                  rejectMode
                    ? "bg-error text-on-error shadow-sm"
                    : "text-on-surface-variant hover:text-on-surface",
                )}
              >
                Reject
              </button>
            </div>

            <div className="space-y-3">
              {!rejectMode && (
                <div>
                  <label className="font-label-md text-label-md text-on-surface block mb-1">Points to Suggest</label>
                  <input
                    type="number"
                    min="0"
                    max={selected.task?.points_reward * 2 || 500}
                    className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-primary"
                    value={suggestedPoints}
                    onChange={(e) => setSuggestedPoints(e.target.value)}
                  />
                  <p className="text-[11px] text-on-surface-variant mt-1">Max: {selected.task?.points_reward} pts (admin may override)</p>
                </div>
              )}
              <div>
                <label className="font-label-md text-label-md text-on-surface block mb-1">
                  {rejectMode ? "Reason for Rejection" : "Reviewer Remarks"} <span className="text-error">*</span>
                </label>
                <textarea
                  className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg p-3 min-h-[100px] resize-none focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder={rejectMode ? "Explain why this submission needs revision..." : "Your assessment of this submission..."}
                  required
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-2 mt-4">
              <button onClick={closeModal} className="px-4 py-2 text-on-surface-variant hover:bg-surface-container rounded-lg font-label-md text-label-md transition-colors">
                Cancel
              </button>
              {rejectMode ? (
                <button
                  onClick={handleReject}
                  disabled={submitting || !remarks.trim()}
                  className="px-5 py-2 bg-error text-on-error font-label-md text-label-md rounded-lg hover:shadow-md transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {submitting && <Icon name="progress_activity" className="animate-spin text-[18px]" />}
                  Reject Submission
                </button>
              ) : (
                <button
                  onClick={handleSubmitReview}
                  disabled={submitting || !remarks.trim()}
                  className="px-5 py-2 bg-primary text-on-primary font-label-md text-label-md rounded-lg hover:shadow-md transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {submitting && <Icon name="progress_activity" className="animate-spin text-[18px]" />}
                  Submit to Admin
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </ReviewerShell>
  );
}

function AssignmentStatusBadge({ status }: { status: string }) {
  const cfg: Record<string, { label: string; cls: string; icon: string }> = {
    claimed:           { label: "Claimed",         cls: "bg-surface-container text-on-surface-variant",       icon: "person" },
    submitted:         { label: "Pending Review",  cls: "bg-error/10 text-error",                             icon: "rate_review" },
    reviewer_approved: { label: "Forwarded",       cls: "bg-secondary/10 text-secondary",                     icon: "check_circle" },
    reverted:          { label: "Reverted",        cls: "bg-tertiary-container text-on-tertiary-container",   icon: "undo" },
    rejected:          { label: "Rejected",        cls: "bg-error-container text-on-error-container",         icon: "cancel" },
    approved:          { label: "Approved",        cls: "bg-primary/10 text-primary",                         icon: "verified" },
  };
  const c = cfg[status] ?? { label: status, cls: "bg-surface-container text-on-surface-variant", icon: "info" };
  return (
    <span className={`flex items-center gap-1 px-2 py-0.5 rounded-full font-label-sm text-[10px] font-semibold ${c.cls}`}>
      <Icon name={c.icon} className="text-[12px]" />
      {c.label}
    </span>
  );
}
