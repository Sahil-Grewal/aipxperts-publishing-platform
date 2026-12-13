export type TenantRole = "tenant_admin" | "editor" | "reviewer" | "publisher";
export const TENANT_ROLES: TenantRole[] = ["tenant_admin", "editor", "reviewer", "publisher"];

export const ROLE_LABELS: Record<TenantRole | "super_admin", string> = {
  super_admin: "Super Admin",
  tenant_admin: "Tenant Admin",
  editor: "Editor",
  reviewer: "Reviewer",
  publisher: "Publisher",
};

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
  tenantId: string | null;
  role: TenantRole | null;
}

export interface Session {
  user: SessionUser;
  tenant: { id: string; name: string; slug: string } | null;
  permissions: string[];
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  settings: { allowSelfApproval: boolean; enabledLanguages: string[] };
  createdAt?: string;
}

export interface TenantUser extends SessionUser {
  createdAt?: string;
}

export const CONTENT_TYPES = ["article", "page", "news"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];
export const CONTENT_STATUSES = ["draft", "in_review", "approved", "rejected", "scheduled", "published"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];
export type VersionState = "draft" | "in_review" | "approved" | "rejected" | "revoked";

export const LANGUAGE_LABELS: Record<string, string> = { en: "English", pt: "Portuguese", es: "Spanish" };

export interface Snapshot {
  title: string;
  slug: string;
  body: string;
  contentType: ContentType;
  category: string;
}

export interface ContentItem extends Snapshot {
  id: string;
  tenantId: string;
  translationGroupId: string;
  language: string;
  createdBy: string;
  status: ContentStatus;
  latestVersionNumber: number;
  latestVersionId: string | null;
  publishedVersionId: string | null;
  publishedVersionNumber: number | null;
  publishedAt: string | null;
  isLive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ContentDetail extends ContentItem {
  latestVersionState: VersionState | null;
  liveSnapshot: (Snapshot & { versionNumber: number }) | null;
  variants: { id: string; language: string; title: string; status: ContentStatus; isLive: boolean; publishedVersionNumber: number | null }[];
}

export interface UserRef {
  id: string;
  name?: string;
  email?: string;
}

export interface Version {
  id: string;
  contentId: string;
  language: string;
  versionNumber: number;
  snapshot: Snapshot;
  author: UserRef | null;
  restoredFromVersionNumber: number | null;
  state: VersionState;
  submittedBy: UserRef | null;
  submittedAt: string | null;
  review: { reviewer: UserRef | null; decision: "approved" | "rejected"; comment: string | null; decidedAt: string } | null;
  revocation: { revokedBy: UserRef | null; reason: string | null; revokedAt: string } | null;
  isPublished: boolean;
  createdAt: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface QueueItem extends Version {
  content: { id: string; title: string; language: string; latestVersionNumber: number; publishedVersionNumber: number | null } | null;
  canDecide: boolean;
}

export interface PublicationEvent {
  id: string;
  action: string;
  source: "manual" | "scheduler";
  versionNumber: number;
  language: string;
  actor: UserRef | null;
  scheduleId: string | null;
  reason: string | null;
  createdAt: string;
  contentId?: string;
  contentTitle?: string | null;
}

export const SCHEDULE_STATUSES = ["pending", "processing", "published", "skipped", "cancelled"] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export interface ScheduleItem {
  id: string;
  contentId: string;
  contentTitle?: string | null;
  versionId: string;
  versionNumber: number;
  language: string;
  scheduledAt: string;
  status: ScheduleStatus;
  createdBy: UserRef | null;
  cancelledBy: UserRef | null;
  cancelledAt: string | null;
  processedAt: string | null;
  skipReason: string | null;
  createdAt: string;
}

export interface DashboardStats {
  language: string | null;
  total: number;
  draft: number;
  in_review: number;
  approved: number;
  rejected: number;
  scheduled: number;
  published: number;
  live: number;
  pendingSchedules: number;
}

export interface RolePermissionsInfo {
  roles: TenantRole[];
  configurablePermissions: string[];
  implicitPermissions: string[];
  lockedPermissions: Partial<Record<TenantRole, string[]>>;
  rolePermissions: Record<TenantRole, string[]>;
}

export const SKIP_REASON_LABELS: Record<string, string> = {
  approval_revoked: "approval was revoked",
  not_approved: "version is no longer approved",
  content_deleted: "content was deleted",
  already_published: "version was already live",
  newer_version_live: "a newer version is live",
  not_found: "version not found",
};
