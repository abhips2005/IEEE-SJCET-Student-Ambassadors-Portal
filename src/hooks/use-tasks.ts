import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Task, TaskAssignment } from "@/lib/database.types";
import { useAuth } from "@/lib/auth-context";

/** Fetch all tasks, optionally filtering by status and category */
export function useTasks(filters?: { status?: string; category?: string; target_department?: string | null; target_semester?: number | null }) {
  return useQuery({
    queryKey: ["tasks", filters],
    queryFn: async () => {
      let q = supabase.from("tasks").select("*").order("created_at", { ascending: false });
      if (filters?.status) q = q.eq("status", filters.status);
      if (filters?.category) q = q.eq("category", filters.category);
      if (filters?.target_department) q = q.eq("target_department", filters.target_department);
      if (filters?.target_department === null) q = q.is("target_department", null);
      if (filters?.target_semester) q = q.eq("target_semester", filters.target_semester);
      if (filters?.target_semester === null) q = q.is("target_semester", null);
      const { data, error } = await q;
      if (error) throw error;
      return data as Task[];
    },
  });
}

/** Fetch a single task */
export function useTask(taskId: string | undefined) {
  return useQuery({
    queryKey: ["task", taskId],
    queryFn: async () => {
      if (!taskId) return null;
      const { data, error } = await supabase.from("tasks").select("*").eq("id", taskId).single();
      if (error) throw error;
      return data as Task;
    },
    enabled: !!taskId,
  });
}

/** Fetch current user's task assignments with joined task data */
export function useMyAssignments() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-assignments", user?.id],
    queryFn: async () => {
      if (!user) return [];
      const { data, error } = await supabase
        .from("task_assignments")
        .select("*, task:tasks(*)")
        .eq("user_id", user.id)
        .order("claimed_at", { ascending: false });
      if (error) throw error;
      return data as (TaskAssignment & { task: Task })[];
    },
    enabled: !!user,
  });
}

/** Fetch all assignments for a specific task (admin) */
export function useTaskAssignments(taskId?: string) {
  return useQuery({
    queryKey: ["task-assignments", taskId],
    queryFn: async () => {
      if (!taskId) return [];
      const { data, error } = await supabase
        .from("task_assignments")
        .select("*, user:profiles!task_assignments_user_id_fkey(id, full_name, avatar_url, department)")
        .eq("task_id", taskId)
        .order("claimed_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!taskId,
  });
}

/** Fetch all assignments (admin — for reviews) */
export function useAllAssignments(statusFilter?: string) {
  return useQuery({
    queryKey: ["all-assignments", statusFilter],
    queryFn: async () => {
      let q = supabase
        .from("task_assignments")
        .select("*, task:tasks(*), user:profiles!task_assignments_user_id_fkey(id, full_name, avatar_url, department, semester, ambassador_id), reviewer:profiles!task_assignments_reviewer_id_fkey(full_name, ambassador_id)")
        .order("claimed_at", { ascending: false });
      if (statusFilter) q = q.eq("status", statusFilter);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });
}

/** Claim a task */
export function useClaimTask() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (taskId: string) => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await (supabase.from("task_assignments") as any).insert({
        task_id: taskId,
        user_id: user.id,
        status: "claimed",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["my-assignments"] });
    },
  });
}

/** Submit proof for a claimed task */
export function useSubmitProof() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ assignmentId, proofText }: { assignmentId: string; proofText: string }) => {
      const { error } = await (supabase
        .from("task_assignments") as any)
        .update({ status: "submitted", proof_text: proofText, submitted_at: new Date().toISOString() })
        .eq("id", assignmentId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-assignments"] });
      qc.invalidateQueries({ queryKey: ["all-assignments"] });
      qc.invalidateQueries({ queryKey: ["reviewer-all-assignments"] });
      qc.invalidateQueries({ queryKey: ["reviewer-tasks-counts"] });
    },
  });
}

/** Edit proof for a submitted task (only while still in submitted status before review) */
export function useEditSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ assignmentId, proofText }: { assignmentId: string; proofText: string }) => {
      const { data, error } = await (supabase
        .from("task_assignments") as any)
        .update({ proof_text: proofText, submitted_at: new Date().toISOString() })
        .eq("id", assignmentId)
        .eq("status", "submitted")
        .select("id");
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error("This submission has already been reviewed and can no longer be edited.");
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-assignments"] });
      qc.invalidateQueries({ queryKey: ["all-assignments"] });
      qc.invalidateQueries({ queryKey: ["reviewer-all-assignments"] });
      qc.invalidateQueries({ queryKey: ["reviewer-tasks-counts"] });
    },
  });
}

/** Re-submit proof for a rejected or reverted task (reset to submitted, clear prior review fields) */
export function useResubmitProof() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ assignmentId, proofText }: { assignmentId: string; proofText: string }) => {
      const { error } = await (supabase
        .from("task_assignments") as any)
        .update({
          status: "submitted",
          proof_text: proofText,
          submitted_at: new Date().toISOString(),
          reviewer_id: null,
          reviewer_remarks: null,
          reviewer_points_suggested: null,
          reviewed_at: null,
          reviewed_by: null,
          admin_remarks: null,
          admin_points_awarded: null,
        })
        .eq("id", assignmentId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-assignments"] });
      qc.invalidateQueries({ queryKey: ["all-assignments"] });
      qc.invalidateQueries({ queryKey: ["reviewer-submissions"] });
      qc.invalidateQueries({ queryKey: ["reviewer-all-assignments"] });
      qc.invalidateQueries({ queryKey: ["reviewer-tasks-counts"] });
      qc.invalidateQueries({ queryKey: ["admin-stats"] });
    },
  });
}

/** Create a task (admin) */
export function useCreateTask() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (
      task: Omit<Task, "id" | "task_number" | "created_at" | "updated_at" | "created_by">,
    ) => {
      const { error } = await (supabase.from("tasks") as any).insert({
        ...task,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

/** Update a task (admin) */
export function useUpdateTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Task> & { id: string }) => {
      const { error } = await (supabase.from("tasks") as any).update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

/** Delete a task (admin) */
export function useDeleteTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tasks").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

/** Review an assignment — approve, reject, or revert for revision (admin) */
export function useReviewAssignment() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({
      assignmentId,
      decision,
      adminPointsAwarded,
      adminRemarks,
    }: {
      assignmentId: string;
      decision: "approved" | "rejected" | "reverted";
      adminPointsAwarded?: number;
      adminRemarks?: string;
    }) => {
      const updates: Record<string, any> = {
        status: decision,
        reviewed_at: new Date().toISOString(),
        reviewed_by: user?.id ?? null,
      };
      if (decision === "approved" && adminPointsAwarded != null) {
        updates["admin_points_awarded"] = adminPointsAwarded;
      }
      if (decision === "reverted") {
        updates["admin_remarks"] = adminRemarks?.trim() || null;
        updates["admin_points_awarded"] = null;
      }
      const { error } = await (supabase
        .from("task_assignments") as any)
        .update(updates)
        .eq("id", assignmentId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["all-assignments"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["my-assignments"] });
      qc.invalidateQueries({ queryKey: ["profiles"] });
      qc.invalidateQueries({ queryKey: ["leaderboard"] });
      qc.invalidateQueries({ queryKey: ["admin-stats"] });
      qc.invalidateQueries({ queryKey: ["reviewer-all-assignments"] });
      qc.invalidateQueries({ queryKey: ["reviewer-tasks-counts"] });
    },
  });
}

/**
 * Reviewer: fetch all tasks visible to the current reviewer,
 * enriched with claimed_count and submitted_count derived from assignments.
 */
export function useReviewerTasksWithCounts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["reviewer-tasks-counts", user?.id],
    queryFn: async () => {
      // Fetch all active tasks
      const { data: tasks, error: tasksError } = await supabase
        .from("tasks")
        .select("*")
        .neq("status", "archived")
        .order("created_at", { ascending: false });
      if (tasksError) throw tasksError;

      // Fetch all assignments for those tasks
      const taskIds = (tasks ?? []).map((t: any) => t.id);
      if (taskIds.length === 0) return [];

      const { data: assignments, error: assignErr } = await supabase
        .from("task_assignments")
        .select("task_id, status")
        .in("task_id", taskIds);
      if (assignErr) throw assignErr;

      // Group counts by task
      const countMap: Record<string, { claimed: number; submitted: number; approved: number }> = {};
      for (const a of (assignments ?? []) as Array<{ task_id: string; status: string }>) {
        if (!countMap[a.task_id]) countMap[a.task_id] = { claimed: 0, submitted: 0, approved: 0 };
        if (a.status === "claimed") countMap[a.task_id]!.claimed++;
        else if (a.status === "submitted" || a.status === "reviewer_approved") countMap[a.task_id]!.submitted++;
        else if (a.status === "approved") countMap[a.task_id]!.approved++;
      }

      return (tasks ?? []).map((t: any) => ({
        ...t,
        claimed_count: countMap[t.id]?.claimed ?? 0,
        submitted_count: countMap[t.id]?.submitted ?? 0,
        approved_count: countMap[t.id]?.approved ?? 0,
      }));
    },
    enabled: !!user,
  });
}
