export type TeamRole = "owner" | "admin" | "editor" | "viewer";
export type MemberRole = Exclude<TeamRole, "owner">;
export type Team = { id: string; name: string; role: TeamRole };
export type TeamMember = { uid: string; email: string; role: TeamRole };
export type TeamInvite = { id: string; email: string; role: MemberRole; expiresAt: number; status: "pending" | "accepted" | "revoked" };
export type HookEvent = "workspace.updated" | "webhook.test";
export type Webhook = {
  id: string; url: string; state: "pending" | "active" | "disabled"; createdAt: number; probe?: boolean;
};
export type Delivery = {
  id: string; hookId: string; event: HookEvent; attempts: number;
  status: "queued" | "retrying" | "delivered" | "failed" | "cancelled";
  httpStatus: number | null; createdAt: number;
};
export type TeamDetails = { members: TeamMember[]; invites: TeamInvite[]; hooks: Webhook[]; deliveries: Delivery[] };
export const memberRoles: MemberRole[] = ["admin", "editor", "viewer"];

export function canEdit(role: TeamRole) {
  return role === "owner" || role === "admin" || role === "editor";
}

export function canManageTeam(role: TeamRole) {
  return role === "owner" || role === "admin";
}

export function canManageMember(actor: TeamRole, target: TeamRole) {
  if (target === "owner") return false;
  return actor === "owner" || actor === "admin" && (target === "editor" || target === "viewer");
}

export function normalizeEmail(email: unknown) {
  if (typeof email !== "string") return null;
  const value = email.trim().toLowerCase();
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value : null;
}
