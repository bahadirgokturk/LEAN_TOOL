import { createClient } from "@supabase/supabase-js";

// Server routes only: never pass this client or its key to browser code.
export function createAccessRoleAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).auth.admin;
}

export function hasGembaRole(metadata: Record<string, unknown>) {
  return metadata.role === "gemba_admin" || (Array.isArray(metadata.roles) && metadata.roles.includes("gemba_admin"));
}

export function withGembaRole(metadata: Record<string, unknown>, enabled: boolean) {
  const roles = Array.isArray(metadata.roles) ? metadata.roles.filter(role => role !== "gemba_admin") : [];
  if (enabled) roles.push("gemba_admin");
  return { ...metadata, roles, ...(!enabled && metadata.role === "gemba_admin" ? { role: null } : {}) };
}
