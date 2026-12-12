import { collection, deleteDoc, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { PriorityLevel, ReportCategory, ReportStatus } from '../types/report';
import potholeImg from '../assets/images/report_pothole_asphalt_1797059236917.jpg';
import streetlightImg from '../assets/images/report_streetlight_outage_1797059237179.jpg';
import drainageImg from '../assets/images/report_drainage_clogged_1797059236660.jpg';
import sidewalkImg from '../assets/images/report_sidewalk_damaged_1797059237559.jpg';
import trafficSignImg from '../assets/images/report_traffic_sign_bent_1797059237171.jpg';
import repairedSidewalkImg from '../assets/images/report_sidewalk_repaired_1797060012111.jpg';
import adminAvatarImg from '../assets/images/avatar_admin_operator_1797059236087.jpg';

export const ADMIN_AVATAR_URL = adminAvatarImg;

export const SEED_IMAGE_MAP: Record<string, string> = {
  'preset:pothole': potholeImg,
  'preset:streetlight': streetlightImg,
  'preset:drainage': drainageImg,
  'preset:sidewalk': sidewalkImg,
  'preset:trafficsign': trafficSignImg,
  'preset:repaired-sidewalk': repairedSidewalkImg,
};

export function resolveReportImageUrl(imageUrl: string): string {
  if (imageUrl in SEED_IMAGE_MAP) {
    return SEED_IMAGE_MAP[imageUrl];
  }
  return imageUrl;
}

export interface SeedReportDefinition {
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
  reporterLabel: string;
}

export const SAMPLE_REPORTS: SeedReportDefinition[] = [
  {
    id: 'seed-lap-2026-001',
    ticketCode: 'LAP-2026-001',
    title: 'Lubang Aspal Dalam dan Genangan di Jalur Utama',
    category: 'Jalan Berlubang',
    priority: 'tinggi',
    status: 'received',
    aiAnalysis:
      'Terdeteksi kerusakan struktur perkerasan aspal dengan diameter sekitar 1.4 meter dan kedalaman >15 cm terisi genangan air. Tepi lubang tajam berpotensi memicu kecelakaan pengendara roda dua.',
    aiReason:
      'Risiko kecelakaan lalu lintas tinggi pada koridor arteri padat kendaraan roda dua dan kondisi permukaan tergenang.',
    citizenNote: 'Sudah ada beberapa motor hampir terjatuh saat hujan sore tadi, warga pasang cone darurat.',
    imageUrl: 'preset:pothole',
    resolutionImageUrl: '',
    locationName: 'Jl. KH. Wahid Hasyim No. 42',
    district: 'Menteng, Jakarta Pusat',
    latitude: -6.1874,
    longitude: 106.8235,
    assignedDepartment: 'Dinas Bina Marga',
    adminNote: '',
    isPublic: true,
    supportCount: 24,
    reporterLabel: 'Warga · Menteng',
  },
  {
    id: 'seed-lap-2026-002',
    ticketCode: 'LAP-2026-002',
    title: 'Tiang Lampu Jalan Miring dan Padam Total',
    category: 'Lampu Jalan Mati',
    priority: 'tinggi',
    status: 'in_progress',
    aiAnalysis:
      'Tiang penerangan jalan umum (PJU) logam terlihat miring sekitar 22 derajat di pangkal pondasi dengan kabel udara menjuntai rendah serta luminer dalam kondisi padam.',
    aiReason:
      'Potensi bahaya roboh ke badan jalan dan korsleting listrik di area pejalan kaki serta pengendara malam hari.',
    citizenNote: 'Lampu mati sejak 2 malam lalu dan tiangnya makin miring setelah angin kencang.',
    imageUrl: 'preset:streetlight',
    resolutionImageUrl: '',
    locationName: 'Jl. Jenderal Sudirman Kav. 18',
    district: 'Tanah Abang, Jakarta Pusat',
    latitude: -6.2088,
    longitude: 106.8219,
    assignedDepartment: 'Dinas Pertamanan & Penerangan',
    adminNote: 'Tim reaksi cepat PJU sedang menuju lokasi dengan mobil tangga isolasi.',
    isPublic: true,
    supportCount: 19,
    reporterLabel: 'Warga · Tanah Abang',
  },
  {
    id: 'seed-lap-2026-003',
    ticketCode: 'LAP-2026-003',
    title: 'Grill Saluran Drainase Tersumbat Sampah & Sedimen',
    category: 'Drainase Tersumbat',
    priority: 'sedang',
    status: 'received',
    aiAnalysis:
      'Mulut saluran drainase tepi jalan tertutup akumulasi sedimen lumpur, dedaunan, dan limbah plastik sehingga air limpasan menggenangi bahu jalan.',
    aiReason:
      'Berpotensi menyebabkan genangan meluas saat curah hujan sedang hingga tinggi, meski struktur jalan masih utuh.',
    citizenNote: 'Air selalu meluap ke trotoar setiap hujan 20 menit.',
    imageUrl: 'preset:drainage',
    resolutionImageUrl: '',
    locationName: 'Jl. Tebet Barat Dalam Raya No. 11',
    district: 'Tebet, Jakarta Selatan',
    latitude: -6.2315,
    longitude: 106.8492,
    assignedDepartment: 'Dinas Sumber Daya Air',
    adminNote: '',
    isPublic: true,
    supportCount: 11,
    reporterLabel: 'Warga · Tebet',
  },
  {
    id: 'seed-lap-2026-004',
    ticketCode: 'LAP-2026-004',
    title: 'Rambu Penyeberangan Pejalan Kaki Bengkok Tertabrak',
    category: 'Rambu Lalu Lintas',
    priority: 'sedang',
    status: 'in_progress',
    aiAnalysis:
      'Tiang rambu peringatan penyeberangan pejalan kaki bengkok sekitar 30 derajat pada bagian pangkal namun masih tertanam. Papan rambu masih terbaca.',
    aiReason:
      'Mengurangi visibilitas marka peringatan penyeberangan di persimpangan ramai dan berisiko tersenggol pejalan kaki.',
    citizenNote: 'Diduga tersenggol truk boks saat berbelok pagi hari.',
    imageUrl: 'preset:trafficsign',
    resolutionImageUrl: '',
    locationName: 'Simpang Jl. Kebon Sirih - Sabang',
    district: 'Gambir, Jakarta Pusat',
    latitude: -6.1831,
    longitude: 106.8256,
    assignedDepartment: 'Dinas Perhubungan',
    adminNote: 'Dijadwalkan penggantian tiang angkur baru shift siang ini.',
    isPublic: true,
    supportCount: 8,
    reporterLabel: 'Warga · Gambir',
  },
  {
    id: 'seed-lap-2026-005',
    ticketCode: 'LAP-2026-005',
    title: 'Ubin Trotoar Retak dan Terangkat Akar Pohon',
    category: 'Trotoar Rusak',
    priority: 'rendah',
    status: 'resolved',
    aiAnalysis:
      'Beberapa pelat beton trotoar mengalami pergeseran elevasi dan retak akibat pertumbuhan akar pohon peneduh di sisi jalur pejalan kaki.',
    aiReason:
      'Hambatan aksesibilitas pejalan kaki tingkat ringan-sedang dengan visibilitas siang hari yang baik.',
    citizenNote: 'Agak menyulitkan lansia dan pengguna kursi roda saat lewat pagi hari.',
    imageUrl: 'preset:sidewalk',
    resolutionImageUrl: 'preset:repaired-sidewalk',
    locationName: 'Jl. Taman Suropati Utara No. 5',
    district: 'Menteng, Jakarta Pusat',
    latitude: -6.1994,
    longitude: 106.8326,
    assignedDepartment: 'Dinas Bina Marga',
    adminNote: 'Pelat trotoar telah diratakan ulang dan dipasang cor beton baru yang rata serta ramah disabilitas.',
    isPublic: true,
    supportCount: 15,
    reporterLabel: 'Warga · Menteng',
  },
];

export async function seedSampleReports(uid: string, operatorLabel: string): Promise<number> {
  const reportsPath = 'reports';
  try {
    const batch = writeBatch(db);
    let createdCount = 0;

    for (const item of SAMPLE_REPORTS) {
      const reportRef = doc(db, reportsPath, item.id);
      const existingSnap = await getDoc(reportRef);

      if (existingSnap.exists()) {
        const existingData = existingSnap.data();
        // Upgrade older v1 seed docs cleanly so they support public lookup, upvotes, and before-after photos
        if (existingData.isPublic === undefined || existingData.supportCount === undefined) {
          await deleteDoc(reportRef);
        } else {
          continue;
        }
      }

      batch.set(reportRef, {
        ticketCode: item.ticketCode,
        title: item.title,
        category: item.category,
        priority: item.priority,
        status: item.status,
        aiAnalysis: item.aiAnalysis,
        aiReason: item.aiReason,
        citizenNote: item.citizenNote,
        imageUrl: item.imageUrl,
        resolutionImageUrl: item.resolutionImageUrl,
        locationName: item.locationName,
        district: item.district,
        latitude: item.latitude,
        longitude: item.longitude,
        assignedDepartment: item.assignedDepartment,
        adminNote: item.adminNote,
        isPublic: item.isPublic,
        supportCount: item.supportCount,
        reporterId: uid,
        reporterLabel: item.reporterLabel,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const activityRef = doc(collection(db, `${reportsPath}/${item.id}/activity`), 'act-seed-init');
      batch.set(activityRef, {
        action: 'created',
        fromStatus: 'none',
        toStatus: item.status,
        note: `Laporan sampel dimuat ke antrean Command Center (${item.priority.toUpperCase()}).`,
        actorId: uid,
        actorLabel: operatorLabel,
        createdAt: serverTimestamp(),
      });

      createdCount += 1;
    }

    if (createdCount > 0) {
      await batch.commit();
    }

    return createdCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reportsPath);
  }
}
