export interface QicDraft {
  id: string;
  districtId?: number;
  manufacturerId?: number;
  lotSize?: number;
  photoSets?: number;
  firmLat?: number;
  firmLng?: number;
  intimation: {
    method: string;
    letterDate: string;
    meetingDate: string;
    districtId?: number;
    manufacturerId?: number;
    manufacturerName: string;
    proofSent: boolean;
    inConvenerDivision: boolean;
  };
  eligibility: { uidPlate: boolean; punchedCode: boolean; tracker: boolean; eligibleMachines?: number; ineligibleMachines?: number };
  signoff: {
    decision?: 'pass' | 'defer';
    certificateNo: string;
    districtCertificates: DistrictCertificate[];
    deferReason: string;
    checks: { intimation: boolean; worksheet: boolean; machines: boolean; uidSigned: boolean; photos: boolean };
  };
  createdAt: string;
}

export interface DistrictCertificate {
  districtId?: number;
  certificateNo: string;
}

export function getDistrictCertificates(
  entries: DistrictCertificate[] | undefined,
  primaryDistrictId: number | undefined,
  certificateNo: string,
): DistrictCertificate[] {
  return entries?.length ? entries : [{ districtId: primaryDistrictId, certificateNo }];
}

export function districtCertificatesComplete(entries: DistrictCertificate[]) {
  const districtIds = entries.map((entry) => entry.districtId);
  return entries.length > 0
    && entries.every((entry) => Number.isInteger(entry.districtId) && !!entry.certificateNo.trim())
    && new Set(districtIds).size === entries.length;
}

export interface Manufacturer { id: number; name: string }
export interface DistrictInfo { id: number; name: string; division: string; convener: string; manufacturers: Manufacturer[] }
export interface Booking {
  id: number; districtId: number; manufacturerId: number; manufacturer: string;
  farmerName: string; farmerCnic: string; machineQuantity: number;
  status: 'booked' | 'allocated' | 'delivered' | 'cancelled';
}
export interface Lookups {
  districts: DistrictInfo[];
  certificateDistricts?: { id: number; name: string }[];
  bookings?: Booking[];
}
export interface Assignment {
  districtId: number; district: string; machineType: string; totalMachines: number;
  manufacturers: number; done: number; toBeDone: number;
}
export interface HomeData { user: { username: string; fullName: string }; assignments: Assignment[] }

export const INTIMATION_METHODS = [
  'Official letter / meeting notice', 'E-mail', 'WhatsApp', 'Handwritten memo with official stamp', 'Telephone call', 'Voice message',
];
export const LOT_SIZES = [25, 50, 75, 100];

export const PHOTO_SLOTS = [
  'Sign board of manufacturing firm',
  'Machine (Preferably no one standing beside it)',
  'UID plate with FE signature',
  'Punched 7-digit code',
  'Decoded UID-plate QR (farmer, father, CNIC, mobile, implement, firm, district)',
  'Decoded tracker QR (farmer, CNIC, implement)',
  'Decoded tracker QR (location + lat/long of firm)',
  'QIC members with Representative of firm.',
];

export const PHOTOS_PER_MACHINE = PHOTO_SLOTS.length;

export function getPhotoSetCount(requested: number | undefined, photos: { slot: number }[]) {
  const highestSlot = Math.max(0, ...photos.map((photo) => photo.slot));
  return Math.max(1, requested ?? 1, Math.ceil(highestSlot / PHOTOS_PER_MACHINE));
}

export function photoSetsComplete(setCount: number, photos: { slot: number }[]) {
  if (photos.length !== setCount * PHOTOS_PER_MACHINE) return false;
  const slots = new Set(photos.map((photo) => photo.slot));
  return Array.from({ length: setCount * PHOTOS_PER_MACHINE }, (_, index) => index + 1)
    .every((slot) => slots.has(slot));
}

export function photoLabelForSlot(slot: number) {
  return PHOTO_SLOTS[(slot - 1) % PHOTOS_PER_MACHINE];
}

export function newDraft(id: string): QicDraft {
  return {
    id,
    intimation: {
      method: '',
      letterDate: '',
      meetingDate: '',
      districtId: undefined,
      manufacturerId: undefined,
      manufacturerName: '',
      proofSent: false,
      inConvenerDivision: false,
    },
    eligibility: { uidPlate: false, punchedCode: false, tracker: false },
    signoff: { certificateNo: '', districtCertificates: [], deferReason: '', checks: { intimation: false, worksheet: false, machines: false, uidSigned: false, photos: false } },
    createdAt: new Date().toISOString(),
  };
}
