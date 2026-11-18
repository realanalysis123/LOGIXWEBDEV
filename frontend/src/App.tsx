import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import AppShell, {
  type AppShellMenuItem,
  type Workspace,
} from "./components/AppShell";
import { ReferenceLandingPage } from "./components/ReferenceLandingPage";
import TutorProfiles, {
  TutorProfileDialog,
  type TutorProfile,
} from "./components/TutorProfiles";
import AdminReferralPanel from "./components/AdminReferralPanel";
import { apiBlob, apiMediaUrl, apiRequest } from "./lib/api";

type Mode = "login" | "register" | "forgot-password" | "reset-password";
type ReviewStatus = "menunggu" | "diterima" | "ditolak";
type AttendanceStatus = "hadir" | "izin" | "sakit" | "alpa";
type SessionMode = "reguler" | "paham";
type ClassType = "online" | "offline";

type User = {
  nim: string;
  nama: string;
  prodi?: string;
  no_hp?: string | null;
  email: string;
  is_admin: boolean;
  is_tutor: boolean;
};

type Module = {
  modul_id: string;
  kode_mk: string;
  nama_mk: string;
  sub_materi: string;
  format: string;
};

type TutorClass = {
  no_pendaftaran: number;
  jenis_kelas: string | null;
  link_meeting: string | null;
  ruangan: string | null;
  mode: string;
  nama_tipe: string;
  jumlah_sesi: number;
  status: string;
  harga_final: number;
  penanggung_jawab: string;
  email_penanggung_jawab: string;
  materi: string;
  peserta: { nim: string; nama: string; prodi: string }[];
  jadwal: { tanggal: string; waktu_mulai: string; waktu_selesai: string }[];
};

type AttendanceParticipant = {
  nim: string;
  nama: string;
  prodi: string;
  status: AttendanceStatus | null;
};

type AttendanceSession = {
  jadwal_id: number;
  no_pendaftaran: number;
  tanggal: string;
  waktu_mulai: string;
  waktu_selesai: string;
  kode_mk: string | null;
  nama_mk: string | null;
  tutor: string | null;
  peserta: AttendanceParticipant[];
};

type PublicReview = {
  ulasan_id: number;
  nama_tampilan: string | null;
  ulasan: string;
  star_rating: number;
  tanggal_ulasan: string;
};

const PUBLIC_REVIEWS_CACHE_KEY = "logix_public_reviews_v1";

function isPublicReview(value: unknown): value is PublicReview {
  if (typeof value !== "object" || value === null) return false;
  const review = value as Record<string, unknown>;
  return (
    typeof review.ulasan_id === "number" &&
    (typeof review.nama_tampilan === "string" || review.nama_tampilan === null) &&
    typeof review.ulasan === "string" &&
    typeof review.star_rating === "number" &&
    typeof review.tanggal_ulasan === "string"
  );
}

function readCachedPublicReviews(): PublicReview[] {
  if (typeof window === "undefined") return [];
  try {
    const cached = window.localStorage.getItem(PUBLIC_REVIEWS_CACHE_KEY);
    if (!cached) return [];
    const reviews: unknown = JSON.parse(cached);
    return Array.isArray(reviews) && reviews.every(isPublicReview) ? reviews : [];
  } catch (error) {
    console.warn("Unable to read cached public reviews.", error);
    return [];
  }
}

function cachePublicReviews(reviews: PublicReview[]) {
  try {
    window.localStorage.setItem(PUBLIC_REVIEWS_CACHE_KEY, JSON.stringify(reviews));
  } catch (error) {
    console.warn("Unable to cache public reviews.", error);
  }
}

function formatPackageTierName(namaTipe: string): string {
  const trimmed = namaTipe.trim();
  if (/^privat$/i.test(trimmed)) return "Private";
  return trimmed.replace(/\borang\b/gi, "People");
}

function getTierPersonCount(maksPeserta: number): number {
  if (maksPeserta <= 1) return 1;
  if (maksPeserta <= 3) return 2;
  if (maksPeserta <= 6) return 3;
  return 5;
}

function renderTierPersonIcons(maksPeserta: number) {
  const count = getTierPersonCount(maksPeserta);
  return Array.from({ length: count }, (_, index) => (
    <svg
      key={index}
      className="tier-person-svg"
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="12" cy="7.5" r="4" />
      <path d="M4.5 20.5c0-3.8 3.3-6.5 7.5-6.5s7.5 2.7 7.5 6.5" />
    </svg>
  ));
}

type CustomerReview = PublicReview & {
  status_review: ReviewStatus;
  catatan_admin: string | null;
};

type AdminReview = CustomerReview & {
  nim: string | null;
  nama: string;
  diperiksa_oleh: string | null;
  diperiksa_pada: string | null;
};

type AdminReviewEdit = {
  nama_tampilan: string;
  ulasan: string;
  star_rating: number;
};

type OfflineClass = {
  no_pendaftaran: number;
  kode_mk?: string | null;
  nama_mk?: string | null;
  status: string;
  penanggung_jawab: string;
  tutor: string | null;
  ruangan: string | null;
  jadwal: string | null;
};

type OnlineClass = {
  no_pendaftaran: number;
  kode_mk?: string | null;
  nama_mk?: string | null;
  status: string;
  penanggung_jawab: string;
  tutor: string | null;
  link_meeting: string | null;
  jadwal: string | null;
};

type ReferralAttachment = {
  kode: string;
  diskon_persen: number;
  nim_peserta: string | null;
  nama_peserta: string | null;
};

type CustomerRegistration = {
  no_pendaftaran: number;
  status: string;
  tanggal_daftar: string;
  harga_awal?: number | null;
  harga_final: number | null;
  batas_bayar: string | null;
  kode_referral?: string | null;
  kode_referrals?: ReferralAttachment[];
  jumlah_peserta?: number;
  bisa_tambah_referral?: boolean;
  sudah_klaim_referral?: boolean;
  jenis_kelas: ClassType | null;
  link_meeting: string | null;
  ruangan: string | null;
  jadwal: string | null;
  nama_tipe: string;
  tutor: string | null;
  peran: string;
  detail_matkul?: {
    kode_mk: string;
    nama_mk: string;
    tutor: string;
    mode: string;
    jumlah_sesi: number;
    jenis_kelas: ClassType | null;
    ruangan: string | null;
    link_meeting: string | null;
    jadwal: { tanggal: string; waktu_mulai: string; waktu_selesai: string; status: string }[];
  }[];
};

type AppliedReferral = {
  valid: boolean;
  kode: string;
  diskon_persen: number;
  maks_pemakaian: number | null;
  sisa_kuota: number | null;
  berlaku_sampai: string | null;
};

type RegistrationDetail = {
  no_pendaftaran: number;
  status: string;
  tanggal_daftar: string;
  harga_awal: number | null;
  harga_final: number | null;
  batas_bayar: string | null;
  kode_referral: string | null;
  kode_referrals?: ReferralAttachment[];
  jumlah_peserta?: number;
  bisa_tambah_referral?: boolean;
  sudah_klaim_referral?: boolean;
  nama_tipe: string;
  jumlah_sesi: number;
  mode: string;
  tutor: string | null;
  penanggung_jawab: boolean;
  peserta: { nim: string; nama: string; prodi: string }[];
  materi: { kode_mk: string; nama_mk: string }[];
  jadwal: {
  kode_mk: string | null;
  tanggal: string;
  waktu_mulai: string;
  waktu_selesai: string;
  status: string;
  }[];
  detail_matkul?: CustomerRegistration["detail_matkul"];
  bukti?: {
  bukti_id: number;
  status: ReviewStatus;
  catatan_admin: string | null;
  diunggah: string;
  }[];
};

const OFFLINE_LOCATIONS = [
  "Golden Corner",
  "Departemen Matematika",
  "Plaza Fisika",
  "Departemen Fisika",
] as const;

type OfflineLocation = (typeof OFFLINE_LOCATIONS)[number];

type CalendarClosure = {
  tanggal: string;
  keterangan: string;
  ditandai_oleh: string | null;
  dibuat: string;
};

type TutorAvailabilityDay = {
  tanggal: string;
  hari_ditutup_admin: boolean;
  ditutup_seharian: boolean;
  jam: { waktu_mulai: string; waktu_selesai: string; status: string }[];
  rentang_libur: { awal: string; akhir: string }[];
};

function formatClockTime(time: string) {
  return time.slice(0, 5);
}

function isValidClockTime(time: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return Boolean(match);
}

function normalizeClockTimeInput(value: string) {
  const normalized = value.replace(".", ":").replace(/[^\d:]/g, "").slice(0, 5);
  const compactTime = /^(\d{2})(\d{2})$/.exec(normalized);
  return compactTime ? `${compactTime[1]}:${compactTime[2]}` : normalized;
}

function addHoursToTime(time: string, hoursToAdd: number) {
  const [hours, minutes] = time.slice(0, 5).split(":").map(Number);
  const totalMinutes = (hours * 60 + minutes + hoursToAdd * 60) % (24 * 60);
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`;
}

function mergeAvailabilityRanges(slots: TutorAvailabilityDay["jam"]) {
  const sortedSlots = [...slots].sort((first, second) =>
    first.waktu_mulai.localeCompare(second.waktu_mulai),
  );
  const ranges: { start: string; end: string; status: string }[] = [];

  for (const slot of sortedSlots) {
    const previous = ranges[ranges.length - 1];
    if (previous?.status === slot.status && slot.waktu_mulai.slice(0, 5) <= previous.end.slice(0, 5)) {
      if (slot.waktu_selesai.slice(0, 5) > previous.end.slice(0, 5)) {
        previous.end = slot.waktu_selesai;
      }
    } else {
      ranges.push({
        start: slot.waktu_mulai,
        end: slot.waktu_selesai,
        status: slot.status,
      });
    }
  }

  return ranges;
}

type PaymentProof = {
  bukti_id: number;
  no_pendaftaran: number;
  status: ReviewStatus;
  diunggah: string;
  penanggung_jawab: string;
  harga_final: number;
  batas_bayar: string;
  status_pendaftaran: string;
};

type Course = {
  kode_mk: string;
  nama_mk: string;
};

const CATEGORY_DEFINITIONS: Record<string, { title: string; order: number }> = {
  MAT: { title: "Mathematics", order: 1 },
  STA: { title: "Statistics", order: 2 },
  EKO: { title: "Economics", order: 3 },
  FIS: { title: "Physics", order: 4 },
  KIM: { title: "Chemistry", order: 5 },
  BIO: { title: "Biology", order: 6 },
  KOM: { title: "Computer Science", order: 7 },
  ILK: { title: "Computer Science", order: 8 },
  AKT: { title: "Actuarial Science", order: 9 },
};

function getCategoryInfo(kode: string): { key: string; title: string; order: number } {
  const prefixMatch = kode.match(/^[A-Za-z]+/);
  const prefix = prefixMatch ? prefixMatch[0].toUpperCase() : "OTHER";
  if (CATEGORY_DEFINITIONS[prefix]) {
    return {
      key: prefix,
      title: CATEGORY_DEFINITIONS[prefix].title,
      order: CATEGORY_DEFINITIONS[prefix].order,
    };
  }
  return {
    key: prefix,
    title: prefix,
    order: 99,
  };
}

function getCourseLevel(kode: string): "PPKU" | "Department" {
  const numMatch = kode.match(/\d+/);
  if (numMatch && (numMatch[0].startsWith("21") || numMatch[0].startsWith("1"))) {
    return "PPKU";
  }
  return "Department";
}

type Tutor = {
  nim: string;
  nama: string;
  prodi: string;
  mata_kuliah: string[];
  foto_url: string | null;
  deskripsi: string | null;
  pencapaian: string[];
};

type PackageType = {
  tipe_paket_id: number;
  nama_tipe: string;
  min_peserta: number;
  maks_peserta: number;
  tarif_per_sesi: number;
};

type SessionPackage = {
  paket_sesi_id: number;
  jumlah_sesi: number;
  maks_materi: number;
  jumlah_materi: number;
  mode: string;
};

type CourseChoice = {
  tutorNim: string | null;
  sessionPackageId: number | null;
  mode: SessionMode | null;
  moduleIds: string[];
  slots: SelectedSlot[];
  classType: ClassType | null;
  offlineLocation: OfflineLocation | "";
};

type CalendarDay = {
  tanggal: string;
  total_slot: number;
  slot_bebas: number;
  warna: string;
  hari_ditutup_admin?: boolean;
  ditutup_seharian?: boolean;
  rentang_tersedia: { awal: string; akhir: string }[];
  rentang_terbooking: { awal: string; akhir: string; status: "ditahan" | "terpakai" }[];
  rentang_libur?: { awal: string; akhir: string }[];
};

type CalendarSlot = {
  waktu_mulai: string;
  waktu_selesai: string;
  status: string;
};

type SelectedSlot = {
  tanggal: string;
  jam_mulai: string;
};

type ExtraParticipant = {
  nim: string;
  nama: string;
  prodi: string;
  email: string;
};

type LoginResponse = {
  access_token: string;
  token_type: string;
};

const FLOW_STEPS = ["Subjects", "Tutor", "Package", "Schedule", "Class format", "Review", "Payment"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SESSION_MODE_LABELS: Record<string, string> = {
  reguler: "Regular",
  paham: "Focus",
};
const PAYMENT_STATUS_LABELS: Record<ReviewStatus, string> = {
  menunggu: "Pending",
  diterima: "Approved",
  ditolak: "Rejected",
};
const REGISTRATION_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  menunggu_pembayaran: "Awaiting payment",
  lunas: "Paid",
  selesai: "Completed",
  kedaluwarsa: "Expired",
  batal: "Cancelled",
};
const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  hadir: "Present",
  izin: "Absent",
  sakit: "Absent",
  alpa: "Absent",
};
const ATTENDANCE_SELECT_OPTIONS: { value: "hadir" | "alpa"; label: string }[] = [
  { value: "hadir", label: "Present" },
  { value: "alpa", label: "Absent" },
];

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatStatus(status: string) {
  const labels: Record<string, string> = {
    ...REGISTRATION_STATUS_LABELS,
    menunggu: "Pending",
    diterima: "Approved",
    ditolak: "Rejected",
    tersedia: "Available",
    libur: "Unavailable",
    ditahan: "Awaiting payment",
    terpakai: "Booked",
  };
  return labels[status] ?? status.replace(/_/g, " ");
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function ReviewStars({ rating }: { rating: number }) {
  return (
    <span className="review-stars" role="img" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => (
        <StarIcon filled={index < rating} key={index} />
      ))}
    </span>
  );
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className={filled ? "review-star-filled" : "review-star-empty"}
      viewBox="0 0 24 24"
    >
      <path d="m12 2.5 2.93 5.94 6.56.95-4.75 4.63 1.12 6.53L12 17.47l-5.86 3.08 1.12-6.53-4.75-4.63 6.56-.95L12 2.5Z" />
    </svg>
  );
}

function StarRatingInput({
  name,
  initialValue = 5,
  value,
  onChange,
}: {
  name: string;
  initialValue?: number;
  value?: number;
  onChange?: (rating: number) => void;
}) {
  const [uncontrolledValue, setUncontrolledValue] = useState(initialValue);
  const selectedValue = value ?? uncontrolledValue;

  function selectRating(rating: number) {
    if (value === undefined) setUncontrolledValue(rating);
    onChange?.(rating);
  }

  return (
    <div className="star-rating-input">
      <input type="hidden" name={name} value={selectedValue} />
      <div className="star-rating-buttons" role="group" aria-label="Choose a rating from 1 to 5 stars">
        {Array.from({ length: 5 }, (_, index) => {
          const rating = index + 1;
          return (
            <button
              aria-label={`${rating} ${rating === 1 ? "star" : "stars"}`}
              aria-pressed={selectedValue === rating}
              className="star-rating-button"
              key={rating}
              onClick={() => selectRating(rating)}
              type="button"
            >
              <StarIcon filled={rating <= selectedValue} />
            </button>
          );
        })}
      </div>
      <span className="star-rating-value">{selectedValue} / 5</span>
    </div>
  );
}

function App() {
  const [mode, setMode] = useState<Mode>("login");
  const [showAuthCard, setShowAuthCard] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<Workspace>("booking");
  const [selectedTutorProfile, setSelectedTutorProfile] = useState<TutorProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [logoReplay, setLogoReplay] = useState(0);
  const [logoXSpin, setLogoXSpin] = useState(0);
  const [courses, setCourses] = useState<Course[]>([]);
  const [tutors, setTutors] = useState<Tutor[]>([]);
  const [selectedCourseCodes, setSelectedCourseCodes] = useState<string[]>([]);
  const [courseChoices, setCourseChoices] = useState<Record<string, CourseChoice>>({});
  const [scheduleCourseCode, setScheduleCourseCode] = useState("");
  const [activeTutorNim, setActiveTutorNim] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [tutorsLoading, setTutorsLoading] = useState(false);
  const [courseError, setCourseError] = useState("");
  const [tutorError, setTutorError] = useState("");
  const [step, setStep] = useState(1);
  const [packageTypes, setPackageTypes] = useState<PackageType[]>([]);
  const [sessionPackages, setSessionPackages] = useState<SessionPackage[]>([]);
  const [selectedPackageTypeId, setSelectedPackageTypeId] = useState<number | null>(null);
  const [moduleCatalog, setModuleCatalog] = useState<Module[]>([]);
  const [moduleCatalogLoading, setModuleCatalogLoading] = useState(false);
  const [moduleCatalogError, setModuleCatalogError] = useState("");
  const [extraParticipants, setExtraParticipants] = useState<ExtraParticipant[]>([]);
  const [referralCode, setReferralCode] = useState("");
  const [appliedReferrals, setAppliedReferrals] = useState<AppliedReferral[]>([]);
  const [referralChecking, setReferralChecking] = useState(false);
  const [referralError, setReferralError] = useState("");
  const [referralNotice, setReferralNotice] = useState("");
  const [historyReferralCodeByNo, setHistoryReferralCodeByNo] = useState<Record<number, string>>({});
  const [historyReferralBusyNo, setHistoryReferralBusyNo] = useState<number | null>(null);
  const [packagesLoading, setPackagesLoading] = useState(false);
  const [packagesError, setPackagesError] = useState("");
  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedStartTime, setSelectedStartTime] = useState("");
  const [calendarSlots, setCalendarSlots] = useState<CalendarSlot[]>([]);
  const [calendarDaysLoading, setCalendarDaysLoading] = useState(false);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [calendarError, setCalendarError] = useState("");
  const [registrationNo, setRegistrationNo] = useState<number | null>(null);
  const [registration, setRegistration] = useState<Record<string, unknown> | null>(null);
  const [paymentReceiptId, setPaymentReceiptId] = useState<number | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [flowError, setFlowError] = useState("");
  const [modules, setModules] = useState<Module[]>([]);
  const [modulesLoading, setModulesLoading] = useState(false);
  const [modulesError, setModulesError] = useState("");
  const [tutorClasses, setTutorClasses] = useState<TutorClass[]>([]);
  const [tutorClassesLoading, setTutorClassesLoading] = useState(false);
  const [tutorClassesError, setTutorClassesError] = useState("");
  const [classDetailBusy, setClassDetailBusy] = useState<number | null>(null);
  const [classDetailError, setClassDetailError] = useState("");
  const [classDetailNotice, setClassDetailNotice] = useState("");
  const [offlineClasses, setOfflineClasses] = useState<OfflineClass[]>([]);
  const [offlineClassesLoading, setOfflineClassesLoading] = useState(false);
  const [offlineClassesError, setOfflineClassesError] = useState("");
  const [onlineClasses, setOnlineClasses] = useState<OnlineClass[]>([]);
  const [onlineClassesLoading, setOnlineClassesLoading] = useState(false);
  const [onlineClassesError, setOnlineClassesError] = useState("");
  const [customerRegistrations, setCustomerRegistrations] = useState<CustomerRegistration[]>([]);
  const [customerRegistrationsLoading, setCustomerRegistrationsLoading] = useState(false);
  const [customerRegistrationsError, setCustomerRegistrationsError] = useState("");
  const [selectedRegistrationNo, setSelectedRegistrationNo] = useState<number | null>(null);
  const [registrationDetail, setRegistrationDetail] = useState<RegistrationDetail | null>(null);
  const [registrationDetailLoading, setRegistrationDetailLoading] = useState(false);
  const [registrationActionBusyNo, setRegistrationActionBusyNo] = useState<number | null>(null);
  const [registrationActionError, setRegistrationActionError] = useState("");
  const [registrationActionNotice, setRegistrationActionNotice] = useState("");
  const [attendanceSessions, setAttendanceSessions] = useState<AttendanceSession[]>([]);
  const [attendanceLoading, setAttendanceLoading] = useState(false);
  const [attendanceError, setAttendanceError] = useState("");
  const [attendanceRefreshVersion, setAttendanceRefreshVersion] = useState(0);
  const [attendanceActionError, setAttendanceActionError] = useState("");
  const [attendanceActionNotice, setAttendanceActionNotice] = useState("");
  const [attendanceEdits, setAttendanceEdits] = useState<Record<string, AttendanceStatus | "">>({});
  const [attendanceActionBusy, setAttendanceActionBusy] = useState<string | null>(null);
  const [attendanceStartDate, setAttendanceStartDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 90);
    return formatDate(date);
  });
  const [attendanceEndDate, setAttendanceEndDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 275);
    return formatDate(date);
  });
  const [initialPublicReviews] = useState(readCachedPublicReviews);
  const [publicReviews, setPublicReviews] = useState(initialPublicReviews);
  const [publicReviewsLoading, setPublicReviewsLoading] = useState(
    initialPublicReviews.length === 0,
  );
  const [publicReviewsError, setPublicReviewsError] = useState("");
  const [customerReviews, setCustomerReviews] = useState<CustomerReview[]>([]);
  const [customerReviewsLoading, setCustomerReviewsLoading] = useState(false);
  const [reviewSubmissionBusy, setReviewSubmissionBusy] = useState(false);
  const [reviewSubmissionError, setReviewSubmissionError] = useState("");
  const [reviewSubmissionNotice, setReviewSubmissionNotice] = useState("");
  const [adminReviews, setAdminReviews] = useState<AdminReview[]>([]);
  const [adminReviewStatus, setAdminReviewStatus] = useState<ReviewStatus>("menunggu");
  const [adminReviewsLoading, setAdminReviewsLoading] = useState(false);
  const [adminReviewsError, setAdminReviewsError] = useState("");
  const [adminReviewActionId, setAdminReviewActionId] = useState<number | null>(null);
  const [adminReviewNotice, setAdminReviewNotice] = useState("");
  const [adminReviewActionError, setAdminReviewActionError] = useState("");
  const [adminReviewNotes, setAdminReviewNotes] = useState<Record<number, string>>({});
  const [adminReviewEdits, setAdminReviewEdits] = useState<Record<number, AdminReviewEdit>>({});
  const [adminReviewCreateBusy, setAdminReviewCreateBusy] = useState(false);
  const [profileForm, setProfileForm] = useState({
    nama: "",
    nim: "",
    prodi: "",
    email: "",
    no_hp: "",
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [calendarClosures, setCalendarClosures] = useState<CalendarClosure[]>([]);
  const [calendarClosuresLoading, setCalendarClosuresLoading] = useState(false);
  const [calendarClosuresError, setCalendarClosuresError] = useState("");
  const [calendarClosureDate, setCalendarClosureDate] = useState("");
  const [calendarClosureReason, setCalendarClosureReason] = useState("");
  const [calendarActionBusy, setCalendarActionBusy] = useState(false);
  const [calendarActionError, setCalendarActionError] = useState("");
  const [calendarActionNotice, setCalendarActionNotice] = useState("");
  const [calendarRefresh, setCalendarRefresh] = useState(0);
  const [tutorAvailability, setTutorAvailability] = useState<TutorAvailabilityDay[]>([]);
  const [tutorAvailabilityLoading, setTutorAvailabilityLoading] = useState(false);
  const [tutorAvailabilityError, setTutorAvailabilityError] = useState("");
  const [selectedAvailabilityDate, setSelectedAvailabilityDate] = useState(() => formatDate(new Date()));
  const [availabilityActionBusy, setAvailabilityActionBusy] = useState(false);
  const [availabilityActionError, setAvailabilityActionError] = useState("");
  const [availabilityActionNotice, setAvailabilityActionNotice] = useState("");
  const [unavailableRangeStart, setUnavailableRangeStart] = useState("");
  const [unavailableRangeEnd, setUnavailableRangeEnd] = useState("");
  const [paymentProofs, setPaymentProofs] = useState<PaymentProof[]>([]);
  const [paymentStatus, setPaymentStatus] = useState<ReviewStatus>("menunggu");
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState("");
  const [paymentActionId, setPaymentActionId] = useState<number | null>(null);
  const [paymentNotice, setPaymentNotice] = useState("");
  const [rejectingProofId, setRejectingProofId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [proofPreview, setProofPreview] = useState<{
    buktiId: number;
    url: string;
    contentType: string;
  } | null>(null);
  type TutorScheduleGroup = {
    tutorNim: string;
    tutorName: string;
    tutor: Tutor | undefined;
    courses: {
      code: string;
      name: string;
      requiredSessions: number;
    }[];
    totalRequiredSessions: number;
    totalSelectedSessions: number;
    isComplete: boolean;
  };

  const tutorScheduleGroups = useMemo<TutorScheduleGroup[]>(() => {
    const groups: TutorScheduleGroup[] = [];
    const map = new Map<string, TutorScheduleGroup>();

    for (const code of selectedCourseCodes) {
      const choice = courseChoices[code];
      const tutorNim = choice?.tutorNim;
      if (!tutorNim) continue;

      const courseObj = courses.find((c) => c.kode_mk === code);
      const pkg = sessionPackages.find((p) => p.paket_sesi_id === choice.sessionPackageId);
      const required = pkg?.jumlah_sesi ?? 0;

      let group = map.get(tutorNim);
      if (!group) {
        const tutorObj = tutors.find((t) => t.nim === tutorNim);
        group = {
          tutorNim,
          tutorName: tutorObj?.nama ?? tutorNim,
          tutor: tutorObj,
          courses: [],
          totalRequiredSessions: 0,
          totalSelectedSessions: 0,
          isComplete: false,
        };
        map.set(tutorNim, group);
        groups.push(group);
      }

      group.courses.push({
        code,
        name: courseObj?.nama_mk ?? code,
        requiredSessions: required,
      });
      group.totalRequiredSessions += required;
      group.totalSelectedSessions += (choice?.slots?.length ?? 0);
    }

    for (const g of groups) {
      g.isComplete = g.totalRequiredSessions > 0 && g.totalSelectedSessions >= g.totalRequiredSessions;
    }

    return groups;
  }, [selectedCourseCodes, courseChoices, courses, tutors, sessionPackages]);

  const currentTutorGroup = useMemo(() => {
    if (!tutorScheduleGroups.length) return null;
    return (
      tutorScheduleGroups.find((g) => g.tutorNim === activeTutorNim) ??
      tutorScheduleGroups[0]
    );
  }, [tutorScheduleGroups, activeTutorNim]);

  const effectiveActiveTutorNim = currentTutorGroup?.tutorNim ?? null;
  const currentGroupSlots = useMemo(() => {
    if (!currentTutorGroup) return [];
    return currentTutorGroup.courses.flatMap((c) => courseChoices[c.code]?.slots ?? []);
  }, [currentTutorGroup, courseChoices]);

  const activeScheduleTutorNim = effectiveActiveTutorNim;
  const courseNamesByCode = useMemo(
    () => Object.fromEntries(courses.map((course) => [course.kode_mk, course.nama_mk])),
    [courses],
  );
  const groupedCourses = useMemo(() => {
    const groups: Record<
      string,
      { key: string; title: string; order: number; items: Course[] }
    > = {};
    for (const course of courses) {
      const { key, title, order } = getCategoryInfo(course.kode_mk);
      if (!groups[key]) {
        groups[key] = { key, title, order, items: [] };
      }
      groups[key].items.push(course);
    }
    return Object.values(groups)
      .map((group) => ({
        ...group,
        items: [...group.items].sort((a, b) => a.kode_mk.localeCompare(b.kode_mk)),
      }))
      .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  }, [courses]);

  useEffect(() => {
    setSelectedStartTime("");
  }, [selectedDate, scheduleCourseCode, activeTutorNim]);

  useEffect(() => {
    if (step === 4 && tutorScheduleGroups.length > 0) {
      if (!activeTutorNim || !tutorScheduleGroups.some((g) => g.tutorNim === activeTutorNim)) {
        setActiveTutorNim(tutorScheduleGroups[0].tutorNim);
        setSelectedDate("");
        setSelectedStartTime("");
      }
    }
  }, [step, tutorScheduleGroups, activeTutorNim]);

  useEffect(() => {
    setUnavailableRangeStart("");
    setUnavailableRangeEnd("");
  }, [selectedAvailabilityDate]);

  useEffect(() => {
    if (!user) return;
    setWorkspace(user.is_admin ? "calendar" : user.is_tutor ? "modules" : "booking");
  }, [user]);

  useEffect(() => {
    if (!user || workspace !== "modules") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    setModulesLoading(true);
    setModulesError("");
    apiRequest<Module[]>("/saya/modul", {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(setModules)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setModulesError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load your modules. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setModulesLoading(false);
      });

    return () => controller.abort();
  }, [user, workspace]);

  useEffect(() => {
    if (!user?.is_tutor || workspace !== "modules") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    setTutorClassesLoading(true);
    setTutorClassesError("");
    apiRequest<TutorClass[]>("/tutor/kelas", {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setTutorClasses)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setTutorClassesError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load your classes. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTutorClassesLoading(false);
      });

    return () => controller.abort();
  }, [user, workspace]);

  useEffect(() => {
    if (!user?.is_admin || workspace !== "calendar") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    setCalendarClosuresLoading(true);
    setCalendarClosuresError("");
    apiRequest<CalendarClosure[]>("/admin/tutup-tanggal", {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setCalendarClosures)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setCalendarClosuresError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load blocked dates. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCalendarClosuresLoading(false);
      });

    return () => controller.abort();
  }, [user, workspace, calendarRefresh]);

  useEffect(() => {
    if (!user?.is_tutor || workspace !== "availability") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const awal = formatDate(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1));
    const akhir = formatDate(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0));
    const query = new URLSearchParams({ awal, akhir });
    const controller = new AbortController();
    setTutorAvailabilityLoading(true);
    setTutorAvailabilityError("");
    apiRequest<TutorAvailabilityDay[]>(`/tutor/libur/kalender-saya?${query}`, {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setTutorAvailability)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setTutorAvailabilityError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load your availability. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTutorAvailabilityLoading(false);
      });

    return () => controller.abort();
  }, [user, workspace, calendarMonth, calendarRefresh]);

  useEffect(() => {
    if (!user || !user.is_admin || workspace !== "payments") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    const query = new URLSearchParams({ status: paymentStatus });
    setPaymentsLoading(true);
    setPaymentsError("");
    apiRequest<PaymentProof[]>(`/admin/bukti?${query}`, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(setPaymentProofs)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setPaymentsError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load payment proofs. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPaymentsLoading(false);
      });

    return () => controller.abort();
  }, [user, workspace, paymentStatus]);

  useEffect(() => {
    if (!user?.is_admin || workspace !== "payments") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    setOfflineClassesLoading(true);
    setOfflineClassesError("");
    apiRequest<OfflineClass[]>("/admin/kelas/offline", {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setOfflineClasses)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setOfflineClassesError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load offline class locations.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setOfflineClassesLoading(false);
      });

    return () => controller.abort();
  }, [user, workspace]);

  useEffect(() => {
    if (!user?.is_admin || workspace !== "payments") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    setOnlineClassesLoading(true);
    setOnlineClassesError("");
    apiRequest<OnlineClass[]>("/admin/kelas/online", {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setOnlineClasses)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setOnlineClassesError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load online classes.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setOnlineClassesLoading(false);
      });

    return () => controller.abort();
  }, [user, workspace]);

  useEffect(() => {
    if (
      !user
      || user.is_admin
      || user.is_tutor
      || (workspace !== "modules" && workspace !== "registrations")
    ) return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    setCustomerRegistrationsLoading(true);
    setCustomerRegistrationsError("");
    apiRequest<CustomerRegistration[]>("/pendaftaran/saya", {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setCustomerRegistrations)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setCustomerRegistrationsError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load your registrations.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCustomerRegistrationsLoading(false);
      });

    return () => controller.abort();
  }, [user, workspace]);

  useEffect(() => {
    if (!user) return;
    setProfileForm({
      nama: user.nama ?? "",
      nim: user.nim ?? "",
      prodi: user.prodi ?? "",
      email: user.email ?? "",
      no_hp: user.no_hp ?? "",
    });
  }, [user]);

  useEffect(() => {
    const customer = Boolean(user && !user.is_admin && !user.is_tutor);
    if (!user || workspace !== "attendance") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    const query = new URLSearchParams();
    let path: string;
    if (customer) {
      path = "/absensi/saya";
    } else {
      query.set("awal", attendanceStartDate);
      query.set("akhir", attendanceEndDate);
      path = user.is_admin ? "/admin/absensi" : "/tutor/absensi";
    }

    setAttendanceLoading(true);
    setAttendanceError("");
    const queryString = query.toString();
    apiRequest<AttendanceSession[]>(`${path}${queryString ? `?${queryString}` : ""}`, {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setAttendanceSessions)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setAttendanceError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load attendance records.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setAttendanceLoading(false);
      });

    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") {
        setAttendanceRefreshVersion((version) => version + 1);
      }
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);

    return () => {
      controller.abort();
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [user, workspace, attendanceStartDate, attendanceEndDate, attendanceRefreshVersion]);

  useEffect(() => {
    const controller = new AbortController();
    setPublicReviewsError("");
    apiRequest<PublicReview[]>("/ulasan", { signal: controller.signal, cache: "no-store" })
      .then((reviews) => {
        setPublicReviews(reviews);
        cachePublicReviews(reviews);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setPublicReviewsError(
            requestError instanceof Error ? requestError.message : "Unable to load public reviews.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPublicReviewsLoading(false);
      });
    return () => controller.abort();
  }, [user, showAuthCard]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const elements = document.querySelectorAll(".reveal-on-scroll");
    if (!("IntersectionObserver" in window)) {
      elements.forEach((element) => element.classList.add("revealed"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("revealed");
          }
        });
      },
      { rootMargin: "0px 0px -50px 0px", threshold: 0.08 },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [user, mode, checkingSession]);

  useEffect(() => {
    if (!user || user.is_admin || user.is_tutor || workspace !== "reviews") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    const controller = new AbortController();
    setCustomerReviewsLoading(true);
    apiRequest<CustomerReview[]>("/ulasan/saya", {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setCustomerReviews)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setReviewSubmissionError(
            requestError instanceof Error ? requestError.message : "Unable to load your reviews.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCustomerReviewsLoading(false);
      });
    return () => controller.abort();
  }, [user, workspace]);

  useEffect(() => {
    if (!user?.is_admin || workspace !== "reviews") return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ status: adminReviewStatus });
    setAdminReviewsLoading(true);
    setAdminReviewsError("");
    apiRequest<AdminReview[]>(`/admin/ulasan?${query}`, {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setAdminReviews)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setAdminReviewsError(
            requestError instanceof Error ? requestError.message : "Unable to load reviews.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setAdminReviewsLoading(false);
      });
    return () => controller.abort();
  }, [user, workspace, adminReviewStatus]);

  useEffect(() => {
    if (!proofPreview) return;
    return () => URL.revokeObjectURL(proofPreview.url);
  }, [proofPreview]);

  useEffect(() => {
    if (!user) {
      setCourses([]);
      setTutors([]);
      setSelectedCourseCodes([]);
      setCourseChoices({});
      setScheduleCourseCode("");
      setCourseError("");
      setTutorError("");
      return;
    }

    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    setCatalogLoading(true);
    setCourseError("");
    apiRequest<Course[]>("/mata-kuliah", {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(setCourses)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setCourseError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load courses. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCatalogLoading(false);
      });

    return () => controller.abort();
  }, [user]);

  useEffect(() => {
    if (!user) return;

    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    const query = new URLSearchParams();
    selectedCourseCodes.forEach((code) => query.append("kode_mk", code));
    const queryString = query.toString();
    const path = queryString ? `/tutor?${queryString}` : "/tutor";
    setTutorsLoading(true);
    setTutorError("");
    apiRequest<Tutor[]>(path, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((availableTutors) => {
        setTutors(availableTutors);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setTutorError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load tutors. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTutorsLoading(false);
      });

    return () => controller.abort();
  }, [user, selectedCourseCodes]);

  useEffect(() => {
    if (!user) {
      setPackageTypes([]);
      setSessionPackages([]);
      return;
    }

    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    setPackagesLoading(true);
    setPackagesError("");
    apiRequest<{ tipe_paket: PackageType[]; paket_sesi: SessionPackage[] }>("/paket", {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((result) => {
        setPackageTypes(result.tipe_paket.filter((item) => item.tipe_paket_id <= 4));
        setSessionPackages(result.paket_sesi);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setPackagesError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load packages. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPackagesLoading(false);
      });

    return () => controller.abort();
  }, [user]);

  useEffect(() => {
    if (!user) {
      setModuleCatalog([]);
      setModuleCatalogError("");
      return;
    }
    if (step !== 3 || !selectedCourseCodes.length) return;

    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    const query = new URLSearchParams();
    selectedCourseCodes.forEach((code) => query.append("kode_mk", code));
    const controller = new AbortController();
    setModuleCatalogLoading(true);
    setModuleCatalogError("");
    apiRequest<Module[]>(`/modul/katalog?${query}`, {
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((availableModules) => {
        setModuleCatalog(availableModules);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setModuleCatalogError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load available study materials.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setModuleCatalogLoading(false);
      });

    return () => controller.abort();
  }, [user, step, selectedCourseCodes]);

  useEffect(() => {
    if (!user || step !== 4 || !activeScheduleTutorNim) return;

    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const start = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const end = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0);
    const query = new URLSearchParams({ awal: formatDate(start), akhir: formatDate(end) });
    const controller = new AbortController();
    setCalendarDaysLoading(true);
    setCalendarError("");
    apiRequest<CalendarDay[]>(`/tutor/${encodeURIComponent(activeScheduleTutorNim)}/kalender?${query}`, {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + token },
    })
      .then(setCalendarDays)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setCalendarError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load tutor availability. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCalendarDaysLoading(false);
      });

    return () => controller.abort();
  }, [user, step, activeScheduleTutorNim, calendarMonth]);

  useEffect(() => {
    if (!user || step !== 4 || !activeScheduleTutorNim || !selectedDate) {
      setCalendarSlots([]);
      return;
    }

    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    setSlotsLoading(true);
    setCalendarError("");
    apiRequest<CalendarSlot[]>(
      `/tutor/${encodeURIComponent(activeScheduleTutorNim)}/kalender/${selectedDate}`,
      {
        signal: controller.signal,
        headers: { Authorization: "Bearer " + token },
      },
    )
      .then(setCalendarSlots)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setCalendarError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load time slots. Please try again.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSlotsLoading(false);
      });

    return () => controller.abort();
  }, [user, step, activeScheduleTutorNim, selectedDate]);

  async function signIn(email: string, password: string) {
    const result = await apiRequest<LoginResponse>("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: email, password }),
    });
    sessionStorage.setItem("logix_access_token", result.access_token);

    try {
      const currentUser = await apiRequest<User>("/auth/saya", {
        headers: { Authorization: `Bearer ${result.access_token}` },
      });
      setUser(currentUser);
    } catch (requestError) {
      sessionStorage.removeItem("logix_access_token");
      throw requestError;
    }
  }

  function replayLogo(event: MouseEvent<HTMLButtonElement>) {
    if (event.target instanceof Element && event.target.closest("[data-logo-x]")) {
      setLogoXSpin((spin) => spin + 1);
      return;
    }
    setLogoReplay((replay) => replay + 1);
  }

  useEffect(() => {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) {
      setCheckingSession(false);
      return;
    }

    apiRequest<User>("/auth/saya", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(setUser)
      .catch(() => sessionStorage.removeItem("logix_access_token"))
      .finally(() => setCheckingSession(false));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");

    const values = new FormData(event.currentTarget);
    const email = String(values.get("email"));
    try {
      if (mode === "register") {
        const password = String(values.get("password"));
        await apiRequest<{ message: string }>("/auth/daftar", {
          method: "POST",
          body: JSON.stringify({
            nim: values.get("nim"),
            nama: values.get("nama"),
            prodi: values.get("prodi"),
            no_hp: values.get("no_hp"),
            email,
            password,
          }),
        });
        try {
          await signIn(email, password);
        } catch (signInError) {
          setMode("login");
          setNotice("Your account was created. Please sign in to continue.");
          setError(
            signInError instanceof Error
              ? `Automatic sign-in failed: ${signInError.message}`
              : "Automatic sign-in failed. Please sign in to continue.",
          );
        }
      } else if (mode === "login") {
        await signIn(email, String(values.get("password")));
      } else if (mode === "forgot-password") {
        const result = await apiRequest<{ message: string }>("/auth/lupa-password", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        setAuthEmail(email);
        setResetCode("");
        setMode("reset-password");
        setNotice(result.message);
      } else {
        await apiRequest<{ message: string }>("/auth/reset-password", {
          method: "POST",
          body: JSON.stringify({
            email,
            kode: values.get("kode"),
            password_baru: values.get("password_baru"),
          }),
        });
        setMode("login");
        setResetCode("");
        setNotice("Your password has been reset. Sign in with your new password.");
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Something went wrong. Please try again.",
      );
      sessionStorage.removeItem("logix_access_token");
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    sessionStorage.removeItem("logix_access_token");
    setUser(null);
    setWorkspace("booking");
    setModules([]);
    setModuleCatalog([]);
    setCourseChoices({});
    setScheduleCourseCode("");
    setActiveTutorNim("");
    setSelectedPackageTypeId(null);
    setPaymentProofs([]);
    setProofPreview(null);
    setPreviewError("");
    setPaymentsError("");
    setPaymentNotice("");
    setOfflineClasses([]);
    setOnlineClasses([]);
    setCustomerRegistrations([]);
    setOnlineClassesError("");
    setOfflineClassesError("");
    setCustomerRegistrationsError("");
    setClassDetailError("");
    setClassDetailNotice("");
    setNotice("");
    setStep(1);
    setReferralCode("");
    setAppliedReferrals([]);
    setReferralChecking(false);
    setReferralError("");
    setReferralNotice("");
    setHistoryReferralCodeByNo({});
    setHistoryReferralBusyNo(null);
    setRegistrationNo(null);
    setRegistration(null);
    setPaymentReceiptId(null);
    setReceiptFile(null);
    setSelectedRegistrationNo(null);
    setRegistrationDetail(null);
    setRegistrationActionError("");
    setRegistrationActionNotice("");
  }

  function navigateWorkspace(nextWorkspace: Workspace) {
    if (nextWorkspace === "payments") setPaymentNotice("");
    setWorkspace(nextWorkspace);
  }

  async function blockCalendarDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    setCalendarActionBusy(true);
    setCalendarActionError("");
    setCalendarActionNotice("");
    try {
      await apiRequest<{ tanggal: string }>("/admin/tutup-tanggal", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({
          tanggal: calendarClosureDate,
          keterangan: calendarClosureReason.trim(),
        }),
      });
      setCalendarClosureDate("");
      setCalendarClosureReason("");
      setCalendarActionNotice("Date blocked. Customers can no longer choose it.");
      setCalendarRefresh((current) => current + 1);
    } catch (requestError) {
      setCalendarActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to block this date. Please try again.",
      );
    } finally {
      setCalendarActionBusy(false);
    }
  }

  async function unblockCalendarDate(tanggal: string) {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    setCalendarActionBusy(true);
    setCalendarActionError("");
    setCalendarActionNotice("");
    try {
      const query = new URLSearchParams({ tanggal });
      await apiRequest<{ tanggal: string }>(`/admin/tutup-tanggal?${query}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer " + token },
      });
      setCalendarClosureDate("");
      setCalendarClosureReason("");
      setCalendarActionNotice("Date opened again for customer bookings.");
      setCalendarRefresh((current) => current + 1);
    } catch (requestError) {
      setCalendarActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to reopen this date. Please try again.",
      );
    } finally {
      setCalendarActionBusy(false);
    }
  }

  async function setTutorUnavailable(tanggal: string, jamMulai?: string) {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    setAvailabilityActionBusy(true);
    setAvailabilityActionError("");
    setAvailabilityActionNotice("");
    try {
      const result = await apiRequest<{ catatan?: string }>("/tutor/libur", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({ tanggal, jam_mulai: jamMulai ?? null }),
      });
      const notice = jamMulai
        ? `Time ${jamMulai.slice(0, 5)} marked unavailable.`
        : "The entire day was marked unavailable.";
      setAvailabilityActionNotice(result.catatan ? `${notice} ${result.catatan}` : notice);
      setCalendarRefresh((current) => current + 1);
    } catch (requestError) {
      setAvailabilityActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update your availability. Please try again.",
      );
    } finally {
      setAvailabilityActionBusy(false);
    }
  }

  async function reopenTutorAvailability(tanggal: string, jamMulai?: string) {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    setAvailabilityActionBusy(true);
    setAvailabilityActionError("");
    setAvailabilityActionNotice("");
    try {
      const query = new URLSearchParams({ tanggal });
      if (jamMulai) query.set("jam_mulai", jamMulai);
      await apiRequest<{ dibuka_kembali: number }>(`/tutor/libur?${query}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer " + token },
      });
      setAvailabilityActionNotice(
        jamMulai
          ? `Time ${jamMulai.slice(0, 5)} is available again.`
          : "The day is available again.",
      );
      setCalendarRefresh((current) => current + 1);
    } catch (requestError) {
      setAvailabilityActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to reopen this time. Please try again.",
      );
    } finally {
      setAvailabilityActionBusy(false);
    }
  }

  async function updateTutorUnavailableRange(action: "block" | "reopen") {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token || !selectedAvailabilityDate || !unavailableRangeStart || !unavailableRangeEnd) return;
    setAvailabilityActionBusy(true);
    setAvailabilityActionError("");
    setAvailabilityActionNotice("");
    try {
      const body = JSON.stringify({
        tanggal: selectedAvailabilityDate,
        waktu_mulai: unavailableRangeStart,
        waktu_selesai: unavailableRangeEnd,
      });
      await apiRequest<{ jam_diblokir?: number; jam_dibuka?: number }>(
        "/tutor/libur/rentang",
        {
          method: action === "block" ? "POST" : "DELETE",
          headers: { Authorization: "Bearer " + token },
          body,
        },
      );
      setAvailabilityActionNotice(
        action === "block"
          ? "The selected time range is unavailable for new bookings."
          : "The selected time range is available for bookings again.",
      );
      setCalendarRefresh((current) => current + 1);
    } catch (requestError) {
      setAvailabilityActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update the selected time range. Please try again.",
      );
    } finally {
      setAvailabilityActionBusy(false);
    }
  }

  function selectedPackage() {
    return packageTypes.find((item) => item.tipe_paket_id === selectedPackageTypeId);
  }

  function courseChoice(code: string): CourseChoice {
    return courseChoices[code] ?? {
      tutorNim: null,
      sessionPackageId: null,
      mode: null,
      moduleIds: [],
      slots: [],
      classType: null,
      offlineLocation: "",
    };
  }

  function courseSessionPackage(code: string) {
    const packageId = courseChoice(code).sessionPackageId;
    return sessionPackages.find((item) => item.paket_sesi_id === packageId);
  }

  function updateCourseChoice(code: string, update: (choice: CourseChoice) => CourseChoice) {
    setCourseChoices((current) => {
      const choice = current[code] ?? {
        tutorNim: null,
        sessionPackageId: null,
        mode: null,
        moduleIds: [],
        slots: [],
        classType: null,
        offlineLocation: "",
      };
      return { ...current, [code]: update(choice) };
    });
  }

  function materialSessionNumber(code: string, index: number) {
    const sessionPackage = courseSessionPackage(code);
    if (!sessionPackage || sessionPackage.jumlah_materi === 0) return 0;
    return Math.floor(index * sessionPackage.jumlah_sesi / sessionPackage.jumlah_materi) + 1;
  }

  function chooseSessionMode(code: string, mode: SessionMode) {
    updateCourseChoice(code, (choice) => ({
      ...choice,
      mode,
      sessionPackageId: null,
      moduleIds: [],
      slots: [],
    }));
    setFlowError("");
  }

  function toggleModuleSelection(code: string, moduleId: string) {
    const targetCount = courseSessionPackage(code)?.jumlah_materi ?? 0;
    setFlowError("");
    updateCourseChoice(code, (choice) => {
      if (choice.moduleIds.includes(moduleId)) {
        return { ...choice, moduleIds: choice.moduleIds.filter((id) => id !== moduleId) };
      }
      if (choice.moduleIds.length >= targetCount) return choice;
      return { ...choice, moduleIds: [...choice.moduleIds, moduleId] };
    });
  }

  function minimumExtraParticipants() {
    return Math.max(0, (selectedPackage()?.min_peserta ?? 1) - 1);
  }

  function nextStep() {
    setFlowError("");
    if (step === 1 && selectedCourseCodes.length === 0) {
      setFlowError("Choose at least one subject to continue.");
      return;
    }
    if (step === 2 && selectedCourseCodes.some((code) => !courseChoice(code).tutorNim)) {
      setFlowError("Choose a tutor for each selected subject.");
      return;
    }
    if (step === 3) {
      if (!selectedPackageTypeId) {
        setFlowError("Choose a group size.");
        return;
      }
      const incompleteCourse = selectedCourseCodes.find((code) => {
        const sessionPackage = courseSessionPackage(code);
        return !sessionPackage || courseChoice(code).moduleIds.length !== (sessionPackage?.jumlah_materi ?? 0);
      });
      if (incompleteCourse) {
        const name = courses.find((item) => item.kode_mk === incompleteCourse)?.nama_mk ?? incompleteCourse;
        const sessionPackage = courseSessionPackage(incompleteCourse);
        setFlowError(sessionPackage
          ? `Choose exactly ${sessionPackage.jumlah_materi} study materials for ${name}.`
          : `Choose a session package for ${name}.`);
        return;
      }
      if (extraParticipants.length < minimumExtraParticipants()) {
        setFlowError(`This package requires at least ${minimumExtraParticipants()} additional participant(s).`);
        return;
      }
      if (extraParticipants.some((participant) =>
        !participant.nim.trim()
        || !participant.nama.trim()
        || !participant.prodi.trim()
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(participant.email),
      )) {
        setFlowError("Enter complete details and a valid email address for each additional participant.");
        return;
      }
    }
    if (step === 4) {
      if (selectedCourseCodes.some((code) =>
        courseChoice(code).slots.some((slot) => slot.tanggal < firstBookableDateString),
      )) {
        setFlowError("Classes can only be booked starting tomorrow.");
        return;
      }
      for (const code of selectedCourseCodes) {
        const required = courseSessionPackage(code)?.jumlah_sesi ?? 0;
        if (courseChoice(code).slots.length !== required) {
          const name = courses.find((item) => item.kode_mk === code)?.nama_mk ?? code;
          setFlowError(`Choose exactly ${required} session time(s) for ${name}.`);
          return;
        }
      }

      const byTutor = new Map<string, SelectedSlot[]>();
      for (const code of selectedCourseCodes) {
        const tutorNim = courseChoice(code).tutorNim;
        if (!tutorNim) continue;
        byTutor.set(tutorNim, [
          ...(byTutor.get(tutorNim) ?? []),
          ...courseChoice(code).slots,
        ]);
      }
      for (const slots of byTutor.values()) {
        const sortedSlots = [...slots].sort((a, b) =>
          `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`),
        );
        const sessionsPerDay = new Map<string, number>();
        for (let index = 0; index < sortedSlots.length; index += 1) {
          const current = sortedSlots[index];
          const count = (sessionsPerDay.get(current.tanggal) ?? 0) + 1;
          sessionsPerDay.set(current.tanggal, count);
          if (count > 2) {
            setFlowError("A tutor can teach at most two sessions per day.");
            return;
          }
          if (index > 0 && sortedSlots[index - 1].tanggal === current.tanggal) {
            const previous = sortedSlots[index - 1];
            const previousStart = Number(previous.jam_mulai.slice(0, 2)) * 60 + Number(previous.jam_mulai.slice(3, 5));
            const currentStart = Number(current.jam_mulai.slice(0, 2)) * 60 + Number(current.jam_mulai.slice(3, 5));
            if (currentStart - previousStart < 120) {
              setFlowError("Choose session times for the same tutor at least two hours apart.");
              return;
            }
          }
        }
      }
    }
    setStep((current) => Math.min(current + 1, FLOW_STEPS.length));
  }

  function toggleSlotForCurrentGroup(date: string, time: string) {
    if (!currentTutorGroup) return;
    setFlowError("");

    const tutorNim = currentTutorGroup.tutorNim;
    const existingIndex = currentGroupSlots.findIndex(
      (slot) => slot.tanggal === date && slot.jam_mulai === time,
    );

    let nextSlots: SelectedSlot[];
    if (existingIndex >= 0) {
      // Removing a slot
      nextSlots = currentGroupSlots.filter((_, idx) => idx !== existingIndex);
    } else {
      // Adding a slot
      if (currentGroupSlots.length >= currentTutorGroup.totalRequiredSessions) {
        return;
      }

      const sameDaySlots = currentGroupSlots.filter((s) => s.tanggal === date);
      if (sameDaySlots.length >= 2) {
        setFlowError("A tutor can teach at most two sessions per day.");
        return;
      }

      const startMinute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

      const overlapsSameTutor = sameDaySlots.some((s) => {
        const otherStart = Number(s.jam_mulai.slice(0, 2)) * 60 + Number(s.jam_mulai.slice(3, 5));
        return Math.abs(startMinute - otherStart) < 120;
      });
      if (overlapsSameTutor) {
        setFlowError("Sessions for the same tutor on the same day must be at least two hours apart.");
        return;
      }

      const otherTutorsSlots = tutorScheduleGroups
        .filter((g) => g.tutorNim !== tutorNim)
        .flatMap((g) => g.courses.flatMap((c) => courseChoice(c.code).slots));
      const studentConflict = otherTutorsSlots.find((s) => {
        if (s.tanggal !== date) return false;
        const otherStart = Number(s.jam_mulai.slice(0, 2)) * 60 + Number(s.jam_mulai.slice(3, 5));
        return Math.abs(startMinute - otherStart) < 120;
      });
      if (studentConflict) {
        setFlowError("You already have another class scheduled at this time with another tutor.");
        return;
      }

      nextSlots = [...currentGroupSlots, { tanggal: date, jam_mulai: time }].sort((a, b) =>
        `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`),
      );
    }

    setCourseChoices((currentChoices) => {
      const updated = { ...currentChoices };
      let pointer = 0;
      for (const courseItem of currentTutorGroup.courses) {
        const needed = courseItem.requiredSessions;
        const assigned = nextSlots.slice(pointer, pointer + needed);
        pointer += needed;
        updated[courseItem.code] = {
          ...(updated[courseItem.code] ?? courseChoice(courseItem.code)),
          slots: assigned,
        };
      }
      return updated;
    });
  }


  function updateParticipant(index: number, field: keyof ExtraParticipant, value: string) {
    setExtraParticipants((current) =>
      current.map((participant, position) =>
        position === index ? { ...participant, [field]: value } : participant,
      ),
    );
  }

  async function saveOnlineLink(
    event: FormEvent<HTMLFormElement>,
    onlineClass: OnlineClass,
  ) {
    event.preventDefault();
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    const form = event.currentTarget;
    const link = String(new FormData(form).get("link_meeting") ?? "").trim();
    setClassDetailBusy(onlineClass.no_pendaftaran);
    setClassDetailError("");
    setClassDetailNotice("");
    try {
      const result = await apiRequest<{ link_meeting: string }>(
        `/admin/kelas/online/${onlineClass.no_pendaftaran}/link-meeting`,
        {
          method: "PATCH",
          headers: { Authorization: "Bearer " + token },
          body: JSON.stringify({
            link_meeting: link,
            kode_mk: onlineClass.kode_mk ?? undefined,
          }),
        },
      );
      setOnlineClasses((current) => current.map((item) =>
        item.no_pendaftaran === onlineClass.no_pendaftaran
          && item.kode_mk === onlineClass.kode_mk
          ? { ...item, link_meeting: result.link_meeting }
          : item,
      ));
      setClassDetailNotice(
        `Zoom link saved for ${onlineClass.nama_mk ?? `class #${onlineClass.no_pendaftaran}`}.`,
      );
    } catch (requestError) {
      setClassDetailError(
        requestError instanceof Error ? requestError.message : "Unable to save the Zoom link.",
      );
    } finally {
      setClassDetailBusy(null);
    }
  }

  async function saveOfflineRoom(
    event: FormEvent<HTMLFormElement>,
    offlineClass: OfflineClass,
  ) {
    event.preventDefault();
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    const form = event.currentTarget;
    const ruangan = String(new FormData(form).get("ruangan") ?? "").trim();
    setClassDetailBusy(offlineClass.no_pendaftaran);
    setClassDetailError("");
    setClassDetailNotice("");
    try {
      const result = await apiRequest<{ ruangan: string }>(
        `/admin/kelas/offline/${offlineClass.no_pendaftaran}/ruangan`,
        {
          method: "PATCH",
          headers: { Authorization: "Bearer " + token },
          body: JSON.stringify({
            ruangan,
            kode_mk: offlineClass.kode_mk ?? undefined,
          }),
        },
      );
      setOfflineClasses((current) => current.map((item) =>
        item.no_pendaftaran === offlineClass.no_pendaftaran
          && item.kode_mk === offlineClass.kode_mk
          ? { ...item, ruangan: result.ruangan }
          : item,
      ));
      setClassDetailNotice(
        `Location saved for ${offlineClass.nama_mk ?? `class #${offlineClass.no_pendaftaran}`}.`,
      );
    } catch (requestError) {
      setClassDetailError(
        requestError instanceof Error ? requestError.message : "Unable to save the class location.",
      );
    } finally {
      setClassDetailBusy(null);
    }
  }

  const totalSelectedSessions = selectedCourseCodes.reduce(
    (sum, code) => sum + (courseSessionPackage(code)?.jumlah_sesi ?? 0),
    0,
  );
  const participantCount = extraParticipants.length + 1;
  const estimatedOriginalTotal =
    (selectedPackage()?.tarif_per_sesi ?? 0) * participantCount * totalSelectedSessions;
  const appliedReferralsCapped = appliedReferrals.slice(0, participantCount);
  const totalDiscountShare = appliedReferralsCapped.reduce(
    (sum, item) => sum + item.diskon_persen,
    0,
  );
  const effectiveDiscountPercent =
    participantCount > 0 ? Math.min(100, totalDiscountShare / participantCount) : 0;
  const estimatedFinalTotal = appliedReferralsCapped.length
    ? Math.round(estimatedOriginalTotal * (1 - effectiveDiscountPercent / 100))
    : estimatedOriginalTotal;
  const estimatedDiscountAmount = Math.max(0, estimatedOriginalTotal - estimatedFinalTotal);

  function clearReferralCode() {
    setReferralCode("");
    setAppliedReferrals([]);
    setReferralError("");
    setReferralNotice("");
  }

  function removeReferralCode(kode: string) {
    setAppliedReferrals((current) => current.filter((item) => item.kode !== kode));
    setReferralError("");
    setReferralNotice("");
  }

  async function applyReferralCode(rawCode?: string) {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    const candidate = (rawCode ?? referralCode).trim().toUpperCase();
    if (!candidate) {
      setReferralNotice("");
      setReferralError("Enter a referral code first.");
      return;
    }
    if (appliedReferrals.some((item) => item.kode === candidate)) {
      setReferralNotice("");
      setReferralError(`Code ${candidate} is already applied to this booking.`);
      return;
    }
    if (appliedReferrals.length >= participantCount) {
      setReferralNotice("");
      setReferralError(
        `Maximum ${participantCount} referral code${participantCount === 1 ? "" : "s"} allowed (1 per participant).`,
      );
      return;
    }
    setReferralChecking(true);
    setReferralError("");
    setReferralNotice("");
    try {
      const result = await apiRequest<AppliedReferral>("/referral/cek", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({ kode: candidate }),
      });
      setAppliedReferrals((current) => {
        if (current.some((item) => item.kode === result.kode)) return current;
        return [...current, result];
      });
      setReferralCode("");
      setReferralNotice(
        `Code ${result.kode} applied (${result.diskon_persen}% OFF for 1 participant seat).`,
      );
    } catch (requestError) {
      setReferralError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to validate referral code.",
      );
    } finally {
      setReferralChecking(false);
    }
  }

  async function submitReferralForRegistration(no: number) {
    const token = sessionStorage.getItem("logix_access_token");
    const candidate = (historyReferralCodeByNo[no] ?? "").trim().toUpperCase();
    if (!token || !candidate) {
      setRegistrationActionError("Enter a referral code first.");
      return;
    }
    setHistoryReferralBusyNo(no);
    setRegistrationActionError("");
    setRegistrationActionNotice("");
    try {
      const result = await apiRequest<{
        kode_referral: string | null;
        harga_final: number | null;
      }>(`/pendaftaran/${no}/referral`, {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({ kode: candidate }),
      });
      setHistoryReferralCodeByNo((current) => ({ ...current, [no]: "" }));
      await refreshRegistrationHistory();
      if (selectedRegistrationNo === no) {
        setRegistrationDetail(await ambilDetailPendaftaran(no));
      }
      setRegistrationActionNotice(
        result.harga_final != null
          ? `Referral code ${candidate} applied! Updated total: ${formatPrice(result.harga_final)}.`
          : `Referral code ${candidate} applied to registration #${no}.`,
      );
    } catch (requestError) {
      setRegistrationActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to apply referral code.",
      );
    } finally {
      setHistoryReferralBusyNo(null);
    }
  }

  function renderReferralInput(inputId: string, labelText: string) {
    return (
      <div className="referral-apply-box">
        <label htmlFor={inputId}>{labelText}</label>
        <div className="referral-apply-row">
          <input
            id={inputId}
            value={referralCode}
            placeholder="e.g. LGX-7K2M9Q"
            maxLength={50}
            disabled={registrationNo !== null || appliedReferrals.length >= participantCount}
            onChange={(event) => {
              const next = event.target.value.toUpperCase().replace(/\s+/g, "");
              setReferralCode(next);
              if (referralError) setReferralError("");
            }}
          />
          <button
            type="button"
            className="button-secondary"
            disabled={
              referralChecking
              || !referralCode.trim()
              || registrationNo !== null
              || appliedReferrals.length >= participantCount
            }
            onClick={() => void applyReferralCode()}
          >
            {referralChecking ? "Checking..." : "Add code"}
          </button>
          {(appliedReferrals.length > 0 || referralCode) && registrationNo === null && (
            <button
              type="button"
              className="text-button"
              onClick={clearReferralCode}
            >
              Clear
            </button>
          )}
        </div>
        {appliedReferrals.length > 0 && (
          <div className="referral-applied-chips" aria-label="Applied referral codes">
            {appliedReferrals.map((item) => (
              <span className="referral-applied-chip" key={item.kode}>
                <code>{item.kode}</code>
                <span>-{item.diskon_persen}% · 1 seat</span>
                {registrationNo === null && (
                  <button
                    type="button"
                    aria-label={`Remove ${item.kode}`}
                    onClick={() => removeReferralCode(item.kode)}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        <p className="referral-slot-hint">
          {Math.min(appliedReferrals.length, participantCount)} of {participantCount}{" "}
          {participantCount === 1 ? "seat" : "seats"} discounted · Each code gives 10% OFF 1 participant&apos;s share. Groupmates can share their codes here or apply their own later under My Registrations.
        </p>
        {appliedReferrals.length > participantCount && (
          <p className="form-message error" role="alert">
            You applied {appliedReferrals.length} codes for {participantCount} participant
            {participantCount === 1 ? "" : "s"}. Remove {appliedReferrals.length - participantCount} extra code(s).
          </p>
        )}
        {referralNotice && <p className="form-message success">{referralNotice}</p>}
        {referralError && <p className="form-message error" role="alert">{referralError}</p>}
      </div>
    );
  }

  async function submitRegistration() {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    const choices = selectedCourseCodes.map((code) => ({
      kode_mk: code,
      tutor_nim: courseChoice(code).tutorNim,
      paket_sesi_id: courseChoice(code).sessionPackageId,
      modul_ids: courseChoice(code).moduleIds,
      jenis_kelas: courseChoice(code).classType,
      lokasi_offline: courseChoice(code).classType === "offline"
        ? courseChoice(code).offlineLocation || null
        : null,
    }));
    const primaryChoice = choices[0];
    if (!selectedPackageTypeId || !primaryChoice || !primaryChoice.jenis_kelas || choices.some((choice) =>
      !choice.tutor_nim || !choice.paket_sesi_id || choice.modul_ids.length === 0 || !choice.jenis_kelas,
    )) {
      setFlowError("Complete the tutor, package, materials, and class format for each subject.");
      return;
    }
    const courseMissingLocation = choices.find((choice) =>
      choice.jenis_kelas === "offline" && !choice.lokasi_offline,
    );
    if (courseMissingLocation) {
      const courseName = courses.find((course) => course.kode_mk === courseMissingLocation.kode_mk)?.nama_mk
        ?? courseMissingLocation.kode_mk;
      setFlowError(`Choose a preferred offline location for ${courseName}.`);
      return;
    }
    const pendingTypedCode = referralCode.trim().toUpperCase();
    const referralCodesToSubmit = Array.from(
      new Set([
        ...appliedReferrals.map((item) => item.kode),
        ...(pendingTypedCode ? [pendingTypedCode] : []),
      ]),
    );
    if (referralCodesToSubmit.length > participantCount) {
      setFlowError(
        `Too many referral codes (${referralCodesToSubmit.length}) for ${participantCount} participant${participantCount === 1 ? "" : "s"}. Remove extra code(s) first.`,
      );
      return;
    }
    setBusy(true);
    setFlowError("");
    try {
      let no = registrationNo;
      if (no === null) {
        const draft = await apiRequest<{ no_pendaftaran: number }>("/pendaftaran", {
          method: "POST",
          headers: { Authorization: "Bearer " + token },
          body: JSON.stringify({
            tipe_paket_id: selectedPackageTypeId,
            paket_sesi_id: choices[0].paket_sesi_id,
            jenis_kelas: primaryChoice.jenis_kelas,
            lokasi_offline: primaryChoice.lokasi_offline,
            tutor_nim: choices.length === 1 ? primaryChoice.tutor_nim : null,
            kode_referral: referralCodesToSubmit[0] ?? null,
            kode_referrals: referralCodesToSubmit,
            kode_mk: selectedCourseCodes,
            modul_ids: choices.flatMap((choice) => choice.modul_ids),
            peserta_tambahan: extraParticipants,
            pilihan_matkul: choices,
          }),
        });
        no = draft.no_pendaftaran;
        setRegistrationNo(no);
      }

      const result = await apiRequest<Record<string, unknown>>(`/pendaftaran/${no}/ajukan`, {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({
          sesi_per_matkul: Object.fromEntries(
            selectedCourseCodes.map((code) => [code, courseChoice(code).slots]),
          ),
        }),
      });
      setRegistration(result);
      setStep(6);
    } catch (requestError) {
      setFlowError(
        requestError instanceof Error
          ? requestError.message
          : registrationNo !== null
            ? "The draft was saved, but the schedule could not be submitted. Please try again."
            : "Unable to create your registration. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function uploadPaymentProof(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = sessionStorage.getItem("logix_access_token");
    const form = event.currentTarget;
    const file = receiptFile ?? (new FormData(form).get("file"));
    if (!token || registrationNo === null || !(file instanceof File)) return;
    setBusy(true);
    setFlowError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const result = await apiRequest<{ bukti_id: number }>(
        `/pendaftaran/${registrationNo}/bukti`,
        {
          method: "POST",
          headers: { Authorization: "Bearer " + token },
          body,
        },
      );
      setPaymentReceiptId(result.bukti_id);
      setReceiptFile(null);
      form.reset();
    } catch (requestError) {
      setFlowError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to upload the payment proof. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function refreshRegistrationHistory() {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) throw new Error("Your session has expired. Please sign in again.");
    const registrations = await apiRequest<CustomerRegistration[]>("/pendaftaran/saya", {
      headers: { Authorization: "Bearer " + token },
    });
    setCustomerRegistrations(registrations);
  }

  async function ambilDetailPendaftaran(no: number) {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) throw new Error("Your session has expired. Please sign in again.");
    return apiRequest<RegistrationDetail>(`/pendaftaran/${no}`, {
      headers: { Authorization: "Bearer " + token },
    });
  }

  async function bukaDetailPendaftaran(no: number) {
    if (selectedRegistrationNo === no) {
      setSelectedRegistrationNo(null);
      setRegistrationDetail(null);
      setRegistrationActionError("");
      setRegistrationActionNotice("");
      return;
    }
    setSelectedRegistrationNo(no);
    setRegistrationDetail(null);
    setRegistrationDetailLoading(true);
    setRegistrationActionError("");
    setRegistrationActionNotice("");
    try {
      setRegistrationDetail(await ambilDetailPendaftaran(no));
    } catch (requestError) {
      setRegistrationActionError(
        requestError instanceof Error ? requestError.message : "Unable to load registration details.",
      );
    } finally {
      setRegistrationDetailLoading(false);
    }
  }

  async function uploadHistoryPaymentProof(
    event: FormEvent<HTMLFormElement>,
    no: number,
  ) {
    event.preventDefault();
    const token = sessionStorage.getItem("logix_access_token");
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (!token || !(file instanceof File) || file.size === 0) return;

    setRegistrationActionBusyNo(no);
    setRegistrationActionError("");
    setRegistrationActionNotice("");
    try {
      const body = new FormData();
      body.append("file", file);
      const result = await apiRequest<{ bukti_id: number }>(`/pendaftaran/${no}/bukti`, {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body,
      });
      form.reset();
      await refreshRegistrationHistory();
      setRegistrationDetail(await ambilDetailPendaftaran(no));
      setRegistrationActionNotice(
        `Payment proof received (reference #${result.bukti_id}) and is waiting for admin review.`,
      );
    } catch (requestError) {
      setRegistrationActionError(
        requestError instanceof Error ? requestError.message : "Unable to upload the payment proof.",
      );
    } finally {
      setRegistrationActionBusyNo(null);
    }
  }

  async function cancelCustomerRegistration(no: number) {
    if (!window.confirm(`Cancel unpaid registration #${no}?`)) return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    setRegistrationActionBusyNo(no);
    setRegistrationActionError("");
    setRegistrationActionNotice("");
    try {
      await apiRequest(`/pendaftaran/${no}/batal`, {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
      });
      await refreshRegistrationHistory();
      setRegistrationDetail(await ambilDetailPendaftaran(no));
      setRegistrationActionNotice(`Registration #${no} has been cancelled.`);
    } catch (requestError) {
      setRegistrationActionError(
        requestError instanceof Error ? requestError.message : "Unable to cancel this registration.",
      );
    } finally {
      setRegistrationActionBusyNo(null);
    }
  }

  async function saveAttendance(sessionId: number, nim: string) {
    const session = attendanceSessions.find((item) => item.jadwal_id === sessionId);
    const participant = session?.peserta.find((item) => item.nim === nim);
    const status = attendanceEdits[`${sessionId}:${nim}`] ?? participant?.status ?? "";
    if (!status || !session || status === participant?.status) return;

    const key = `${sessionId}:${nim}`;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) {
      setAttendanceActionError("Your session has expired. Please sign in again.");
      return;
    }
    setAttendanceActionBusy(key);
    setAttendanceActionError("");
    setAttendanceActionNotice("");
    try {
      await apiRequest<{ jadwal_id: number; nim: string; status: AttendanceStatus }>(
        `${user?.is_admin ? "/admin" : "/tutor"}/absensi/${sessionId}/${encodeURIComponent(nim)}`,
        {
          method: "PATCH",
          headers: { Authorization: "Bearer " + token },
          body: JSON.stringify({ status }),
        },
      );
      setAttendanceSessions((current) => current.map((item) => (
        item.jadwal_id === sessionId
          ? {
            ...item,
            peserta: item.peserta.map((person) => (
              person.nim === nim ? { ...person, status } : person
            )),
          }
          : item
      )));
      setAttendanceEdits((current) => ({ ...current, [key]: status }));
      setAttendanceActionNotice("Attendance saved successfully.");
    } catch (requestError) {
      setAttendanceActionError(
        requestError instanceof Error ? requestError.message : "Unable to save attendance.",
      );
    } finally {
      setAttendanceActionBusy(null);
    }
  }

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const ulasan = String(formData.get("ulasan") ?? "").trim();
    const starRating = Number(formData.get("star_rating"));
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) {
      setReviewSubmissionError("Your session has expired. Please sign in again.");
      return;
    }

    setReviewSubmissionBusy(true);
    setReviewSubmissionError("");
    setReviewSubmissionNotice("");
    try {
      const review = await apiRequest<CustomerReview>("/ulasan", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({ ulasan, star_rating: starRating }),
      });
      setCustomerReviews((current) => [review, ...current]);
      setReviewSubmissionNotice("Your review was submitted and is awaiting admin moderation.");
      form.reset();
    } catch (requestError) {
      setReviewSubmissionError(
        requestError instanceof Error ? requestError.message : "Unable to submit your review.",
      );
    } finally {
      setReviewSubmissionBusy(false);
    }
  }

  async function refreshPublicReviews() {
    try {
      const reviews = await apiRequest<PublicReview[]>("/ulasan", { cache: "no-store" });
      setPublicReviews(reviews);
      cachePublicReviews(reviews);
    } catch {
      // ignore background refresh error
    }
  }

  async function moderateReview(ulasanId: number, status: "diterima" | "ditolak") {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) {
      setAdminReviewActionError("Your session has expired. Please sign in again.");
      return;
    }
    setAdminReviewActionId(ulasanId);
    setAdminReviewActionError("");
    setAdminReviewNotice("");
    try {
      const result = await apiRequest<Pick<AdminReview, "ulasan_id" | "status_review" | "catatan_admin">>(
        `/admin/ulasan/${ulasanId}`,
        {
          method: "PATCH",
          headers: { Authorization: "Bearer " + token },
          body: JSON.stringify({
            status_review: status,
            catatan_admin: adminReviewNotes[ulasanId]?.trim() || null,
          }),
        },
      );
      if (adminReviewStatus === status) {
        setAdminReviews((current) => current.map((review) => (
          review.ulasan_id === ulasanId
            ? { ...review, status_review: result.status_review, catatan_admin: result.catatan_admin }
            : review
        )));
      } else {
        setAdminReviews((current) => current.filter((review) => review.ulasan_id !== ulasanId));
      }
      await refreshPublicReviews();
      setAdminReviewNotice(status === "diterima"
        ? "Review approved and published."
        : "Review rejected.");
    } catch (requestError) {
      setAdminReviewActionError(
        requestError instanceof Error ? requestError.message : "Unable to moderate this review.",
      );
    } finally {
      setAdminReviewActionId(null);
    }
  }

  async function submitAdminReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) {
      setAdminReviewActionError("Your session has expired. Please sign in again.");
      return;
    }

    setAdminReviewCreateBusy(true);
    setAdminReviewActionError("");
    setAdminReviewNotice("");
    try {
      const review = await apiRequest<AdminReview>("/admin/ulasan", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({
          nama_tampilan: String(formData.get("nama_tampilan") ?? "").trim(),
          ulasan: String(formData.get("ulasan") ?? "").trim(),
          star_rating: Number(formData.get("star_rating")),
        }),
      });
      if (adminReviewStatus === "menunggu") {
        setAdminReviews((current) => [review, ...current]);
      }
      setAdminReviewNotice("Testimonial added and queued for moderation.");
      form.reset();
    } catch (requestError) {
      setAdminReviewActionError(
        requestError instanceof Error ? requestError.message : "Unable to add this testimonial.",
      );
    } finally {
      setAdminReviewCreateBusy(false);
    }
  }

  async function saveAdminReviewEdit(ulasanId: number) {
    const review = adminReviews.find((item) => item.ulasan_id === ulasanId);
    const edit = adminReviewEdits[ulasanId];
    if (!review || !edit) return;
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) {
      setAdminReviewActionError("Your session has expired. Please sign in again.");
      return;
    }

    setAdminReviewActionId(ulasanId);
    setAdminReviewActionError("");
    setAdminReviewNotice("");
    try {
      const result = await apiRequest<AdminReview>(`/admin/ulasan/${ulasanId}`, {
        method: "PATCH",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({
          nama_tampilan: edit.nama_tampilan.trim(),
          ulasan: edit.ulasan.trim(),
          star_rating: edit.star_rating,
        }),
      });
      setAdminReviews((current) => current.map((item) => (
        item.ulasan_id === ulasanId ? { ...item, ...result, nama: result.nama_tampilan || item.nama } : item
      )));
      setAdminReviewEdits((current) => {
        const next = { ...current };
        delete next[ulasanId];
        return next;
      });
      await refreshPublicReviews();
      setAdminReviewNotice("The name and review were saved successfully.");
    } catch (requestError) {
      setAdminReviewActionError(
        requestError instanceof Error ? requestError.message : "Unable to save this review.",
      );
    } finally {
      setAdminReviewActionId(null);
    }
  }

  async function deleteAdminReview(ulasanId: number) {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) {
      setAdminReviewActionError("Your session has expired. Please sign in again.");
      return;
    }

    setAdminReviewActionId(ulasanId);
    setAdminReviewActionError("");
    setAdminReviewNotice("");
    try {
      await apiRequest<{ ulasan_id: number; dihapus: boolean }>(
        `/admin/ulasan/${ulasanId}`,
        {
          method: "DELETE",
          headers: { Authorization: "Bearer " + token },
        },
      );
      setAdminReviews((current) => current.filter((item) => item.ulasan_id !== ulasanId));
      setPublicReviews((current) => {
        const next = current.filter((item) => item.ulasan_id !== ulasanId);
        cachePublicReviews(next);
        return next;
      });
      await refreshPublicReviews();
      setAdminReviewEdits((current) => {
        const next = { ...current };
        delete next[ulasanId];
        return next;
      });
      setAdminReviewNotes((current) => {
        const next = { ...current };
        delete next[ulasanId];
        return next;
      });
      setAdminReviewNotice("Review deleted permanently from database.");
    } catch (requestError) {
      setAdminReviewActionError(
        requestError instanceof Error ? requestError.message : "Unable to delete this review.",
      );
    } finally {
      setAdminReviewActionId(null);
    }
  }

  function openProfileDialog() {
    if (!user) return;
    setProfileForm({
      nama: user.nama ?? "",
      nim: user.nim ?? "",
      prodi: user.prodi ?? "",
      email: user.email ?? "",
      no_hp: user.no_hp ?? "",
    });
    setProfileError("");
    setProfileNotice("");
    navigateWorkspace("account-profile");
  }

  async function submitProfileUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) {
      setProfileError("Your session has expired. Please sign in again.");
      return;
    }
    setProfileSaving(true);
    setProfileError("");
    setProfileNotice("");
    try {
      const result = await apiRequest<User & { access_token?: string }>("/auth/saya", {
        method: "PATCH",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({
          nama: profileForm.nama.trim(),
          nim: profileForm.nim.trim(),
          prodi: profileForm.prodi.trim(),
          email: profileForm.email.trim(),
          no_hp: profileForm.no_hp.trim() || null,
        }),
      });
      if (result.access_token) {
        sessionStorage.setItem("logix_access_token", result.access_token);
      }
      setUser({
        nim: result.nim,
        nama: result.nama,
        prodi: result.prodi,
        no_hp: result.no_hp,
        email: result.email,
        is_admin: result.is_admin,
        is_tutor: result.is_tutor,
      });
      setProfileForm({
        nama: result.nama ?? "",
        nim: result.nim ?? "",
        prodi: result.prodi ?? "",
        email: result.email ?? "",
        no_hp: result.no_hp ?? "",
      });
      setProfileNotice("Profil berhasil diperbarui.");
    } catch (requestError) {
      setProfileError(
        requestError instanceof Error ? requestError.message : "Gagal memperbarui profil.",
      );
    } finally {
      setProfileSaving(false);
    }
  }

  async function downloadModule(module: Module) {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    setModulesError("");
    try {
      const file = await apiBlob(`/modul/${encodeURIComponent(module.modul_id)}/unduh`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${module.modul_id}.${module.format}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setModulesError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to download this module. Please try again.",
      );
    }
  }

  async function openPaymentProof(buktiId: number) {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    setPreviewError("");
    try {
      const file = await apiBlob(`/admin/bukti/${buktiId}/file`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setProofPreview({
        buktiId,
        url: URL.createObjectURL(file),
        contentType: file.type,
      });
    } catch (requestError) {
      setPreviewError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to open this payment proof. Please try again.",
      );
    }
  }

  async function decidePayment(
    buktiId: number,
    decision: "terima" | "tolak",
    reason = "",
  ) {
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;
    if (decision === "terima" && !window.confirm("Approve this payment and create the class?")) return;
    if (decision === "tolak" && (reason.trim().length < 5 || reason.trim().length > 300)) {
      setPaymentsError("The rejection reason must contain 5–300 characters.");
      return;
    }

    setPaymentActionId(buktiId);
    setPaymentsError("");
    setPaymentNotice("");
    try {
      if (decision === "terima") {
        const result = await apiRequest<{ kelas_id: number }>(
          `/admin/bukti/${buktiId}/terima`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: JSON.stringify({}),
          },
        );
        setPaymentNotice(`Payment approved. Class #${result.kelas_id} is ready.`);
      } else {
        await apiRequest(`/admin/bukti/${buktiId}/tolak`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ alasan: reason.trim() }),
        });
        setPaymentNotice("Proof rejected. The customer has been notified.");
      }
      setPaymentProofs((current) => current.filter((proof) => proof.bukti_id !== buktiId));
      setRejectingProofId(null);
      setRejectReason("");
      if (proofPreview?.buktiId === buktiId) setProofPreview(null);
    } catch (requestError) {
      setPaymentsError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update this payment. Please try again.",
      );
    } finally {
      setPaymentActionId(null);
    }
  }

  function toggleCourse(code: string) {
    if (registrationNo !== null) return;
    const removing = selectedCourseCodes.includes(code);
    const nextCodes = removing
      ? selectedCourseCodes.filter((selectedCode) => selectedCode !== code)
      : [...selectedCourseCodes, code];
    setSelectedCourseCodes(nextCodes);
    setCourseChoices((current) => {
      const next = { ...current };
      if (removing) {
        delete next[code];
      } else if (!next[code]) {
        next[code] = {
          tutorNim: null,
          sessionPackageId: null,
          mode: null,
          moduleIds: [],
          slots: [],
          classType: null,
          offlineLocation: "",
        };
      }
      return next;
    });
    if (!nextCodes.includes(scheduleCourseCode)) {
      setScheduleCourseCode(nextCodes[0] ?? "");
    } else if (!scheduleCourseCode && nextCodes.length) {
      setScheduleCourseCode(nextCodes[0]);
    }
    setSelectedDate("");
    setCalendarDays([]);
    setCalendarSlots([]);
  }

  const monthFirst = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  const calendarGridStart = new Date(
    monthFirst.getFullYear(),
    monthFirst.getMonth(),
    1 - monthFirst.getDay(),
  );
  const calendarGridDates = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(calendarGridStart);
    date.setDate(calendarGridStart.getDate() + index);
    return date;
  });
  const todayString = formatDate(new Date());
  const firstBookableDate = new Date();
  firstBookableDate.setDate(firstBookableDate.getDate() + 1);
  const firstBookableDateString = formatDate(firstBookableDate);
  const calendarMonthLabel = calendarMonth.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  const groupedModules = modules.reduce<Record<string, Module[]>>((groups, module) => {
    (groups[module.kode_mk] ??= []).push(module);
    return groups;
  }, {});
  const appMenuItems: AppShellMenuItem[] = user ? [
    { id: "booking", label: "Book a class", icon: "booking", visible: !user.is_admin && !user.is_tutor },
    { id: "registrations", label: "My registrations", icon: "registrations", visible: !user.is_admin && !user.is_tutor },
    {
      id: "attendance",
      label: user.is_admin ? "Attendance review" : user.is_tutor ? "Attendance" : "My attendance",
      icon: "attendance",
      visible: !user.is_admin && !user.is_tutor,
    },
    {
      id: "reviews",
      label: user.is_admin ? "Review moderation" : "My reviews",
      icon: "reviews",
      visible: !user.is_admin && !user.is_tutor,
    },
    {
      id: "modules",
      label: user.is_tutor ? "Tutor desk" : "My modules",
      icon: "modules",
      visible: !user.is_admin || user.is_tutor,
    },
    {
      id: "attendance",
      label: user.is_admin ? "Attendance review" : "Attendance",
      icon: "attendance",
      visible: user.is_admin || user.is_tutor,
    },
    { id: "availability", label: "My availability", icon: "availability", visible: user.is_tutor },
    {
      id: "tutor-profiles",
      label: user.is_admin ? "Tutor profiles" : "My profile",
      icon: "profile",
      visible: user.is_admin || user.is_tutor,
    },
    { id: "calendar", label: "Manage calendar", icon: "calendar", visible: user.is_admin },
    { id: "payments", label: "Payment review", icon: "payments", visible: user.is_admin },
    { id: "referral", label: "Referral codes", icon: "referral", visible: user.is_admin },
    { id: "reviews", label: "Review moderation", icon: "reviews", visible: user.is_admin },
  ] : [];
  const dashboardTitle = !user
    ? ""
    : workspace === "modules"
      ? user.is_tutor ? "Your tutor desk." : "Your learning library."
      : workspace === "registrations"
        ? "Your registrations."
        : workspace === "attendance"
          ? user.is_admin
            ? "Attendance oversight."
            : user.is_tutor ? "Class attendance." : "Your attendance."
          : workspace === "reviews"
            ? user.is_admin ? "Review moderation." : "Your reviews."
            : workspace === "payments"
              ? "Payment verification."
              : workspace === "calendar"
                ? "Calendar management."
                : workspace === "referral"
                  ? "Referral & discount codes."
                        : workspace === "tutor-profiles"
                          ? user.is_admin ? "Tutor profile management." : "Your tutor profile."
                        : workspace === "account-profile"
                          ? "Your profile."
                        : step < 7
                  ? "Plan your learning."
                  : "Your registration is ready.";
  const dashboardDescription = !user
    ? ""
    : workspace === "modules"
      ? user.is_tutor
        ? "Your teaching materials and confirmed classes."
        : "Your paid classes, organized into focused study materials."
      : workspace === "registrations"
        ? "Review every booking, payment deadline, and proof status in one place."
        : workspace === "attendance"
          ? user.is_admin
            ? "Review attendance records across confirmed classes."
            : user.is_tutor
              ? "Record and update attendance for your confirmed sessions."
              : "Check attendance for your class sessions."
          : workspace === "reviews"
            ? user.is_admin
              ? "Approve testimonials before they appear publicly."
              : "Share your learning experience and track its moderation status."
            : workspace === "payments"
              ? "Check each transfer carefully and keep every learner in the loop."
              : workspace === "calendar"
                ? "Close dates when classes cannot be scheduled, and reopen them when available."
                : workspace === "referral"
                  ? "Generate single-use or batch 10% referral codes and track every redemption."
                : workspace === "tutor-profiles"
                  ? user.is_admin
                    ? "View and update a tutor's public profile."
                    : "Keep your tutor introduction and achievements up to date."
                : workspace === "account-profile"
                  ? "Update your personal details, student ID (NIM), study program, email, and WhatsApp number."
                : `Welcome, ${user.nama}. Complete each step to arrange your learning sessions.`;

  return (
    <main
      className={user
        ? `page-shell page-shell-dashboard${user.is_tutor && workspace === "modules" ? " tutor-desk-view" : ""}`
        : showAuthCard
          ? "page-shell page-shell-auth-screen"
          : "page-shell page-shell-ref-landing"}
    >
      {!user && showAuthCard && (
        <header className="topbar auth-screen-topbar">
          <button
            type="button"
            className="ref-back-home-btn"
            onClick={() => setShowAuthCard(false)}
          >
            ← Back
          </button>
        </header>
      )}

      {checkingSession ? (
        <div className="auth-layout">
          <p className="session-check">Checking your session...</p>
        </div>
      ) : user ? (
        <AppShell
          user={user}
          workspace={workspace}
          menuItems={appMenuItems}
          onNavigate={navigateWorkspace}
          onSignOut={signOut}
          title={dashboardTitle}
          description={dashboardDescription}
          logoReplay={logoReplay}
          logoXSpin={logoXSpin}
          onReplayLogo={replayLogo}
          onOpenProfile={openProfileDialog}
          footer={(
            <footer className="page-footer">
              <span>© LOGIX Education</span>
              <span>Making complex topics simple with logix</span>
            </footer>
          )}
        >
        <div className="auth-layout catalog-layout">
          <section className="catalog-panel" aria-labelledby="catalog-title">
            <div className="catalog-content">
              {workspace === "account-profile" ? (
                <section className="catalog-section account-profile-page" aria-labelledby="account-profile-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">ACCOUNT SETTINGS · PERSONAL DETAILS</span>
                      <h2 id="account-profile-title">Edit your profile</h2>
                    </div>
                  </div>
                  <div className="course-table-panel account-profile-panel">
                    <form className="customer-profile-form" onSubmit={(event) => void submitProfileUpdate(event)}>
                      <label>
                        Nama Lengkap
                        <input
                          type="text"
                          required
                          minLength={1}
                          maxLength={100}
                          value={profileForm.nama}
                          onChange={(event) => setProfileForm((current) => ({ ...current, nama: event.target.value }))}
                        />
                      </label>
                      <label>
                        NIM
                        <input
                          type="text"
                          required
                          minLength={1}
                          maxLength={15}
                          value={profileForm.nim}
                          onChange={(event) => setProfileForm((current) => ({ ...current, nim: event.target.value }))}
                        />
                      </label>
                      <label>
                        Program Studi (Prodi)
                        <input
                          type="text"
                          required
                          minLength={1}
                          maxLength={100}
                          value={profileForm.prodi}
                          onChange={(event) => setProfileForm((current) => ({ ...current, prodi: event.target.value }))}
                        />
                      </label>
                      <label>
                        Email
                        <input
                          type="email"
                          required
                          minLength={5}
                          maxLength={100}
                          value={profileForm.email}
                          onChange={(event) => setProfileForm((current) => ({ ...current, email: event.target.value }))}
                        />
                      </label>
                      {(!user.is_tutor || user.is_admin) && (
                        <label>
                          Nomor HP / WhatsApp
                          <input
                            type="tel"
                            maxLength={25}
                            placeholder="08xxxxxxxxxx"
                            value={profileForm.no_hp}
                            onChange={(event) => setProfileForm((current) => ({ ...current, no_hp: event.target.value }))}
                          />
                        </label>
                      )}
                      {profileNotice && <p className="form-message success" role="status">{profileNotice}</p>}
                      {profileError && <p className="form-message error" role="alert">{profileError}</p>}
                      <div className="customer-profile-actions">
                        <button
                          type="submit"
                          className="button-primary"
                          disabled={profileSaving}
                        >
                          {profileSaving ? "Menyimpan..." : "Simpan Perubahan"}
                        </button>
                      </div>
                    </form>
                  </div>
                </section>
              ) : workspace === "tutor-profiles" ? (
                <>
                  {!user.is_admin && (
                    <section className="catalog-section account-profile-page" aria-labelledby="tutor-account-profile-title">
                      <div className="catalog-section-heading">
                        <div>
                          <span className="section-kicker">ACCOUNT SETTINGS · PERSONAL DETAILS</span>
                          <h2 id="tutor-account-profile-title">Edit your account details</h2>
                        </div>
                      </div>
                      <div className="course-table-panel account-profile-panel">
                        <form className="customer-profile-form" onSubmit={(event) => void submitProfileUpdate(event)}>
                          <label>
                            Nama Lengkap
                            <input
                              type="text"
                              required
                              minLength={1}
                              maxLength={100}
                              value={profileForm.nama}
                              onChange={(event) => setProfileForm((current) => ({ ...current, nama: event.target.value }))}
                            />
                          </label>
                          <label>
                            NIM
                            <input
                              type="text"
                              required
                              minLength={1}
                              maxLength={15}
                              value={profileForm.nim}
                              onChange={(event) => setProfileForm((current) => ({ ...current, nim: event.target.value }))}
                            />
                          </label>
                          <label>
                            Program Studi (Prodi)
                            <input
                              type="text"
                              required
                              minLength={1}
                              maxLength={100}
                              value={profileForm.prodi}
                              onChange={(event) => setProfileForm((current) => ({ ...current, prodi: event.target.value }))}
                            />
                          </label>
                          <label>
                            Email
                            <input
                              type="email"
                              required
                              minLength={5}
                              maxLength={100}
                              value={profileForm.email}
                              onChange={(event) => setProfileForm((current) => ({ ...current, email: event.target.value }))}
                            />
                          </label>
                          {profileNotice && <p className="form-message success" role="status">{profileNotice}</p>}
                          {profileError && <p className="form-message error" role="alert">{profileError}</p>}
                          <div className="customer-profile-actions">
                            <button
                              type="submit"
                              className="button-primary"
                              disabled={profileSaving}
                            >
                              {profileSaving ? "Menyimpan..." : "Simpan Perubahan"}
                            </button>
                          </div>
                        </form>
                      </div>
                    </section>
                  )}
                  <TutorProfiles isAdmin={user.is_admin} isTutor={user.is_tutor} />
                </>
              ) : workspace === "booking" && !user.is_admin && !user.is_tutor ? (
                <>
              <nav className="flow-progress" aria-label="Registration steps">
                {FLOW_STEPS.map((label, index) => {
                  const stepNumber = index + 1;
                  return (
                    <span
                      key={label}
                      className={stepNumber === step ? "flow-step current" : stepNumber < step ? "flow-step complete" : "flow-step"}
                      aria-current={stepNumber === step ? "step" : undefined}
                    >
                      <span className="flow-step-number">{stepNumber < step ? "✓" : stepNumber}</span>
                      <span>{label}</span>
                    </span>
                  );
                })}
              </nav>

              {step === 1 && (
                <section className="catalog-section" aria-labelledby="courses-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">STEP 01</span>
                      <h2 id="courses-title">Choose your subjects</h2>
                    </div>
                    <span className="selection-count">{selectedCourseCodes.length} selected</span>
                  </div>
                  {courseError ? (
                    <p className="form-message error" role="alert">{courseError}</p>
                  ) : catalogLoading ? (
                    <p className="catalog-state">Loading available subjects...</p>
                  ) : groupedCourses.length ? (
                    <div className="course-categories-wrap">
                      {groupedCourses.map((group) => (
                        <div key={group.key} className="course-table-panel">
                          <div className="course-table-topbar">
                            <div className="course-table-title-wrap">
                              <h3 className="course-table-title">{group.title}</h3>
                            </div>
                            <span className="course-table-meta">
                              {group.items.length} {group.items.length === 1 ? "subject" : "subjects"} available
                            </span>
                          </div>

                          <div className="course-table-header-row" aria-hidden="true">
                            <span className="col-code">Course Code</span>
                            <span className="col-name">Subject</span>
                            <span className="col-level">Level</span>
                            <span className="col-action">Status</span>
                          </div>

                          <div className="course-table-body" role="group" aria-label={`Available courses for ${group.title}`}>
                            {group.items.map((course) => {
                              const selected = selectedCourseCodes.includes(course.kode_mk);
                              const level = getCourseLevel(course.kode_mk);
                              return (
                                <button
                                  key={course.kode_mk}
                                  className={selected ? "course-table-row selected" : "course-table-row"}
                                  type="button"
                                  role="checkbox"
                                  aria-checked={selected}
                                  onClick={() => toggleCourse(course.kode_mk)}
                                >
                                  <span className="col-code">
                                    <span className="course-code-pill">{course.kode_mk}</span>
                                  </span>
                                  <span className="col-name">
                                    <strong>{course.nama_mk}</strong>
                                  </span>
                                  <span className="col-level">
                                    <span className={level === "PPKU" ? "course-level-badge ppku" : "course-level-badge dept"}>
                                      {level}
                                    </span>
                                  </span>
                                  <span className="col-action">
                                    <span className={selected ? "course-select-pill selected" : "course-select-pill"}>
                                      {selected ? "✓ Selected" : "+ Select"}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="catalog-state">No subjects are available right now.</p>
                  )}
                </section>
              )}

              {step === 2 && (
                <section className="catalog-section" aria-labelledby="tutors-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">STEP 02</span>
                      <h2 id="tutors-title">Choose a tutor for each subject</h2>
                    </div>
                    <span className="selection-count">{selectedCourseCodes.length} subjects</span>
                  </div>
                  {tutorError ? (
                    <p className="form-message error" role="alert">{tutorError}</p>
                  ) : tutorsLoading ? (
                    <p className="catalog-state">Finding available tutors...</p>
                  ) : (
                    <div className="participant-section">
                      {selectedCourseCodes.map((code) => {
                        const course = courses.find((item) => item.kode_mk === code);
                        const courseTutors = tutors.filter((tutor) => tutor.mata_kuliah.includes(code));
                        const choice = courseChoice(code);
                        return (
                          <article className="course-tutor-card" key={code}>
                            <div className="course-tutor-heading">
                              <div>
                                <span className="course-tutor-code">{code}</span>
                                <h3>{course?.nama_mk ?? code}</h3>
                              </div>
                              <span className={choice.tutorNim ? "course-choice-status complete" : "course-choice-status"}>
                                {choice.tutorNim ? "Tutor selected" : "Choose a tutor"}
                              </span>
                            </div>
                            {courseTutors.length ? (
                              <div className="course-tutor-options">
                                {courseTutors.map((tutor) => {
                                  const selected = choice.tutorNim === tutor.nim;
                                  return (
                                    <div
                                      key={tutor.nim}
                                      className={selected ? "tutor-select-card selected" : "tutor-select-card"}
                                      role="button"
                                      tabIndex={0}
                                      aria-pressed={selected}
                                      onClick={() => {
                                        updateCourseChoice(code, (current) => ({
                                          ...current,
                                          tutorNim: selected ? null : tutor.nim,
                                          slots: selected ? [] : current.slots,
                                        }));
                                        setSelectedDate("");
                                        setCalendarDays([]);
                                        setCalendarSlots([]);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                          e.preventDefault();
                                          updateCourseChoice(code, (current) => ({
                                            ...current,
                                            tutorNim: selected ? null : tutor.nim,
                                            slots: selected ? [] : current.slots,
                                          }));
                                          setSelectedDate("");
                                          setCalendarDays([]);
                                          setCalendarSlots([]);
                                        }
                                      }}
                                    >
                                      <div className="tutor-card-main">
                                        <div className="tutor-avatar" aria-hidden="true">
                                          {tutor.foto_url ? (
                                            <img src={apiMediaUrl(tutor.foto_url)} alt="" />
                                          ) : (
                                            tutor.nama.trim().charAt(0).toUpperCase()
                                          )}
                                        </div>
                                        <div className="tutor-card-meta">
                                          <strong>{tutor.nama}</strong>
                                          <span className="tutor-prodi-tag">{tutor.prodi}</span>
                                        </div>
                                      </div>
                                      <div className="tutor-card-footer">
                                        <button
                                          className="tutor-view-profile-btn"
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedTutorProfile(tutor);
                                          }}
                                        >
                                          View Profile ↗
                                        </button>
                                        <span className={selected ? "tutor-status-pill selected" : "tutor-status-pill"}>
                                          {selected ? "✓ Selected" : "+ Select Tutor"}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="catalog-state">No tutor currently teaches this subject.</p>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {step === 3 && (
                <section className="catalog-section" aria-labelledby="package-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">STEP 03</span>
                      <h2 id="package-title">Choose a learning package</h2>
                    </div>
                  </div>
                  {packagesError ? (
                    <p className="form-message error" role="alert">{packagesError}</p>
                  ) : packagesLoading ? (
                    <p className="catalog-state">Loading packages...</p>
                  ) : (
                    <>
                      <div className="class-tier-panel" role="group" aria-label="Choose class format">
                        <div className="class-tier-topbar">
                          <span className="section-kicker">CLASS FORMAT & GROUP SIZE</span>
                          <span className="class-tier-meta">Choose 1-on-1 private tutoring or a group class</span>
                        </div>
                        <div className="class-tier-list">
                          {packageTypes.filter((item) => item.tipe_paket_id <= 4).map((item) => {
                            const selected = selectedPackageTypeId === item.tipe_paket_id;
                            const isPrivate = item.maks_peserta === 1;
                            return (
                              <button
                                key={item.tipe_paket_id}
                                className={selected ? "class-tier-row selected" : "class-tier-row"}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => {
                                  setSelectedPackageTypeId(item.tipe_paket_id);
                                  setExtraParticipants((current) => current.slice(0, item.maks_peserta - 1));
                                }}
                              >
                                <div className="col-tier-badge">
                                  <span className={isPrivate ? "tier-icon-badge private" : "tier-icon-badge group"}>
                                    {renderTierPersonIcons(item.maks_peserta)}
                                  </span>
                                  <div>
                                    <strong>{formatPackageTierName(item.nama_tipe)}</strong>
                                    <small>{isPrivate ? "Personal 1-on-1 tutoring" : `${item.min_peserta}–${item.maks_peserta} students collaborative`}</small>
                                  </div>
                                </div>
                                <div className="col-tier-price">
                                  <span className="tier-price-val">{formatPrice(item.tarif_per_sesi)}</span>
                                  <small>/ session / student</small>
                                </div>
                                <div className="col-tier-action">
                                  <span className={selected ? "tier-select-pill selected" : "tier-select-pill"}>
                                    {selected ? "✓ Selected" : "+ Select"}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {selectedCourseCodes.map((code) => {
                        const course = courses.find((item) => item.kode_mk === code);
                        const choice = courseChoice(code);
                        const selectedSessionPackage = courseSessionPackage(code);
                        const courseModules = moduleCatalog.filter((module) => module.kode_mk === code);
                        return (
                          <div className="subject-config-panel" key={code} aria-labelledby={`package-${code}`}>
                            <div className="subject-config-topbar">
                              <div className="subject-config-title-wrap">
                                <h3 id={`package-${code}`}>{course?.nama_mk ?? code}</h3>
                              </div>
                              <span className="subject-config-meta">
                                {selectedSessionPackage
                                  ? `${selectedSessionPackage.jumlah_sesi} ${selectedSessionPackage.jumlah_sesi === 1 ? "session" : "sessions"} configured`
                                  : "Package not selected"}
                              </span>
                            </div>

                            <div className="subject-config-content">
                              {/* 1. Learning Style Switcher */}
                              <div className="config-section">
                                <div className="config-section-label">
                                  <span>1. LEARNING STYLE</span>
                                  <small>Select curriculum depth for this subject</small>
                                </div>

                                <div className="segmented-mode-bar" role="tablist" aria-label={`Choose learning style for ${course?.nama_mk ?? code}`}>
                                  {([
                                    [
                                      "reguler",
                                      "Regular Mode",
                                      "Regular Mode is designed for students who want to learn at a fast pace. This mode covers up to 2–3 sub-topics.",
                                    ],
                                    [
                                      "paham",
                                      "Focus Mode",
                                      "Focus Mode is designed for students who want to strengthen 1 specific sub-topic. This mode gives you the flexibility to do more practice exercises within 2 hours.",
                                    ],
                                  ] as const).map(([mode, label, description]) => {
                                    const active = choice.mode === mode;
                                    return (
                                      <button
                                        key={mode}
                                        className={active ? "segmented-mode-btn active" : "segmented-mode-btn"}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => chooseSessionMode(code, mode)}
                                      >
                                        <span className="mode-btn-head">
                                          <span className="mode-btn-icon" aria-hidden="true">{mode === "reguler" ? "↗" : "◎"}</span>
                                          <span className="mode-btn-text">{label}</span>
                                          {active && <span className="mode-btn-indicator" aria-hidden="true">✓</span>}
                                        </span>
                                        <span className="mode-btn-desc">{description}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* 2. Session Count Table */}
                              {choice.mode && (
                                <div className="config-section">
                                  <div className="config-section-label">
                                    <span>2. NUMBER OF SESSIONS · {choice.mode === "paham" ? "FOCUS" : "REGULAR"}</span>
                                    <small>Select the total hours of tutoring for this subject</small>
                                  </div>

                                  <div className="session-options-table" role="group" aria-label={`Session packages for ${course?.nama_mk ?? code}`}>
                                    <div className="session-options-header" aria-hidden="true">
                                      <span className="col-opt-count">Sessions</span>
                                      <span className="col-opt-duration">Duration</span>
                                      <span className="col-opt-topics">Study Topics Covered</span>
                                      <span className="col-opt-action">Status</span>
                                    </div>

                                    <div className="session-options-body">
                                      {sessionPackages.filter((item) => item.mode === choice.mode).map((item) => {
                                        const selected = choice.sessionPackageId === item.paket_sesi_id;
                                        const sessionWord = item.jumlah_sesi === 1 ? "Session" : "Sessions";
                                        const totalMins = item.jumlah_sesi * 120;
                                        const hours = totalMins / 60;
                                        return (
                                          <button
                                            key={item.paket_sesi_id}
                                            className={selected ? "session-option-row selected" : "session-option-row"}
                                            type="button"
                                            role="checkbox"
                                            aria-checked={selected}
                                            onClick={() => {
                                              updateCourseChoice(code, (current) => ({
                                                ...current,
                                                sessionPackageId: item.paket_sesi_id,
                                                moduleIds: current.sessionPackageId === item.paket_sesi_id ? current.moduleIds : [],
                                                slots: current.sessionPackageId === item.paket_sesi_id ? current.slots : [],
                                              }));
                                              setFlowError("");
                                            }}
                                          >
                                            <span className="col-opt-count">
                                              <strong>{item.jumlah_sesi} {sessionWord}</strong>
                                            </span>
                                            <span className="col-opt-duration">
                                              {totalMins} mins ({hours} hrs total · 120m/sess)
                                            </span>
                                            <span className="col-opt-topics">
                                              <span className="topics-pill">{item.jumlah_materi} study topics</span>
                                            </span>
                                            <span className="col-opt-action">
                                              <span className={selected ? "session-select-pill selected" : "session-select-pill"}>
                                                {selected ? "✓ Selected" : "+ Select"}
                                              </span>
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  {sessionPackages.every((item) => item.mode !== choice.mode) && (
                                    <p className="catalog-state">No packages are available for this learning style.</p>
                                  )}
                                </div>
                              )}

                              {/* 3. Study Topics Checklist */}
                              {selectedSessionPackage && (
                                <div className="config-section">
                                  <div className="config-section-label-split">
                                    <div>
                                      <span>3. STUDY TOPICS ({choice.moduleIds.length}/{selectedSessionPackage.jumlah_materi} SELECTED)</span>
                                      <small>Choose the exact sub-topics for your sessions</small>
                                    </div>
                                    <span className="selection-count">
                                      {choice.moduleIds.length} / {selectedSessionPackage.jumlah_materi} selected
                                    </span>
                                  </div>

                                  {moduleCatalogError ? (
                                    <p className="form-message error" role="alert">{moduleCatalogError}</p>
                                  ) : moduleCatalogLoading ? (
                                    <p className="catalog-state">Loading study materials...</p>
                                  ) : courseModules.length ? (
                                    <div className="topics-checklist" role="group" aria-label={`Choose study materials for ${course?.nama_mk ?? code}`}>
                                      {courseModules.map((module) => {
                                        const selectedIndex = choice.moduleIds.indexOf(module.modul_id);
                                        const selected = selectedIndex !== -1;
                                        const limitReached = choice.moduleIds.length >= selectedSessionPackage.jumlah_materi;
                                        return (
                                          <button
                                            key={module.modul_id}
                                            className={selected ? "topic-row selected" : "topic-row"}
                                            type="button"
                                            role="checkbox"
                                            aria-checked={selected}
                                            disabled={!selected && limitReached}
                                            onClick={() => toggleModuleSelection(code, module.modul_id)}
                                          >
                                            <span className="col-topic-idx">
                                              {selected ? (
                                                <span className="topic-sess-tag">Session {selectedIndex + 1}</span>
                                              ) : (
                                                <span className="topic-unsel-tag">+</span>
                                              )}
                                            </span>
                                            <span className="col-topic-name">
                                              <strong>{module.sub_materi}</strong>
                                              <small>{module.kode_mk} · {module.nama_mk}</small>
                                            </span>
                                            <span className="col-topic-action">
                                              <span className={selected ? "topic-check-pill selected" : "topic-check-pill"}>
                                                {selected ? "✓ Added" : "+ Add"}
                                              </span>
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <p className="catalog-state">
                                      No study materials are listed for this subject yet. Please contact the LOGIX administrator.
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {selectedPackageTypeId !== null && (
                        <div className="participant-section">
                          <div className="catalog-section-heading">
                            <div>
                              <span className="section-kicker">GROUP DETAILS</span>
                              <h2>Other participants</h2>
                            </div>
                            <span className="selection-count">
                              {extraParticipants.length + 1} participant{extraParticipants.length === 0 ? "" : "s"}
                            </span>
                          </div>
                          {extraParticipants.map((participant, index) => (
                            <div className="participant-card" key={index}>
                              <strong>Participant {index + 2}</strong>
                              <label>Student ID (NIM)
                                <input required value={participant.nim} onChange={(event) => updateParticipant(index, "nim", event.target.value)} />
                              </label>
                              <label>Full name
                                <input required value={participant.nama} onChange={(event) => updateParticipant(index, "nama", event.target.value)} />
                              </label>
                              <label>Degree program
                                <input required value={participant.prodi} onChange={(event) => updateParticipant(index, "prodi", event.target.value)} />
                              </label>
                              <label>Email
                                <input required type="email" value={participant.email} onChange={(event) => updateParticipant(index, "email", event.target.value)} />
                              </label>
                              <button
                                className="text-button"
                                type="button"
                                onClick={() => setExtraParticipants((current) => current.filter((_, position) => position !== index))}
                              >Remove participant</button>
                            </div>
                          ))}
                          {(selectedPackage()?.maks_peserta ?? 1) - 1 > extraParticipants.length && (
                            <button
                              className="button-secondary"
                              type="button"
                              onClick={() => setExtraParticipants((current) => [
                                ...current,
                                { nim: "", nama: "", prodi: "", email: "" },
                              ])}
                            >Add participant</button>
                          )}
                          {renderReferralInput(
                            "referral-step3-input",
                            "Referral codes (optional · 10% OFF per participant seat)",
                          )}
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}

              {step === 4 && (
                <section className="catalog-section" aria-labelledby="schedule-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">STEP 04 · SCHEDULE SESSIONS</span>
                      <h2 id="schedule-title">Choose sessions for your classes</h2>
                    </div>
                    <span className="selection-count">
                      {selectedCourseCodes.reduce((total, code) => total + courseChoice(code).slots.length, 0)} / {selectedCourseCodes.reduce((total, code) => total + (courseSessionPackage(code)?.jumlah_sesi ?? 0), 0)} sessions selected
                    </span>
                  </div>

                  {/* 1. Multiple Different Tutors: Show Tutor Calendar Switcher Cards */}
                  {tutorScheduleGroups.length > 1 && (
                    <div className="tutor-calendar-switcher" role="tablist" aria-label="Select tutor calendar">
                      {tutorScheduleGroups.map((group, idx) => {
                        const isActive = group.tutorNim === effectiveActiveTutorNim;
                        return (
                          <button
                            key={group.tutorNim}
                            id={`tutor-tab-${group.tutorNim}`}
                            className={[
                              "tutor-calendar-tab-card",
                              isActive ? "active" : "",
                              group.isComplete ? "complete" : "",
                            ].filter(Boolean).join(" ")}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() => {
                              setActiveTutorNim(group.tutorNim);
                              setSelectedDate("");
                              setSelectedStartTime("");
                              setCalendarError("");
                            }}
                          >
                            <div className="tutor-tab-card-top">
                              <span className="tutor-tab-step-badge">
                                {group.isComplete ? "✓ Complete" : `Tutor ${idx + 1} of ${tutorScheduleGroups.length}`}
                              </span>
                              <span className="tutor-tab-progress-count">
                                {group.totalSelectedSessions}/{group.totalRequiredSessions}
                              </span>
                            </div>
                            <strong className="tutor-tab-name">{group.tutorName}</strong>
                            <span className="tutor-tab-courses">
                              {group.courses.map((c) => `${c.name} (${c.requiredSessions} ses)`).join(" · ")}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 2. Same Tutor for Multiple Subjects: Unified Continuity Notice */}
                  {tutorScheduleGroups.length === 1 && currentTutorGroup && currentTutorGroup.courses.length > 1 && (
                    <div className="same-tutor-notice-banner">
                      <div className="same-tutor-icon">✓</div>
                      <div>
                        <strong>Same Tutor for All Subjects ({currentTutorGroup.tutorName})</strong>
                        <p>
                          You can schedule all {currentTutorGroup.totalRequiredSessions} sessions seamlessly on this single calendar
                          ({currentTutorGroup.courses.map((c) => `${c.name}: ${c.requiredSessions} sessions`).join(", ")}).
                          Your sessions will be automatically assigned across your subjects.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Summary Bar for currently active tutor */}
                  {currentTutorGroup && (
                    <div className="schedule-course-summary">
                      <span className="schedule-summary-icon" aria-hidden="true">◷</span>
                      <p>
                        <strong>{currentTutorGroup.tutorName}&apos;s Availability Calendar</strong>
                        <span>
                          Teaching: {currentTutorGroup.courses.map((c) => `${c.name} (${c.requiredSessions} sessions)`).join(", ")} ·
                          {" "}{currentGroupSlots.length} of {currentTutorGroup.totalRequiredSessions} sessions selected.
                          {" "}Each session lasts two hours.
                        </span>
                      </p>
                    </div>
                  )}

                  {flowError && <p className="form-message error" role="alert">{flowError}</p>}
                  {calendarError && <p className="form-message error" role="alert">{calendarError}</p>}

                  {/* Calendar Board */}
                  <div className="calendar-board">
                    <div className="calendar-board-main">
                      <div className="calendar-month">
                        <h3>{calendarMonthLabel}</h3>
                        <div className="calendar-controls">
                          <button
                            type="button"
                            className="button-secondary calendar-today"
                            onClick={() => {
                              setCalendarMonth(new Date(firstBookableDate.getFullYear(), firstBookableDate.getMonth(), 1));
                              setSelectedDate(firstBookableDateString);
                            }}
                          >
                            Tomorrow
                          </button>
                          <button
                            type="button"
                            className="button-secondary calendar-arrow"
                            aria-label="Previous month"
                            disabled={calendarMonth.getFullYear() === new Date().getFullYear()
                              && calendarMonth.getMonth() <= new Date().getMonth()}
                            onClick={() => {
                              setCalendarMonth((month) => new Date(month.getFullYear(), month.getMonth() - 1, 1));
                              setSelectedDate("");
                            }}
                          >
                            ‹
                          </button>
                          <button
                            type="button"
                            className="button-secondary calendar-arrow"
                            aria-label="Next month"
                            onClick={() => {
                              setCalendarMonth((month) => new Date(month.getFullYear(), month.getMonth() + 1, 1));
                              setSelectedDate("");
                            }}
                          >
                            ›
                          </button>
                        </div>
                      </div>

                      <div className="month-calendar" role="grid" aria-label={`Tutor availability for ${calendarMonthLabel}`}>
                        {WEEKDAYS.map((day) => (
                          <div className="calendar-weekday" role="columnheader" key={day}>{day}</div>
                        ))}
                        {calendarGridDates.map((date) => {
                          const dateString = formatDate(date);
                          const inMonth = date.getMonth() === calendarMonth.getMonth();
                          const calendarDay = calendarDays.find((day) => day.tanggal === dateString);
                          const available = (calendarDay?.slot_bebas ?? 0) > 0;
                          const bookedRanges = calendarDay?.rentang_terbooking ?? [];
                          const blockedRanges = (calendarDay?.rentang_libur ?? []).map((r) => ({
                            awal: r.awal,
                            akhir: r.akhir,
                            status: "libur" as const,
                          }));
                          const allDayEntries = [...bookedRanges, ...blockedRanges].sort((a, b) =>
                            a.awal.localeCompare(b.awal),
                          );
                          const isFullDayBlocked = Boolean(
                            calendarDay?.hari_ditutup_admin || calendarDay?.ditutup_seharian,
                          );
                          const hasSelectedForCurrentTutor = currentGroupSlots.some((s) => s.tanggal === dateString);

                          return (
                            <button
                              key={dateString}
                              className={[
                                "calendar-day",
                                inMonth ? "" : "outside-month",
                                selectedDate === dateString ? "selected" : "",
                                dateString === todayString ? "today" : "",
                                isFullDayBlocked ? "availability-day-blocked" : "",
                                hasSelectedForCurrentTutor ? "has-selected-slot" : "",
                              ].filter(Boolean).join(" ")}
                              type="button"
                              role="gridcell"
                              aria-label={`${date.toLocaleDateString("en-US", { dateStyle: "full" })}${available ? ", available for booking" : ", unavailable"}${bookedRanges.length ? `, ${bookedRanges.length} reserved sessions` : ""}`}
                              aria-pressed={selectedDate === dateString}
                              disabled={!inMonth || dateString < firstBookableDateString || !available || calendarDaysLoading}
                              onClick={() => {
                                setSelectedDate(dateString);
                                setCalendarError("");
                              }}
                            >
                              <span className="calendar-day-number">{date.getDate()}</span>
                              {calendarDaysLoading ? (
                                <span className="calendar-loading-mark" aria-hidden="true" />
                              ) : (
                                <>
                                  {calendarDay?.hari_ditutup_admin && (
                                    <span className="calendar-day-status">Admin closed</span>
                                  )}
                                  {!calendarDay?.hari_ditutup_admin && calendarDay?.ditutup_seharian && (
                                    <span className="calendar-day-status">Blocked</span>
                                  )}
                                  {!calendarDay?.ditutup_seharian && allDayEntries.slice(0, 2).map((range) => (
                                    <span
                                      className={`calendar-availability-chip availability-time-${range.status}`}
                                      key={`${range.awal}-${range.akhir}-${range.status}`}
                                      title={
                                        range.status === "ditahan"
                                          ? "Waiting for payment"
                                          : range.status === "terpakai"
                                            ? "Booked class"
                                            : "Blocked time"
                                      }
                                    >
                                      {range.awal.slice(0, 5)}–{range.akhir.slice(0, 5)}
                                    </span>
                                  ))}
                                  {!calendarDay?.ditutup_seharian && allDayEntries.length > 2 && (
                                    <small className="calendar-booking-more">
                                      +{allDayEntries.length - 2} more
                                    </small>
                                  )}
                                  {hasSelectedForCurrentTutor && (
                                    <span className="calendar-your-slot-badge">
                                      Selected
                                    </span>
                                  )}
                                </>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <aside className="calendar-side-panel" aria-label="Availability calendar guide">
                      <h3>Calendar guide</h3>
                      <ul className="calendar-legend">
                        <li><span className="calendar-legend-swatch booked" /> Booked class</li>
                        <li><span className="calendar-legend-swatch pending" /> Pending payment</li>
                        <li><span className="calendar-legend-swatch blocked" /> Blocked / unavailable</li>
                        <li><span className="calendar-legend-swatch selected" /> Selected date</li>
                        <li><span className="calendar-legend-swatch today" /> Today</li>
                      </ul>
                      <p>Booked, pending, and blocked hours are shown in each date. Select an available date to choose a time.</p>
                    </aside>
                  </div>

                  {calendarDaysLoading && <p className="catalog-state">Loading tutor availability...</p>}
                  {!calendarDaysLoading && !calendarError && calendarDays.length === 0 && (
                    <p className="catalog-state">No availability is listed for this month.</p>
                  )}

                  {/* Slot Time Picker */}
                  {selectedDate && currentTutorGroup && (
                    <div className="slot-section">
                      <h3>Choose a two-hour session for {new Date(`${selectedDate}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "long" })}</h3>
                      {slotsLoading ? (
                        <p className="catalog-state">Loading time slots...</p>
                      ) : calendarSlots.filter((slot) => slot.status === "tersedia").length ? (
                        <>
                          {(() => {
                            const availableSlots = calendarSlots
                              .filter((slot) => slot.status === "tersedia")
                              .filter((slot) => slot.waktu_mulai.slice(0, 5) >= "08:00" && slot.waktu_mulai.slice(0, 5) <= "20:00");

                            const getReason = (slot: CalendarSlot) => {
                              const startMinute = Number(slot.waktu_mulai.slice(0, 2)) * 60 + Number(slot.waktu_mulai.slice(3, 5));
                              const sameDaySlots = currentGroupSlots.filter((item) => item.tanggal === selectedDate);
                              const otherTutorsSlots = tutorScheduleGroups
                                .filter((g) => g.tutorNim !== currentTutorGroup.tutorNim)
                                .flatMap((g) => g.courses.flatMap((c) => courseChoice(c.code).slots));
                              const otherTutorsSameDay = otherTutorsSlots.filter((item) => item.tanggal === selectedDate);

                              if (currentGroupSlots.length >= currentTutorGroup.totalRequiredSessions) {
                                return "all sessions for this tutor chosen";
                              }
                              if (sameDaySlots.some((item) => {
                                const otherStart = Number(item.jam_mulai.slice(0, 2)) * 60 + Number(item.jam_mulai.slice(3, 5));
                                return Math.abs(startMinute - otherStart) < 120;
                              })) {
                                return "overlaps another session with this tutor";
                              }
                              if (sameDaySlots.length >= 2) {
                                return "daily limit reached for this tutor (max 2 sessions/day)";
                              }
                              if (otherTutorsSameDay.some((item) => {
                                const otherStart = Number(item.jam_mulai.slice(0, 2)) * 60 + Number(item.jam_mulai.slice(3, 5));
                                return Math.abs(startMinute - otherStart) < 120;
                              })) {
                                return "overlaps another session with another tutor";
                              }
                              return "";
                            };

                            const validStartTime = /^\d{2}:\d{2}$/.test(selectedStartTime);
                            const chosenSlot = validStartTime
                              ? availableSlots.find((slot) => slot.waktu_mulai.slice(0, 5) === selectedStartTime)
                              : undefined;
                            const endTime = validStartTime ? addHoursToTime(selectedStartTime, 2) : "";

                            const getSelectedTimeReason = () => {
                              if (!selectedStartTime) return "";
                              if (!validStartTime) return "";
                              const [hours, minutes] = selectedStartTime.split(":").map(Number);
                              if (hours > 23 || minutes > 59) return "Enter a valid 24-hour time from 00:00 to 23:59.";
                              const startMinute = hours * 60 + minutes;
                              if (startMinute < 8 * 60 || startMinute > 20 * 60) {
                                return "A two-hour session must start between 08:00 and 20:00 and end by 22:00.";
                              }
                              if (!chosenSlot) return "This start time is unavailable. Choose a time within the tutor's availability.";
                              return getReason(chosenSlot);
                            };
                            const selectedTimeReason = getSelectedTimeReason();

                            return (
                              <>
                                {availableSlots.length ? (
                                  <div className="session-time-entry">
                                    <label className="session-time-start">
                                      Start
                                      <span className="session-time-picker">
                                        <select
                                          value={selectedStartTime.slice(0, 2)}
                                          aria-label="Start hour, 24-hour clock"
                                          aria-describedby="session-start-help"
                                          onChange={(event) => {
                                            const minutes = validStartTime ? selectedStartTime.slice(3, 5) : "";
                                            setSelectedStartTime(event.target.value
                                              ? `${event.target.value}:${minutes}`
                                              : "");
                                          }}
                                        >
                                          <option value="">HH</option>
                                          {Array.from({ length: 24 }, (_, hour) => {
                                            const value = String(hour).padStart(2, "0");
                                            return <option value={value} key={value}>{value}</option>;
                                          })}
                                        </select>
                                        <span aria-hidden="true">:</span>
                                        <select
                                          value={validStartTime ? selectedStartTime.slice(3, 5) : ""}
                                          aria-label="Start minute"
                                          aria-describedby="session-start-help"
                                          onChange={(event) => {
                                            const hours = selectedStartTime.slice(0, 2);
                                            setSelectedStartTime(hours && event.target.value
                                              ? `${hours}:${event.target.value}`
                                              : "");
                                          }}
                                        >
                                          <option value="">MM</option>
                                          {Array.from({ length: 60 }, (_, minute) => {
                                            const value = String(minute).padStart(2, "0");
                                            return <option value={value} key={value}>{value}</option>;
                                          })}
                                        </select>
                                      </span>
                                      <small
                                        id="session-start-help"
                                        aria-hidden={Boolean(selectedStartTime)}
                                        className={selectedStartTime ? "session-end-help-hidden" : ""}
                                      >
                                        Choose a time (24-hour clock, 08:00–20:00)
                                      </small>
                                    </label>
                                    <span className="session-time-separator">to</span>
                                    <label className="session-time-until">
                                      Until
                                      <input
                                        type="text"
                                        readOnly
                                        value={endTime ? formatClockTime(endTime) : "--:--"}
                                        aria-describedby="session-end-help"
                                        className={endTime ? "session-end-filled" : ""}
                                      />
                                      <small
                                        id="session-end-help"
                                        aria-hidden={Boolean(endTime)}
                                        className={endTime ? "session-end-help-hidden" : ""}
                                      >
                                        Automatically 2 hours after the start time
                                      </small>
                                    </label>
                                    <button
                                      className="button-primary session-add-button"
                                      type="button"
                                      disabled={!chosenSlot || Boolean(selectedTimeReason)}
                                      onClick={() => {
                                        toggleSlotForCurrentGroup(selectedDate, selectedStartTime);
                                        setSelectedStartTime("");
                                      }}
                                    >
                                      Add session
                                    </button>
                                    {selectedTimeReason && (
                                      <p id="session-time-feedback" className="session-time-feedback" role="status">
                                        {selectedTimeReason}
                                      </p>
                                    )}
                                  </div>
                                ) : (
                                  <p className="catalog-state">No two-hour sessions are available between 08:00 and 20:00.</p>
                                )}
                              </>
                            );
                          })()}
                        </>
                      ) : (
                        !slotsLoading && <p className="catalog-state">No two-hour sessions are available on this date.</p>
                      )}
                    </div>
                  )}

                  {/* Next Tutor Guide Banner (if current tutor is complete and another tutor is waiting) */}
                  {(() => {
                    const nextIncomplete = tutorScheduleGroups.find(
                      (g) => !g.isComplete && g.tutorNim !== effectiveActiveTutorNim,
                    );
                    if (currentTutorGroup?.isComplete && nextIncomplete) {
                      return (
                        <div className="next-tutor-guide-banner">
                          <div className="next-tutor-guide-content">
                            <span className="next-tutor-check">✓</span>
                            <div>
                              <strong>Schedule for {currentTutorGroup.tutorName} is complete!</strong>
                              <p>Now choose the session schedule for <strong>{nextIncomplete.tutorName}</strong> ({nextIncomplete.courses.map((c) => c.name).join(", ")}).</p>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="button-primary next-tutor-action-btn"
                            onClick={() => {
                              setActiveTutorNim(nextIncomplete.tutorNim);
                              setSelectedDate("");
                              setSelectedStartTime("");
                            }}
                          >
                            Schedule {nextIncomplete.tutorName} →
                          </button>
                        </div>
                      );
                    }
                    if (tutorScheduleGroups.length > 0 && tutorScheduleGroups.every((g) => g.isComplete)) {
                      return (
                        <div className="all-schedules-complete-banner">
                          <span className="complete-star">★</span>
                          <div>
                            <strong>All sessions scheduled!</strong>
                            <p>You have scheduled all sessions across all subjects and tutors. Click Continue below to choose class formats.</p>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {/* Selected sessions count and list */}
                  {currentTutorGroup && (
                    <div className="selected-sessions-block">
                      <p className="selected-session-count">
                        <strong>{currentGroupSlots.length} of {currentTutorGroup.totalRequiredSessions}</strong> sessions chosen for {currentTutorGroup.tutorName}
                      </p>

                      {currentGroupSlots.length > 0 && (
                        <ul className="selected-slot-list">
                          {(() => {
                            return currentTutorGroup.courses.flatMap((courseItem) => {
                              const slotsForCourse = courseChoice(courseItem.code).slots;
                              return slotsForCourse.map((slot) => {
                                const slotDetails = calendarSlots.find((item) => item.waktu_mulai === slot.jam_mulai);
                                const endTime = slotDetails?.waktu_selesai ?? addHoursToTime(slot.jam_mulai, 2);
                                return (
                                  <li key={`${courseItem.code}-${slot.tanggal}-${slot.jam_mulai}`}>
                                    <div className="selected-slot-info">
                                      <span className="slot-course-badge">{courseItem.name}</span>
                                      <span className="slot-datetime">
                                        {new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })}
                                        {" · "}{formatClockTime(slot.jam_mulai)}–{formatClockTime(endTime)}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      className="text-button"
                                      onClick={() => toggleSlotForCurrentGroup(slot.tanggal, slot.jam_mulai)}
                                    >
                                      Remove
                                    </button>
                                  </li>
                                );
                              });
                            });
                          })()}
                        </ul>
                      )}
                    </div>
                  )}
                </section>
              )}

              {step === 5 && (
                <section className="catalog-section" aria-labelledby="class-format-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">STEP 05</span>
                      <h2 id="class-format-title">Choose a class format for each subject</h2>
                    </div>
                    <span className="selection-count">{selectedCourseCodes.length} subjects</span>
                  </div>
                  <p className="catalog-state">
                    Online links are added by the admin after payment. Offline locations are tentative and may be adjusted to suit conditions.
                  </p>
                  <div className="class-format-list">
                    {selectedCourseCodes.map((code) => {
                      const course = courses.find((item) => item.kode_mk === code);
                      const choice = courseChoice(code);
                      const typeId = `class-format-${code}`;
                      const locationId = `class-location-${code}`;
                      return (
                        <article className="class-format-card" key={code}>
                          <div className="class-format-card-heading">
                            <div>
                              <span className="course-tutor-code">{code}</span>
                              <h3>{course?.nama_mk ?? code}</h3>
                            </div>
                            <span className="class-format-badge">
                              {choice.classType === "online" ? "ONLINE" : choice.classType === "offline" ? "OFFLINE" : "CHOOSE FORMAT"}
                            </span>
                          </div>
                          <div className="class-format-fields">
                            <label htmlFor={typeId}>
                              Class format
                              <select
                                id={typeId}
                                value={choice.classType ?? ""}
                                disabled={registrationNo !== null}
                                onChange={(event) => {
                                  const classType = event.target.value === "online" || event.target.value === "offline"
                                    ? event.target.value
                                    : null;
                                  updateCourseChoice(code, (current) => ({
                                    ...current,
                                    classType,
                                    offlineLocation: classType === "offline" ? current.offlineLocation : "",
                                  }));
                                  setFlowError("");
                                }}
                              >
                                <option value="">Select online or offline</option>
                                <option value="online">Online · Zoom link shared on LOGIX</option>
                                <option value="offline">Offline · choose a tentative location</option>
                              </select>
                            </label>
                            {choice.classType === "offline" && (
                              <label htmlFor={locationId}>
                                Preferred location
                                <select
                                  id={locationId}
                                  value={choice.offlineLocation}
                                  disabled={registrationNo !== null}
                                  onChange={(event) => {
                                    const location = OFFLINE_LOCATIONS.find((item) => item === event.target.value);
                                    updateCourseChoice(code, (current) => ({
                                      ...current,
                                      offlineLocation: location ?? "",
                                    }));
                                  }}
                                >
                                  <option value="">Select a location</option>
                                  {OFFLINE_LOCATIONS.map((location) => (
                                    <option key={location} value={location}>{location}</option>
                                  ))}
                                </select>
                                <small>Location is tentative and may be adjusted by the admin.</small>
                              </label>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  <div className="booking-summary-card" aria-label="Order summary and referral discount">
                    <div className="booking-summary-header">
                      <div>
                        <span className="section-kicker">PURCHASE SUMMARY</span>
                        <h3>Price &amp; referral discount</h3>
                      </div>
                      <span className="selection-count">
                        {totalSelectedSessions} sessions · {participantCount} {participantCount === 1 ? "student" : "students"}
                      </span>
                    </div>
                    {renderReferralInput(
                      "referral-step5-input",
                      "Have 10% referral codes from you or your groupmates?",
                    )}
                    <div className="booking-price-rows">
                      <div className="booking-price-row">
                        <span>Original total</span>
                        <strong>{formatPrice(estimatedOriginalTotal)}</strong>
                      </div>
                      {appliedReferralsCapped.length > 0 && (
                        <div className="booking-price-row discount">
                          <span>
                            Referral discount ({appliedReferralsCapped.length}/{participantCount}{" "}
                            {participantCount === 1 ? "seat" : "seats"} · {appliedReferralsCapped.map((item) => item.kode).join(", ")})
                          </span>
                          <strong>-{formatPrice(estimatedDiscountAmount)}</strong>
                        </div>
                      )}
                      <div className="booking-price-row total">
                        <span>Total due</span>
                        <strong>{formatPrice(estimatedFinalTotal)}</strong>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {step === 6 && (
                <section className="catalog-section" aria-labelledby="review-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">STEP 06</span>
                      <h2 id="review-title">Review your registration</h2>
                    </div>
                  </div>
                  <div className="review-card">
                    <div><span>Subjects</span><strong>{courses.filter((course) => selectedCourseCodes.includes(course.kode_mk)).map((course) => course.nama_mk).join(", ")}</strong></div>
                    <div>
                      <span>Tutor, package, and materials by subject</span>
                      <strong>{selectedCourseCodes.map((code) => {
                        const course = courses.find((item) => item.kode_mk === code);
                        const choice = courseChoice(code);
                        const sessionPackage = courseSessionPackage(code);
                        const tutor = tutors.find((item) => item.nim === choice.tutorNim);
                        const materials = choice.moduleIds.map((moduleId, index) => {
                          const module = moduleCatalog.find((item) => item.modul_id === moduleId);
                          return `Session ${materialSessionNumber(code, index)}: ${module?.sub_materi ?? moduleId}`;
                        });
                        const classFormat = choice.classType === "online"
                          ? "Online"
                          : choice.classType === "offline"
                            ? `Offline · ${choice.offlineLocation || "location not selected"}`
                            : "format not selected";
                        const sessionMode = sessionPackage
                          ? SESSION_MODE_LABELS[sessionPackage.mode] ?? sessionPackage.mode
                          : "—";
                        return `${course?.nama_mk ?? code}: ${tutor?.nama ?? "—"} · ${sessionPackage?.jumlah_sesi ?? 0} sessions (${sessionMode}) · ${classFormat} · ${materials.join(", ")}`;
                      }).join(" | ")}</strong>
                    </div>
                    <div><span>Group package</span><strong>{selectedPackage() ? formatPackageTierName(selectedPackage()!.nama_tipe) : ""}</strong></div>
                    <div><span>Participants</span><strong>{extraParticipants.length + 1} participant{extraParticipants.length === 0 ? "" : "s"}</strong></div>
                    <div>
                      <span>Schedules by subject</span>
                      <strong>{selectedCourseCodes.map((code) => {
                        const name = courses.find((course) => course.kode_mk === code)?.nama_mk ?? code;
                        const schedules = courseChoice(code).slots.map((slot) =>
                          `${new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })} ${slot.jam_mulai.slice(0, 5)}`,
                        );
                        return `${name}: ${schedules.join(", ")}`;
                      }).join(" | ")}</strong>
                    </div>
                    {Number(registration?.harga_awal ?? 0) > Number(registration?.harga_final ?? 0) && (
                      <>
                        <div>
                          <span>Original total</span>
                          <strong className="price-strikethrough">
                            {formatPrice(Number(registration?.harga_awal ?? 0))}
                          </strong>
                        </div>
                        <div className="review-discount-row">
                          <span>
                            Referral discount{(() => {
                              const codes = (registration?.kode_referrals as ReferralAttachment[] | undefined)
                                ?.map((item) => item.kode)
                                .join(", ") || (registration?.kode_referral ? String(registration.kode_referral) : "");
                              return codes ? ` (${codes})` : "";
                            })()}
                          </span>
                          <strong>
                            -{formatPrice(Number(registration?.harga_awal ?? 0) - Number(registration?.harga_final ?? 0))}
                          </strong>
                        </div>
                      </>
                    )}
                    <div className="review-total">
                      <span>Final total</span>
                      <strong>{formatPrice(Number(registration?.harga_final ?? 0))}</strong>
                    </div>
                  </div>
                  <p className="catalog-state">
                    Registration {formatStatus(String(registration?.status ?? "menunggu_pembayaran"))}.
                    {" "}Payment deadline: {registration?.batas_bayar
                      ? formatDateTime(String(registration.batas_bayar))
                      : "check with the admin"}.
                    {" "}Your selected schedule is held while you complete payment.
                  </p>
                </section>
              )}

              {step === 7 && (
                <section className="catalog-section payment-catalog-section" aria-labelledby="payment-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">STEP 07 · REGISTRATION #{registrationNo}</span>
                      <h2 id="payment-title">Payment & Confirmation</h2>
                    </div>
                  </div>

                  <div className="payment-checkout-layout">
                    {/* Left Column: Summary, Instructions, and Proof Upload */}
                    <div className="payment-details-column">
                      {registration && (
                        <div className="payment-bill-card">
                          <div className="payment-bill-header">
                            <div>
                              <span className="payment-bill-kicker">TOTAL AMOUNT DUE</span>
                              <div className="payment-bill-amount">
                                {formatPrice(Number(registration.harga_final ?? 0))}
                              </div>
                              {Number(registration.harga_awal ?? 0) > Number(registration.harga_final ?? 0) && (
                                <div className="payment-bill-discount-note">
                                  <span className="price-strikethrough">
                                    {formatPrice(Number(registration.harga_awal ?? 0))}
                                  </span>
                                  <span>
                                    Saved {formatPrice(Number(registration.harga_awal ?? 0) - Number(registration.harga_final ?? 0))}
                                    {(() => {
                                      const codes = (registration.kode_referrals as ReferralAttachment[] | undefined)
                                        ?.map((item) => item.kode)
                                        .join(", ") || (registration.kode_referral ? String(registration.kode_referral) : "");
                                      return codes ? ` with ${codes}` : "";
                                    })()}
                                  </span>
                                </div>
                              )}
                            </div>
                            <span className="payment-status-badge awaiting">
                              <span className="status-dot"></span>
                              {paymentReceiptId ? "Waiting for verification" : formatStatus(String(registration.status ?? "menunggu_pembayaran"))}
                            </span>
                          </div>

                          <div className="payment-bill-meta-grid">
                            <div className="payment-meta-box">
                              <span className="payment-meta-label">Registration No</span>
                              <strong className="payment-meta-value">#{registrationNo}</strong>
                            </div>
                            <div className="payment-meta-box">
                              <span className="payment-meta-label">Payment Deadline</span>
                              <strong className="payment-meta-value deadline">
                                {registration.batas_bayar ? formatDateTime(String(registration.batas_bayar)) : "Check with admin"}
                              </strong>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="payment-guide-box">
                        <span className="payment-guide-heading">How to Complete Your Payment</span>
                        <div className="payment-steps-timeline">
                          <div className="payment-timeline-step">
                            <span className="step-circle">1</span>
                            <div>
                              <strong>Scan QRIS Code</strong>
                              <p>Open BCA, Mandiri, BRI, BNI, GoPay, OVO, Dana, or ShopeePay and scan the code.</p>
                            </div>
                          </div>
                          <div className="payment-timeline-step">
                            <span className="step-circle">2</span>
                            <div>
                              <strong>Confirm exact total amount</strong>
                              <p>Verify merchant is <strong>LOGIX EDUCATION</strong> and amount matches {formatPrice(Number(registration?.harga_final ?? 0))}.</p>
                            </div>
                          </div>
                          <div className="payment-timeline-step">
                            <span className="step-circle">3</span>
                            <div>
                              <strong>Upload transfer receipt</strong>
                              <p>Attach your transfer confirmation below. Class schedule is held while awaiting admin verification.</p>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="payment-upload-card">
                        {paymentReceiptId ? (
                          <div className="payment-proof-received-box" role="status">
                            <div className="proof-received-icon">✓</div>
                            <div className="proof-received-content">
                              <h4>Payment Proof Received</h4>
                              <p>
                                Reference <strong>#{paymentReceiptId}</strong> has been saved. Our academic administration is currently verifying your transfer.
                              </p>
                              <span className="proof-verified-pill">Pending Admin Approval</span>
                            </div>
                          </div>
                        ) : (
                          <form className="payment-form-v2" onSubmit={uploadPaymentProof}>
                            <div className="payment-form-v2-header">
                              <h4>Upload Transfer Proof</h4>
                              <span className="payment-file-hint">JPG, PNG, or PDF · max 5 MB</span>
                            </div>

                            <label className={`checkout-file-dropzone ${receiptFile ? "has-file" : ""}`}>
                              <input
                                name="file"
                                type="file"
                                accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                                required
                                className="dropzone-hidden-input"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) setReceiptFile(f);
                                }}
                              />
                              {receiptFile ? (
                                <div className="dropzone-active-content">
                                  <div className="dropzone-file-icon">📄</div>
                                  <div className="dropzone-meta">
                                    <span className="dropzone-filename">{receiptFile.name}</span>
                                    <span className="dropzone-filesize">{(receiptFile.size / 1024).toFixed(1)} KB</span>
                                  </div>
                                  <span className="dropzone-action-pill">Change file</span>
                                </div>
                              ) : (
                                <div className="dropzone-idle-content">
                                  <svg className="dropzone-svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                    <polyline points="17 8 12 3 7 8"></polyline>
                                    <line x1="12" y1="3" x2="12" y2="15"></line>
                                  </svg>
                                  <div className="dropzone-cta">
                                    <strong>Click or drag receipt here to upload</strong>
                                    <span>Supports photos or PDF receipts</span>
                                  </div>
                                </div>
                              )}
                            </label>

                            <button className="button-primary checkout-submit-btn" type="submit" disabled={busy || !receiptFile}>
                              {busy ? "Uploading receipt..." : "Submit Payment Proof →"}
                            </button>
                          </form>
                        )}
                      </div>
                    </div>

                    {/* Right Column: QRIS Checkout Panel */}
                    <div className="payment-qr-column">
                      <div className="qris-card-v2">
                        <div className="qris-card-v2-header">
                          <div>
                            <span className="qris-v2-kicker">QUICK PAYMENT</span>
                            <strong className="qris-v2-brand">QRIS</strong>
                          </div>
                          <span className="qris-v2-merchant">LOGIX EDUCATION</span>
                        </div>

                        <div className="qris-v2-frame">
                          <img
                            className="qris-v2-image"
                            src="/logix-qris.jpeg"
                            alt="QRIS payment code for LOGIX Education"
                          />
                          <span className="qris-v2-caption">Scan with any e-wallet or banking app</span>
                        </div>

                        <div className="qris-v2-wallets">
                          <span className="wallets-title">Compatible with:</span>
                          <div className="wallets-grid">
                            <span>BCA</span>
                            <span>Mandiri</span>
                            <span>BRI</span>
                            <span>BNI</span>
                            <span>GoPay</span>
                            <span>OVO</span>
                            <span>Dana</span>
                            <span>ShopeePay</span>
                          </div>
                        </div>

                        <a
                          className="qris-v2-download"
                          href="/logix-qris.jpeg"
                          download="LOGIX-QRIS-Payment.jpeg"
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                            <polyline points="7 10 12 15 17 10"></polyline>
                            <line x1="12" y1="15" x2="12" y2="3"></line>
                          </svg>
                          Save QR Code Image
                        </a>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {flowError && step !== 4 && <p className="form-message error" role="alert">{flowError}</p>}

              {step < 7 && (
                <div className="flow-actions">
                  {step > 1 && (
                    <button className="button-secondary" type="button" onClick={() => { setFlowError(""); setStep((current) => current - 1); }}>
                      Back
                    </button>
                  )}
                  {step < 5 ? (
                    <button className="button-primary" type="button" onClick={nextStep}>
                      Continue <span aria-hidden="true">→</span>
                    </button>
                  ) : step === 5 ? (
                    <button className="button-primary" type="button" disabled={busy} onClick={submitRegistration}>
                      {busy
                        ? "Submitting..."
                        : registrationNo !== null
                          ? "Retry schedule submission"
                          : "Submit registration & review"}
                      {!busy && <span aria-hidden="true">→</span>}
                    </button>
                  ) : (
                    <button className="button-primary" type="button" onClick={() => setStep(7)}>
                      Continue to payment <span aria-hidden="true">→</span>
                    </button>
                  )}
                </div>
              )}
                </>
              ) : workspace === "modules" ? (
                <section
                  className={user.is_tutor
                    ? "catalog-section learning-library tutor-desk"
                    : "catalog-section learning-library"}
                  aria-labelledby="modules-title"
                >
                  {!user.is_tutor && (
                    <section className="tutor-class-section" aria-labelledby="my-classes-title">
                      <div className="catalog-section-heading">
                        <div>
                          <span className="section-kicker">CLASS DETAILS</span>
                          <h2 id="my-classes-title">Your confirmed classes</h2>
                        </div>
                      </div>
                      {customerRegistrationsError ? (
                        <p className="form-message error" role="alert">{customerRegistrationsError}</p>
                      ) : customerRegistrationsLoading ? (
                        <p className="catalog-state">Loading your class details...</p>
                      ) : customerRegistrations.some((item) => ["lunas", "selesai"].includes(item.status)) ? (
                        <div className="payment-proof-grid">
                          {customerRegistrations
                            .filter((item) => ["lunas", "selesai"].includes(item.status))
                            .map((item) => (
                              <article className="payment-proof-card" key={item.no_pendaftaran}>
                                <div className="payment-proof-card-top">
                                  <span className="payment-status-pill payment-status-diterima">CONFIRMED</span>
                                  <span className="payment-proof-id">CLASS #{item.no_pendaftaran}</span>
                                </div>
                                <div className="payment-proof-meta">
                                  <span>Package</span><strong>{formatPackageTierName(item.nama_tipe)}</strong>
                                </div>
                                {item.detail_matkul?.length ? (
                                  <div className="course-class-detail-list">
                                    {item.detail_matkul.map((course) => (
                                      <section className="tutor-class-detail" key={course.kode_mk}>
                                        <span className="section-kicker">{course.kode_mk}</span>
                                        <h3>{course.nama_mk}</h3>
                                        <p><strong>Tutor:</strong> {course.tutor}</p>
                                        <p><strong>Schedule:</strong> {course.jadwal
                                          .map((slot) => `${new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })} ${slot.waktu_mulai.slice(0, 5)}`)
                                          .join(" · ") || "Schedule pending"}</p>
                                        {course.jenis_kelas === "online" ? (
                                          <>
                                            <p><strong>Online class</strong></p>
                                            {course.link_meeting
                                              ? <p><a href={course.link_meeting} target="_blank" rel="noreferrer">Join Zoom meeting</a></p>
                                              : <p>Admin will share the Zoom link here after scheduling.</p>}
                                          </>
                                        ) : course.jenis_kelas === "offline" ? (
                                          <>
                                            <p><strong>Offline · {course.ruangan ?? "Location pending"}</strong></p>
                                            <p><span>Locations are tentative and may change depending on circumstances.</span></p>
                                          </>
                                        ) : <p>Class format not set</p>}
                                      </section>
                                    ))}
                                  </div>
                                ) : (
                                  <>
                                    <div className="payment-proof-meta">
                                      <span>Tutor</span><strong>{item.tutor ?? "—"}</strong>
                                      <span>Schedule</span><strong>{item.jadwal ?? "—"}</strong>
                                      <span>Class format</span>
                                      <strong>{item.jenis_kelas === "online" ? "Online" : item.jenis_kelas === "offline" ? "Offline" : "Not set"}</strong>
                                    </div>
                                    {item.jenis_kelas === "online" && (
                                      <div className="tutor-class-detail">
                                        <h3>Zoom meeting</h3>
                                        {item.link_meeting
                                          ? <p><a href={item.link_meeting} target="_blank" rel="noreferrer">Join Zoom meeting</a></p>
                                          : <p><strong>Admin will share the Zoom link here after scheduling.</strong></p>}
                                      </div>
                                    )}
                                    {item.jenis_kelas === "offline" && (
                                      <div className="tutor-class-detail">
                                        <h3>Offline location</h3>
                                        <p><strong>{item.ruangan ?? "Admin will share the location here."}</strong></p>
                                        <p><span>Locations are tentative and may change depending on circumstances.</span></p>
                                      </div>
                                    )}
                                  </>
                                )}
                              </article>
                            ))}
                        </div>
                      ) : (
                        <p className="catalog-state">Confirmed class details will appear here after payment approval.</p>
                      )}
                    </section>
                  )}
                  {user.is_tutor && (
                    <section className="tutor-class-section" aria-labelledby="tutor-classes-title">
                      <div className="catalog-section-heading">
                        <div>
                          <span className="section-kicker">CONFIRMED CLASSES</span>
                          <h2 id="tutor-classes-title">Class details</h2>
                        </div>
                      </div>
                      <p className="catalog-state">
                        All upcoming online and offline classes assigned to you.
                      </p>
                      {tutorClassesError ? (
                        <p className="form-message error" role="alert">{tutorClassesError}</p>
                      ) : tutorClassesLoading ? (
                        <p className="catalog-state">Loading your confirmed classes...</p>
                      ) : tutorClasses.length ? (
                        <>
                          <div
                            className="tutor-class-carousel"
                            role="region"
                            aria-label="Upcoming tutor classes"
                            tabIndex={0}
                          >
                            {tutorClasses.map((tutorClass) => (
                              <article className="payment-proof-card tutor-class-card" key={tutorClass.no_pendaftaran}>
                              <div className="payment-proof-card-top">
                                <span className="payment-status-pill payment-status-diterima">PAID</span>
                                <span className="payment-proof-id">CLASS #{tutorClass.no_pendaftaran}</span>
                              </div>
                              <div className="payment-proof-applicant">
                                <span className="payment-applicant-avatar" aria-hidden="true">
                                  {tutorClass.penanggung_jawab.trim().charAt(0).toUpperCase()}
                                </span>
                                <div>
                                  <strong>{tutorClass.penanggung_jawab}</strong>
                                  <span>Person in charge · {tutorClass.email_penanggung_jawab}</span>
                                </div>
                              </div>
                              <div className="payment-amount">{formatPrice(tutorClass.harga_final)}</div>
                              <div className="payment-proof-meta">
                                <span>Package</span><strong>{formatPackageTierName(tutorClass.nama_tipe)}</strong>
                                <span>Class format</span><strong>{tutorClass.jenis_kelas?.split(", ").map((type) =>
                                  type === "online" ? "Online" : type === "offline" ? "Offline" : type,
                                ).join(" / ") || "Not set"}</strong>
                                <span>Study mode</span><strong>{SESSION_MODE_LABELS[tutorClass.mode] ?? tutorClass.mode} · {tutorClass.jumlah_sesi} sessions</strong>
                                <span>Subjects</span><strong>{tutorClass.materi || "—"}</strong>
                                <span>Payment status</span><strong>{formatStatus(tutorClass.status)}</strong>
                              </div>
                              {tutorClass.jenis_kelas?.split(", ").includes("online") && (
                                <div className="tutor-class-detail">
                                  <h3>Zoom meeting</h3>
                                  {tutorClass.link_meeting ? (
                                    <p>
                                      <a href={tutorClass.link_meeting} target="_blank" rel="noreferrer">
                                        Open Zoom link
                                      </a>
                                    </p>
                                  ) : (
                                    <p><strong>The admin will add the Zoom link.</strong></p>
                                  )}
                                </div>
                              )}
                              {tutorClass.jenis_kelas?.split(", ").includes("offline") && (
                                <div className="tutor-class-detail">
                                  <h3>Offline location</h3>
                                  <p><strong>{tutorClass.ruangan ?? "Location is being arranged by the admin."}</strong></p>
                                </div>
                              )}
                              <div className="tutor-class-detail">
                                <h3>Students · {tutorClass.peserta.length}</h3>
                                {tutorClass.peserta.map((participant) => (
                                  <p key={participant.nim}>
                                    <strong>{participant.nama}</strong>
                                    <span>{participant.nim} · {participant.prodi}</span>
                                  </p>
                                ))}
                              </div>
                              <div className="tutor-class-detail">
                                <h3>Schedule</h3>
                                {tutorClass.jadwal.map((session, index) => (
                                  <p key={`${session.tanggal}-${session.waktu_mulai}`}>
                                    <strong>Session {index + 1} · {new Date(`${session.tanggal}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "long" })}</strong>
                                    <span>{session.waktu_mulai.slice(0, 5)}–{session.waktu_selesai.slice(0, 5)} WIB</span>
                                  </p>
                                ))}
                              </div>
                              </article>
                            ))}
                          </div>
                          {tutorClasses.length > 1 && (
                            <p className="tutor-class-scroll-hint">Swipe horizontally to see more classes.</p>
                          )}
                        </>
                      ) : (
                        <p className="catalog-state">
                          No upcoming confirmed classes are assigned to you.
                        </p>
                      )}
                    </section>
                  )}
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">YOUR STUDY DESK</span>
                      <h2 id="modules-title">{user.is_tutor ? "Your teaching materials" : "Modules, ready when you are"}</h2>
                    </div>
                    {!modulesLoading && !modulesError && modules.length > 0 && (
                      <span className="selection-count">
                        {modules.length} {user.is_tutor ? "teaching materials" : "study files unlocked"}
                      </span>
                    )}
                  </div>
                  {modulesError && <p className="form-message error" role="alert">{modulesError}</p>}
                  {modulesLoading ? (
                    <p className="catalog-state">Gathering your learning materials...</p>
                  ) : modulesError ? null : modules.length ? (
                    <div className="module-groups">
                      {Object.entries(groupedModules).map(([courseCode, courseModules]) => (
                        <article className="module-course" key={courseCode}>
                          <div className="module-course-heading">
                            <span className="module-course-icon" aria-hidden="true">∑</span>
                            <div>
                              <span className="section-kicker">{courseCode}</span>
                              <h3>{courseModules[0].nama_mk}</h3>
                            </div>
                            <span className="module-count">{courseModules.length} files</span>
                          </div>
                          <div className="module-list">
                            {courseModules.map((module, index) => (
                              <div className="module-row" key={module.modul_id}>
                                <span className="module-index">{String(index + 1).padStart(2, "0")}</span>
                                <div className="module-row-copy">
                                  <strong>{module.sub_materi}</strong>
                                  <span>{module.modul_id} · Study guide</span>
                                </div>
                                <button
                                  className="module-download"
                                  type="button"
                                  onClick={() => downloadModule(module)}
                                  aria-label={`Download ${module.sub_materi}`}
                                >
                                  Download <span aria-hidden="true">↓</span>
                                </button>
                              </div>
                            ))}
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="module-empty-state">
                      <span className="module-empty-art" aria-hidden="true">✧</span>
                      <div>
                        <h3>Your next study chapter is on its way.</h3>
                        <p>{user.is_tutor
                          ? "No modules are assigned to the subjects you teach yet."
                          : "Learning modules appear here after your class payment is confirmed. Ready to get started?"}</p>
                      </div>
                      {!user.is_tutor && (
                        <button className="button-primary" type="button" onClick={() => setWorkspace("booking")}>
                          Explore classes <span aria-hidden="true">→</span>
                        </button>
                      )}
                    </div>
                  )}
                </section>
              ) : workspace === "registrations" && !user.is_admin && !user.is_tutor ? (
                <section className="catalog-section customer-registrations" aria-labelledby="registrations-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">CUSTOMER DESK</span>
                      <h2 id="registrations-title">Booking and payment history</h2>
                    </div>
                    <span className="selection-count">{customerRegistrations.length} registrations</span>
                  </div>
                  {registrationActionNotice && <p className="form-message success" role="status">{registrationActionNotice}</p>}
                  {registrationActionError && <p className="form-message error" role="alert">{registrationActionError}</p>}
                  {customerRegistrationsError ? (
                    <p className="form-message error" role="alert">{customerRegistrationsError}</p>
                  ) : customerRegistrationsLoading ? (
                    <p className="catalog-state">Loading your registrations...</p>
                  ) : customerRegistrations.length ? (
                    <div className="customer-registration-list">
                      {customerRegistrations.map((item) => {
                        const paid = item.status === "lunas" || item.status === "selesai";
                        const unpaid = item.status === "draft" || item.status === "menunggu_pembayaran";
                        return (
                          <article className="payment-proof-card customer-registration-card" key={item.no_pendaftaran}>
                            <div className="payment-proof-card-top">
                              <span className={`payment-status-pill ${paid
                                ? "payment-status-diterima"
                                : item.status === "menunggu_pembayaran"
                                  ? "payment-status-menunggu"
                                  : "payment-status-ditolak"}`}>
                                {formatStatus(item.status)}
                              </span>
                              <span className="payment-proof-id">REGISTRATION #{item.no_pendaftaran}</span>
                            </div>
                            <div className="payment-proof-meta">
                              <span>Package</span><strong>{formatPackageTierName(item.nama_tipe)}</strong>
                              <span>Subjects</span><strong>{item.detail_matkul?.map((course) => course.nama_mk).join(", ") || formatPackageTierName(item.nama_tipe)}</strong>
                              <span>Submitted</span><strong>{formatDateTime(item.tanggal_daftar)}</strong>
                              <span>Amount</span>
                              <strong>
                                {item.harga_final == null ? "Not calculated" : (
                                  <>
                                    {formatPrice(item.harga_final)}
                                    {item.harga_awal != null && item.harga_awal > item.harga_final && (
                                      <small className="registration-discount-inline">
                                        {" "}(from {formatPrice(item.harga_awal)}
                                        {item.kode_referrals?.length
                                          ? ` · ${item.kode_referrals.map((ref) => ref.kode).join(", ")}`
                                          : item.kode_referral
                                            ? ` · ${item.kode_referral}`
                                            : ""}
                                        {item.jumlah_peserta && item.jumlah_peserta > 1 && item.kode_referrals?.length
                                          ? ` · ${item.kode_referrals.length}/${item.jumlah_peserta} seats`
                                          : ""}
                                        )
                                      </small>
                                    )}
                                  </>
                                )}
                              </strong>
                              <span>Payment deadline</span><strong>{item.batas_bayar ? formatDateTime(item.batas_bayar) : "—"}</strong>
                              <span>Your role</span><strong>{item.peran}</strong>
                            </div>
                            {item.bisa_tambah_referral && !(item.peran !== "penanggung jawab" && item.sudah_klaim_referral) && (
                              <div className="registration-referral-claim">
                                <label htmlFor={`history-referral-${item.no_pendaftaran}`}>
                                  {item.peran === "penanggung jawab"
                                    ? `Add participant referral code (${item.kode_referrals?.length ?? 0}/${item.jumlah_peserta ?? 1} seats used)`
                                    : "Have a 10% IG Story referral code? Apply it to your seat before payment"}
                                </label>
                                <div className="referral-apply-row">
                                  <input
                                    id={`history-referral-${item.no_pendaftaran}`}
                                    value={historyReferralCodeByNo[item.no_pendaftaran] ?? ""}
                                    placeholder="e.g. LGX-7K2M9Q"
                                    maxLength={50}
                                    onChange={(event) => {
                                      const next = event.target.value.toUpperCase().replace(/\s+/g, "");
                                      setHistoryReferralCodeByNo((current) => ({
                                        ...current,
                                        [item.no_pendaftaran]: next,
                                      }));
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="button-secondary"
                                    disabled={
                                      historyReferralBusyNo === item.no_pendaftaran
                                      || !(historyReferralCodeByNo[item.no_pendaftaran] ?? "").trim()
                                    }
                                    onClick={() => void submitReferralForRegistration(item.no_pendaftaran)}
                                  >
                                    {historyReferralBusyNo === item.no_pendaftaran ? "Applying..." : "Apply code"}
                                  </button>
                                </div>
                              </div>
                            )}
                            {item.peran !== "penanggung jawab" && item.sudah_klaim_referral && (
                              <p className="referral-slot-hint">
                                Your 10% referral discount has been applied to your seat on this booking.
                              </p>
                            )}
                            <div className="customer-registration-actions">
                              <button
                                className="button-secondary"
                                type="button"
                                aria-expanded={selectedRegistrationNo === item.no_pendaftaran}
                                onClick={() => void bukaDetailPendaftaran(item.no_pendaftaran)}
                                disabled={registrationDetailLoading}
                              >
                                {registrationDetailLoading && selectedRegistrationNo === item.no_pendaftaran
                                  ? "Loading details..."
                                  : selectedRegistrationNo === item.no_pendaftaran
                                    ? "Hide details"
                                    : "View details and payment"}
                              </button>
                              {unpaid && item.peran === "penanggung jawab" && (
                                <button
                                  className="customer-cancel-button"
                                  type="button"
                                  disabled={registrationActionBusyNo !== null}
                                  onClick={() => void cancelCustomerRegistration(item.no_pendaftaran)}
                                >
                                  {registrationActionBusyNo === item.no_pendaftaran ? "Please wait..." : "Cancel unpaid booking"}
                                </button>
                              )}
                            </div>
                            {selectedRegistrationNo === item.no_pendaftaran && registrationDetail && (
                              <div className="customer-registration-detail">
                                <h3>Registration details</h3>
                                <div className="payment-proof-meta">
                                  <span>Session plan</span><strong>{registrationDetail.jumlah_sesi} · {SESSION_MODE_LABELS[registrationDetail.mode] ?? registrationDetail.mode}</strong>
                                  {(registrationDetail.kode_referrals?.length || registrationDetail.kode_referral) && (
                                    <>
                                      <span>Referral code{registrationDetail.kode_referrals && registrationDetail.kode_referrals.length > 1 ? "s" : ""}</span>
                                      <strong>
                                        {registrationDetail.kode_referrals?.length
                                          ? registrationDetail.kode_referrals
                                            .map((ref) => (ref.nama_peserta ? `${ref.kode} (${ref.nama_peserta})` : ref.kode))
                                            .join(", ")
                                          : registrationDetail.kode_referral}
                                      </strong>
                                    </>
                                  )}
                                  {registrationDetail.harga_awal != null && registrationDetail.harga_final != null && registrationDetail.harga_awal > registrationDetail.harga_final && (
                                    <>
                                      <span>Original total</span><strong>{formatPrice(registrationDetail.harga_awal)}</strong>
                                      <span>Referral discount</span><strong>-{formatPrice(registrationDetail.harga_awal - registrationDetail.harga_final)}</strong>
                                    </>
                                  )}
                                </div>
                                <section className="registration-detail-section">
                                  <h4>Participants</h4>
                                  <ul className="registration-participant-list">
                                    {registrationDetail.peserta.map((participant) => (
                                      <li key={participant.nim}>
                                        <strong>{participant.nama}</strong>
                                        <span>{participant.nim} · {participant.prodi}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </section>
                                {registrationDetail.detail_matkul?.length ? (
                                  <section className="registration-detail-section">
                                    <h4>Subjects, tutors, and schedules</h4>
                                    <div className="course-class-detail-list">
                                      {registrationDetail.detail_matkul.map((course) => (
                                        <article className="tutor-class-detail" key={course.kode_mk}>
                                          <span className="section-kicker">{course.kode_mk}</span>
                                          <h3>{course.nama_mk}</h3>
                                          <p><strong>Tutor:</strong> {course.tutor}</p>
                                          <p><strong>Sessions:</strong> {course.jadwal.length
                                            ? course.jadwal.map((slot) =>
                                              `${new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })} ${slot.waktu_mulai.slice(0, 5)}–${slot.waktu_selesai.slice(0, 5)} (${formatStatus(slot.status)})`,
                                            ).join(" · ")
                                            : `${course.jumlah_sesi} sessions · schedule not submitted`}</p>
                                          <p><strong>Class format:</strong> {course.jenis_kelas === "online"
                                            ? course.link_meeting
                                              ? <a href={course.link_meeting} target="_blank" rel="noreferrer">Join Zoom meeting</a>
                                              : "Online · Zoom link will be shared here"
                                            : course.jenis_kelas === "offline"
                                              ? `Offline · ${course.ruangan ?? "location to be confirmed"}`
                                              : "Not selected"}</p>
                                        </article>
                                      ))}
                                    </div>
                                  </section>
                                ) : (
                                  <section className="registration-detail-section">
                                    <h4>Subjects and schedules</h4>
                                    <p>{registrationDetail.materi.map((course) => course.nama_mk).join(", ") || "No subjects saved yet."}</p>
                                    <ul className="registration-participant-list">
                                      {registrationDetail.jadwal.map((slot, index) => (
                                        <li key={`${slot.tanggal}-${slot.waktu_mulai}-${index}`}>
                                          <strong>{new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })}</strong>
                                          <span>{slot.waktu_mulai.slice(0, 5)}–{slot.waktu_selesai.slice(0, 5)} · {formatStatus(slot.status)}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </section>
                                )}
                                {registrationDetail.penanggung_jawab && (
                                  <section className="registration-detail-section">
                                    <h4>Payment proofs</h4>
                                    {registrationDetail.bukti?.length ? (
                                      <ul className="registration-proof-list">
                                        {registrationDetail.bukti.map((proof) => (
                                          <li key={proof.bukti_id}>
                                            <div>
                                              <strong>Proof #{proof.bukti_id} · {PAYMENT_STATUS_LABELS[proof.status]}</strong>
                                              <span>{formatDateTime(proof.diunggah)}</span>
                                              {proof.catatan_admin && <p><strong>Admin note:</strong> {proof.catatan_admin}</p>}
                                            </div>
                                          </li>
                                        ))}
                                      </ul>
                                    ) : (
                                      <p>No payment proof has been uploaded yet.</p>
                                    )}
                                  </section>
                                )}
                                {registrationDetail.status === "menunggu_pembayaran"
                                  && registrationDetail.penanggung_jawab && (
                                  <section className="registration-detail-section">
                                    <h4>Complete your payment</h4>
                                    <div className="payment-checkout">
                                      <div className="qris-panel">
                                        <div className="qris-copy">
                                          <span className="section-kicker">QUICK PAYMENT · QRIS</span>
                                          <h3>Scan to pay LOGIX Education</h3>
                                          <p>Pay the exact amount below, then upload your transfer proof for admin review.</p>
                                          <strong className="qris-merchant">{formatPrice(Number(registrationDetail.harga_final ?? 0))}</strong>
                                        </div>
                                        <div className="qris-image-frame">
                                          <img className="qris-image" src="/logix-qris.jpeg" alt="QRIS payment code for LOGIX Education" />
                                          <span className="qris-image-caption">Scan with your payment app</span>
                                        </div>
                                      </div>
                                    </div>
                                    {registrationDetail.bukti?.some((proof) => proof.status === "menunggu") ? (
                                      <p className="form-message success" role="status">
                                        Your latest proof is waiting for admin review. You can upload another after it is reviewed.
                                      </p>
                                    ) : (
                                      <form
                                        className="payment-form history-payment-form"
                                        onSubmit={(event) => void uploadHistoryPaymentProof(event, item.no_pendaftaran)}
                                      >
                                        <label>Upload or replace transfer proof (JPG, PNG, or PDF · max 5 MB)
                                          <input name="file" type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" required />
                                        </label>
                                        <button
                                          className="button-primary"
                                          type="submit"
                                          disabled={registrationActionBusyNo !== null}
                                        >
                                          {registrationActionBusyNo === item.no_pendaftaran
                                            ? "Uploading..."
                                            : registrationDetail.bukti?.some((proof) => proof.status === "ditolak")
                                              ? "Upload corrected proof"
                                              : "Upload payment proof"}
                                        </button>
                                      </form>
                                    )}
                                  </section>
                                )}
                                {registrationDetail.status === "kedaluwarsa" && registrationDetail.penanggung_jawab && (
                                  <p className="form-message error" role="alert">
                                    This payment deadline has passed. Please contact the admin before making another transfer.
                                  </p>
                                )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="payment-empty-state">
                      <span className="payment-empty-check" aria-hidden="true">∅</span>
                      <h3>No registrations yet.</h3>
                      <p>Your bookings and payment status will appear here after you submit a class request.</p>
                      <button className="button-primary" type="button" onClick={() => setWorkspace("booking")}>
                        Book a class <span aria-hidden="true">→</span>
                      </button>
                    </div>
                  )}
                </section>
              ) : workspace === "attendance" && !user.is_admin && !user.is_tutor ? (
                <section className="catalog-section attendance-overview" aria-labelledby="customer-attendance-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">CLASS RECORD</span>
                      <h2 id="customer-attendance-title">My attendance</h2>
                    </div>
                    <button
                      className="button-secondary"
                      type="button"
                      disabled={attendanceLoading}
                      onClick={() => setAttendanceRefreshVersion((version) => version + 1)}
                    >
                      {attendanceLoading ? "Refreshing..." : "Refresh"}
                    </button>
                  </div>
                  {attendanceError ? (
                    <p className="form-message error" role="alert">{attendanceError}</p>
                  ) : attendanceLoading ? (
                    <p className="catalog-state">Loading your attendance...</p>
                  ) : attendanceSessions.length ? (
                    <div className="attendance-session-list">
                      {attendanceSessions.map((session) => {
                        return (
                          <article className="attendance-session-card" key={session.jadwal_id}>
                            <div>
                              <strong>{session.nama_mk || session.kode_mk || `Class #${session.no_pendaftaran}`}</strong>
                              <span>
                                {new Date(`${session.tanggal}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })}
                                {" · "}{session.waktu_mulai.slice(0, 5)}–{session.waktu_selesai.slice(0, 5)}
                              </span>
                              {session.tutor && <span>Tutor: {session.tutor}</span>}
                              <div className="attendance-customer-participants">
                                {session.peserta.map((participant) => (
                                  <div className="attendance-customer-participant" key={participant.nim}>
                                    <strong>{participant.nama}</strong>
                                    <span className={`attendance-status attendance-status-${participant.status === "hadir" ? "hadir" : participant.status ? "alpa" : "pending"}`}>
                                      {participant.status
                                        ? ATTENDANCE_STATUS_LABELS[participant.status]
                                        : "Not recorded"}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="catalog-state">Your attendance records will appear here after your classes are scheduled.</p>
                  )}
                </section>
              ) : workspace === "reviews" && !user.is_admin && !user.is_tutor ? (
                <section className="catalog-section customer-reviews" aria-labelledby="customer-reviews-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">SHARE YOUR EXPERIENCE</span>
                      <h2 id="customer-reviews-title">Your review</h2>
                    </div>
                  </div>
                  {reviewSubmissionNotice && <p className="form-message success" role="status">{reviewSubmissionNotice}</p>}
                  {reviewSubmissionError && <p className="form-message error" role="alert">{reviewSubmissionError}</p>}
                  {customerReviewsLoading ? (
                    <p className="catalog-state">Loading your reviews...</p>
                  ) : (
                    <>
                      {customerReviews.some((review) => review.status_review === "menunggu") ? (
                        <p className="catalog-state">One of your reviews is still waiting for admin moderation before you can submit another.</p>
                      ) : (
                        <form className="customer-review-form" onSubmit={(event) => void submitReview(event)}>
                          <label>
                            Rating
                            <StarRatingInput name="star_rating" />
                          </label>
                          <label>
                            Testimonial
                            <textarea
                              name="ulasan"
                              minLength={10}
                              maxLength={1500}
                              required
                              rows={5}
                              placeholder="Share what your learning experience has been like."
                            />
                          </label>
                          <button className="button-primary" type="submit" disabled={reviewSubmissionBusy}>
                            {reviewSubmissionBusy ? "Submitting..." : "Submit for moderation"}
                          </button>
                        </form>
                      )}
                      {customerReviews.length > 0 && (
                        <div className="customer-review-list">
                          <h3>Your submitted reviews</h3>
                          {customerReviews.map((review) => (
                            <article className="customer-review-card" key={review.ulasan_id}>
                              <div className="payment-proof-card-top">
                                <span className={`payment-status-pill payment-status-${review.status_review}`}>
                                  {review.status_review === "menunggu"
                                    ? "Waiting for moderation"
                                    : review.status_review === "diterima" ? "Approved" : "Rejected"}
                                </span>
                                <ReviewStars rating={review.star_rating} />
                              </div>
                              <p>{review.ulasan}</p>
                              {review.catatan_admin && <small>Admin note: {review.catatan_admin}</small>}
                            </article>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </section>
              ) : workspace === "attendance" && (user.is_admin || user.is_tutor) ? (
                <section className="catalog-section attendance-management" aria-labelledby="attendance-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">{user.is_admin ? "ADMIN DESK · CLASS RECORDS" : "TUTOR DESK · CLASS RECORDS"}</span>
                      <h2 id="attendance-title">{user.is_admin ? "Review and edit attendance" : "Record class attendance"}</h2>
                    </div>
                  </div>
                  <div className="attendance-date-filters">
                    <label>
                      From
                      <input
                        type="date"
                        value={attendanceStartDate}
                        max={attendanceEndDate}
                        onChange={(event) => setAttendanceStartDate(event.target.value)}
                      />
                    </label>
                    <label>
                      To
                      <input
                        type="date"
                        value={attendanceEndDate}
                        min={attendanceStartDate}
                        onChange={(event) => setAttendanceEndDate(event.target.value)}
                      />
                    </label>
                  </div>
                  <p className="catalog-state">
                    {user.is_admin
                      ? "Review and update attendance for every confirmed class."
                      : "Choose a status for each participant. You can update it later, including for past sessions."}
                  </p>
                  {attendanceActionNotice && <p className="form-message success" role="status">{attendanceActionNotice}</p>}
                  {attendanceActionError && <p className="form-message error" role="alert">{attendanceActionError}</p>}
                  {attendanceError ? (
                    <p className="form-message error" role="alert">{attendanceError}</p>
                  ) : attendanceLoading ? (
                    <p className="catalog-state">Loading attendance records...</p>
                  ) : attendanceSessions.length ? (
                    <div className="attendance-session-list">
                      {attendanceSessions.map((session) => (
                        <article className="payment-proof-card attendance-management-card" key={session.jadwal_id}>
                          <div className="payment-proof-card-top">
                            <span className="payment-status-pill payment-status-diterima">
                              {session.nama_mk || session.kode_mk || "Class"}
                            </span>
                            <span className="payment-proof-id">CLASS #{session.no_pendaftaran} · SESSION #{session.jadwal_id}</span>
                          </div>
                          <div className="attendance-session-heading">
                            <strong>
                              {new Date(`${session.tanggal}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "full" })}
                              {" · "}{session.waktu_mulai.slice(0, 5)}–{session.waktu_selesai.slice(0, 5)}
                            </strong>
                            {session.tutor && <span>Tutor: {session.tutor}</span>}
                          </div>
                          <div className="attendance-participant-list">
                            {session.peserta.map((participant) => {
                              const key = `${session.jadwal_id}:${participant.nim}`;
                              const normalizedParticipantStatus: AttendanceStatus | "" =
                                participant.status === "hadir"
                                  ? "hadir"
                                  : participant.status
                                    ? "alpa"
                                    : "";
                              const status = attendanceEdits[key] ?? normalizedParticipantStatus;
                              return (
                                <div className="attendance-participant-row" key={participant.nim}>
                                  <div className="attendance-participant-name">
                                    <strong>{participant.nama}</strong>
                                    <span>{participant.nim} · {participant.prodi}</span>
                                  </div>
                                  <div className="attendance-editor">
                                    <select
                                      aria-label={`Attendance status for ${participant.nama}`}
                                      value={status}
                                      onChange={(event) => {
                                        setAttendanceEdits((current) => ({
                                          ...current,
                                          [key]: event.target.value as AttendanceStatus | "",
                                        }));
                                        setAttendanceActionError("");
                                        setAttendanceActionNotice("");
                                      }}
                                    >
                                      <option value="">Choose a status</option>
                                      {ATTENDANCE_SELECT_OPTIONS.map((option) => (
                                        <option value={option.value} key={option.value}>{option.label}</option>
                                      ))}
                                    </select>
                                    <button
                                      className="button-secondary"
                                      type="button"
                                      disabled={!status || status === normalizedParticipantStatus || attendanceActionBusy !== null}
                                      onClick={() => void saveAttendance(session.jadwal_id, participant.nim)}
                                    >
                                      {attendanceActionBusy === key ? "Saving..." : "Save"}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="catalog-state">
                      No confirmed class sessions were found in this date range.
                    </p>
                  )}
                </section>
              ) : workspace === "reviews" && user.is_admin ? (
                <section className="catalog-section review-moderation" aria-labelledby="review-moderation-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">ADMIN DESK · MODERATION</span>
                      <h2 id="review-moderation-title">Manage testimonials</h2>
                    </div>
                  </div>
                  <details className="admin-review-create">
                    <summary>Add a testimonial from social media</summary>
                    <form className="customer-review-form" onSubmit={(event) => void submitAdminReview(event)}>
                      <label>
                        Display name
                        <input
                          name="nama_tampilan"
                          type="text"
                          minLength={1}
                          maxLength={100}
                          required
                          placeholder="Name to show with the testimonial"
                        />
                      </label>
                      <label>
                        Rating
                        <StarRatingInput name="star_rating" />
                      </label>
                      <label>
                        Testimonial text
                        <textarea
                          name="ulasan"
                          minLength={10}
                          maxLength={1500}
                          required
                          rows={4}
                          placeholder="Enter the review shared on social media."
                        />
                      </label>
                      <p className="catalog-state">The testimonial will be queued for moderation before publication.</p>
                      <button className="button-primary" type="submit" disabled={adminReviewCreateBusy}>
                        {adminReviewCreateBusy ? "Adding..." : "Add testimonial"}
                      </button>
                    </form>
                  </details>
                  <div className="payment-status-tabs" role="group" aria-label="Filter reviews by moderation status">
                    {(["menunggu", "diterima", "ditolak"] as ReviewStatus[]).map((status) => (
                      <button
                        className={adminReviewStatus === status ? "payment-status-tab active" : "payment-status-tab"}
                        type="button"
                        aria-pressed={adminReviewStatus === status}
                        key={status}
                        onClick={() => {
                          setAdminReviewStatus(status);
                          setAdminReviewNotice("");
                          setAdminReviewActionError("");
                        }}
                      >
                        {status === "menunggu" ? "Pending" : status === "diterima" ? "Approved" : "Rejected"}
                      </button>
                    ))}
                  </div>
                  {adminReviewNotice && <p className="form-message success" role="status">{adminReviewNotice}</p>}
                  {adminReviewActionError && <p className="form-message error" role="alert">{adminReviewActionError}</p>}
                  {adminReviewsError ? (
                    <p className="form-message error" role="alert">{adminReviewsError}</p>
                  ) : adminReviewsLoading ? (
                    <p className="catalog-state">Loading customer reviews...</p>
                  ) : adminReviews.length ? (
                    <div className="admin-review-list">
                      {adminReviews.map((review) => (
                        <article className="payment-proof-card admin-review-card" key={review.ulasan_id}>
                          <div className="payment-proof-card-top">
                            <span className={`payment-status-pill payment-status-${review.status_review}`}>
                              {review.status_review === "menunggu"
                                ? "Waiting for review"
                                : review.status_review === "diterima" ? "Approved" : "Rejected"}
                            </span>
                            <span className="payment-proof-id">REVIEW #{review.ulasan_id}</span>
                          </div>
                          <div className="admin-review-meta">
                            <strong>{review.nama}{review.nim ? ` · ${review.nim}` : " · Social media testimonial"}</strong>
                            <span>{formatDateTime(review.tanggal_ulasan)}</span>
                          </div>
                          <div className="admin-review-edit-fields">
                            <label>
                              Display name
                              <input
                                type="text"
                                minLength={1}
                                maxLength={100}
                                required
                                value={adminReviewEdits[review.ulasan_id]?.nama_tampilan
                                  ?? review.nama_tampilan
                                  ?? review.nama}
                                onChange={(event) => setAdminReviewEdits((current) => ({
                                  ...current,
                                  [review.ulasan_id]: {
                                    nama_tampilan: event.target.value,
                                    ulasan: current[review.ulasan_id]?.ulasan ?? review.ulasan,
                                    star_rating: current[review.ulasan_id]?.star_rating ?? review.star_rating,
                                  },
                                }))}
                              />
                            </label>
                            <label>
                              Rating
                              <StarRatingInput
                                name={`star_rating_${review.ulasan_id}`}
                                value={adminReviewEdits[review.ulasan_id]?.star_rating ?? review.star_rating}
                                onChange={(star_rating) => setAdminReviewEdits((current) => ({
                                  ...current,
                                  [review.ulasan_id]: {
                                    nama_tampilan: current[review.ulasan_id]?.nama_tampilan
                                      ?? review.nama_tampilan
                                      ?? review.nama,
                                    ulasan: current[review.ulasan_id]?.ulasan ?? review.ulasan,
                                    star_rating,
                                  },
                                }))}
                              />
                            </label>
                            <label>
                              Testimonial text
                              <textarea
                                minLength={10}
                                maxLength={1500}
                                required
                                rows={4}
                                value={adminReviewEdits[review.ulasan_id]?.ulasan ?? review.ulasan}
                                onChange={(event) => setAdminReviewEdits((current) => ({
                                  ...current,
                                  [review.ulasan_id]: {
                                    nama_tampilan: current[review.ulasan_id]?.nama_tampilan
                                      ?? review.nama_tampilan
                                      ?? review.nama,
                                    ulasan: event.target.value,
                                    star_rating: current[review.ulasan_id]?.star_rating ?? review.star_rating,
                                  },
                                }))}
                              />
                            </label>
                            <button
                              className="button-secondary"
                              type="button"
                              disabled={adminReviewActionId !== null || !adminReviewEdits[review.ulasan_id]}
                              onClick={() => void saveAdminReviewEdit(review.ulasan_id)}
                            >
                              {adminReviewActionId === review.ulasan_id ? "Saving..." : "Save review changes"}
                            </button>
                          </div>
                          <label className="review-moderation-note">
                            Note to customer (optional)
                            <input
                              type="text"
                              maxLength={500}
                              value={adminReviewNotes[review.ulasan_id] ?? review.catatan_admin ?? ""}
                              onChange={(event) => setAdminReviewNotes((current) => ({
                                ...current,
                                [review.ulasan_id]: event.target.value,
                              }))}
                            />
                          </label>
                          <div className="customer-registration-actions">
                            <button
                              className="button-primary"
                              type="button"
                              disabled={adminReviewActionId !== null || review.status_review === "diterima"}
                              onClick={() => void moderateReview(review.ulasan_id, "diterima")}
                            >
                              {adminReviewActionId === review.ulasan_id ? "Saving..." : "Approve and publish"}
                            </button>
                            <button
                              className="customer-cancel-button"
                              type="button"
                              disabled={adminReviewActionId !== null || review.status_review === "ditolak"}
                              onClick={() => void moderateReview(review.ulasan_id, "ditolak")}
                            >
                              Reject review
                            </button>
                            <button
                              className="customer-cancel-button"
                              type="button"
                              disabled={adminReviewActionId !== null}
                              onClick={() => void deleteAdminReview(review.ulasan_id)}
                            >
                              Delete review
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="catalog-state">No reviews have this moderation status.</p>
                  )}
                </section>
              ) : workspace === "calendar" && user.is_admin ? (
                <section className="catalog-section calendar-management" aria-labelledby="calendar-management-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">ADMIN DESK · AVAILABILITY</span>
                      <h2 id="calendar-management-title">Dates unavailable for booking</h2>
                    </div>
                    <span className="selection-count">{calendarClosures.length} blocked</span>
                  </div>
                  <p className="catalog-state">
                    Select a date to block it for all customers, or reopen a date that was previously blocked.
                  </p>
                  {calendarActionNotice && <p className="form-message success" role="status">{calendarActionNotice}</p>}
                  {calendarActionError && <p className="form-message error" role="alert">{calendarActionError}</p>}
                  {calendarClosuresError && <p className="form-message error" role="alert">{calendarClosuresError}</p>}
                  {calendarClosuresLoading ? (
                    <p className="catalog-state">Loading blocked dates...</p>
                  ) : !calendarClosuresError && (
                    <>
                      <div className="calendar-board">
                        <div className="calendar-board-main">
                      <div className="calendar-month">
                        <h3>{calendarMonthLabel}</h3>
                        <div className="calendar-controls">
                          <button
                            type="button"
                            className="button-secondary calendar-arrow"
                            aria-label="Previous month"
                            disabled={calendarMonth.getFullYear() === new Date().getFullYear()
                              && calendarMonth.getMonth() <= new Date().getMonth()}
                            onClick={() => {
                              setCalendarMonth((month) =>
                                new Date(month.getFullYear(), month.getMonth() - 1, 1),
                              );
                              setCalendarClosureDate("");
                              setCalendarClosureReason("");
                            }}
                          >‹</button>
                          <button
                            type="button"
                            className="button-secondary calendar-arrow"
                            aria-label="Next month"
                            onClick={() => {
                              setCalendarMonth((month) =>
                                new Date(month.getFullYear(), month.getMonth() + 1, 1),
                              );
                              setCalendarClosureDate("");
                              setCalendarClosureReason("");
                            }}
                          >›</button>
                        </div>
                      </div>
                      <div className="month-calendar" role="grid" aria-label={`Blocked dates for ${calendarMonthLabel}`}>
                        {WEEKDAYS.map((day) => (
                          <div className="calendar-weekday" role="columnheader" key={day}>{day}</div>
                        ))}
                        {calendarGridDates.map((date) => {
                          const dateString = formatDate(date);
                          const inMonth = date.getMonth() === calendarMonth.getMonth();
                          const closure = calendarClosures.find((item) => item.tanggal === dateString);
                          return (
                            <button
                              key={dateString}
                              type="button"
                              role="gridcell"
                              className={[
                                "calendar-day",
                                inMonth ? "" : "outside-month",
                                calendarClosureDate === dateString ? "selected" : "",
                                dateString === todayString ? "today" : "",
                                closure ? "availability-day-blocked" : "",
                              ].filter(Boolean).join(" ")}
                              disabled={!inMonth || dateString < todayString || calendarActionBusy}
                              aria-label={`${date.toLocaleDateString("en-US", { dateStyle: "full" })}${closure ? `, blocked: ${closure.keterangan}` : ""}`}
                              aria-pressed={calendarClosureDate === dateString}
                              onClick={() => {
                                setCalendarClosureDate(dateString);
                                setCalendarClosureReason(closure?.keterangan ?? "");
                                setCalendarActionError("");
                                setCalendarActionNotice("");
                              }}
                            >
                              <span className="calendar-day-number">{date.getDate()}</span>
                              {closure ? (
                                <span className="calendar-day-status">Blocked</span>
                              ) : inMonth ? (
                                <small>Available</small>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                        </div>
                        <aside className="calendar-side-panel calendar-closure-summary" aria-label="Blocked dates summary">
                          <h3>{calendarClosures.length} blocked</h3>
                          <ul className="calendar-legend">
                            <li><span className="calendar-legend-swatch available" /> Available</li>
                            <li><span className="calendar-legend-swatch blocked" /> Blocked</li>
                            <li><span className="calendar-legend-swatch today" /> Today</li>
                          </ul>
                          <h4>Blocked dates</h4>
                          {calendarClosures.length ? (
                            <ul className="calendar-blocked-list">
                              {calendarClosures.slice().sort((first, second) =>
                                first.tanggal.localeCompare(second.tanggal),
                              ).map((closure) => (
                                <li key={closure.tanggal}>
                                  <time dateTime={closure.tanggal}>
                                    {new Date(`${closure.tanggal}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "medium" })}
                                  </time>
                                  <span>{closure.keterangan}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p>No dates are currently blocked.</p>
                          )}
                        </aside>
                      </div>
                      {calendarClosureDate && (
                        <div className="calendar-selected-actions">
                          <h3>{new Date(`${calendarClosureDate}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "full" })}</h3>
                          {calendarClosures.some((item) => item.tanggal === calendarClosureDate) ? (
                            <>
                              <p className="catalog-state">
                                Blocked: {calendarClosures.find((item) => item.tanggal === calendarClosureDate)?.keterangan}
                              </p>
                              <button
                                className="button-secondary"
                                type="button"
                                disabled={calendarActionBusy}
                                onClick={() => void unblockCalendarDate(calendarClosureDate)}
                              >
                                {calendarActionBusy ? "Saving..." : "Reopen this date"}
                              </button>
                            </>
                          ) : (
                            <form className="calendar-closure-form" onSubmit={(event) => void blockCalendarDate(event)}>
                              <label>
                                Reason
                                <input
                                  type="text"
                                  value={calendarClosureReason}
                                  minLength={3}
                                  maxLength={200}
                                  required
                                  placeholder="For example: Public holiday"
                                  onChange={(event) => setCalendarClosureReason(event.target.value)}
                                />
                              </label>
                              <button className="button-primary" type="submit" disabled={calendarActionBusy}>
                                {calendarActionBusy ? "Saving..." : "Block this date"}
                              </button>
                            </form>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </section>
              ) : workspace === "referral" && user.is_admin ? (
                <AdminReferralPanel
                  formatDateTime={formatDateTime}
                  formatStatus={formatStatus}
                />
              ) : workspace === "availability" && user.is_tutor ? (
                <section className="catalog-section tutor-availability" aria-labelledby="availability-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">TUTOR DESK · AVAILABILITY</span>
                      <h2 id="availability-title">Mark times you cannot teach</h2>
                    </div>
                  </div>
                  <p className="catalog-state">
                    Select a date and enter a time range. Only complete two-hour sessions fully inside the range are blocked. Booked classes cannot be changed here.
                  </p>
                  {availabilityActionNotice && <p className="form-message success" role="status">{availabilityActionNotice}</p>}
                  {availabilityActionError && <p className="form-message error" role="alert">{availabilityActionError}</p>}
                  {tutorAvailabilityError && <p className="form-message error" role="alert">{tutorAvailabilityError}</p>}
                  <div className="calendar-board">
                    <div className="calendar-board-main">
                  <div className="calendar-month">
                    <h3>{calendarMonthLabel}</h3>
                    <div className="calendar-controls">
                      <button
                        type="button"
                        className="button-secondary calendar-arrow"
                        aria-label="Previous month"
                        disabled={calendarMonth.getFullYear() === new Date().getFullYear()
                          && calendarMonth.getMonth() <= new Date().getMonth()}
                        onClick={() => {
                          const month = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
                          setCalendarMonth(month);
                          setSelectedAvailabilityDate(formatDate(month));
                          setAvailabilityActionError("");
                          setAvailabilityActionNotice("");
                        }}
                      >‹</button>
                      <button
                        type="button"
                        className="button-secondary calendar-arrow"
                        aria-label="Next month"
                        onClick={() => {
                          const month = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
                          setCalendarMonth(month);
                          setSelectedAvailabilityDate(formatDate(month));
                          setAvailabilityActionError("");
                          setAvailabilityActionNotice("");
                        }}
                      >›</button>
                    </div>
                  </div>
                  <div className="month-calendar" role="grid" aria-label={`Your available times for ${calendarMonthLabel}`}>
                    {WEEKDAYS.map((day) => (
                      <div className="calendar-weekday" role="columnheader" key={day}>{day}</div>
                    ))}
                    {calendarGridDates.map((date) => {
                      const dateString = formatDate(date);
                      const inMonth = date.getMonth() === calendarMonth.getMonth();
                      const availability = tutorAvailability.find((item) => item.tanggal === dateString);
                      const availableCount = availability?.jam.filter((slot) => slot.status === "tersedia").length ?? 0;
                      const unavailableRanges = availability
                        ? [
                            ...mergeAvailabilityRanges(availability.jam)
                              .filter((range) => range.status !== "tersedia" && range.status !== "libur"),
                            ...availability.rentang_libur.map((range) => ({
                              start: range.awal,
                              end: range.akhir,
                              status: "libur",
                            })),
                          ].sort((first, second) => first.start.localeCompare(second.start))
                        : [];
                      return (
                        <button
                          key={dateString}
                          type="button"
                          role="gridcell"
                          className={[
                            "calendar-day",
                            inMonth ? "" : "outside-month",
                            selectedAvailabilityDate === dateString ? "selected" : "",
                            dateString === todayString ? "today" : "",
                            availability?.ditutup_seharian || availability?.hari_ditutup_admin
                              ? "availability-day-blocked"
                              : "",
                          ].filter(Boolean).join(" ")}
                          disabled={!inMonth || dateString < todayString || tutorAvailabilityLoading}
                          aria-label={`${date.toLocaleDateString("en-US", { dateStyle: "full" })}, ${availableCount} available time slots${availability?.ditutup_seharian ? ", day blocked" : ""}${availability?.hari_ditutup_admin ? ", closed by admin" : ""}`}
                          aria-pressed={selectedAvailabilityDate === dateString}
                          onClick={() => {
                            setSelectedAvailabilityDate(dateString);
                            setAvailabilityActionError("");
                            setAvailabilityActionNotice("");
                          }}
                        >
                          <span className="calendar-day-number">{date.getDate()}</span>
                          {tutorAvailabilityLoading ? (
                            <span className="calendar-loading-mark" aria-hidden="true" />
                          ) : availability ? (
                            <>
                              {availability.hari_ditutup_admin && (
                                <span className="calendar-day-status">Admin closed</span>
                              )}
                              {availability.ditutup_seharian && (
                                <span className="calendar-day-status">Whole day</span>
                              )}
                              {!availability.ditutup_seharian && unavailableRanges.slice(0, 2).map((range) => (
                                  <span
                                    className={`calendar-availability-chip availability-time-${range.status}`}
                                    key={`${range.start}-${range.end}-${range.status}`}
                                    title={range.status === "libur" ? "Unavailable"
                                      : range.status === "ditahan" ? "Waiting for payment"
                                        : range.status === "terpakai" ? "Booked class" : "Unavailable"}
                                  >
                                    {range.start.slice(0, 5)}–{range.end.slice(0, 5)}
                                  </span>
                              ))}
                              {!availability.ditutup_seharian && unavailableRanges.length > 2 && (
                                <span className="calendar-availability-more">
                                  +{unavailableRanges.length - 2}
                                </span>
                              )}
                            </>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                    </div>
                    <aside className="calendar-side-panel" aria-label="Availability calendar guide">
                      <h3>Calendar guide</h3>
                      <ul className="calendar-legend">
                        <li><span className="calendar-legend-swatch available" /> Available</li>
                        <li><span className="calendar-legend-swatch blocked" /> Unavailable</li>
                        <li><span className="calendar-legend-swatch today" /> Today</li>
                      </ul>
                      <p>Select a date to review or update your availability.</p>
                    </aside>
                  </div>
                  {tutorAvailabilityLoading ? (
                    <p className="catalog-state">Loading your weekly availability...</p>
                  ) : !tutorAvailabilityError && selectedAvailabilityDate ? (
                    (() => {
                      const availability = tutorAvailability.find(
                        (item) => item.tanggal === selectedAvailabilityDate,
                      );
                      return (
                        <div className="calendar-selected-actions">
                          <div className="catalog-section-heading">
                            <div>
                              <span className="section-kicker">SELECTED DATE</span>
                              <h3>{new Date(`${selectedAvailabilityDate}T00:00:00`).toLocaleDateString("en-US", { dateStyle: "full" })}</h3>
                            </div>
                            {availability && !availability.hari_ditutup_admin && availability.jam.length > 0 && (
                              <button
                                className={availability.ditutup_seharian ? "button-secondary" : "button-primary"}
                                type="button"
                                disabled={availabilityActionBusy}
                                onClick={() => availability.ditutup_seharian
                                  ? void reopenTutorAvailability(selectedAvailabilityDate)
                                  : void setTutorUnavailable(selectedAvailabilityDate)}
                              >
                                {availabilityActionBusy
                                  ? "Saving..."
                                  : availability.ditutup_seharian
                                    ? "Reopen all day"
                                    : "Block whole day"}
                              </button>
                            )}
                          </div>
                          {availability?.hari_ditutup_admin ? (
                            <p className="catalog-state">This date is already closed for all tutors by an administrator.</p>
                          ) : availability?.jam.length ? (
                            <>
                              <div className="availability-range-form">
                                <label>
                                  From
                                  <input
                                    type="text"
                                    inputMode="text"
                                    placeholder="--:--"
                                    value={unavailableRangeStart}
                                    aria-label="Unavailable from time, 24-hour format"
                                    onChange={(event) => {
                                      const start = normalizeClockTimeInput(event.target.value);
                                      setUnavailableRangeStart(start);
                                      if (start && unavailableRangeEnd <= start) setUnavailableRangeEnd("");
                                    }}
                                    onBlur={() => {
                                      const match = /^(\d{1,2}):(\d{2})$/.exec(unavailableRangeStart);
                                      if (match) {
                                        setUnavailableRangeStart(`${match[1].padStart(2, "0")}:${match[2]}`);
                                      }
                                    }}
                                  />
                                </label>
                                <span className="availability-range-separator">to</span>
                                <label>
                                  Until
                                  <input
                                    type="text"
                                    inputMode="text"
                                    placeholder="--:--"
                                    value={unavailableRangeEnd}
                                    aria-label="Unavailable until time, 24-hour format"
                                    onChange={(event) => setUnavailableRangeEnd(normalizeClockTimeInput(event.target.value))}
                                    onBlur={() => {
                                      const match = /^(\d{1,2}):(\d{2})$/.exec(unavailableRangeEnd);
                                      if (match) {
                                        setUnavailableRangeEnd(`${match[1].padStart(2, "0")}:${match[2]}`);
                                      }
                                    }}
                                  />
                                </label>
                                <p className="catalog-state">
                                  Any two-hour session that overlaps this time range will be unavailable to customers.
                                </p>
                                {(() => {
                                  const validRange = isValidClockTime(unavailableRangeStart)
                                    && isValidClockTime(unavailableRangeEnd)
                                    && unavailableRangeEnd > unavailableRangeStart;
                                  const matchingSlots = availability.jam.filter((slot) =>
                                    validRange
                                    && slot.waktu_mulai.slice(0, 5) < unavailableRangeEnd
                                    && slot.waktu_selesai.slice(0, 5) > unavailableRangeStart,
                                  );
                                  const canBlock = matchingSlots.some((slot) => slot.status === "tersedia");
                                  const canReopen = matchingSlots.some((slot) => slot.status === "libur");
                                  return (
                                    <>
                                      <p className="catalog-state">
                                        {validRange
                                          ? `${matchingSlots.length} possible session start time(s) overlap this range.`
                                          : unavailableRangeStart || unavailableRangeEnd
                                            ? "Enter valid 24-hour times (HH:MM), with Until later than From."
                                            : "Enter a start and end time to preview matching sessions."}
                                      </p>
                                      <div className="availability-range-actions">
                                        <button
                                          className="button-primary"
                                          type="button"
                                          disabled={!validRange || !canBlock || availabilityActionBusy || availability.ditutup_seharian}
                                          onClick={() => void updateTutorUnavailableRange("block")}
                                        >
                                          Block range
                                        </button>
                                        <button
                                          className="button-secondary"
                                          type="button"
                                          disabled={!validRange || !canReopen || availabilityActionBusy}
                                          onClick={() => void updateTutorUnavailableRange("reopen")}
                                        >
                                          Reopen range
                                        </button>
                                      </div>
                                    </>
                                  );
                                })()}
                              </div>
                              <div className="availability-slot-summary">
                                <h4>Session times for this date</h4>
                                {[
                                  ...mergeAvailabilityRanges(availability.jam)
                                    .filter((range) => range.status !== "libur"),
                                  ...availability.rentang_libur.map((range) => ({
                                    start: range.awal,
                                    end: range.akhir,
                                    status: "libur",
                                  })),
                                ]
                                  .sort((first, second) => first.start.localeCompare(second.start))
                                  .map((range) => (
                                  <div
                                    className={`availability-slot-summary-row availability-time-${range.status}`}
                                    key={`${range.start}-${range.end}-${range.status}`}
                                  >
                                    <strong>{formatClockTime(range.start)}–{formatClockTime(range.end)}</strong>
                                    <span>
                                      {range.status === "libur" ? "Unavailable"
                                        : range.status === "ditahan" ? "Waiting for payment"
                                          : range.status === "terpakai" ? "Booked class"
                                            : "Available"}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </>
                          ) : (
                            <p className="catalog-state">No teaching hours are configured for this weekday.</p>
                          )}
                        </div>
                      );
                    })()
                  ) : null}
                </section>
              ) : user.is_admin ? (
                <section className="catalog-section payment-review" aria-labelledby="review-queue-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">ADMIN DESK · PAYMENT CHECK</span>
                      <h2 id="review-queue-title">A clear review, a confident start</h2>
                    </div>
                    <span className="selection-count">
                      {paymentStatus === "menunggu"
                        ? `${paymentProofs.length} waiting`
                        : `${paymentProofs.length} records`}
                    </span>
                  </div>
                  <div className="payment-status-tabs" role="group" aria-label="Filter payment proofs by status">
                    {(Object.keys(PAYMENT_STATUS_LABELS) as ReviewStatus[]).map((status) => (
                      <button
                        key={status}
                        className={paymentStatus === status ? "payment-status-tab active" : "payment-status-tab"}
                        type="button"
                        aria-pressed={paymentStatus === status}
                        onClick={() => {
                          setPaymentStatus(status);
                          setPaymentNotice("");
                          setRejectingProofId(null);
                        }}
                      >
                        <span className={`status-mark status-mark-${status}`} aria-hidden="true" />
                        {PAYMENT_STATUS_LABELS[status]}
                      </button>
                    ))}
                  </div>
                  {paymentNotice && <p className="form-message success" role="status">{paymentNotice}</p>}
                  {paymentsError && <p className="form-message error" role="alert">{paymentsError}</p>}
                  {previewError && <p className="form-message error" role="alert">{previewError}</p>}
                  {paymentsLoading ? (
                    <p className="catalog-state">Loading payment records...</p>
                  ) : paymentsError ? null : paymentProofs.length ? (
                    <div className="payment-proof-grid">
                      {paymentProofs.map((proof) => (
                        <article className="payment-proof-card" key={proof.bukti_id}>
                          <div className="payment-proof-card-top">
                            <span className={`payment-status-pill payment-status-${proof.status}`}>
                              {PAYMENT_STATUS_LABELS[proof.status]}
                            </span>
                            <span className="payment-proof-id">BUKTI #{proof.bukti_id}</span>
                          </div>
                          <div className="payment-proof-applicant">
                            <span className="payment-applicant-avatar" aria-hidden="true">
                              {proof.penanggung_jawab.trim().charAt(0).toUpperCase()}
                            </span>
                            <div>
                              <strong>{proof.penanggung_jawab}</strong>
                              <span>Registration #{proof.no_pendaftaran}</span>
                            </div>
                          </div>
                          <div className="payment-amount">{formatPrice(proof.harga_final)}</div>
                          <div className="payment-proof-meta">
                            <span>Uploaded</span><strong>{formatDateTime(proof.diunggah)}</strong>
                            <span>Class status</span><strong>{formatStatus(proof.status_pendaftaran)}</strong>
                            <span>Payment deadline</span><strong>{formatDateTime(proof.batas_bayar)}</strong>
                          </div>
                          <div className="payment-proof-actions">
                            <button
                              className="button-secondary proof-view-button"
                              type="button"
                              disabled={paymentActionId !== null}
                              onClick={() => openPaymentProof(proof.bukti_id)}
                            >
                              View proof <span aria-hidden="true">↗</span>
                            </button>
                            {proof.status === "menunggu" && (
                              <>
                                <button
                                  className="button-primary proof-approve-button"
                                  type="button"
                                  disabled={paymentActionId !== null}
                                  onClick={() => decidePayment(proof.bukti_id, "terima")}
                                >
                                  {paymentActionId === proof.bukti_id ? "Saving..." : "Approve"}
                                </button>
                                <button
                                  className="proof-reject-toggle"
                                  type="button"
                                  disabled={paymentActionId !== null}
                                  onClick={() => {
                                    setRejectingProofId(rejectingProofId === proof.bukti_id ? null : proof.bukti_id);
                                    setRejectReason("");
                                    setPaymentsError("");
                                  }}
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                          {rejectingProofId === proof.bukti_id && (
                            <form
                              className="reject-proof-form"
                              onSubmit={(event) => {
                                event.preventDefault();
                                void decidePayment(proof.bukti_id, "tolak", rejectReason);
                              }}
                            >
                              <label htmlFor={`reject-reason-${proof.bukti_id}`}>Rejection reason</label>
                              <textarea
                                id={`reject-reason-${proof.bukti_id}`}
                                value={rejectReason}
                                minLength={5}
                                maxLength={300}
                                rows={3}
                                required
                                onChange={(event) => setRejectReason(event.target.value)}
                                placeholder="For example: The transfer amount does not match the invoice."
                              />
                              <div className="reject-proof-footer">
                                <span>{rejectReason.length}/300 · at least 5 characters</span>
                                <button
                                  className="button-primary"
                                  type="submit"
                                  disabled={paymentActionId !== null || rejectReason.trim().length < 5}
                                >
                                  {paymentActionId === proof.bukti_id ? "Sending..." : "Send rejection"}
                                </button>
                              </div>
                            </form>
                          )}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="payment-empty-state">
                      <span className="payment-empty-check" aria-hidden="true">
                        {paymentStatus === "menunggu" ? "✓" : "∅"}
                      </span>
                      <h3>{paymentStatus === "menunggu" ? "You’re all caught up." : `No ${PAYMENT_STATUS_LABELS[paymentStatus].toLowerCase()} proofs yet.`}</h3>
                      <p>
                        {paymentStatus === "menunggu"
                          ? "No payment proofs are waiting for your review right now."
                          : "Records with this status will appear here."}
                      </p>
                    </div>
                  )}
                  {classDetailError && <p className="form-message error" role="alert">{classDetailError}</p>}
                  {classDetailNotice && <p className="form-message success" role="status">{classDetailNotice}</p>}
                  <div className="catalog-section-heading offline-class-heading">
                    <div>
                      <span className="section-kicker">CLASS SETUP</span>
                      <h2>Online Zoom links</h2>
                    </div>
                    <span className="selection-count">{onlineClasses.length} classes</span>
                  </div>
                  <p className="catalog-state">
                    Admin schedules the Zoom meeting and saves its link here. The link appears in the customer’s class details and the tutor desk.
                  </p>
                  {onlineClassesError ? (
                    <p className="form-message error" role="alert">{onlineClassesError}</p>
                  ) : onlineClassesLoading ? (
                    <p className="catalog-state">Loading online classes...</p>
                  ) : onlineClasses.length ? (
                    <div className="payment-proof-grid">
                      {onlineClasses.map((onlineClass) => (
                        <article
                          className="payment-proof-card"
                          key={`${onlineClass.no_pendaftaran}-${onlineClass.kode_mk ?? "legacy"}`}
                        >
                          <div className="payment-proof-card-top">
                            <span className="payment-status-pill payment-status-diterima">ONLINE</span>
                            <span className="payment-proof-id">CLASS #{onlineClass.no_pendaftaran}</span>
                          </div>
                          <div className="payment-proof-meta">
                            {onlineClass.nama_mk && (
                              <><span>Subject</span><strong>{onlineClass.nama_mk}</strong></>
                            )}
                            <span>Person in charge</span><strong>{onlineClass.penanggung_jawab}</strong>
                            <span>Tutor</span><strong>{onlineClass.tutor ?? "—"}</strong>
                            <span>Schedule</span><strong>{onlineClass.jadwal ?? "—"}</strong>
                            <span>Status</span><strong>{formatStatus(onlineClass.status)}</strong>
                          </div>
                          <form
                            className="class-detail-form"
                            onSubmit={(event) => void saveOnlineLink(event, onlineClass)}
                          >
                            <label htmlFor={`zoom-link-${onlineClass.no_pendaftaran}-${onlineClass.kode_mk ?? "legacy"}`}>
                              {onlineClass.link_meeting ? "Update Zoom link" : "Add Zoom link"}
                            </label>
                            <input
                              id={`zoom-link-${onlineClass.no_pendaftaran}-${onlineClass.kode_mk ?? "legacy"}`}
                              name="link_meeting"
                              type="url"
                              defaultValue={onlineClass.link_meeting ?? ""}
                              placeholder="https://zoom.us/j/..."
                              required
                            />
                            <button
                              className="button-secondary"
                              type="submit"
                              disabled={classDetailBusy !== null}
                            >
                              {classDetailBusy === onlineClass.no_pendaftaran ? "Saving..." : "Save Zoom link"}
                            </button>
                          </form>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="catalog-state">No confirmed online classes need a Zoom link yet.</p>
                  )}
                  <div className="catalog-section-heading offline-class-heading">
                    <div>
                      <span className="section-kicker">CLASS SETUP</span>
                      <h2>Offline class locations</h2>
                    </div>
                    <span className="selection-count">{offlineClasses.length} classes</span>
                  </div>
                  <p className="catalog-state">
                    Locations are tentative and may change depending on circumstances.
                  </p>
                  {offlineClassesError ? (
                    <p className="form-message error" role="alert">{offlineClassesError}</p>
                  ) : offlineClassesLoading ? (
                    <p className="catalog-state">Loading offline classes...</p>
                  ) : offlineClasses.length ? (
                    <div className="payment-proof-grid">
                      {offlineClasses.map((offlineClass) => (
                        <article
                          className="payment-proof-card"
                          key={`${offlineClass.no_pendaftaran}-${offlineClass.kode_mk ?? "legacy"}`}
                        >
                          <div className="payment-proof-card-top">
                            <span className="payment-status-pill payment-status-diterima">OFFLINE</span>
                            <span className="payment-proof-id">CLASS #{offlineClass.no_pendaftaran}</span>
                          </div>
                          <div className="payment-proof-meta">
                            {offlineClass.nama_mk && (
                              <><span>Subject</span><strong>{offlineClass.nama_mk}</strong></>
                            )}
                            <span>Person in charge</span><strong>{offlineClass.penanggung_jawab}</strong>
                            <span>Tutor</span><strong>{offlineClass.tutor ?? "—"}</strong>
                            <span>Schedule</span><strong>{offlineClass.jadwal ?? "—"}</strong>
                            <span>Status</span><strong>{formatStatus(offlineClass.status)}</strong>
                          </div>
                          <form
                            className="class-detail-form"
                            onSubmit={(event) => void saveOfflineRoom(event, offlineClass)}
                          >
                            <label htmlFor={`class-room-${offlineClass.no_pendaftaran}-${offlineClass.kode_mk ?? "legacy"}`}>
                              {offlineClass.ruangan ? "Update location" : "Set class location"}
                            </label>
                            <select
                              id={`class-room-${offlineClass.no_pendaftaran}-${offlineClass.kode_mk ?? "legacy"}`}
                              name="ruangan"
                              defaultValue={offlineClass.ruangan ?? ""}
                              required
                            >
                              <option value="" disabled>Choose an offline location</option>
                              {OFFLINE_LOCATIONS.map((location) => (
                                <option key={location} value={location}>{location}</option>
                              ))}
                            </select>
                            <button
                              className="button-secondary"
                              type="submit"
                              disabled={classDetailBusy !== null}
                            >
                              {classDetailBusy === offlineClass.no_pendaftaran ? "Saving..." : "Save location"}
                            </button>
                          </form>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="catalog-state">No confirmed offline classes need a location yet.</p>
                  )}
                </section>
              ) : (
                <p className="form-message error" role="alert">This page is available to administrators only.</p>
              )}
            </div>
          </section>

          {workspace === "reviews" && user.is_admin && (
            <section className="public-testimonials dashboard-public-testimonials" aria-labelledby="public-testimonials-title">
              <div className="public-testimonials-heading">
                <span className="study-kicker">LEARNER STORIES</span>
                <h2 id="public-testimonials-title">Experiences shared with LOGIX</h2>
              </div>
              {publicReviewsError && !publicReviews.length ? (
                <p className="public-testimonials-state" role="alert">{publicReviewsError}</p>
              ) : publicReviewsLoading ? (
                <p className="public-testimonials-state">Loading approved reviews...</p>
              ) : publicReviews.length ? (
                <>
                  {publicReviewsError && (
                    <p className="public-testimonials-state" role="status">
                      Unable to refresh reviews. Showing saved reviews.
                    </p>
                  )}
                  <div className="public-testimonial-list">
                    {publicReviews.map((review) => (
                      <article className="public-testimonial" key={review.ulasan_id}>
                        <span className="public-testimonial-author">
                          {review.nama_tampilan ? (
                            <strong>{review.nama_tampilan}</strong>
                          ) : (
                            <span className="public-testimonial-learner">
                              <svg aria-hidden="true" viewBox="0 0 24 24">
                                <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-4.1 0-7 2.1-7 4.5V21h14v-2.5c0-2.4-2.9-4.5-7-4.5Z" />
                              </svg>
                              LOGIX learner
                            </span>
                          )}
                        </span>
                        <ReviewStars rating={review.star_rating} />
                        <blockquote>{review.ulasan}</blockquote>
                        <div className="public-testimonial-footer">
                          <time
                            className="public-testimonial-date"
                            dateTime={review.tanggal_ulasan}
                          >
                            {formatDateTime(review.tanggal_ulasan)}
                          </time>
                          <button
                            className="public-testimonial-delete-btn"
                            type="button"
                            disabled={adminReviewActionId !== null}
                            onClick={() => void deleteAdminReview(review.ulasan_id)}
                          >
                            {adminReviewActionId === review.ulasan_id ? "Deleting..." : "Delete"}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              ) : (
                <p className="public-testimonials-state">Approved learner testimonials will appear here.</p>
              )}
            </section>
          )}
        </div>
        {selectedTutorProfile && (
          <TutorProfileDialog
            tutor={selectedTutorProfile}
            subjectNames={courseNamesByCode}
            isAdmin={Boolean(user?.is_admin)}
            onClose={() => setSelectedTutorProfile(null)}
          />
        )}
        </AppShell>
      ) : !showAuthCard ? (
        <ReferenceLandingPage
          onJoinUs={(initialMode = "login") => {
            setMode(initialMode);
            setError("");
            setNotice("");
            setShowAuthCard(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          publicReviews={publicReviews}
        />
      ) : (
        <div className="auth-dedicated-wrapper">
          <section className="auth-dedicated-section" aria-labelledby="auth-title">
            <div className="auth-dedicated-card-holder">
              <section className="auth-card-cream auth-card-white" aria-labelledby="auth-title">
                <div className="auth-card-art" aria-hidden="true">
                  <svg className="atom-orbits" viewBox="0 0 390 300">
                    <g className="atom-orbit orbit-one">
                      <ellipse cx="195" cy="150" rx="132" ry="55" />
                      <circle className="electron" cx="0" cy="0" r="5">
                        <animateMotion
                          dur="3.2s"
                          path="M195 95 A132 55 0 1 1 195 205 A132 55 0 1 1 195 95"
                          repeatCount="indefinite"
                        />
                      </circle>
                    </g>
                    <g className="atom-orbit orbit-two">
                      <ellipse cx="195" cy="150" rx="132" ry="55" />
                      <circle className="electron" cx="0" cy="0" r="5">
                        <animateMotion
                          dur="4.1s"
                          path="M195 95 A132 55 0 1 1 195 205 A132 55 0 1 1 195 95"
                          repeatCount="indefinite"
                        />
                      </circle>
                    </g>
                  </svg>
                  <button
                    className="study-center"
                    type="button"
                    aria-label="Replay the LOGIX integral x logo animation"
                    onClick={replayLogo}
                  >
                    <span className="brand-symbol" aria-hidden="true" key={logoReplay}>
                      <span className="brand-integral math-symbol">∫</span>
                      <span key={logoXSpin} className={logoXSpin ? "brand-x math-symbol spin" : "brand-x math-symbol"} data-logo-x>x</span>
                    </span>
                  </button>
                </div>

                <div className="auth-card-header">
                  <h2 id="auth-title">
                    {mode === "forgot-password"
                      ? "Reset your password."
                      : mode === "reset-password"
                        ? "Set a new password."
                        : mode === "register"
                          ? "Create your student account."
                          : "Sign in to your student account."}
                  </h2>
                  <p className="auth-card-description">
                    {mode === "forgot-password"
                      ? "Enter your registered email address to receive a six-digit verification code."
                      : mode === "reset-password"
                        ? "Enter the six-digit code from your email and choose a new password."
                        : mode === "register"
                          ? "Register with your student ID (NIM) and degree program to book tutoring sessions."
                          : "Manage your course bookings, tutor schedule, downloadable modules, and payment status."}
                  </p>
                </div>

                {mode === "login" || mode === "register" ? (
                  <div className="mode-switch-container">
                    <div className="mode-switch" role="group" aria-label="Choose an account action">
                      <button
                        className={mode === "login" ? "mode-button active" : "mode-button"}
                        type="button"
                        aria-pressed={mode === "login"}
                        onClick={() => { setMode("login"); setError(""); setNotice(""); }}
                      >Sign in</button>
                      <button
                        className={mode === "register" ? "mode-button active" : "mode-button"}
                        type="button"
                        aria-pressed={mode === "register"}
                        onClick={() => { setMode("register"); setError(""); setNotice(""); }}
                      >Create account</button>
                    </div>
                  </div>
                ) : (
                  <button
                    className="text-button auth-back-button"
                    type="button"
                    onClick={() => { setMode("login"); setError(""); setNotice(""); }}
                  >
                    ← Back to sign in
                  </button>
                )}

                <form className="auth-form auth-form-cream" onSubmit={handleSubmit}>
                  {mode === "register" && (
                    <>
                      <div className="floating-field">
                        <input
                          id="register-nama"
                          name="nama"
                          type="text"
                          autoComplete="name"
                          maxLength={100}
                          placeholder=" "
                          required
                        />
                        <label htmlFor="register-nama">Full name</label>
                      </div>
                      <div className="field-row">
                        <div className="floating-field">
                          <input
                            id="register-nim"
                            name="nim"
                            type="text"
                            autoComplete="username"
                            maxLength={15}
                            placeholder=" "
                            required
                          />
                          <label htmlFor="register-nim">IPB Student ID (NIM)</label>
                        </div>
                        <div className="floating-field">
                          <input
                            id="register-prodi"
                            name="prodi"
                            type="text"
                            maxLength={100}
                            placeholder=" "
                            required
                          />
                          <label htmlFor="register-prodi">Degree program</label>
                        </div>
                      </div>
                      <div className="floating-field">
                        <input
                          id="register-no-hp"
                          name="no_hp"
                          type="tel"
                          autoComplete="tel"
                          maxLength={20}
                          placeholder=" "
                          required
                        />
                        <label htmlFor="register-no-hp">Phone number (WhatsApp)</label>
                      </div>
                    </>
                  )}
                  <div className="floating-field">
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      maxLength={100}
                      placeholder=" "
                      value={authEmail}
                      onChange={(event) => setAuthEmail(event.target.value)}
                      required
                    />
                    <label htmlFor="auth-email">Email</label>
                  </div>
                  {mode === "login" || mode === "register" ? (
                    <div className="field-group">
                      <div className="floating-field password-field">
                        <input
                          id="auth-password"
                          name="password"
                          type="password"
                          autoComplete={mode === "login" ? "current-password" : "new-password"}
                          minLength={8}
                          maxLength={72}
                          placeholder=" "
                          required
                        />
                        <label htmlFor="auth-password">Password</label>
                        <button
                          type="button"
                          className="password-toggle-btn"
                          aria-label="Toggle password visibility"
                          onClick={(e) => {
                            const input = e.currentTarget.parentElement?.querySelector("input");
                            if (input) {
                              const isPassword = input.type === "password";
                              input.type = isPassword ? "text" : "password";
                              e.currentTarget.classList.toggle("is-visible", isPassword);
                              e.currentTarget.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
                            }
                          }}
                        >
                          <svg className="eye-icon" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5ZM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5Zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3Z" />
                          </svg>
                          <svg className="eye-slash-icon" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.44-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7ZM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27ZM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2Zm4.31-.78 3.15 3.15.02-.17c0-1.66-1.34-3-3-3l-.17.02Z" />
                          </svg>
                        </button>
                      </div>
                      {mode === "register" && <span className="field-hint">Use at least 8 characters.</span>}
                    </div>
                  ) : mode === "reset-password" ? (
                    <>
                      <div className="floating-field">
                        <input
                          id="reset-code"
                          name="kode"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="[0-9]{6}"
                          minLength={6}
                          maxLength={6}
                          placeholder=" "
                          value={resetCode}
                          onChange={(event) => setResetCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                          required
                        />
                        <label htmlFor="reset-code">Six-digit reset code</label>
                      </div>
                      <div className="field-group">
                        <div className="floating-field password-field">
                          <input
                            id="reset-password-baru"
                            name="password_baru"
                            type="password"
                            autoComplete="new-password"
                            minLength={8}
                            maxLength={72}
                            placeholder=" "
                            required
                          />
                          <label htmlFor="reset-password-baru">New password</label>
                          <button
                            type="button"
                            className="password-toggle-btn"
                            aria-label="Toggle password visibility"
                            onClick={(e) => {
                              const input = e.currentTarget.parentElement?.querySelector("input");
                              if (input) {
                                const isPassword = input.type === "password";
                                input.type = isPassword ? "text" : "password";
                                e.currentTarget.classList.toggle("is-visible", isPassword);
                                e.currentTarget.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
                              }
                            }}
                          >
                            <svg className="eye-icon" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5ZM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5Zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3Z" />
                            </svg>
                            <svg className="eye-slash-icon" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                              <path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.44-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7ZM2 4.27l2.28 2.28.46.46C3.08 8.3 1.78 10.02 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27ZM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2Zm4.31-.78 3.15 3.15.02-.17c0-1.66-1.34-3-3-3l-.17.02Z" />
                            </svg>
                          </button>
                        </div>
                        <span className="field-hint">Use at least 8 characters.</span>
                      </div>
                    </>
                  ) : null}
                  {mode === "login" && (
                    <button
                      className="text-button forgot-password-button"
                      type="button"
                      onClick={() => { setMode("forgot-password"); setError(""); setNotice(""); }}
                    >
                      Forgot password?
                    </button>
                  )}
                  {error && (
                    <p className="form-message error" role="alert">
                      <svg className="message-icon" aria-hidden="true" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7 4a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm-1-9a1 1 0 0 0-1 1v4a1 1 0 1 0 2 0V6a1 1 0 0 0-1-1Z" clipRule="evenodd" />
                      </svg>
                      <span>{error}</span>
                    </p>
                  )}
                  {notice && (
                    <p className="form-message success" role="status">
                      <svg className="message-icon" aria-hidden="true" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.857-9.809a.75.75 0 0 0-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z" clipRule="evenodd" />
                      </svg>
                      <span>{notice}</span>
                    </p>
                  )}
                  <button className="button-primary auth-submit-btn" type="submit" disabled={busy}>
                    {busy ? (
                      <span className="btn-spinner-label">
                        <svg className="btn-spinner" viewBox="0 0 24 24" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" opacity="0.25" />
                          <path fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4Z" />
                        </svg>
                        <span>Please wait...</span>
                      </span>
                    ) : (
                      <>
                        <span>
                          {mode === "login"
                            ? "Sign in"
                            : mode === "register"
                              ? "Create account"
                              : mode === "forgot-password"
                                ? "Send reset code"
                                : "Reset password"}
                        </span>
                        <span aria-hidden="true">→</span>
                      </>
                    )}
                  </button>
                </form>
                <p className="privacy-note">Your account details are used solely to manage your LOGIX sessions and study materials.</p>
              </section>
            </div>
          </section>
        </div>
      )}

      {proofPreview && (
        <div
          className="proof-preview-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setProofPreview(null);
          }}
        >
          <section
            className="proof-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="proof-preview-title"
          >
            <div className="proof-preview-header">
              <div>
                <span className="section-kicker">PAYMENT EVIDENCE</span>
                <h2 id="proof-preview-title">Payment proof #{proofPreview.buktiId}</h2>
              </div>
              <button
                className="proof-preview-close"
                type="button"
                aria-label="Close payment proof preview"
                onClick={() => setProofPreview(null)}
              >
                ×
              </button>
            </div>
            <div className="proof-preview-content">
              {proofPreview.contentType.startsWith("image/") ? (
                <img src={proofPreview.url} alt={`Payment proof #${proofPreview.buktiId}`} />
              ) : proofPreview.contentType === "application/pdf" ? (
                <iframe
                  src={proofPreview.url}
                  title={`Payment proof #${proofPreview.buktiId}`}
                />
              ) : (
                <div className="proof-preview-download">
                  <p>This file format cannot be previewed in the browser.</p>
                  <a href={proofPreview.url} download={`bukti-${proofPreview.buktiId}`}>
                    Download payment proof
                  </a>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

    </main>
  );
}

export default App;
