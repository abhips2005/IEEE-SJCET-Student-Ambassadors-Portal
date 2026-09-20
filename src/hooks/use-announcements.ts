import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type { Announcement } from "@/lib/database.types";
import { useAuth } from "@/lib/auth-context";

/** Fetch active announcements, filtered for a given role audience.
 * Passes: announcements with target_role = 'all' or matching the user's role.
 */
export function useAnnouncements(role?: string) {
  return useQuery({
    queryKey: ["announcements", role],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("announcements")
        .select("*")
        .eq("active", true)
        .order("created_at", { ascending: false });
      if (error) throw error;
      const all = data as Announcement[];
      if (!role) return all;
      // Client-side filter: show if target_role is null/'all' OR matches the given role
      return all.filter((a) => {
        const tr = (a as any).target_role;
        return !tr || tr === "all" || tr === role;
      });
    },
  });
}

/** Create announcement (admin), with optional role targeting */
export function useCreateAnnouncement() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ title, body, target_role }: { title: string; body: string; target_role?: string }) => {
      const { error } = await supabase.from("announcements").insert({
        title,
        body,
        created_by: user?.id ?? null,
        active: true,
        target_role: target_role || "all",
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["announcements"] });
    },
  });
}

/** Toggle announcement active status (admin) */
export function useToggleAnnouncement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await (supabase
        .from("announcements") as any)
        .update({ active })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["announcements"] });
    },
  });
}
