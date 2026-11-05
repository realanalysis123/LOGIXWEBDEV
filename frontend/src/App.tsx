import {
  useEffect,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import { apiBlob, apiRequest } from "./lib/api";

type Mode = "login" | "register" | "forgot-password" | "reset-password";
type Workspace = "booking" | "modules" | "registrations" | "payments" | "calendar" | "availability" | "attendance" | "reviews";
type ReviewStatus = "menunggu" | "diterima" | "ditolak";
type AttendanceStatus = "hadir" | "izin" | "sakit" | "alpa";
type SessionMode = "reguler" | "paham";
type ClassType = "online" | "offline";

type User = {
  nim: string;
  nama: string;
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
  jenis_kelas: ClassType | null;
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

type CustomerRegistration = {
  no_pendaftaran: number;
  status: string;
  tanggal_daftar: string;
  harga_final: number | null;
  batas_bayar: string | null;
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

type RegistrationDetail = {
  no_pendaftaran: number;
  status: string;
  tanggal_daftar: string;
  harga_awal: number | null;
  harga_final: number | null;
  batas_bayar: string | null;
  kode_referral: string | null;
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
};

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

type Tutor = {
  nim: string;
  nama: string;
  prodi: string;
  mata_kuliah: string[];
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
  rentang_tersedia: { awal: string; akhir: string }[];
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
const WEEKDAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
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
  hadir: "Hadir",
  izin: "Izin",
  sakit: "Sakit",
  alpa: "Alpa",
};

function formatDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatStatus(status: string) {
  return REGISTRATION_STATUS_LABELS[status] ?? status.replace(/_/g, " ");
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("id-ID", {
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
  const [authEmail, setAuthEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<Workspace>("booking");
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
  const [packagesLoading, setPackagesLoading] = useState(false);
  const [packagesError, setPackagesError] = useState("");
  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState("");
  const [calendarSlots, setCalendarSlots] = useState<CalendarSlot[]>([]);
  const [calendarDaysLoading, setCalendarDaysLoading] = useState(false);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [calendarError, setCalendarError] = useState("");
  const [registrationNo, setRegistrationNo] = useState<number | null>(null);
  const [registration, setRegistration] = useState<Record<string, unknown> | null>(null);
  const [paymentReceiptId, setPaymentReceiptId] = useState<number | null>(null);
  const [flowError, setFlowError] = useState("");
  const [modules, setModules] = useState<Module[]>([]);
  const [modulesLoading, setModulesLoading] = useState(false);
  const [modulesError, setModulesError] = useState("");
  const [selectedClassDate, setSelectedClassDate] = useState("");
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
  const [publicReviews, setPublicReviews] = useState<PublicReview[]>([]);
  const [publicReviewsLoading, setPublicReviewsLoading] = useState(true);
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
  const activeScheduleTutorNim = courseChoices[scheduleCourseCode]?.tutorNim ?? null;
  const activeScheduleChoice = courseChoices[scheduleCourseCode];
  const activeSchedulePackage = sessionPackages.find(
    (item) => item.paket_sesi_id === activeScheduleChoice?.sessionPackageId,
  );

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
    if (!selectedClassDate) {
      setTutorClasses([]);
      setTutorClassesError("");
      return;
    }
    const token = sessionStorage.getItem("logix_access_token");
    if (!token) return;

    const controller = new AbortController();
    const query = new URLSearchParams();
    if (selectedClassDate) query.set("tanggal", selectedClassDate);
    setTutorClassesLoading(true);
    setTutorClassesError("");
    const queryString = query.toString();
    apiRequest<TutorClass[]>(`/tutor/kelas${queryString ? `?${queryString}` : ""}`, {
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
  }, [user, workspace, selectedClassDate]);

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
    setPublicReviewsLoading(true);
    setPublicReviewsError("");
    apiRequest<PublicReview[]>("/ulasan", { signal: controller.signal })
      .then(setPublicReviews)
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
  }, []);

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
        setPackageTypes(result.tipe_paket);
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
    setRegistrationNo(null);
    setRegistration(null);
    setPaymentReceiptId(null);
    setSelectedRegistrationNo(null);
    setRegistrationDetail(null);
    setRegistrationActionError("");
    setRegistrationActionNotice("");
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
      const result = await apiRequest<{ jam_diblokir?: number; jam_dibuka?: number }>(
        "/tutor/libur/rentang",
        {
          method: action === "block" ? "POST" : "DELETE",
          headers: { Authorization: "Bearer " + token },
          body,
        },
      );
      const count = action === "block" ? result.jam_diblokir : result.jam_dibuka;
      setAvailabilityActionNotice(
        action === "block"
          ? `${count ?? 0} session time(s) blocked within the selected range.`
          : `${count ?? 0} session time(s) reopened within the selected range.`,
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

  function toggleSlot(date: string, time: string) {
    const code = scheduleCourseCode;
    if (!code) return;
    setFlowError("");
    const tutorNim = courseChoice(code).tutorNim;
    const otherTutorSlots = selectedCourseCodes
      .filter((otherCode) => otherCode !== code && courseChoice(otherCode).tutorNim === tutorNim)
      .flatMap((otherCode) => courseChoice(otherCode).slots);
    updateCourseChoice(code, (choice) => {
      const exists = choice.slots.some((slot) => slot.tanggal === date && slot.jam_mulai === time);
      if (exists) {
        return {
          ...choice,
          slots: choice.slots.filter((slot) => slot.tanggal !== date || slot.jam_mulai !== time),
        };
      }
      const maxSessions = courseSessionPackage(code)?.jumlah_sesi ?? 0;
      if (choice.slots.length >= maxSessions) return choice;
      const startMinute = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
      const overlaps = choice.slots.some((slot) => {
        if (slot.tanggal !== date) return false;
        const otherStart = Number(slot.jam_mulai.slice(0, 2)) * 60 + Number(slot.jam_mulai.slice(3, 5));
        return Math.abs(startMinute - otherStart) < 120;
      });
      const sharedDaySlots = otherTutorSlots.filter((slot) => slot.tanggal === date);
      const overlapsOtherCourse = sharedDaySlots.some((slot) => {
        const otherStart = Number(slot.jam_mulai.slice(0, 2)) * 60 + Number(slot.jam_mulai.slice(3, 5));
        return Math.abs(startMinute - otherStart) < 120;
      });
      if (
        overlaps
        || overlapsOtherCourse
        || choice.slots.filter((slot) => slot.tanggal === date).length + sharedDaySlots.length >= 2
      ) return choice;
      return {
        ...choice,
        slots: [...choice.slots, { tanggal: date, jam_mulai: time }].sort((a, b) =>
          `${a.tanggal} ${a.jam_mulai}`.localeCompare(`${b.tanggal} ${b.jam_mulai}`),
        ),
      };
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
            kode_referral: referralCode.trim() || null,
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
    const file = (new FormData(form).get("file"));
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
      setAttendanceActionNotice("Absensi berhasil disimpan.");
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
      setReviewSubmissionNotice("Ulasan terkirim dan menunggu moderasi admin.");
      form.reset();
    } catch (requestError) {
      setReviewSubmissionError(
        requestError instanceof Error ? requestError.message : "Unable to submit your review.",
      );
    } finally {
      setReviewSubmissionBusy(false);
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
      setAdminReviewNotice(status === "diterima"
        ? "Ulasan disetujui dan akan ditampilkan kepada publik."
        : "Ulasan ditolak.");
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
      setAdminReviewNotice("Testimoni ditambahkan dan menunggu moderasi.");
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
      setAdminReviewNotice("Perubahan nama dan ulasan berhasil disimpan.");
    } catch (requestError) {
      setAdminReviewActionError(
        requestError instanceof Error ? requestError.message : "Unable to save this review.",
      );
    } finally {
      setAdminReviewActionId(null);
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
  const calendarMonthLabel = calendarMonth.toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
  const groupedModules = modules.reduce<Record<string, Module[]>>((groups, module) => {
    (groups[module.kode_mk] ??= []).push(module);
    return groups;
  }, {});

  return (
    <main className="page-shell">
      <header className="topbar">
        <div className="brand-group">
          <button
            className="brand"
            type="button"
            aria-label="Replay the LOGIX integral x logo animation"
            onClick={replayLogo}
          >
            <svg
              key={logoReplay}
              className="brand-logo play"
              viewBox="170 440 1230 620"
              role="img"
              aria-labelledby="header-logo-title"
            >
              <title id="header-logo-title">LOGIX Education</title>
              <g className="logo-integral">
                <path d="M540 466C585 462 610 495 598 528C588 552 555 550 546 536C538 522 544 505 530 497C512 490 488 515 468 565C430 660 400 760 365 840C335 910 295 953 250 952C212 951 190 922 199 892C207 868 245 868 254 890C260 906 258 922 272 922C292 920 315 868 340 790C380 680 412 590 444 528C468 488 505 466 540 466Z" />
              </g>
              <g className="logo-radical">
                <path pathLength="1" d="M420 828L510 915L625 612L1215 608" />
              </g>
              <text className="logo-letters" x="640" y="860" textLength="445" lengthAdjust="spacingAndGlyphs">ogı</text>
              <g
                key={logoXSpin}
                className={logoXSpin ? "logo-x spin" : "logo-x"}
                data-logo-x
              >
                <text x="1112" y="858">x</text>
              </g>
              <text className="logo-education" x="583" y="1026" textLength="435" lengthAdjust="spacing">education</text>
            </svg>
          </button>
        </div>
        <span className="environment-label">STUDENT PORTAL</span>
      </header>

      <div className={user ? "auth-layout catalog-layout" : "auth-layout"}>
        <section
          className={user ? "catalog-panel" : "auth-panel"}
          aria-labelledby={user ? "catalog-title" : "auth-title"}
        >
          {checkingSession ? (
            <p className="session-check">Checking your session...</p>
          ) : user ? (
            <div className="catalog-content">
              <div className="catalog-heading">
                <span className="eyebrow"><span className="status-dot" /> YOUR LOGIX LEARNING SPACE</span>
                <div className="catalog-heading-row">
                  <div>
                    <h1 id="catalog-title">
                      {workspace === "modules"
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
                          : step < 7
                            ? "Plan your learning."
                            : "Your registration is ready."}
                    </h1>
                    <p className="panel-description">
                      {workspace === "modules"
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
                            : `Welcome, ${user.nama}. Complete each step to arrange your learning sessions.`}
                    </p>
                  </div>
                  <button className="button-secondary sign-out-button" type="button" onClick={signOut}>
                    Sign out
                  </button>
                </div>
              </div>

              <nav className="workspace-nav" aria-label="Learning space">
                {!user.is_admin && !user.is_tutor && (
                  <button
                    type="button"
                    className={workspace === "booking" ? "workspace-tab active" : "workspace-tab"}
                    aria-current={workspace === "booking" ? "page" : undefined}
                    onClick={() => setWorkspace("booking")}
                  >
                    <span aria-hidden="true">✦</span> Book a class
                  </button>
                )}
                {!user.is_admin && !user.is_tutor && (
                  <button
                    type="button"
                    className={workspace === "registrations" ? "workspace-tab active" : "workspace-tab"}
                    aria-current={workspace === "registrations" ? "page" : undefined}
                    onClick={() => setWorkspace("registrations")}
                  >
                    <span aria-hidden="true">▣</span> My registrations
                  </button>
                )}
                {!user.is_admin && !user.is_tutor && (
                  <>
                    <button
                      type="button"
                      className={workspace === "attendance" ? "workspace-tab active" : "workspace-tab"}
                      aria-current={workspace === "attendance" ? "page" : undefined}
                      onClick={() => setWorkspace("attendance")}
                    >
                      <span aria-hidden="true">✓</span> My attendance
                    </button>
                    <button
                      type="button"
                      className={workspace === "reviews" ? "workspace-tab active" : "workspace-tab"}
                      aria-current={workspace === "reviews" ? "page" : undefined}
                      onClick={() => setWorkspace("reviews")}
                    >
                      <span aria-hidden="true">★</span> My reviews
                    </button>
                  </>
                )}
                {(!user.is_admin || user.is_tutor) && (
                  <button
                    type="button"
                    className={workspace === "modules" ? "workspace-tab active" : "workspace-tab"}
                    aria-current={workspace === "modules" ? "page" : undefined}
                    onClick={() => setWorkspace("modules")}
                  >
                    <span aria-hidden="true">▤</span> {user.is_tutor ? "Tutor desk" : "My modules"}
                  </button>
                )}
                {(user.is_admin || user.is_tutor) && (
                  <button
                    type="button"
                    className={workspace === "attendance" ? "workspace-tab active" : "workspace-tab"}
                    aria-current={workspace === "attendance" ? "page" : undefined}
                    onClick={() => setWorkspace("attendance")}
                  >
                    <span aria-hidden="true">✓</span> {user.is_admin ? "Attendance review" : "Attendance"}
                  </button>
                )}
                {user.is_tutor && (
                  <button
                    type="button"
                    className={workspace === "availability" ? "workspace-tab active" : "workspace-tab"}
                    aria-current={workspace === "availability" ? "page" : undefined}
                    onClick={() => setWorkspace("availability")}
                  >
                    <span aria-hidden="true">◷</span> My availability
                  </button>
                )}
                {user.is_admin && (
                  <>
                    <button
                      type="button"
                      className={workspace === "calendar" ? "workspace-tab active" : "workspace-tab"}
                      aria-current={workspace === "calendar" ? "page" : undefined}
                      onClick={() => setWorkspace("calendar")}
                    >
                      <span aria-hidden="true">▦</span> Manage calendar
                    </button>
                    <button
                      type="button"
                      className={workspace === "payments" ? "workspace-tab active" : "workspace-tab"}
                      aria-current={workspace === "payments" ? "page" : undefined}
                      onClick={() => {
                        setPaymentNotice("");
                        setWorkspace("payments");
                      }}
                    >
                      <span aria-hidden="true">◉</span> Payment review
                    </button>
                    <button
                      type="button"
                      className={workspace === "reviews" ? "workspace-tab active" : "workspace-tab"}
                      aria-current={workspace === "reviews" ? "page" : undefined}
                      onClick={() => setWorkspace("reviews")}
                    >
                      <span aria-hidden="true">★</span> Review moderation
                    </button>
                  </>
                )}
              </nav>

              {workspace === "booking" && !user.is_admin && !user.is_tutor ? (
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
                  ) : courses.length ? (
                    <div className="course-grid">
                      {courses.map((course) => {
                        const selected = selectedCourseCodes.includes(course.kode_mk);
                        return (
                          <button
                            key={course.kode_mk}
                            className={selected ? "course-card selected" : "course-card"}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => toggleCourse(course.kode_mk)}
                          >
                            <span className="course-code">{course.kode_mk}</span>
                            <span className="course-name">{course.nama_mk}</span>
                            <span className="course-check" aria-hidden="true">{selected ? "✓" : "+"}</span>
                          </button>
                        );
                      })}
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
                              <span className="course-tutor-code">{code}</span>
                              <div>
                                <span className="section-kicker">SUBJECT {selectedCourseCodes.indexOf(code) + 1}</span>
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
                                    <button
                                      key={tutor.nim}
                                      className={selected ? "course-tutor-option selected" : "course-tutor-option"}
                                      type="button"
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
                                    >
                                      <span className="tutor-avatar" aria-hidden="true">
                                        {tutor.nama.trim().charAt(0).toUpperCase()}
                                      </span>
                                      <span className="tutor-info">
                                        <strong>{tutor.nama}</strong>
                                        <span>{tutor.prodi}</span>
                                      </span>
                                      <span className="course-tutor-check" aria-hidden="true">
                                        {selected ? "✓" : "+"}
                                      </span>
                                    </button>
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
                      <div className="package-grid" role="group" aria-label="Choose group size">
                        {packageTypes.map((item) => (
                          <button
                            key={item.tipe_paket_id}
                            className={selectedPackageTypeId === item.tipe_paket_id ? "package-card selected" : "package-card"}
                            type="button"
                            aria-pressed={selectedPackageTypeId === item.tipe_paket_id}
                            onClick={() => {
                              setSelectedPackageTypeId(item.tipe_paket_id);
                              setExtraParticipants((current) => current.slice(0, item.maks_peserta - 1));
                            }}
                          >
                            <strong>{item.nama_tipe}</strong>
                            <span>{item.min_peserta === item.maks_peserta
                              ? `${item.min_peserta} participant${item.min_peserta === 1 ? "" : "s"}`
                              : `${item.min_peserta}–${item.maks_peserta} participants`}</span>
                            <span>From {formatPrice(item.tarif_per_sesi)} / session / person</span>
                          </button>
                        ))}
                      </div>

                      {selectedCourseCodes.map((code) => {
                        const course = courses.find((item) => item.kode_mk === code);
                        const choice = courseChoice(code);
                        const selectedSessionPackage = courseSessionPackage(code);
                        const courseModules = moduleCatalog.filter((module) => module.kode_mk === code);
                        return (
                          <section className="session-mode-section" key={code} aria-labelledby={`package-${code}`}>
                            <div className="catalog-section-heading">
                              <div>
                                <span className="section-kicker">{code}</span>
                                <h2 id={`package-${code}`}>{course?.nama_mk ?? code}</h2>
                              </div>
                              <span className="selection-count">
                                {selectedSessionPackage
                                  ? `${selectedSessionPackage.jumlah_sesi} sessions`
                                  : "Package not selected"}
                              </span>
                            </div>
                            <div className="session-mode-grid" role="group" aria-label={`Choose learning style for ${course?.nama_mk ?? code}`}>
                              {([
                                ["reguler", "Regular", "Build a broad learning plan across the sessions."],
                                ["paham", "Paham", "Choose a focused learning path for the sessions."],
                              ] as const).map(([mode, label, description]) => (
                                <button
                                  key={mode}
                                  className={choice.mode === mode ? "session-mode-card selected" : "session-mode-card"}
                                  type="button"
                                  aria-pressed={choice.mode === mode}
                                  onClick={() => chooseSessionMode(code, mode)}
                                >
                                  <span className="session-mode-marker" aria-hidden="true">
                                    {mode === "reguler" ? "↗" : "◎"}
                                  </span>
                                  <span className="session-mode-copy">
                                    <strong>{label}</strong>
                                    <span>{description}</span>
                                  </span>
                                  <span className="session-mode-check" aria-hidden="true">
                                    {choice.mode === mode ? "✓" : ""}
                                  </span>
                                </button>
                              ))}
                            </div>
                            {choice.mode && (
                              <div className="session-count-section">
                                <div className="catalog-section-heading">
                                  <div>
                                    <span className="section-kicker">SESSION PACKAGE · {choice.mode.toUpperCase()}</span>
                                    <h3>Choose the number of sessions</h3>
                                  </div>
                                </div>
                                <div className="package-grid" role="group" aria-label={`Choose session package for ${course?.nama_mk ?? code}`}>
                                  {sessionPackages.filter((item) => item.mode === choice.mode).map((item) => (
                                    <button
                                      key={item.paket_sesi_id}
                                      className={choice.sessionPackageId === item.paket_sesi_id ? "package-card selected" : "package-card"}
                                      type="button"
                                      aria-pressed={choice.sessionPackageId === item.paket_sesi_id}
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
                                      <strong>{item.jumlah_sesi} session{item.jumlah_sesi === 1 ? "" : "s"}</strong>
                                      <span>{item.jumlah_materi} study material{item.jumlah_materi === 1 ? "" : "s"}</span>
                                    </button>
                                  ))}
                                </div>
                                {sessionPackages.every((item) => item.mode !== choice.mode) && (
                                  <p className="catalog-state">No packages are available for this learning style.</p>
                                )}
                              </div>
                            )}
                            {selectedSessionPackage && (
                              <section className="material-selection" aria-labelledby={`materials-${code}`}>
                                <div className="catalog-section-heading">
                                  <div>
                                    <span className="section-kicker">MATCH YOUR SESSIONS</span>
                                    <h3 id={`materials-${code}`}>Choose study materials</h3>
                                  </div>
                                  <span className="selection-count">
                                    {choice.moduleIds.length} / {selectedSessionPackage.jumlah_materi} selected
                                  </span>
                                </div>
                                <p className="catalog-state">
                                  Choose the specific sub-topics you want for {course?.nama_mk ?? code}.
                                </p>
                                {moduleCatalogError ? (
                                  <p className="form-message error" role="alert">{moduleCatalogError}</p>
                                ) : moduleCatalogLoading ? (
                                  <p className="catalog-state">Loading study materials...</p>
                                ) : courseModules.length ? (
                                  <div className="material-option-grid" role="group" aria-label={`Choose study materials for ${course?.nama_mk ?? code}`}>
                                    {courseModules.map((module) => {
                                      const selectedIndex = choice.moduleIds.indexOf(module.modul_id);
                                      const selected = selectedIndex !== -1;
                                      const limitReached = choice.moduleIds.length >= selectedSessionPackage.jumlah_materi;
                                      return (
                                        <button
                                          key={module.modul_id}
                                          className={selected ? "material-option selected" : "material-option"}
                                          type="button"
                                          aria-pressed={selected}
                                          disabled={!selected && limitReached}
                                          onClick={() => toggleModuleSelection(code, module.modul_id)}
                                        >
                                          <span className="material-option-number">
                                            {selected ? String(selectedIndex + 1).padStart(2, "0") : "＋"}
                                          </span>
                                          <span className="material-option-copy">
                                            <strong>{module.sub_materi}</strong>
                                            <span>
                                              {selected ? `Session ${materialSessionNumber(code, selectedIndex)} · ` : ""}
                                              {module.kode_mk} · {module.nama_mk}
                                            </span>
                                          </span>
                                          <span className="material-option-check" aria-hidden="true">
                                            {selected ? "✓" : ""}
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
                              </section>
                            )}
                          </section>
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
                              <label>Student ID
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
                          <label className="referral-field">Referral code (optional)
                            <input value={referralCode} onChange={(event) => setReferralCode(event.target.value)} maxLength={50} />
                          </label>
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
                      <span className="section-kicker">STEP 04</span>
                      <h2 id="schedule-title">Choose sessions for each subject</h2>
                    </div>
                    <span className="selection-count">
                      {selectedCourseCodes.reduce((total, code) => total + courseChoice(code).slots.length, 0)} / {selectedCourseCodes.reduce((total, code) => total + (courseSessionPackage(code)?.jumlah_sesi ?? 0), 0)} selected
                    </span>
                  </div>
                  <div className="schedule-course-tabs" role="tablist" aria-label="Select a subject to schedule">
                    {selectedCourseCodes.map((code) => {
                      const course = courses.find((item) => item.kode_mk === code);
                      const choice = courseChoice(code);
                      const required = courseSessionPackage(code)?.jumlah_sesi ?? 0;
                      const complete = required > 0 && choice.slots.length === required;
                      return (
                        <button
                          key={code}
                          id={`schedule-tab-${code}`}
                          className={[
                            "schedule-course-tab",
                            scheduleCourseCode === code ? "active" : "",
                            complete ? "complete" : "",
                          ].filter(Boolean).join(" ")}
                          type="button"
                          role="tab"
                          aria-selected={scheduleCourseCode === code}
                          onClick={() => {
                            setScheduleCourseCode(code);
                            setSelectedDate("");
                            setCalendarDays([]);
                            setCalendarSlots([]);
                            setCalendarError("");
                          }}
                        >
                          <span className="schedule-course-tab-top">
                            <span className="schedule-course-code">{code}</span>
                            <span className="schedule-course-progress">{choice.slots.length}/{required}</span>
                          </span>
                          <strong>{course?.nama_mk ?? code}</strong>
                          <span>{tutors.find((tutor) => tutor.nim === choice.tutorNim)?.nama ?? "Tutor belum dipilih"}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="schedule-course-summary">
                    <span className="schedule-summary-icon" aria-hidden="true">◷</span>
                    <p>
                      <strong>{courses.find((course) => course.kode_mk === scheduleCourseCode)?.nama_mk ?? "Subject"} schedule</strong>
                      <span>
                        Tutor {tutors.find((tutor) => tutor.nim === activeScheduleTutorNim)?.nama ?? "—"} ·
                        {" "}{activeScheduleChoice?.slots.length ?? 0} of {activeSchedulePackage?.jumlah_sesi ?? 0} sessions selected.
                        {" "}Each session lasts two hours.
                      </span>
                    </p>
                  </div>
                  {calendarError && <p className="form-message error" role="alert">{calendarError}</p>}
                  <div className="calendar-month">
                    <h3>{calendarMonthLabel}</h3>
                    <div className="calendar-controls">
                      <button
                        type="button"
                        className="button-secondary calendar-today"
                        onClick={() => {
                          const today = new Date();
                          setCalendarMonth(new Date(today.getFullYear(), today.getMonth(), 1));
                          setSelectedDate(todayString);
                        }}
                      >Today</button>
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
                      >‹</button>
                      <button
                        type="button"
                        className="button-secondary calendar-arrow"
                        aria-label="Next month"
                        onClick={() => {
                          setCalendarMonth((month) => new Date(month.getFullYear(), month.getMonth() + 1, 1));
                          setSelectedDate("");
                        }}
                      >›</button>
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
                      return (
                        <button
                          key={dateString}
                          className={[
                            "calendar-day",
                            inMonth ? "" : "outside-month",
                            selectedDate === dateString ? "selected" : "",
                            dateString === todayString ? "today" : "",
                          ].filter(Boolean).join(" ")}
                          type="button"
                          role="gridcell"
                          aria-label={`${date.toLocaleDateString("id-ID", { dateStyle: "full" })}${available ? `, ${calendarDay?.slot_bebas} start times available` : ", unavailable"}`}
                          aria-pressed={selectedDate === dateString}
                          disabled={!inMonth || dateString < todayString || !available || calendarDaysLoading}
                          onClick={() => {
                            setSelectedDate(dateString);
                            setCalendarError("");
                          }}
                        >
                          <span className="calendar-day-number">{date.getDate()}</span>
                          {calendarDaysLoading ? (
                            <span className="calendar-loading-mark" aria-hidden="true" />
                          ) : calendarDay?.rentang_tersedia.map((range) => (
                            <span className="calendar-availability" key={`${range.awal}-${range.akhir}`}>
                              {range.awal.slice(0, 5)}–{range.akhir.slice(0, 5)}
                            </span>
                          ))}
                          {available && <small>{calendarDay?.slot_bebas} start times</small>}
                        </button>
                      );
                    })}
                  </div>
                  {calendarDaysLoading && <p className="catalog-state">Loading tutor availability...</p>}
                  {!calendarDaysLoading && !calendarError && calendarDays.length === 0 && (
                    <p className="catalog-state">No availability is listed for this month.</p>
                  )}
                  {selectedDate && (
                    <div className="slot-section">
                      <h3>Choose a two-hour session for {new Date(`${selectedDate}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "long" })}</h3>
                      {slotsLoading ? (
                        <p className="catalog-state">Loading time slots...</p>
                      ) : calendarSlots.filter((slot) => slot.status === "tersedia").length ? (
                        <div className="slot-grid">
                          {calendarSlots.filter((slot) => slot.status === "tersedia").map((slot) => {
                            const selected = (activeScheduleChoice?.slots ?? []).some((item) => item.tanggal === selectedDate && item.jam_mulai === slot.waktu_mulai);
                            const tutorDaySlots = selectedCourseCodes.flatMap((code) =>
                              courseChoice(code).tutorNim === activeScheduleTutorNim
                                ? courseChoice(code).slots.filter((item) => item.tanggal === selectedDate)
                                : [],
                            );
                            const full = ((activeScheduleChoice?.slots.length ?? 0) >= (activeSchedulePackage?.jumlah_sesi ?? 0) && !selected)
                              || (!selected && tutorDaySlots.length >= 2)
                              || (!selected && tutorDaySlots.some((item) => {
                                const otherStart = Number(item.jam_mulai.slice(0, 2)) * 60 + Number(item.jam_mulai.slice(3, 5));
                                const thisStart = Number(slot.waktu_mulai.slice(0, 2)) * 60 + Number(slot.waktu_mulai.slice(3, 5));
                                return Math.abs(otherStart - thisStart) < 120;
                              }));
                            return (
                              <button
                                key={slot.waktu_mulai}
                                className={selected ? "slot-card selected" : "slot-card"}
                                type="button"
                                disabled={full}
                                aria-pressed={selected}
                                onClick={() => toggleSlot(selectedDate, slot.waktu_mulai)}
                              >
                                Start {slot.waktu_mulai.slice(0, 5)} · ends {slot.waktu_selesai.slice(0, 5)}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        !slotsLoading && <p className="catalog-state">No two-hour sessions are available on this date.</p>
                      )}
                    </div>
                  )}
                  {(activeScheduleChoice?.slots.length ?? 0) > 0 && (
                    <ul className="selected-slot-list">
                      {(activeScheduleChoice?.slots ?? []).map((slot) => (
                        <li key={`${slot.tanggal}-${slot.jam_mulai}`}>
                          {new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "medium" })} · {slot.jam_mulai.slice(0, 5)}
                          <button type="button" className="text-button" onClick={() => toggleSlot(slot.tanggal, slot.jam_mulai)}>Remove</button>
                        </li>
                      ))}
                    </ul>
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
                    {selectedCourseCodes.map((code, index) => {
                      const course = courses.find((item) => item.kode_mk === code);
                      const choice = courseChoice(code);
                      const typeId = `class-format-${code}`;
                      const locationId = `class-location-${code}`;
                      return (
                        <article className="class-format-card" key={code}>
                          <div className="class-format-card-heading">
                            <span className="class-format-index">{String(index + 1).padStart(2, "0")}</span>
                            <div>
                              <span className="section-kicker">{code}</span>
                              <h3>{course?.nama_mk ?? code}</h3>
                            </div>
                            <span className="class-format-badge">
                              {choice.classType === "online" ? "ONLINE" : choice.classType === "offline" ? "OFFLINE" : "PILIH FORMAT"}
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
                        return `${course?.nama_mk ?? code}: ${tutor?.nama ?? "—"} · ${sessionPackage?.jumlah_sesi ?? 0} sessions (${sessionPackage?.mode ?? "—"}) · ${classFormat} · ${materials.join(", ")}`;
                      }).join(" | ")}</strong>
                    </div>
                    <div><span>Group package</span><strong>{selectedPackage()?.nama_tipe}</strong></div>
                    <div><span>Participants</span><strong>{extraParticipants.length + 1} participant{extraParticipants.length === 0 ? "" : "s"}</strong></div>
                    <div>
                      <span>Schedules by subject</span>
                      <strong>{selectedCourseCodes.map((code) => {
                        const name = courses.find((course) => course.kode_mk === code)?.nama_mk ?? code;
                        const schedules = courseChoice(code).slots.map((slot) =>
                          `${new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "medium" })} ${slot.jam_mulai.slice(0, 5)}`,
                        );
                        return `${name}: ${schedules.join(", ")}`;
                      }).join(" | ")}</strong>
                    </div>
                    <div className="review-total">
                      <span>Final total</span>
                      <strong>{formatPrice(Number(registration?.harga_final ?? 0))}</strong>
                    </div>
                  </div>
                  <p className="catalog-state">
                    Registration {String(registration?.status ?? "menunggu_pembayaran")}.
                    {" "}Payment deadline: {registration?.batas_bayar
                      ? formatDateTime(String(registration.batas_bayar))
                      : "check with the admin"}.
                    {" "}Your selected schedule is held while you complete payment.
                  </p>
                </section>
              )}

              {step === 7 && (
                <section className="catalog-section" aria-labelledby="payment-title">
                  <div className="catalog-section-heading">
                    <div>
                      <span className="section-kicker">STEP 07 · REGISTRATION #{registrationNo}</span>
                      <h2 id="payment-title">Payment and confirmation</h2>
                    </div>
                  </div>
                  {registration && (
                    <div className="review-card">
                      <div><span>Registration status</span><strong>{String(registration.status ?? "menunggu_pembayaran")}</strong></div>
                      <div><span>Final amount</span><strong>{formatPrice(Number(registration.harga_final ?? 0))}</strong></div>
                      <div><span>Payment deadline</span><strong>{registration.batas_bayar ? new Date(String(registration.batas_bayar)).toLocaleString("id-ID") : "Check with the admin"}</strong></div>
                    </div>
                  )}
                  <div className="payment-checkout">
                    <div className="qris-panel">
                      <div className="qris-copy">
                        <span className="section-kicker">QUICK PAYMENT · QRIS</span>
                        <h3>Scan to pay LOGIX Education</h3>
                        <p>
                          Use your preferred QRIS-enabled banking or e-wallet app. Enter the exact amount shown above, then save your payment confirmation.
                        </p>
                        <span className="qris-merchant">LOGIX EDUCATION</span>
                      </div>
                      <div className="qris-image-frame">
                        <img
                          className="qris-image"
                          src="/logix-qris.jpeg"
                          alt="QRIS payment code for LOGIX Education"
                        />
                        <span className="qris-image-caption">Scan with your payment app</span>
                      </div>
                    </div>
                    <p className="payment-instructions">
                      After paying, upload your transfer receipt below. Your class and selected study materials will be confirmed after admin verification.
                    </p>
                  </div>
                  {paymentReceiptId ? (
                    <p className="form-message success" role="status">
                      Payment proof received (reference #{paymentReceiptId}). Your payment is waiting for admin verification.
                    </p>
                  ) : (
                    <form className="payment-form" onSubmit={uploadPaymentProof}>
                      <label>Upload transfer proof (JPG, PNG, or PDF · max 5 MB)
                        <input name="file" type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" required />
                      </label>
                      <button className="button-primary" type="submit" disabled={busy}>
                        {busy ? "Uploading..." : "Upload payment proof"}
                      </button>
                    </form>
                  )}
                </section>
              )}

              {flowError && <p className="form-message error" role="alert">{flowError}</p>}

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
                <section className="catalog-section learning-library" aria-labelledby="modules-title">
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
                                  <span>Package</span><strong>{item.nama_tipe}</strong>
                                </div>
                                {item.detail_matkul?.length ? (
                                  <div className="course-class-detail-list">
                                    {item.detail_matkul.map((course) => (
                                      <section className="tutor-class-detail" key={course.kode_mk}>
                                        <span className="section-kicker">{course.kode_mk}</span>
                                        <h3>{course.nama_mk}</h3>
                                        <p><strong>Tutor:</strong> {course.tutor}</p>
                                        <p><strong>Schedule:</strong> {course.jadwal
                                          .map((slot) => `${new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "medium" })} ${slot.waktu_mulai.slice(0, 5)}`)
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
                                            <p><span>Lokasi dapat bersifat tentatif dan berubah tergantung kondisi.</span></p>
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
                                        <p><span>Lokasi dapat bersifat tentatif dan berubah tergantung kondisi.</span></p>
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
                        <label>
                          Filter by date
                          <input
                            type="date"
                            value={selectedClassDate}
                            min={todayString}
                            onChange={(event) => setSelectedClassDate(event.target.value)}
                          />
                        </label>
                      </div>
                      <p className="catalog-state">
                        Showing all upcoming classes. Choose a date to narrow the list.
                      </p>
                      {selectedClassDate && (
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => setSelectedClassDate("")}
                        >
                          Clear date filter
                        </button>
                      )}
                      {tutorClassesError ? (
                        <p className="form-message error" role="alert">{tutorClassesError}</p>
                      ) : tutorClassesLoading ? (
                        <p className="catalog-state">Loading your confirmed classes...</p>
                      ) : tutorClasses.length ? (
                        <div className="payment-proof-grid">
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
                                <span>Package</span><strong>{tutorClass.nama_tipe}</strong>
                                <span>Class format</span><strong>{tutorClass.jenis_kelas === "online" ? "Online" : tutorClass.jenis_kelas === "offline" ? "Offline" : "Not set"}</strong>
                                <span>Study mode</span><strong>{tutorClass.mode} · {tutorClass.jumlah_sesi} sessions</strong>
                                <span>Subjects</span><strong>{tutorClass.materi || "—"}</strong>
                                <span>Payment status</span><strong>{formatStatus(tutorClass.status)}</strong>
                              </div>
                              {tutorClass.jenis_kelas === "online" && (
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
                              {tutorClass.jenis_kelas === "offline" && (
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
                                    <strong>Session {index + 1} · {new Date(`${session.tanggal}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "long" })}</strong>
                                    <span>{session.waktu_mulai.slice(0, 5)}–{session.waktu_selesai.slice(0, 5)} WIB</span>
                                  </p>
                                ))}
                              </div>
                            </article>
                          ))}
                        </div>
                      ) : (
                        <p className="catalog-state">
                          {selectedClassDate
                            ? "No confirmed classes are scheduled with you on this date."
                            : "No upcoming confirmed classes are assigned to you."}
                        </p>
                      )}
                    </section>
                  )}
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
                                  <span>{module.modul_id} · {module.format.toUpperCase()} study guide</span>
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
                              <span>Package</span><strong>{item.nama_tipe}</strong>
                              <span>Subjects</span><strong>{item.detail_matkul?.map((course) => course.nama_mk).join(", ") || item.nama_tipe}</strong>
                              <span>Submitted</span><strong>{formatDateTime(item.tanggal_daftar)}</strong>
                              <span>Amount</span><strong>{item.harga_final == null ? "Not calculated" : formatPrice(item.harga_final)}</strong>
                              <span>Payment deadline</span><strong>{item.batas_bayar ? formatDateTime(item.batas_bayar) : "—"}</strong>
                              <span>Your role</span><strong>{item.peran}</strong>
                            </div>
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
                                  <span>Session plan</span><strong>{registrationDetail.jumlah_sesi} · {registrationDetail.mode}</strong>
                                  {registrationDetail.kode_referral && (
                                    <><span>Referral code</span><strong>{registrationDetail.kode_referral}</strong></>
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
                                              `${new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "medium" })} ${slot.waktu_mulai.slice(0, 5)}–${slot.waktu_selesai.slice(0, 5)} (${formatStatus(slot.status)})`,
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
                                          <strong>{new Date(`${slot.tanggal}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "medium" })}</strong>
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
                                {new Date(`${session.tanggal}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "medium" })}
                                {" · "}{session.waktu_mulai.slice(0, 5)}–{session.waktu_selesai.slice(0, 5)}
                              </span>
                              {session.tutor && <span>Tutor: {session.tutor}</span>}
                              <div className="attendance-customer-participants">
                                {session.peserta.map((participant) => (
                                  <div className="attendance-customer-participant" key={participant.nim}>
                                    <strong>{participant.nama}</strong>
                                    <span className={`attendance-status attendance-status-${participant.status ?? "pending"}`}>
                                      {participant.status
                                        ? ATTENDANCE_STATUS_LABELS[participant.status]
                                        : "Belum dicatat"}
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
                              {new Date(`${session.tanggal}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "full" })}
                              {" · "}{session.waktu_mulai.slice(0, 5)}–{session.waktu_selesai.slice(0, 5)}
                            </strong>
                            {session.tutor && <span>Tutor: {session.tutor}</span>}
                          </div>
                          <div className="attendance-participant-list">
                            {session.peserta.map((participant) => {
                              const key = `${session.jadwal_id}:${participant.nim}`;
                              const status = attendanceEdits[key] ?? participant.status ?? "";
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
                                      <option value="">Pilih status</option>
                                      {(Object.keys(ATTENDANCE_STATUS_LABELS) as AttendanceStatus[]).map((value) => (
                                        <option value={value} key={value}>{ATTENDANCE_STATUS_LABELS[value]}</option>
                                      ))}
                                    </select>
                                    <button
                                      className="button-secondary"
                                      type="button"
                                      disabled={!status || status === participant.status || attendanceActionBusy !== null}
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
                              aria-label={`${date.toLocaleDateString("id-ID", { dateStyle: "full" })}${closure ? `, blocked: ${closure.keterangan}` : ""}`}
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
                      {calendarClosureDate && (
                        <div className="calendar-selected-actions">
                          <h3>{new Date(`${calendarClosureDate}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "full" })}</h3>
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
                          aria-label={`${date.toLocaleDateString("id-ID", { dateStyle: "full" })}, ${availableCount} available time slots${availability?.ditutup_seharian ? ", day blocked" : ""}${availability?.hari_ditutup_admin ? ", closed by admin" : ""}`}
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
                          ) : availability?.hari_ditutup_admin ? (
                            <span className="calendar-day-status">Admin closed</span>
                          ) : availability?.ditutup_seharian ? (
                            <span className="calendar-day-status">All day off</span>
                          ) : availability ? (
                            <small>{availableCount} times open</small>
                          ) : null}
                        </button>
                      );
                    })}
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
                              <h3>{new Date(`${selectedAvailabilityDate}T00:00:00`).toLocaleDateString("id-ID", { dateStyle: "full" })}</h3>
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
                                  Unavailable from
                                  <input
                                    type="time"
                                    value={unavailableRangeStart}
                                    onChange={(event) => setUnavailableRangeStart(event.target.value)}
                                  />
                                </label>
                                <label>
                                  Until
                                  <input
                                    type="time"
                                    value={unavailableRangeEnd}
                                    onChange={(event) => setUnavailableRangeEnd(event.target.value)}
                                  />
                                </label>
                                <p className="catalog-state">
                                  Only full two-hour sessions inside this range will be affected.
                                </p>
                                {(() => {
                                  const matchingSlots = availability.jam.filter((slot) =>
                                    unavailableRangeStart
                                    && unavailableRangeEnd
                                    && slot.waktu_mulai.slice(0, 5) >= unavailableRangeStart
                                    && slot.waktu_selesai.slice(0, 5) <= unavailableRangeEnd,
                                  );
                                  const canBlock = matchingSlots.some((slot) => slot.status === "tersedia");
                                  const canReopen = matchingSlots.some((slot) => slot.status === "libur");
                                  return (
                                    <>
                                      <p className="catalog-state">
                                        {unavailableRangeStart && unavailableRangeEnd
                                          ? `${matchingSlots.length} complete session(s) fit in this range.`
                                          : "Enter a start and end time to preview matching sessions."}
                                      </p>
                                      <div className="availability-range-actions">
                                        <button
                                          className="button-primary"
                                          type="button"
                                          disabled={!canBlock || availabilityActionBusy || availability.ditutup_seharian}
                                          onClick={() => void updateTutorUnavailableRange("block")}
                                        >
                                          Block range
                                        </button>
                                        <button
                                          className="button-secondary"
                                          type="button"
                                          disabled={!canReopen || availabilityActionBusy}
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
                                {availability.jam.map((slot) => (
                                  <div
                                    className={`availability-slot-summary-row availability-time-${slot.status}`}
                                    key={slot.waktu_mulai}
                                  >
                                    <strong>{slot.waktu_mulai.slice(0, 5)}–{slot.waktu_selesai.slice(0, 5)}</strong>
                                    <span>
                                      {slot.status === "libur" ? "Unavailable"
                                        : slot.status === "ditahan" ? "Waiting for payment"
                                          : slot.status === "terpakai" ? "Booked class"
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
                              <span>Pendaftaran #{proof.no_pendaftaran}</span>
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
                    Lokasi dapat bersifat tentatif dan berubah tergantung kondisi.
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
          ) : (
            <>
              <span className="eyebrow"><span className="status-dot" /> YOUR LOGIX LEARNING SPACE</span>
              <h1 id="auth-title">
                {mode === "forgot-password"
                  ? "Recover your account."
                  : mode === "reset-password"
                    ? "Choose a new password."
                    : "Make your next move."}
              </h1>
              <p className="panel-description">
                {mode === "forgot-password"
                  ? "We’ll send a one-time reset code to the email address on your account."
                  : mode === "reset-password"
                    ? "Enter the six-digit code from your email and set a new password."
                    : "Sign in or create your account to continue your learning journey."}
              </p>

              {mode === "login" || mode === "register" ? (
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
              ) : (
                <button
                  className="text-button auth-back-button"
                  type="button"
                  onClick={() => { setMode("login"); setError(""); setNotice(""); }}
                >
                  Back to sign in
                </button>
              )}

              <form className="auth-form" onSubmit={handleSubmit}>
                {mode === "register" && (
                  <>
                    <label>
                      Full name
                      <input name="nama" type="text" autoComplete="name" maxLength={100} required />
                    </label>
                    <div className="field-row">
                      <label>
                        Student ID
                        <input name="nim" type="text" autoComplete="username" maxLength={15} required />
                      </label>
                      <label>
                        Degree program
                        <input name="prodi" type="text" maxLength={100} required />
                      </label>
                    </div>
                  </>
                )}
                <label>
                  Email
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={100}
                    value={authEmail}
                    onChange={(event) => setAuthEmail(event.target.value)}
                    required
                  />
                </label>
                {mode === "login" || mode === "register" ? (
                  <label>
                    Password
                    <input
                      name="password"
                      type="password"
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      minLength={8}
                      maxLength={72}
                      required
                    />
                    {mode === "register" && <span className="field-hint">Use at least 8 characters.</span>}
                  </label>
                ) : mode === "reset-password" ? (
                  <>
                    <label>
                      Six-digit reset code
                      <input
                        name="kode"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        minLength={6}
                        maxLength={6}
                        value={resetCode}
                        onChange={(event) => setResetCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                        required
                      />
                    </label>
                    <label>
                      New password
                      <input
                        name="password_baru"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={72}
                        required
                      />
                      <span className="field-hint">Use at least 8 characters.</span>
                    </label>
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
                {error && <p className="form-message error" role="alert">{error}</p>}
                {notice && <p className="form-message success" role="status">{notice}</p>}
                <button className="button-primary" type="submit" disabled={busy}>
                  {busy
                    ? "Please wait..."
                    : mode === "login"
                      ? "Sign in"
                      : mode === "register"
                        ? "Create account"
                        : mode === "forgot-password"
                          ? "Send reset code"
                          : "Reset password"}
                  {!busy && <span aria-hidden="true">→</span>}
                </button>
              </form>
              <p className="privacy-note">Your account details are used to manage your LOGIX learning services.</p>
            </>
          )}
        </section>

        <aside className="study-panel" aria-label="The LOGIX learning approach">
          <div className="study-panel-top">BUILT FOR YOUR GROWTH</div>
          <div className="study-art" aria-hidden="true">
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
            <div className="study-notes">
              <div className="study-note note-understand"><span>01</span><b>Understand</b></div>
              <div className="study-note note-practice"><span>02</span><b>Practice</b></div>
              <div className="study-note note-grow"><span>03</span><b>Grow</b></div>
            </div>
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
          <div className="study-panel-copy">
            <span className="study-kicker">ONE CLEAR STEP AT A TIME</span>
            <h2>Making complex topics simple with logix</h2>
            <p>Understand more, one simple step at a time.</p>
          </div>
          <section className="public-testimonials" aria-labelledby="public-testimonials-title">
            <div className="public-testimonials-heading">
              <span className="study-kicker">LEARNER STORIES</span>
              <h2 id="public-testimonials-title">Experiences shared with LOGIX</h2>
            </div>
            {publicReviewsError ? (
              <p className="public-testimonials-state" role="alert">{publicReviewsError}</p>
            ) : publicReviewsLoading ? (
              <p className="public-testimonials-state">Loading approved reviews...</p>
            ) : publicReviews.length ? (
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
                          Peserta LOGIX
                        </span>
                      )}
                    </span>
                    <ReviewStars rating={review.star_rating} />
                    <blockquote>{review.ulasan}</blockquote>
                    <time
                      className="public-testimonial-date"
                      dateTime={review.tanggal_ulasan}
                    >
                      {formatDateTime(review.tanggal_ulasan)}
                    </time>
                  </article>
                ))}
              </div>
            ) : (
              <p className="public-testimonials-state">Approved learner testimonials will appear here.</p>
            )}
          </section>
        </aside>
      </div>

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
                <h2 id="proof-preview-title">Bukti pembayaran #{proofPreview.buktiId}</h2>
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
                <img src={proofPreview.url} alt={`Bukti pembayaran #${proofPreview.buktiId}`} />
              ) : proofPreview.contentType === "application/pdf" ? (
                <iframe
                  src={proofPreview.url}
                  title={`Bukti pembayaran #${proofPreview.buktiId}`}
                />
              ) : (
                <div className="proof-preview-download">
                  <p>This file format cannot be previewed in the browser.</p>
                  <a href={proofPreview.url} download={`bukti-${proofPreview.buktiId}`}>
                    Download bukti pembayaran
                  </a>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <nav className="social-links-corner" aria-label="Hubungi LOGIX">
        <a
          className="social-link social-link-whatsapp"
          href="https://wa.me/6281772329978"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Hubungi LOGIX melalui WhatsApp"
          title="WhatsApp LOGIX"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path className="whatsapp-bubble" d="M20.2 11.5a8.2 8.2 0 0 1-12.1 7.2L3.5 20l1.3-4.4a8.2 8.2 0 1 1 15.4-4.1Z" />
            <path
              className="whatsapp-phone"
              d="M8.1 6.8c-.3.1-.8.9-.8 1.5 0 .7.5 1.8 1.6 2.9 1.2 1.3 2.4 2.2 3.7 2.7 1 .4 1.7.3 2.1 0 .4-.3.7-.9.7-1.2 0-.2-.1-.3-.4-.5l-1.5-.7c-.2-.1-.4-.1-.5.1l-.6.7c-.2.2-.3.2-.5.1-.6-.3-1.2-.6-1.7-1.2-.5-.5-.9-1-1.1-1.4-.1-.2 0-.4.1-.5l.5-.6c.1-.2.2-.3.1-.5l-.7-1.4c-.1-.2-.3-.3-.5-.3Z"
            />
          </svg>
          <span>WhatsApp</span>
        </a>
        <a
          className="social-link social-link-instagram"
          href="https://instagram.com/logix_edu"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Kunjungi Instagram LOGIX"
          title="Instagram LOGIX"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
            <circle cx="12" cy="12" r="4" />
            <circle className="social-icon-dot" cx="17.6" cy="6.8" r="1" />
          </svg>
          <span>Instagram</span>
        </a>
      </nav>

      <footer className="page-footer">
        <span>© LOGIX Education</span>
        <span>Making complex topics simple with logix</span>
      </footer>
    </main>
  );
}

export default App;
