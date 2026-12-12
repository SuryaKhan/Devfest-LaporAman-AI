import type { Timestamp } from 'firebase/firestore';

export type PriorityLevel = 'tinggi' | 'sedang' | 'rendah';
export type ReportStatus = 'received' | 'in_progress' | 'resolved';

export type ReportCategory =
  | 'Jalan Berlubang'
  | 'Lampu Jalan Mati'
  | 'Drainase Tersumbat'
  | 'Trotoar Rusak'
  | 'Rambu Lalu Lintas'
  | 'Fasilitas Umum Lainnya';

export const REPORT_CATEGORIES: ReportCategory[] = [
  'Jalan Berlubang',
  'Lampu Jalan Mati',
  'Drainase Tersumbat',
  'Trotoar Rusak',
  'Rambu Lalu Lintas',
  'Fasilitas Umum Lainnya',
];

export const MUNICIPAL_DEPARTMENTS = [
  'Dinas Bina Marga',
  'Dinas Perhubungan',
  'Dinas Sumber Daya Air',
  'Dinas Pertamanan & Penerangan',
  'Dinas Cipta Karya',
] as const;

export const BLUEPRINT_LIMITS = {
  ticketCodeMax: 32,
  ticketCodePattern: /^[A-Z0-9-]+$/,
  titleMin: 3,
  titleMax: 140,
  aiAnalysisMin: 10,
  aiAnalysisMax: 1200,
  aiReasonMin: 5,
  aiReasonMax: 500,
  citizenNoteMax: 600,
  imageUrlMax: 500,
  locationNameMax: 160,
  districtMax: 80,
  departmentMax: 100,
  adminNoteMax: 600,
  reporterLabelMax: 80,
  activityNoteMax: 500,
} as const;

export interface InfrastructureReport {
  id: string;
  ticketCode: string;
  title: string;
  category: ReportCategory;
  priority: PriorityLevel;
  status: ReportStatus;
  aiAnalysis: string;
  aiReason: string;
  citizenNote: string;
  imageUrl: string;
  resolutionImageUrl: string;
  locationName: string;
  district: string;
  latitude: number;
  longitude: number;
  assignedDepartment: string;
  adminNote: string;
  isPublic: boolean;
  supportCount: number;
  reporterId: string;
  reporterLabel: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ReportActivity {
  id: string;
  action: 'created' | 'status_updated' | 'priority_updated' | 'dispatched';
  fromStatus: 'none' | ReportStatus;
  toStatus: ReportStatus;
  note: string;
  actorId: string;
  actorLabel: string;
  createdAt: Timestamp | null;
}

export interface AiTriageResult {
  title: string;
  category: ReportCategory;
  priority: PriorityLevel;
  aiAnalysis: string;
  aiReason: string;
  suggestedDepartment: string;
}

export interface TrendSummaryResult {
  headline: string;
  hotspotDistricts: string[];
  topRecommendation: string;
  summaryText: string;
}
