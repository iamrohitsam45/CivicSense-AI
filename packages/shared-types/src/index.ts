/** Domain vocabulary shared by the API and web app. The iOS app mirrors it in Swift (CivicSenseCore/Domain). */

export const ROLES = ['CITIZEN', 'ADMIN', 'FIELD_WORKER', 'SUPER_ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const CATEGORIES = [
  'ROAD_DAMAGE',
  'GARBAGE',
  'WATER_LEAKAGE',
  'STREETLIGHT',
  'DRAINAGE',
  'INFRASTRUCTURE_DAMAGE',
  'ILLEGAL_DUMPING',
  'TRAFFIC_SIGNAL',
  'FOOTPATH',
  'ACCESSIBILITY',
  'WATERLOGGING',
  'PUBLIC_SPACE',
  'OTHER',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  ROAD_DAMAGE: 'Potholes & road damage',
  GARBAGE: 'Garbage accumulation',
  WATER_LEAKAGE: 'Water leakage',
  STREETLIGHT: 'Broken streetlight',
  DRAINAGE: 'Drainage blockage',
  INFRASTRUCTURE_DAMAGE: 'Infrastructure damage',
  ILLEGAL_DUMPING: 'Illegal dumping',
  TRAFFIC_SIGNAL: 'Traffic signal fault',
  FOOTPATH: 'Damaged footpath',
  ACCESSIBILITY: 'Accessibility issue',
  WATERLOGGING: 'Waterlogging',
  PUBLIC_SPACE: 'Unmaintained public space',
  OTHER: 'Other / unclassified',
};

export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type Severity = (typeof SEVERITIES)[number];

export const STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'VERIFIED',
  'ASSIGNED',
  'IN_PROGRESS',
  'RESOLUTION_SUBMITTED',
  'RESOLVED',
  'CLOSED',
  'REOPENED',
  'REJECTED',
  'DUPLICATE',
  'ESCALATED',
] as const;
export type ComplaintStatus = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<ComplaintStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Under review',
  VERIFIED: 'Verified',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  RESOLUTION_SUBMITTED: 'Resolution submitted',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
  REOPENED: 'Reopened',
  REJECTED: 'Rejected',
  DUPLICATE: 'Duplicate',
  ESCALATED: 'Escalated',
};

/** Work is finished (successfully or not). Everything else except DRAFT counts as open. */
export const TERMINAL_STATUSES: ComplaintStatus[] = ['RESOLVED', 'CLOSED', 'REJECTED', 'DUPLICATE'];
export const RESOLVED_STATUSES: ComplaintStatus[] = ['RESOLVED', 'CLOSED'];
export const OPEN_STATUSES: ComplaintStatus[] = STATUSES.filter(
  (s) => s !== 'DRAFT' && !TERMINAL_STATUSES.includes(s),
);

export const DEPARTMENT_CODES = [
  'ROAD_MAINTENANCE',
  'SOLID_WASTE',
  'WATER_SUPPLY',
  'ELECTRICAL',
  'STORMWATER_DRAINS',
  'TRAFFIC_ENGINEERING',
  'PARKS_PUBLIC_SPACES',
  'PUBLIC_INFRASTRUCTURE',
] as const;
export type DepartmentCode = (typeof DEPARTMENT_CODES)[number];

export const CATEGORY_DEPARTMENT: Record<Category, DepartmentCode> = {
  ROAD_DAMAGE: 'ROAD_MAINTENANCE',
  GARBAGE: 'SOLID_WASTE',
  WATER_LEAKAGE: 'WATER_SUPPLY',
  STREETLIGHT: 'ELECTRICAL',
  DRAINAGE: 'STORMWATER_DRAINS',
  INFRASTRUCTURE_DAMAGE: 'PUBLIC_INFRASTRUCTURE',
  ILLEGAL_DUMPING: 'SOLID_WASTE',
  TRAFFIC_SIGNAL: 'TRAFFIC_ENGINEERING',
  FOOTPATH: 'ROAD_MAINTENANCE',
  ACCESSIBILITY: 'PUBLIC_INFRASTRUCTURE',
  WATERLOGGING: 'STORMWATER_DRAINS',
  PUBLIC_SPACE: 'PARKS_PUBLIC_SPACES',
  OTHER: 'PUBLIC_INFRASTRUCTURE',
};

export const LANGUAGES = ['en', 'kn', 'hi'] as const;
export type Language = (typeof LANGUAGES)[number];

export type SlaState = 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | 'MET' | 'MISSED' | 'NONE';

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PageMeta & Record<string, unknown>;
  requestId?: string;
}
export interface ApiFailure {
  success: false;
  error: { code: string; message: string; details?: unknown };
  requestId?: string;
}
export interface PageMeta {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
}

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: Role;
  language: Language;
  department?: { id: string; code: DepartmentCode; name: string } | null;
  isDemo: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface AuthResult {
  user: UserDto;
  accessToken: string;
  expiresIn: number;
  /** Only returned to native clients; browsers receive an httpOnly cookie instead. */
  refreshToken?: string;
}

export interface LocationDto {
  lat: number;
  lng: number;
  /** True when coordinates were rounded to protect the reporter. */
  approximate: boolean;
  address?: string;
}

export interface PhotoDto {
  id: string;
  url: string;
  width: number;
  height: number;
}

export interface ComplaintSummaryDto {
  id: string;
  ticket: string;
  title: string;
  description: string;
  category: Category;
  severity: Severity;
  status: ComplaintStatus;
  location: LocationDto;
  ward?: { id: string; name: string; number: number } | null;
  department?: { id: string; code: DepartmentCode; name: string } | null;
  supportCount: number;
  photo?: PhotoDto | null;
  slaState: SlaState;
  slaDueAt?: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  distanceMeters?: number;
}

export interface TimelineEntryDto {
  id: string;
  from: ComplaintStatus | null;
  to: ComplaintStatus;
  note?: string;
  actorRole: Role | 'SYSTEM';
  actorName?: string;
  at: string;
}

export interface CommentDto {
  id: string;
  body: string;
  internal: boolean;
  authorRole: Role;
  authorName: string;
  createdAt: string;
}

export interface AssignmentDto {
  id: string;
  worker: { id: string; name: string };
  assignedByName: string;
  note?: string;
  active: boolean;
  createdAt: string;
}

export interface EvidenceDto {
  id: string;
  notes: string;
  before: PhotoDto[];
  after: PhotoDto[];
  submittedByName: string;
  createdAt: string;
  verification?: {
    status: 'PENDING' | 'COMPLETED' | 'FAILED';
    outcome?: 'LIKELY_RESOLVED' | 'NEEDS_INSPECTION' | 'INCONCLUSIVE';
    summary?: string;
    inconsistencies?: string[];
    confidence?: number;
    simulated?: boolean;
  };
}

export interface ComplaintDetailDto extends ComplaintSummaryDto {
  photos: PhotoDto[];
  timeline: TimelineEntryDto[];
  comments: CommentDto[];
  evidence: EvidenceDto[];
  viewer: {
    isOwner: boolean;
    hasSupported: boolean;
    allowedTransitions: ComplaintStatus[];
    canAssign: boolean;
    canSubmitResolution: boolean;
    canGiveFeedback: boolean;
  };
  photosPublic: boolean;
  ai?: AiAnalysisResult & { simulated: boolean; overridden: boolean; provider: string };
  reporter?: { id: string; name: string };
  assignments?: AssignmentDto[];
  duplicateOf?: { id: string; ticket: string } | null;
  feedback?: { rating: number; comment?: string } | null;
  escalationRecommendation?: { level: string; reason: string; at: string } | null;
}

export interface AiAnalysisResult {
  category: Category;
  title: string;
  description: string;
  severity: Severity;
  confidence: number;
  suggestedDepartment: DepartmentCode;
  requiresHumanReview: boolean;
}

export interface DuplicateCandidateDto {
  complaint: ComplaintSummaryDto;
  score: number;
  distanceMeters: number;
  signals: { distance: number; category: number; text: number; image: number | null; recency: number };
}

export interface RoutingSuggestionDto {
  department: DepartmentCode;
  ward: { id: string; name: string; number: number } | null;
  priority: 'ROUTINE' | 'PRIORITY' | 'URGENT';
  ambiguous: boolean;
  reasons: string[];
}

export type JobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface AnalysisJobDto {
  id: string;
  status: JobStatus;
  provider: string;
  simulated: boolean;
  photo?: PhotoDto;
  result?: AiAnalysisResult;
  duplicates?: DuplicateCandidateDto[];
  routing?: RoutingSuggestionDto;
  notice?: string;
  error?: string;
}

export interface ChatSourceDto {
  title: string;
  url?: string;
  kind: 'PLATFORM_GUIDE' | 'PUBLIC_INFORMATION';
  reviewedAt: string;
}
export interface ChatReplyDto {
  answer: string;
  language: Language;
  basis: 'SOURCED' | 'ACCOUNT_DATA' | 'AI_SUGGESTION' | 'NO_ANSWER';
  sources: ChatSourceDto[];
  simulated: boolean;
  disclaimer: string;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  complaintId?: string;
  read: boolean;
  createdAt: string;
}

export interface MapPointDto {
  id: string;
  ticket: string;
  title: string;
  category: Category;
  severity: Severity;
  status: ComplaintStatus;
  resolved: boolean;
  lat: number;
  lng: number;
  createdAt: string;
}

export interface DashboardDto {
  totals: {
    total: number;
    open: number;
    resolved: number;
    critical: number;
    slaBreached: number;
    awaitingReview: number;
    avgResolutionHours: number | null;
    avgFirstResponseHours: number | null;
    slaCompliancePct: number | null;
    satisfaction: number | null;
    feedbackCount: number;
  };
  byCategory: { category: Category; count: number }[];
  byStatus: { status: ComplaintStatus; count: number }[];
  trend: { date: string; created: number; resolved: number }[];
  departments: {
    id: string;
    code: DepartmentCode;
    name: string;
    total: number;
    open: number;
    resolved: number;
    breached: number;
    avgResolutionHours: number | null;
  }[];
  wards: { id: string; name: string; total: number; open: number; resolved: number }[];
  workers: { id: string; name: string; active: number; department?: string }[];
  recommendations: { complaintId: string; ticket: string; level: string; reason: string; at: string }[];
  recentActivity: { complaintId: string; ticket: string; to: ComplaintStatus; actorRole: string; at: string }[];
  demoShare: number;
}

/** Socket.IO event contracts. */
export interface ServerToClientEvents {
  'complaint:updated': (p: { id: string; status: ComplaintStatus; at: string }) => void;
  'complaint:comment': (p: { id: string }) => void;
  'notification:new': (n: NotificationDto) => void;
  'admin:activity': (p: { id: string; ticket: string; status: ComplaintStatus }) => void;
  'job:updated': (p: { id: string; status: JobStatus }) => void;
}
export interface ClientToServerEvents {
  'complaint:join': (id: string, ack?: (ok: boolean) => void) => void;
  'complaint:leave': (id: string) => void;
}
