import type { Role } from "./types";

/** STUDENT < ORGANIZER < ADMIN < SUPER_ADMIN, as on the website (web/src/lib/auth.ts). */
type WithRole = { role: Role } | null | undefined;

export const isSuperAdmin = (user: WithRole) => user?.role === "SUPER_ADMIN";
export const isAdmin = (user: WithRole) => user?.role === "ADMIN" || isSuperAdmin(user);
export const isOrganizer = (user: WithRole) => user?.role === "ORGANIZER" || isAdmin(user);

export const ROLE_LABEL: Record<Role, string> = { STUDENT: "Student", ORGANIZER: "Organizer", ADMIN: "Admin", SUPER_ADMIN: "Super admin" };
