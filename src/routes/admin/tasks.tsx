import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { AdminShell } from "@/components/AdminShell";
import {
  useTasks,
  useCreateTask,
  useUpdateTask,
  useDeleteTask,
  useAllAssignments,
  useReviewAssignment,
} from "@/hooks/use-tasks";
import { useAllProfiles } from "@/hooks/use-profiles";
import { toast } from "sonner";
import { format } from "date-fns";
import { cn, formatTaskLabel, formatTaskNumber, matchesTaskSearch } from "@/lib/utils";
import type { Profile, Task } from "@/lib/database.types";
import { DEPARTMENTS, DEPT_MAP, DEPT_SHORT_MAP } from "@/lib/constants";
import type { TargetRole } from "@/lib/database.types";

type AdminTasksTab = "all" | "pending" | "reviews";

function resolveTasksTab(tab?: string): AdminTasksTab {
  if (tab === "reviews") return "reviews";
  if (tab === "pending") return "pending";
  return "all";
}

type TasksSearch = {
  tab?: string | undefined;
};

export const Route = createFileRoute("/admin/tasks")({
  validateSearch: (search: Record<string, unknown>): TasksSearch => ({
    tab: search['tab'] as string | undefined,
  }),
  component: AdminTasksPage,
  head: () => ({
    meta: [
      { title: "Task Management | IEEE Ambassador Admin" },
      {
        name: "description",
        content:
          "Create, assign and review ambassador tasks: track progress, deadlines, points and pending reviews.",
      },
      { property: "og:title", content: "Task Management | IEEE Ambassador Admin" },
      {
        property: "og:description",
        content: "Manage ambassador tasks, deadlines, progress and reviews in one place.",
      },
    ],
  }),
});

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

function AdminTasksPage() {
  const [search, setSearch] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const { tab } = Route.useSearch();
  const [activeTab, setActiveTab] = useState<AdminTasksTab>(() => resolveTasksTab(tab));
  const [expandedDept, setExpandedDept] = useState<string | null>(null);
  const [pointsOverride, setPointsOverride] = useState<Record<string, string>>({});
  const [revertModal, setRevertModal] = useState<{
    assignmentId: string;
    taskTitle: string;
    ambassadorName: string;
  } | null>(null);
  const [revertReason, setRevertReason] = useState("");

  useEffect(() => {
    setActiveTab(resolveTasksTab(tab));
  }, [tab]);

  // Form state
  const [formTitle, setFormTitle] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formCategory, setFormCategory] = useState("outreach");
  const [formPoints, setFormPoints] = useState("50");
  const [formDueDate, setFormDueDate] = useState("");
  const [formMaxClaim, setFormMaxClaim] = useState("1");
  const [formTargetDept, setFormTargetDept] = useState("all");
  const [formTargetSem, setFormTargetSem] = useState("all");
  const [formTargetRole, setFormTargetRole] = useState<"all" | "class_ambassador" | "dept_ambassador">("all");

  const { data: tasks, isLoading } = useTasks();
  const {
    data: reviewerApprovedItems,
    isLoading: loadingReviews,
    error: reviewsError,
  } = useAllAssignments("reviewer_approved");
  const {
    data: submittedItems,
    isLoading: loadingPending,
    error: pendingError,
  } = useAllAssignments("submitted");
  const { data: profiles, isLoading: loadingProfiles } = useAllProfiles();
  const submissions = reviewerApprovedItems ?? [];
  const pendingWithReviewer = submittedItems ?? [];
  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const reviewAssignment = useReviewAssignment();

  const departmentPendingGroups = useMemo(() => {
    const reviewersByDept: Record<string, Profile[]> = {};
    for (const p of profiles ?? []) {
      if (p.role !== "reviewer" || p.status !== "active") continue;
      for (const dept of p.assigned_departments ?? []) {
        if (!reviewersByDept[dept]) reviewersByDept[dept] = [];
        reviewersByDept[dept]!.push(p);
      }
    }

    const itemsByDept: Record<string, any[]> = {};
    for (const item of pendingWithReviewer) {
      const deptKey = item.user?.department || "other";
      if (!itemsByDept[deptKey]) itemsByDept[deptKey] = [];
      itemsByDept[deptKey]!.push(item);
    }

    const knownKeys = DEPARTMENTS.map((d) => d.value);
    const extraKeys = Array.from(
      new Set([...Object.keys(itemsByDept), ...Object.keys(reviewersByDept)]),
    ).filter((k) => !knownKeys.includes(k));

    const allKeys = [...knownKeys, ...extraKeys];
    const query = search.trim().toLowerCase();

    return allKeys
      .map((deptKey, orderIdx) => {
        const label = DEPT_MAP[deptKey] || deptKey.toUpperCase();
        const short = DEPT_SHORT_MAP[deptKey] || deptKey.toUpperCase();
        const reviewers = reviewersByDept[deptKey] ?? [];
        const allItems = itemsByDept[deptKey] ?? [];
        const matchingItems = !query
          ? allItems
          : allItems.filter(
              (sub: any) =>
                matchesTaskSearch(sub.task, query) ||
                (sub.user?.full_name || "").toLowerCase().includes(query),
            );
        const deptOrReviewerMatch =
          !query ||
          label.toLowerCase().includes(query) ||
          short.toLowerCase().includes(query) ||
          reviewers.some((r) => r.full_name.toLowerCase().includes(query));

        const items = deptOrReviewerMatch ? allItems : matchingItems;

        return {
          deptKey,
          label,
          short,
          reviewers,
          items,
          orderIdx,
          visible: items.length > 0 && (!query || deptOrReviewerMatch || matchingItems.length > 0),
        };
      })
      .filter((g) => g.visible)
      .sort((a, b) => {
        if (b.items.length !== a.items.length) return b.items.length - a.items.length;
        return a.orderIdx - b.orderIdx;
      });
  }, [profiles, pendingWithReviewer, search]);

  const filteredTasks = tasks?.filter(
    (t) => matchesTaskSearch(t, search),
  ) ?? [];

  const resetForm = () => {
    setFormTitle("");
    setFormDesc("");
    setFormCategory("outreach");
    setFormPoints("50");
    setFormDueDate("");
    setFormMaxClaim("1");
    setFormTargetDept("all");
    setFormTargetSem("all");
    setFormTargetRole("all");
  };

  const openEdit = (task: Task) => {
    setEditingTask(task);
    setFormTitle(task.title);
    setFormDesc(task.description);
    setFormCategory(task.category);
    setFormPoints(String(task.points_reward));
    setFormDueDate(task.due_date || "");
    setFormMaxClaim(String(task.max_claimants));
    setFormTargetDept(task.target_department || "all");
    setFormTargetSem(task.target_semester ? String(task.target_semester) : "all");
    setFormTargetRole((task.target_role as any) || "all");
    setShowCreateModal(true);
  };

  const handleSave = async () => {
    if (!formTitle.trim()) return;
    try {
      if (editingTask) {
        await updateTask.mutateAsync({
          id: editingTask.id,
          title: formTitle.trim(),
          description: formDesc.trim(),
          category: formCategory as any,
          points_reward: parseInt(formPoints, 10) || 0,
          due_date: formDueDate || null,
          max_claimants: parseInt(formMaxClaim, 10) || 1,
          target_department: formTargetDept === "all" ? null : formTargetDept,
          target_semester: formTargetSem === "all" ? null : parseInt(formTargetSem, 10),
        });
        toast.success("Task updated!");
      } else {
        await createTask.mutateAsync({
          title: formTitle.trim(),
          description: formDesc.trim(),
          category: formCategory as any,
          points_reward: parseInt(formPoints, 10) || 0,
          due_date: formDueDate || null,
          status: "open",
          max_claimants: parseInt(formMaxClaim, 10) || 1,
          target_role: formTargetRole,
          target_department: formTargetDept === "all" ? null : formTargetDept,
          target_semester: formTargetRole === "dept_ambassador" ? null : (formTargetSem === "all" ? null : parseInt(formTargetSem, 10)),
        });
        toast.success("Task created!");
      }
      setShowCreateModal(false);
      setEditingTask(null);
      resetForm();
    } catch (err: any) {
      toast.error(err.message || "Failed to save task");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteTask.mutateAsync(id);
      toast.success("Task deleted");
      setDeleteConfirm(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to delete");
    }
  };

  const handleReview = async (assignmentId: string, decision: "approved" | "rejected", _sub: any) => {
    try {
      const overrideVal = pointsOverride[assignmentId];
      const parsedOverride =
        overrideVal !== undefined && overrideVal.trim() !== ""
          ? parseInt(overrideVal, 10)
          : undefined;
      const adminPoints =
        decision === "approved" && parsedOverride !== undefined && !Number.isNaN(parsedOverride)
          ? Math.max(0, parsedOverride)
          : undefined;
      const mutateArgs =
        adminPoints !== undefined
          ? { assignmentId, decision, adminPointsAwarded: adminPoints }
          : { assignmentId, decision };
      await reviewAssignment.mutateAsync(mutateArgs);
      toast.success(decision === "approved" ? "Task approved — points awarded!" : "Submission rejected");
      setPointsOverride((prev) => { const n = { ...prev }; delete n[assignmentId]; return n; });
    } catch (err: any) {
      toast.error(err.message || "Failed to review");
    }
  };

  const handleRevert = async () => {
    if (!revertModal) return;
    try {
      await reviewAssignment.mutateAsync({
        assignmentId: revertModal.assignmentId,
        decision: "reverted",
        adminRemarks: revertReason,
      });
      toast.success("Submission reverted — ambassador can edit and resubmit.");
      setPointsOverride((prev) => {
        const n = { ...prev };
        delete n[revertModal.assignmentId];
        return n;
      });
      setRevertModal(null);
      setRevertReason("");
    } catch (err: any) {
      toast.error(err.message || "Failed to revert submission");
    }
  };

  const activeTasks = filteredTasks.filter((t) => t.status !== "archived");
  const pendingSubmissions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return submissions;
    return submissions.filter(
      (sub: any) =>
        matchesTaskSearch(sub.task, query) ||
        (sub.user?.full_name || "").toLowerCase().includes(query) ||
        (sub.reviewer?.full_name || "").toLowerCase().includes(query),
    );
  }, [submissions, search]);

  const deptsWithPendingCount = departmentPendingGroups.filter((g) => g.items.length > 0).length;
  const unassignedPendingDepts = departmentPendingGroups.filter(
    (g) => g.items.length > 0 && g.reviewers.length === 0,
  ).length;

  return (
    <AdminShell title="Task Management">
      <div className="flex flex-col gap-6 min-w-0">
        {/* Search + Create */}
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          <div className="relative w-full lg:max-w-xl">
            <Icon
              name="search"
              className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
            />
            <input
              aria-label="Search tasks"
              className="w-full h-12 pl-11 pr-3 rounded-xl bg-surface-container-highest text-body-md text-on-surface outline-none focus:ring-2 focus:ring-primary transition-shadow"
              placeholder={
                activeTab === "pending"
                  ? "Search department, reviewer, task or ambassador..."
                  : "Search tasks..."
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            onClick={() => {
              setEditingTask(null);
              resetForm();
              setShowCreateModal(true);
            }}
            className="flex items-center gap-1 px-4 py-3 bg-primary text-on-primary rounded-lg font-label-md text-label-md shadow-md active:scale-95 transition-transform whitespace-nowrap shrink-0"
          >
            <Icon name="add" className="text-[18px]" />
            New Task
          </button>
        </div>

        {/* Tab toggle */}
        <div className="flex items-center gap-2 sm:gap-4 border-b border-surface-variant pb-1 overflow-x-auto">
          <button
            onClick={() => setActiveTab("all")}
            className={cn(
              "px-4 py-3 font-label-md text-label-md transition-colors rounded-t-lg whitespace-nowrap",
              activeTab === "all"
                ? "text-primary border-b-2 border-primary"
                : "text-on-surface-variant hover:text-on-surface",
            )}
          >
            All Tasks ({activeTasks.length})
          </button>
          <button
            onClick={() => setActiveTab("pending")}
            className={cn(
              "px-4 py-3 font-label-md text-label-md transition-colors rounded-t-lg flex items-center gap-2 whitespace-nowrap",
              activeTab === "pending"
                ? "text-primary border-b-2 border-primary"
                : "text-on-surface-variant hover:text-on-surface",
            )}
          >
            Pending
            {pendingWithReviewer.length > 0 && (
              <span className="bg-surface-container-highest text-on-surface px-2 py-0.5 rounded-full text-[10px] font-bold">
                {pendingWithReviewer.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab("reviews")}
            className={cn(
              "px-4 py-3 font-label-md text-label-md transition-colors rounded-t-lg flex items-center gap-2 whitespace-nowrap",
              activeTab === "reviews"
                ? "text-primary border-b-2 border-primary"
                : "text-on-surface-variant hover:text-on-surface",
            )}
          >
            Reviewer Approved
            {submissions.length > 0 && (
              <span className="bg-error text-on-error px-2 py-0.5 rounded-full text-[10px] font-bold">
                {submissions.length}
              </span>
            )}
          </button>
        </div>

        {/* Content */}
        {activeTab === "pending" ? (
          loadingPending || loadingProfiles ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="bg-surface-container-lowest rounded-xl p-4 animate-pulse h-36" />
              ))}
            </div>
          ) : pendingError ? (
            <div className="p-4 rounded-xl bg-error-container text-on-error-container text-body-sm">
              Failed to load pending reviewer submissions: {(pendingError as Error).message}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Summary banner */}
              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/50 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Icon name="hourglass_top" className="text-[20px]" />
                  </div>
                  <div>
                    <p className="text-body-md font-semibold text-on-surface">
                      Awaiting Reviewer Approval ({pendingWithReviewer.length})
                    </p>
                    <p className="text-body-sm text-on-surface-variant">
                      Submissions waiting for department reviewers before forwarding to admin ({deptsWithPendingCount} department{deptsWithPendingCount === 1 ? "" : "s"} with pending items)
                    </p>
                  </div>
                </div>
                {unassignedPendingDepts > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-error-container text-on-error-container font-label-sm text-label-sm">
                    <Icon name="warning" className="text-[14px]" />
                    {unassignedPendingDepts} dept{unassignedPendingDepts === 1 ? "" : "s"} missing reviewer
                  </span>
                )}
              </div>

              {departmentPendingGroups.length === 0 ? (
                <div className="text-center py-12 text-on-surface-variant">
                  <Icon
                    name={pendingWithReviewer.length === 0 ? "check_circle" : "search_off"}
                    className="text-[48px] opacity-30 mb-3"
                  />
                  <p className="text-body-md">
                    {pendingWithReviewer.length === 0
                      ? "All caught up! No submissions awaiting reviewer approval."
                      : "No pending departments match your search."}
                  </p>
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {departmentPendingGroups.map((group) => {
                    const isExpanded = expandedDept === group.deptKey;
                    const hasPending = group.items.length > 0;
                    return (
                      <article
                        key={group.deptKey}
                        className={cn(
                          "min-w-0 p-4 rounded-xl bg-surface-container-lowest border shadow-sm flex flex-col gap-3",
                          hasPending ? "border-outline-variant/60" : "border-outline-variant/30 opacity-75",
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-label-sm text-[10px] font-bold px-2 py-0.5 rounded bg-primary-fixed text-primary">
                                {group.short}
                              </span>
                              <h3 className="text-body-lg font-semibold text-on-surface">
                                {group.label}
                              </h3>
                            </div>
                          </div>
                          <span
                            className={cn(
                              "px-2.5 py-1 rounded-full font-label-sm text-label-sm font-bold whitespace-nowrap shrink-0",
                              hasPending
                                ? "bg-error/10 text-error"
                                : "bg-surface-container text-on-surface-variant",
                            )}
                          >
                            {group.items.length} pending
                          </span>
                        </div>

                        {/* Assigned Reviewers */}
                        <div className="flex flex-col gap-1.5">
                          <span className="font-label-sm text-[10px] uppercase tracking-wider text-on-surface-variant">
                            Assigned Reviewer{group.reviewers.length === 1 ? "" : "s"}
                          </span>
                          {group.reviewers.length === 0 ? (
                            <div className="flex items-center gap-1.5 text-body-sm">
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-label-sm text-label-sm",
                                  hasPending
                                    ? "bg-error-container text-on-error-container"
                                    : "bg-surface-container text-on-surface-variant",
                                )}
                              >
                                <Icon name="person_off" className="text-[14px]" />
                                No reviewer assigned
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {group.reviewers.map((rev) => (
                                <div
                                  key={rev.id}
                                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-surface-container text-on-surface text-body-sm"
                                >
                                  {rev.avatar_url ? (
                                    <img
                                      src={rev.avatar_url}
                                      alt={rev.full_name}
                                      className="w-5 h-5 rounded-full object-cover"
                                    />
                                  ) : (
                                    <span className="w-5 h-5 rounded-full bg-primary-fixed text-primary text-[10px] font-bold flex items-center justify-center">
                                      {(rev.full_name || "?")[0]}
                                    </span>
                                  )}
                                  <span className="font-medium">{rev.full_name}</span>
                                  {rev.ambassador_id && (
                                    <span className="font-label-sm text-[10px] text-on-surface-variant">
                                      ({rev.ambassador_id})
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Expandable submissions list */}
                        {hasPending && (
                          <div className="pt-2 border-t border-outline-variant/30">
                            <button
                              type="button"
                              onClick={() => setExpandedDept(isExpanded ? null : group.deptKey)}
                              className="w-full flex items-center justify-between text-primary font-label-sm text-label-sm hover:underline py-1"
                            >
                              <span>
                                {isExpanded ? "Hide" : "View"} pending submissions ({group.items.length})
                              </span>
                              <Icon
                                name={isExpanded ? "expand_less" : "expand_more"}
                                className="text-[18px]"
                              />
                            </button>
                            {isExpanded && (
                              <div className="mt-2 space-y-2 max-h-72 overflow-y-auto pr-1">
                                {group.items.map((sub: any) => (
                                  <div
                                    key={sub.id}
                                    className="p-2.5 rounded-lg bg-surface-container/70 border border-outline-variant/30 flex flex-col gap-1"
                                  >
                                    <div className="flex items-start justify-between gap-2 min-w-0">
                                      <p className="text-body-sm font-semibold text-on-surface leading-snug min-w-0 [overflow-wrap:anywhere]">
                                        {formatTaskLabel(sub.task)}
                                      </p>
                                      <span className="font-label-sm text-[10px] text-primary font-bold whitespace-nowrap shrink-0">
                                        +{sub.task?.points_reward ?? 0} pts
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-on-surface-variant">
                                      <span>
                                        {sub.user?.full_name || "Unknown"}
                                        {sub.user?.semester ? ` · Sem ${sub.user.semester}` : ""}
                                      </span>
                                      <span>
                                        {sub.submitted_at
                                          ? `Submitted ${format(new Date(sub.submitted_at), "MMM d, yyyy")}`
                                          : "—"}
                                      </span>
                                    </div>
                                    {sub.proof_text && (
                                      <p className="text-body-sm text-on-surface-variant line-clamp-2 mt-0.5 [overflow-wrap:anywhere]">
                                        {sub.proof_text}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )
        ) : activeTab === "reviews" ? (
          loadingReviews ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="bg-surface-container-lowest rounded-xl p-4 animate-pulse h-44" />
              ))}
            </div>
          ) : reviewsError ? (
            <div className="p-4 rounded-xl bg-error-container text-on-error-container text-body-sm">
              Failed to load reviewer-approved submissions: {(reviewsError as Error).message}
            </div>
          ) : pendingSubmissions.length === 0 ? (
            <div className="text-center py-12 text-on-surface-variant">
              <Icon name="check_circle" className="text-[48px] opacity-30 mb-3" />
              <p className="text-body-md">All caught up! No pending reviews.</p>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {pendingSubmissions.map((sub: any) => (
                <article
                  key={sub.id}
                  className="min-w-0 p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/50 shadow-sm flex flex-col gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-0.5">
                        {formatTaskNumber(sub.task?.task_number) && (
                          <span className="font-label-sm text-[11px] font-bold px-2 py-0.5 rounded bg-primary-fixed text-primary shrink-0">
                            {formatTaskNumber(sub.task?.task_number)}
                          </span>
                        )}
                        <h3 className="text-body-lg font-semibold text-on-surface [overflow-wrap:anywhere]">
                          {sub.task?.title || "Unknown Task"}
                        </h3>
                        <span className="font-label-sm text-[10px] bg-secondary/10 text-secondary px-1.5 py-0.5 rounded-full inline-flex items-center gap-1 max-w-full">
                          <Icon name="verified" className="text-[12px] shrink-0" />
                          <span className="truncate">
                            {sub.reviewer?.full_name ? `Reviewed by ${sub.reviewer.full_name}` : "Reviewer ✓"}
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 min-w-0">
                        {sub.user?.avatar_url ? (
                          <img className="w-6 h-6 rounded-full object-cover shrink-0" src={sub.user.avatar_url} alt="" />
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-primary-fixed flex items-center justify-center text-primary text-[10px] font-bold shrink-0">
                            {(sub.user?.full_name || "?")[0]}
                          </div>
                        )}
                        <span className="text-body-sm text-on-surface-variant truncate">{sub.user?.full_name || "Unknown"}</span>
                      </div>
                    </div>
                    {/* Points override input */}
                    <div className="flex flex-row sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-2 sm:gap-1 shrink-0">
                      <div className="flex flex-col sm:items-end">
                        <label className="font-label-sm text-[10px] text-on-surface-variant">Points to Award</label>
                        {sub.reviewer_points_suggested != null && (
                          <span className="font-label-sm text-[10px] text-secondary sm:hidden">
                            Reviewer suggested {sub.reviewer_points_suggested} pts
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        min="0"
                        className="w-24 bg-surface-container border border-outline-variant text-on-surface text-body-md font-bold rounded-lg py-1.5 px-2 text-center focus:outline-none focus:ring-2 focus:ring-primary"
                        value={pointsOverride[sub.id] ?? (sub.reviewer_points_suggested ?? sub.task?.points_reward ?? 0)}
                        onChange={(e) => setPointsOverride((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                        aria-label="Override points to award"
                      />
                      {sub.reviewer_points_suggested != null && (
                        <span className="hidden sm:inline font-label-sm text-[10px] text-secondary">
                          Reviewer suggested {sub.reviewer_points_suggested} pts
                        </span>
                      )}
                    </div>
                  </div>
                  {sub.proof_text && (
                    <div className="bg-surface-container rounded-lg p-3 min-w-0">
                      <p className="font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider mb-1">
                        Submitted Proof
                      </p>
                      <p className="text-body-sm text-on-surface [overflow-wrap:anywhere]">{sub.proof_text}</p>
                    </div>
                  )}
                  {sub.reviewer_remarks && (
                    <div className="bg-secondary-container/30 rounded-lg p-3 border-l-2 border-secondary min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="font-label-sm text-label-sm text-secondary uppercase tracking-wider">
                          Reviewer Notes
                        </p>
                      </div>
                      <p className="text-body-sm text-on-surface [overflow-wrap:anywhere]">{sub.reviewer_remarks}</p>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/30">
                    <span className="font-label-sm text-label-sm text-on-surface-variant">
                      {sub.submitted_at
                        ? format(new Date(sub.submitted_at), "MMM d, yyyy")
                        : "—"}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => {
                          setRevertReason("");
                          setRevertModal({
                            assignmentId: sub.id,
                            taskTitle: formatTaskLabel(sub.task),
                            ambassadorName: sub.user?.full_name || "Ambassador",
                          });
                        }}
                        disabled={reviewAssignment.isPending}
                        className="px-4 py-2 border border-outline-variant text-on-surface font-label-md text-label-md rounded-lg hover:bg-surface-container transition-colors disabled:opacity-50"
                      >
                        Revert
                      </button>
                      <button
                        onClick={() => handleReview(sub.id, "rejected", sub)}
                        disabled={reviewAssignment.isPending}
                        className="px-4 py-2 border border-error text-error font-label-md text-label-md rounded-lg hover:bg-error hover:text-on-error transition-colors disabled:opacity-50"
                      >
                        Reject
                      </button>
                      <button
                        onClick={() => handleReview(sub.id, "approved", sub)}
                        disabled={reviewAssignment.isPending}
                        className="px-4 py-2 bg-primary text-on-primary font-label-md text-label-md rounded-lg shadow-sm hover:shadow-md transition-all disabled:opacity-50"
                      >
                        Approve
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )
        ) : isLoading ? (
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-surface-container-lowest rounded-xl p-4 animate-pulse h-44" />
            ))}
          </div>
        ) : activeTasks.length === 0 ? (
          <div className="text-center py-12 text-on-surface-variant">
            <Icon name="assignment" className="text-[48px] opacity-30 mb-3" />
            <p className="text-body-md">No tasks yet. Create your first task!</p>
          </div>
        ) : (
          /* All tasks grid */
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {activeTasks.map((t) => (
              <article
                key={t.id}
                className="min-w-0 p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/50 shadow-sm flex flex-col gap-3"
              >
                <div className="flex justify-between items-start gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {formatTaskNumber(t.task_number) && (
                        <span className="font-label-sm text-label-sm font-bold px-2 py-1 rounded bg-surface-container text-on-surface">
                          {formatTaskNumber(t.task_number)}
                        </span>
                      )}
                      <span
                        className={`font-label-sm text-label-sm px-2 py-1 rounded inline-block ${CATEGORY_STYLES[t.category] || "bg-surface-container text-on-surface-variant"}`}
                      >
                        {CATEGORY_LABELS[t.category] || t.category}
                      </span>
                    </div>
                    <h2 className="text-body-lg font-semibold text-on-surface mt-2 leading-snug [overflow-wrap:anywhere]">
                      {t.title}
                    </h2>
                  </div>
                  <span className="font-label-md text-label-md font-bold whitespace-nowrap shrink-0 text-primary">
                    +{t.points_reward} pts
                  </span>
                </div>
                <p className="text-body-sm text-on-surface-variant line-clamp-2 [overflow-wrap:anywhere]">{t.description}</p>
                <div className="flex items-center justify-between text-on-surface-variant mt-auto">
                  <div className="flex items-center gap-1">
                    <Icon name="calendar_today" className="text-[16px]" />
                    <span className="font-label-sm text-label-sm whitespace-nowrap">
                      {t.due_date ? format(new Date(t.due_date), "MMM d") : "No deadline"}
                    </span>
                  </div>
                  <span
                    className={`font-label-sm text-label-sm capitalize ${t.status === "open" ? "text-secondary" : t.status === "completed" ? "text-on-surface-variant" : "text-primary"}`}
                  >
                    {t.status.replace("_", " ")}
                  </span>
                </div>
                <div className="flex gap-2 pt-2 border-t border-outline-variant/30">
                  <button
                    onClick={() => openEdit(t)}
                    className="flex-1 px-3 py-2 bg-surface-container text-on-surface font-label-sm text-label-sm rounded-lg hover:bg-surface-container-high transition-colors flex items-center justify-center gap-1"
                  >
                    <Icon name="edit" className="text-[16px]" />
                    Edit
                  </button>
                  <button
                    onClick={() => setDeleteConfirm(t.id)}
                    className="px-3 py-2 text-error hover:bg-error/10 font-label-sm text-label-sm rounded-lg transition-colors flex items-center justify-center gap-1"
                  >
                    <Icon name="delete" className="text-[16px]" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-on-surface/50 z-[100] flex items-center justify-center px-4">
          <div className="bg-surface rounded-2xl p-6 max-w-lg w-full shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-headline-md text-on-surface mb-4">
              {editingTask
                ? `Edit Task${formatTaskNumber(editingTask.task_number) ? ` (${formatTaskNumber(editingTask.task_number)})` : ""}`
                : "Create New Task"}
            </h3>
            <div className="space-y-4">
              <div>
                <label className="font-label-md text-label-md text-on-surface block mb-1">Title</label>
                <input
                  className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder="Task title..."
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="font-label-md text-label-md text-on-surface block mb-1">Description</label>
                <textarea
                  className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg p-3 min-h-[80px] focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder="Describe the task..."
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-label-md text-label-md text-on-surface block mb-1">Category</label>
                  <select
                    className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-primary"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                  >
                    <option value="event_organization">Event Organization</option>
                    <option value="content_creation">Content Creation</option>
                    <option value="mentorship">Mentorship</option>
                    <option value="outreach">Outreach</option>
                  </select>
                </div>
                <div>
                  <label className="font-label-md text-label-md text-on-surface block mb-1">Points Reward</label>
                  <input
                    type="number"
                    className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-primary"
                    value={formPoints}
                    onChange={(e) => setFormPoints(e.target.value)}
                    min="0"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-label-md text-label-md text-on-surface block mb-1">Due Date</label>
                  <input
                    type="date"
                    className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-primary"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="font-label-md text-label-md text-on-surface block mb-1">Max Claimants</label>
                  <input
                    type="number"
                    className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-primary"
                    value={formMaxClaim}
                    onChange={(e) => setFormMaxClaim(e.target.value)}
                    min="1"
                  />
                </div>
              </div>
              <div>
                <label className="font-label-md text-label-md text-on-surface block mb-1">Target Audience</label>
                <select
                  className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-primary"
                  value={formTargetRole}
                  onChange={(e) => setFormTargetRole(e.target.value as TargetRole)}
                >
                  <option value="all">All Ambassadors</option>
                  <option value="class_ambassador">Class Ambassadors Only</option>
                  <option value="dept_ambassador">Dept Ambassadors Only</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="font-label-md text-label-md text-on-surface block mb-1">Target Department</label>
                  <select
                    className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-primary"
                    value={formTargetDept}
                    onChange={(e) => setFormTargetDept(e.target.value)}
                  >
                    <option value="all">All Departments</option>
                    {DEPARTMENTS.map((d) => (
                      <option key={d.value} value={d.value}>{d.label}</option>
                    ))}
                  </select>
                </div>
                {formTargetRole !== "dept_ambassador" && (
                  <div>
                    <label className="font-label-md text-label-md text-on-surface block mb-1">Target Semester</label>
                    <select
                      className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg py-2.5 px-4 focus:outline-none focus:ring-2 focus:ring-primary"
                      value={formTargetSem}
                      onChange={(e) => setFormTargetSem(e.target.value)}
                    >
                      <option value="all">All Semesters</option>
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                        <option key={sem} value={String(sem)}>
                          Semester {sem}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setShowCreateModal(false);
                  setEditingTask(null);
                  resetForm();
                }}
                className="px-4 py-2 font-label-md text-label-md text-on-surface-variant hover:bg-surface-container rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={!formTitle.trim() || createTask.isPending || updateTask.isPending}
                className="px-6 py-2 bg-primary text-on-primary font-label-md text-label-md rounded-lg shadow-sm hover:shadow-md transition-all disabled:opacity-50"
              >
                {createTask.isPending || updateTask.isPending
                  ? "Saving..."
                  : editingTask
                    ? "Save Changes"
                    : "Create Task"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-on-surface/50 z-[100] flex items-center justify-center px-4">
          <div className="bg-surface rounded-2xl p-6 max-w-sm w-full shadow-2xl text-center">
            <div className="w-14 h-14 rounded-full bg-error-container flex items-center justify-center mx-auto mb-4">
              <Icon name="delete" className="text-error text-[28px]" />
            </div>
            <h3 className="text-headline-md text-on-surface mb-2">Delete Task?</h3>
            <p className="text-body-sm text-on-surface-variant mb-6">
              This action cannot be undone. All assignments for this task will also be removed.
            </p>
            <div className="flex justify-center gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="px-4 py-2 font-label-md text-label-md text-on-surface-variant hover:bg-surface-container rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteConfirm)}
                disabled={deleteTask.isPending}
                className="px-6 py-2 bg-error text-on-error font-label-md text-label-md rounded-lg shadow-sm hover:shadow-md transition-all disabled:opacity-50"
              >
                {deleteTask.isPending ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Revert submission modal */}
      {revertModal && (
        <div className="fixed inset-0 bg-on-surface/50 z-[100] flex items-center justify-center px-4">
          <div className="bg-surface rounded-2xl p-6 max-w-md w-full shadow-2xl">
            <h3 className="text-headline-md text-on-surface mb-1">Revert Submission</h3>
            <p className="text-body-sm text-on-surface-variant mb-4">
              Return <span className="font-semibold text-on-surface">{revertModal.ambassadorName}</span>'s submission for{" "}
              <span className="font-semibold text-on-surface">"{revertModal.taskTitle}"</span> so they can edit and resubmit (even after the deadline).
            </p>
            <div>
              <label className="font-label-md text-label-md text-on-surface block mb-1">
                Reason / Instructions (optional)
              </label>
              <textarea
                className="w-full bg-surface-container-lowest border border-outline-variant text-on-surface text-body-md rounded-lg p-3 min-h-[100px] focus:outline-none focus:ring-2 focus:ring-primary"
                placeholder="Explain what needs to be updated before resubmitting..."
                value={revertReason}
                onChange={(e) => setRevertReason(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-3 mt-5">
              <button
                onClick={() => {
                  setRevertModal(null);
                  setRevertReason("");
                }}
                className="px-4 py-2 font-label-md text-label-md text-on-surface-variant hover:bg-surface-container rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleRevert}
                disabled={reviewAssignment.isPending}
                className="px-6 py-2 bg-primary text-on-primary font-label-md text-label-md rounded-lg shadow-sm hover:shadow-md transition-all disabled:opacity-50"
              >
                {reviewAssignment.isPending ? "Reverting..." : "Confirm Revert"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
