import type { PriorityLevel, ReportCategory } from '../types/report';

export interface OfflineReportDraft {
  id: string;
  presetKey: string;
  imageBase64: string;
  imageMimeType: string;
  locationName: string;
  district: string;
  latitude: number;
  longitude: number;
  citizenNote: string;
  title: string;
  category: ReportCategory;
  priority: PriorityLevel;
  aiAnalysis: string;
  aiReason: string;
  assignedDepartment: string;
  savedAt: string;
}

const STORAGE_KEY = 'laporaman_offline_drafts_v1';

export function loadOfflineDrafts(): OfflineReportDraft[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineReportDraft[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineDrafts(drafts: OfflineReportDraft[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(drafts));
  } catch {
    // Fallback if storage quota is tight: drop base64 image on oldest drafts if needed
    const stripped = drafts.map((d, idx) =>
      idx === drafts.length - 1 ? d : { ...d, imageBase64: '' }
    );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
  }
}

export async function compressDataUrlForDraft(
  dataUrl: string,
  maxWidth = 960
): Promise<{ dataUrl: string; mimeType: string }> {
  if (!dataUrl || typeof document === 'undefined') {
    return { dataUrl, mimeType: 'image/jpeg' };
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
      const w = Math.max(1, Math.round(img.width * ratio));
      const h = Math.max(1, Math.round(img.height * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl, mimeType: 'image/jpeg' });
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve({
        dataUrl: canvas.toDataURL('image/jpeg', 0.78),
        mimeType: 'image/jpeg',
      });
    };
    img.onerror = () => resolve({ dataUrl, mimeType: 'image/jpeg' });
    img.src = dataUrl;
  });
}
