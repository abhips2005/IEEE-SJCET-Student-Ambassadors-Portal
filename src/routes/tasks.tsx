import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { PortalShell } from "@/components/PortalShell";
import { cn, formatTaskLabel, formatTaskNumber, matchesTaskSearch } from "@/lib/utils";
import { useTasks, useMyAssignments, useClaimTask, useSubmitProof, useEditSubmission, useResubmitProof } from "@/hooks/use-tasks";
import { useAuth } from "@/lib/auth-context";
import { format, isPast } from "date-fns";
import { toast } from "sonner";

export const Route = createFileRoute("/tasks")({
  component: TasksPage,
  head: () => ({
    meta: [
      { title: "Ambassador Tasks | IEEE Student Ambassador Portal" },
      {
        name: "description",
        content:
          "Browse available IEEE ambassador tasks, track deadlines and earn ambassador points in your region.",
      },
      { property: "og:title", content: "Ambassador Tasks" },
      { property: "og:description", content: "Find IEEE ambassador tasks and earn ambassador points." },
    ],
  }),
});

const TABS = ["Available", "In Progress", "Completed"];
const CATEGORY_LABELS: Record<string, string> = {
  event_organization: "Event Organization",
  content_creation: "Content Creation",
  mentorship: "Mentorship",
  outreach: "Outreach",
};
const CATEGORY_ICONS: Record<string, string> = {
  event_organization: "event",
  content_creation: "article",
  mentorship: "school",
  outreach: "campaign",
};
const CATEGORY_STYLES: Record<string, string> = {
  event_organization: "bg-secondary-container/30 text-on-secondary-container",
  content_creation: "bg-tertiary-container/20 text-tertiary",
  mentorship: "bg-primary/10 text-primary",
  outreach: "bg-secondary-container/30 text-on-secondary-container",
};

function TasksPage() {
  const { user, profile } = useAuth();
  const [tab, setTab] = useState(0);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [proofModal, setProofModal] = useState<{
    assignmentId: string;
    taskTitle: string;
    mode: "submit" | "edit";
  } | null>(null);
  const [proofText, setProofText] = useState("");

  const { data: allTasks, isLoading: loadingTasks } = useTasks(
    categoryFilter ? { category: categoryFilter } : undefined,
  );
  const { data: assignments, isLoading: loadingAssignments } = useMyAssignments();
  const claimTask = useClaimTask();
  const submitProof = useSubmitProof();
  const editSubmission = useEditSubmission();
  const resubmitProof = useResubmitProof();
  const [resubmitModal, setResubmitModal] = useState<{
    assignmentId: string;
    taskTitle: string;
    reviewerRemarks: string | null;
    adminRemarks: string | null;
    isReverted?: boolean;
  } | null>(null);
  const [resubmitText, setResubmitText] = useState("");

  const myClaimedTaskIds = new Set(assignments?.map((a) => a.task_id) ?? []);

  // Filter tasks based on tab
  const availableTasks =
    allTasks?.filter((t) => {
      if (t.status !== "open" && t.status !== "in_progress") return false;
      if (myClaimedTaskIds.has(t.id)) return false;

      // Target role filtering (class_ambassador/dept_ambassador specificity)
      if (t.target_role === "class_ambassador" && profile?.role !== "ambassador" && profile?.role !== "reviewer") return false;
      if (t.target_role === "dept_ambassador" && profile?.role !== "dept_ambassador") return false;

      // Target audience filtering
      if (t.target_department && t.target_department !== profile?.department) return false;
      if (t.target_semester && t.target_semester !== profile?.semester) return false;

      return true;
    }) ?? [];
  const inProgressAssignments =
    assignments?.filter(
      (a) =>
        a.status === "claimed" ||
        a.status === "submitted" ||
        a.status === "reviewer_approved" ||
        a.status === "reverted",
    ) ?? [];
  const completedAssignments =
    assignments?.filter((a) => a.status === "approved" || a.status === "rejected") ?? [];

  const displayTasks =
    tab === 0
      ? availableTasks
      : tab === 1
        ? inProgressAssignments.map((a) => a.task).filter(Boolean)
        : completedAssignments.map((a) => a.task).filter(Boolean);

  const filteredTasks = displayTasks.filter((t) => {
    if (!t) return false;
    return matchesTaskSearch(t, search);
  });

  const handleClaim = async (taskId: string) => {
    try {
      await claimTask.mutateAsync(taskId);
      toast.success("Task claimed successfully!");
    } catch (err: any) {
      toast.error(err.message || "Failed to claim task");
    }
  };

  const handleSubmitProof = async () => {
    if (!proofModal || !proofText.trim()) return;
    try {
      if (proofModal.mode === "edit") {
        await editSubmission.mutateAsync({
          assignmentId: proofModal.assignmentId,
          proofText: proofText.trim(),
        });
        toast.success("Submission updated!");
      } else {
        await submitProof.mutateAsync({
          assignmentId: proofModal.assignmentId,
          proofText: proofText.trim(),
        });
        toast.success("Proof submitted for review!");
      }
      setProofModal(null);
      setProofText("");
    } catch (err: any) {
      toast.error(err.message || "Failed to submit proof");
    }
  };

  const getAssignment = (taskId: string) => assignments?.find((a) => a.task_id === taskId);

  return (
    <PortalShell eyebrow="Ambassador Portal" showSearch>
      <div className="flex flex-col w-full gap-6">
        <header className="flex flex-col gap-2">
          <h1 className="text-headline-lg-mobile lg:text-headline-lg text-on-surface">
            Ambassador Tasks
          </h1>
          <p className="text-body-md text-on-surface-variant max-w-2xl">
            Manage your assignments, track upcoming deadlines, and discover new opportunities to earn
            ambassador points.
          </p>
        </header>

        {/* Tabs */}
        <div className="flex items-center gap-2 sm:gap-4 border-b border-surface-variant pb-1 overflow-x-auto no-scrollbar">
          {TABS.map((t, i) => {
            const count =
              i === 0
                ? availableTasks.length
                : i === 1
                  ? inProgressAssignments.length
                  : completedAssignments.length;
            return (
              <button
                key={t}
                onClick={() => setTab(i)}
                className={cn(
                  "px-2 sm:px-4 py-3 font-label-sm sm:font-label-md text-label-sm sm:text-label-md transition-colors rounded-t-lg whitespace-nowrap",
                  tab === i
                    ? "text-primary border-b-2 border-primary"
                    : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low",
                )}
              >
                {t} ({count})
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
              Filter:
            </span>
            <select
              className="bg-surface-container-low border-none rounded-lg px-4 py-1 font-label-md text-label-md text-on-surface outline-none focus:ring-2 ring-primary/20"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              <option value="event_organization">Event Organization</option>
              <option value="content_creation">Content Creation</option>
              <option value="mentorship">Mentorship</option>
              <option value="outreach">Outreach</option>
            </select>
          </div>
          <div className="flex items-center bg-surface-container-low px-3 py-1 rounded-lg border border-outline-variant/30">
            <Icon name="search" className="text-on-surface-variant text-[18px] mr-2" />
            <input
              className="bg-transparent border-none outline-none text-body-sm w-40 text-on-surface"
              placeholder="Search tasks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Task grid */}
        {loadingTasks || loadingAssignments ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-surface-container-lowest rounded-xl p-6 animate-pulse h-56" />
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="text-center py-12 text-on-surface-variant">
            <Icon name="inventory_2" className="text-[48px] opacity-30 mb-3" />
            <p className="text-body-md">
              {tab === 0
                ? "No available tasks right now. Check back later!"
                : tab === 1
                  ? "No tasks in progress. Claim one from the Available tab!"
                  : "No completed tasks yet. Start working!"}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 md:gap-6">
            {filteredTasks.map((task) => {
              if (!task) return null;
              const assignment = getAssignment(task.id);
              const isOverdue = task.due_date && isPast(new Date(task.due_date));

              return (
                <article
                  key={task.id}
                  className="bg-surface-container-lowest rounded-xl p-4 md:p-6 flex flex-col gap-3 md:gap-4 shadow-[0_4px_12px_rgba(0,0,0,0.05)] hover:shadow-md transition-all relative overflow-hidden group border border-surface-variant hover:border-primary-fixed-dim"
                >
                  <div className="absolute top-0 left-0 w-1 h-full bg-primary origin-bottom scale-y-0 group-hover:scale-y-100 transition-transform duration-300" />
                  <div className="flex flex-wrap justify-between items-start gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {formatTaskNumber(task.task_number) && (
                        <span className="px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-label-sm text-label-sm font-bold shrink-0">
                          {formatTaskNumber(task.task_number)}
                        </span>
                      )}
                      <span
                        className={cn(
                          "inline-flex min-w-0 items-center gap-1 px-3 py-1 rounded-full font-label-sm text-label-sm",
                          CATEGORY_STYLES[task.category] || "bg-surface-container text-on-surface-variant",
                        )}
                      >
                        <Icon
                          name={CATEGORY_ICONS[task.category] || "task"}
                          className="text-[14px] shrink-0"
                        />
                        <span className="truncate">
                          {CATEGORY_LABELS[task.category] || task.category}
                        </span>
                      </span>
                    </div>
                    <span className="font-label-md text-label-md text-primary font-bold flex shrink-0 items-center gap-1 bg-primary/10 px-2 py-1 rounded-lg whitespace-nowrap">
                      <Icon name="stars" className="text-[16px]" />
                      {task.points_reward} pts
                    </span>
                  </div>

                  <div>
                    <h2 className="text-headline-md text-on-surface mb-1 leading-tight">
                      {task.title}
                    </h2>
                    <p className="text-body-sm text-on-surface-variant line-clamp-2">
                      {task.description}
                    </p>
                  </div>

                  <div className="mt-auto pt-4 flex flex-wrap items-center justify-between border-t border-surface-variant gap-3">
                    <div
                      className={cn(
                        "flex items-center gap-2 font-label-sm text-label-sm",
                        isOverdue ? "text-error" : "text-on-surface-variant",
                      )}
                    >
                      <Icon
                        name={isOverdue ? "schedule" : "calendar_today"}
                        className="text-[18px]"
                      />
                      <span className="whitespace-nowrap">
                        {task.due_date
                          ? isOverdue
                            ? "Overdue"
                            : `Due: ${format(new Date(task.due_date), "MMM d, yyyy")}`
                          : "No deadline"}
                      </span>
                    </div>

                    {/* Action button based on tab */}
                    {tab === 0 && !assignment && (
                      <button
                        onClick={() => handleClaim(task.id)}
                        disabled={claimTask.isPending}
                        className="px-4 py-2.5 bg-primary/10 text-primary font-label-md text-label-md rounded-lg hover:bg-primary hover:text-on-primary transition-colors shrink-0 disabled:opacity-50"
                      >
                        Claim Task
                      </button>
                    )}
                    {tab === 1 && assignment?.status === "claimed" && (
                      <button
                        onClick={() => {
                          setProofText("");
                          setProofModal({
                            assignmentId: assignment.id,
                            taskTitle: formatTaskLabel(task),
                            mode: "submit",
                          });
                        }}
                        className="px-4 py-2.5 bg-primary text-on-primary font-label-md text-label-md rounded-lg hover:bg-primary-container transition-colors shrink-0"
                      >
                        Submit Proof
                      </button>
                    )}
                    {tab === 1 && assignment?.status === "submitted" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1.5 rounded-full border border-primary text-primary font-label-sm text-label-sm">
                          Awaiting Reviewer
                        </span>
                        {!isOverdue && (
                          <button
                            onClick={() => {
                              setProofText(assignment.proof_text ?? "");
                              setProofModal({
                                assignmentId: assignment.id,
                                taskTitle: formatTaskLabel(task),
                                mode: "edit",
                              });
                            }}
                            className="px-3 py-1.5 bg-primary/10 text-primary font-label-sm text-label-sm rounded-full hover:bg-primary hover:text-on-primary transition-colors flex items-center gap-1"
                          >
                            <Icon name="edit" className="text-[14px]" />
                            Edit Submission
                          </button>
                        )}
                      </div>
                    )}
                    {tab === 1 && assignment?.status === "reviewer_approved" && (
                      <span className="px-3 py-1.5 rounded-full border border-secondary text-secondary font-label-sm text-label-sm flex items-center gap-1">
                        <Icon name="verified" className="text-[14px]" />
                        Under Admin Review
                      </span>
                    )}
                    {tab === 1 && assignment?.status === "reverted" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1.5 rounded-full border border-error text-error font-label-sm text-label-sm flex items-center gap-1">
                          <Icon name="undo" className="text-[14px]" />
                          Reverted by Admin
                        </span>
                        <button
                          onClick={() => {
                            setResubmitText(assignment.proof_text ?? "");
                            setResubmitModal({
                              assignmentId: assignment.id,
                              taskTitle: formatTaskLabel(task),
                              reviewerRemarks: assignment.reviewer_remarks,
                              adminRemarks: assignment.admin_remarks,
                              isReverted: true,
                            });
                          }}
                          className="px-3 py-1.5 bg-primary text-on-primary font-label-sm text-label-sm rounded-full hover:bg-primary-container transition-colors"
                        >
                          Edit &amp; Resubmit
                        </button>
                      </div>
                    )}
                    {tab === 2 && assignment && (
                      <>
                        <span
                          className={`px-3 py-1.5 rounded-full border font-label-sm text-label-sm ${assignment.status === "approved" ? "border-secondary text-secondary" : "border-error text-error"}`}
                        >
                          {assignment.status === "approved" ? "Approved ✓" : "Rejected"}
                        </span>
                        {assignment.status === "rejected" && (
                          <button
                            onClick={() => {
                              setResubmitText(assignment.proof_text ?? "");
                              setResubmitModal({
                                assignmentId: assignment.id,
                                taskTitle: formatTaskLabel(task),
                                reviewerRemarks: assignment.reviewer_remarks,
                                adminRemarks: assignment.admin_remarks,
                                isReverted: false,
                              });
                            }}
                            className="px-3 py-1.5 bg-primary/10 text-primary font-label-sm text-label-sm rounded-full hover:bg-primary hover:text-on-primary transition-colors"
                          >
                            Re-submit
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Proof submission / edit modal */}
      {proofModal && (
        <div className="fixed inset-0 bg-on-surface/50 z-[100] flex items-center justify-center px-4">
          <div className="bg-surface rounded-2xl p-6 max-w-lg w-full shadow-2xl">
            <h3 className="text-headline-md text-on-surface mb-1">
              {proofModal.mode === "edit" ? "Edit Submission" : "Submit Proof"}
            </h3>
            <p className="text-body-sm text-on-surface-variant mb-4">
              {proofModal.mode === "edit"
                ? `Update your submission for "${proofModal.taskTitle}" before the deadline or reviewer review.`
                : `Describe what you completed for "${proofModal.taskTitle}"`}
            </p>
            <textarea
              className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg p-3 text-body-md text-on-surface min-h-[120px] focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Describe the work you completed, any links or evidence..."
              value={proofText}
              onChange={(e) => setProofText(e.target.value)}
            />
            <div className="flex justify-end gap-3 mt-4">
              <button
                onClick={() => {
                  setProofModal(null);
                  setProofText("");
                }}
                className="px-4 py-2 font-label-md text-label-md text-on-surface-variant hover:bg-surface-container rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmitProof}
                disabled={
                  !proofText.trim() ||
                  (proofModal.mode === "edit" ? editSubmission.isPending : submitProof.isPending)
                }
                className="px-6 py-2 bg-primary text-on-primary font-label-md text-label-md rounded-lg shadow-sm hover:shadow-md transition-all disabled:opacity-50"
              >
                {proofModal.mode === "edit"
                  ? editSubmission.isPending
                    ? "Saving..."
                    : "Save Changes"
                  : submitProof.isPending
                    ? "Submitting..."
                    : "Submit"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Re-submit modal for rejected or admin-reverted tasks */}
      {resubmitModal && (
        <div className="fixed inset-0 bg-on-surface/50 z-[100] flex items-center justify-center px-4">
          <div className="bg-surface rounded-2xl p-6 max-w-lg w-full shadow-2xl">
            <h3 className="text-headline-md text-on-surface mb-1">
              {resubmitModal.isReverted ? "Edit & Resubmit Proof" : "Re-submit Proof"}
            </h3>
            <p className="text-body-sm text-on-surface-variant mb-3">
              Revise your submission for "{resubmitModal.taskTitle}"
            </p>
            {resubmitModal.adminRemarks && (
              <div className="bg-error/5 border-l-2 border-error rounded-lg p-3 mb-3">
                <p className="font-label-sm text-label-sm text-error uppercase tracking-wider mb-1">
                  Admin Note
                </p>
                <p className="text-body-sm text-on-surface [overflow-wrap:anywhere]">
                  {resubmitModal.adminRemarks}
                </p>
              </div>
            )}
            {resubmitModal.reviewerRemarks && (
              <div className="bg-secondary-container/30 border-l-2 border-secondary rounded-lg p-3 mb-4">
                <p className="font-label-sm text-label-sm text-secondary uppercase tracking-wider mb-1">
                  Reviewer Feedback
                </p>
                <p className="text-body-sm text-on-surface [overflow-wrap:anywhere]">
                  {resubmitModal.reviewerRemarks}
                </p>
              </div>
            )}
            <textarea
              className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg p-3 text-body-md text-on-surface min-h-[120px] focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Revise your proof based on the feedback above..."
              value={resubmitText}
              onChange={(e) => setResubmitText(e.target.value)}
            />
            <div className="flex justify-end gap-3 mt-4">
              <button
                onClick={() => {
                  setResubmitModal(null);
                  setResubmitText("");
                }}
                className="px-4 py-2 font-label-md text-label-md text-on-surface-variant hover:bg-surface-container rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  if (!resubmitText.trim()) return;
                  try {
                    await resubmitProof.mutateAsync({
                      assignmentId: resubmitModal.assignmentId,
                      proofText: resubmitText.trim(),
                    });
                    toast.success("Proof re-submitted for review!");
                    setResubmitModal(null);
                    setResubmitText("");
                  } catch (err: any) {
                    toast.error(err.message || "Failed to re-submit");
                  }
                }}
                disabled={!resubmitText.trim() || resubmitProof.isPending}
                className="px-6 py-2 bg-primary text-on-primary font-label-md text-label-md rounded-lg shadow-sm hover:shadow-md transition-all disabled:opacity-50"
              >
                {resubmitProof.isPending ? "Submitting..." : "Re-submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
