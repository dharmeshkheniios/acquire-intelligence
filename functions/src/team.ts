import { createHash, randomBytes } from "node:crypto";
import { getFirestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { canManageMember, canManageTeam, memberRoles, normalizeEmail, type MemberRole, type TeamMember, type TeamRole } from "../../app/lib/teams.ts";
import { webhookAction } from "./webhooks.ts";

const day = 86_400_000;
const maxTeams = 20;
const maxMembers = 50;
const maxInvites = 30;
export const teamRef = (id: string) => getFirestore().collection("teams").doc(id);
const membership = (uid: string) => getFirestore().collection("users").doc(uid).collection("teamMemberships");
const inviteRef = (hash: string) => getFirestore().collection("teamInviteCodes").doc(hash);
const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");
const getRole = (role: unknown): MemberRole => {
  if (!memberRoles.includes(role as MemberRole)) throw new HttpsError("invalid-argument", "Choose admin, editor or viewer.");
  return role as MemberRole;
};

export async function roleFor(teamId: string, uid: string, transaction?: Transaction): Promise<TeamRole> {
  const ref = teamRef(teamId).collection("members").doc(uid);
  const member = transaction ? await transaction.get(ref) : await ref.get();
  if (!member.exists) throw new HttpsError("permission-denied", "This team is unavailable to your account.");
  return member.get("role") as TeamRole;
}

export async function manageTeam(uid: string, email: string, args: Record<string, unknown>) {
  const db = getFirestore();
  if (args.action === "create") {
    const name = typeof args.name === "string" ? args.name.trim() : "";
    if (name.length < 2 || name.length > 80) throw new HttpsError("invalid-argument", "Use a team name of 2 to 80 characters.");
    const team = db.collection("teams").doc();
    await db.runTransaction(async tx => {
      if ((await tx.get(membership(uid).limit(maxTeams))).size >= maxTeams) {
        throw new HttpsError("resource-exhausted", "This account has reached its team limit.");
      }
      tx.create(team, { name, ownerUid: uid, memberCount: 1, createdAt:Date.now() });
      tx.create(team.collection("members").doc(uid), { uid, email, role:"owner" } satisfies TeamMember);
      tx.create(membership(uid).doc(team.id), {id:team.id, name, role:"owner"});
    });
    return { id:team.id };
  }

  if (args.action === "accept") {
    const code = typeof args.code === "string" ? args.code.trim() : "";
    if (!/^[\w-]{43}$/.test(code)) throw new HttpsError("invalid-argument", "Paste the complete invitation code.");
    const token = inviteRef(hashCode(code));
    return db.runTransaction(async tx => {
      const snap = await tx.get(token);
      if (!snap.exists || snap.get("email") !== email || snap.get("expiresAt") <= Date.now() || snap.get("status") !== "pending") {
        throw new HttpsError("failed-precondition", "This invitation is unavailable for your verified email.");
      }
      const team = teamRef(snap.get("teamId"));
      const member = team.collection("members").doc(uid);
      const list = membership(uid);
      const [record, existing, inviter, teams] = await Promise.all([
        tx.get(team), tx.get(member), tx.get(team.collection("members").doc(snap.get("invitedBy"))), tx.get(list.limit(maxTeams)),
      ]);
      const role: MemberRole = snap.get("role");
      if (!record.exists || !inviter.exists || !canManageMember(inviter.get("role"), role)) {
        throw new HttpsError("failed-precondition", "The invitation is unavailable.");
      }
      if (!existing.exists) {
        if (record.get("memberCount") >= maxMembers || teams.size >= maxTeams) {
          throw new HttpsError("resource-exhausted", "The team or account has reached its membership limit.");
        }
        tx.create(member, {uid, email, role} satisfies TeamMember);
        tx.set(list.doc(team.id), {id:team.id, name:record.get("name"), role});
        tx.update(team, {memberCount:record.get("memberCount")+1});
      }
      tx.update(token, {status:"accepted"});
      tx.update(team.collection("invitations").doc(snap.id), {status:"accepted"});
      return {id:team.id};
    });
  }

  const teamId = typeof args.teamId === "string" ? args.teamId : "";
  if (!/^[A-Za-z0-9]{20}$/.test(teamId)) throw new HttpsError("invalid-argument", "Select a team.");
  const team = teamRef(teamId);
  const role = await roleFor(teamId, uid);
  if (args.action === "details") {
    if (!canManageTeam(role)) return {members:[], invites:[], hooks:[], deliveries:[]};
    const [members, invites] = await Promise.all([
      team.collection("members").limit(maxMembers).get(),
      team.collection("invitations").where("status","==","pending").limit(maxInvites).get(),
    ]);
    const hooks = await webhookAction(teamId, uid, {action:"listHooks"});
    return {members:members.docs.map(d=>d.data()), invites:invites.docs.map(d=>({id:d.id,...d.data()})), ...hooks};
  }
  if (!canManageTeam(role)) throw new HttpsError("permission-denied", "Only an owner or admin can manage team access and webhooks.");

  if (args.action === "invite") {
    const targetEmail = normalizeEmail(args.email);
    const targetRole = getRole(args.role);
    if (!targetEmail || targetEmail === email) throw new HttpsError("invalid-argument", "Enter a different, valid email address.");
    const code = randomBytes(32).toString("base64url");
    const digest = hashCode(code);
    const expiresAt = Date.now()+7*day;
    await db.runTransaction(async tx => {
      if (!canManageMember(await roleFor(teamId,uid,tx),targetRole)) throw new HttpsError("permission-denied", "You cannot assign this role.");
      const [invites,members] = await Promise.all([
        tx.get(team.collection("invitations").where("status","==","pending").limit(maxInvites+1)),
        tx.get(team.collection("members").where("email","==",targetEmail).limit(1)),
      ]);
      if (!members.empty) throw new HttpsError("already-exists", "This email is already a member.");
      const active = invites.docs.filter(doc=>doc.get("expiresAt")>Date.now());
      if (active.length >= maxInvites || active.some(doc=>doc.get("email")===targetEmail)) {
        throw new HttpsError("already-exists", "An invitation already exists for this email, or the team has reached its invitation limit.");
      }
      for (const expired of invites.docs.filter(doc=>doc.get("expiresAt")<=Date.now())) tx.update(expired.ref,{status:"revoked"});
      const data = {email:targetEmail, role:targetRole, expiresAt, status:"pending", invitedBy:uid};
      tx.create(inviteRef(digest), {...data,teamId});
      tx.create(team.collection("invitations").doc(digest), data);
    });
    return {code, expiresAt};
  }
  if (args.action === "revokeInvite") {
    const id = typeof args.id === "string" ? args.id : "";
    if (!/^[a-f0-9]{64}$/.test(id)) throw new HttpsError("invalid-argument", "Choose a pending invitation.");
    const invitation = team.collection("invitations").doc(id);
    await db.runTransaction(async tx => {
      const [actor, snapshot] = await Promise.all([roleFor(teamId,uid,tx),tx.get(invitation)]);
      if (!snapshot.exists || snapshot.get("status")!=="pending") throw new HttpsError("not-found", "Invitation is unavailable.");
      if (!canManageMember(actor,snapshot.get("role"))) throw new HttpsError("permission-denied", "You cannot revoke this invitation.");
      tx.update(invitation,{status:"revoked"});
      tx.update(inviteRef(id),{status:"revoked"});
    });
    return {};
  }
  if (args.action === "setRole" || args.action === "removeMember") {
    const target = typeof args.uid === "string" && /^[\w-]{1,128}$/.test(args.uid) ? args.uid : "";
    if (!target || uid === target) throw new HttpsError("invalid-argument","Select a different member.");
    const ref = team.collection("members").doc(target);
    await db.runTransaction(async tx => {
      const [current, member, record] = await Promise.all([roleFor(teamId,uid,tx),tx.get(ref),tx.get(team)]);
      if (!member.exists) throw new HttpsError("not-found","Team member unavailable.");
      if (!canManageMember(current,member.get("role"))) throw new HttpsError("permission-denied","You cannot manage this member.");
      const index = membership(target).doc(teamId);
      if (args.action === "removeMember") {
        tx.delete(ref);
        tx.delete(index);
        tx.update(team,{memberCount:record.get("memberCount")-1});
      } else {
        const next = getRole(args.role);
        if (!canManageMember(current,next)) throw new HttpsError("permission-denied","You cannot assign this role.");
        tx.update(ref,{role:next});
        tx.update(index,{role:next});
      }
    });
    return {};
  }
  return webhookAction(teamId,uid,args);
}
