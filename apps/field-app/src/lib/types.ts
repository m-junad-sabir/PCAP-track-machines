export interface QicDraft {
  id: string;
  districtId?: number;
  manufacturerId?: number;
  lotSize?: number;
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
    deferReason: string;
    checks: { intimation: boolean; worksheet: boolean; machines: boolean; uidSigned: boolean; photos: boolean };
  };
  createdAt: string;
}

export interface Manufacturer { id: number; name: string }
export interface DistrictInfo { id: number; name: string; division: string; convener: string; manufacturers: Manufacturer[] }
export interface Booking {
  id: number; districtId: number; manufacturerId: number; manufacturer: string;
  farmerName: string; farmerCnic: string; machineQuantity: number;
  status: 'booked' | 'allocated' | 'delivered' | 'cancelled';
}
export interface Lookups { districts: DistrictInfo[]; bookings?: Booking[] }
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
  'Machine with tracker under mast frame (nobody beside it)',
  'UID plate with FE signature',
  'Punched 7-digit code',
  'Decoded UID-plate QR (farmer, father, CNIC, mobile, implement, firm, district)',
  'Decoded tracker QR (farmer, CNIC, implement)',
  'Decoded tracker QR (location + lat/long of firm)',
  'QIC members with manufacturer, in front of machine',
];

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
    signoff: { certificateNo: '', deferReason: '', checks: { intimation: false, worksheet: false, machines: false, uidSigned: false, photos: false } },
    createdAt: new Date().toISOString(),
  };
}
