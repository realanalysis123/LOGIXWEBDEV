import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

export type CalendarSlotBooking = {
  awal: string;
  akhir: string;
  status: "terpakai" | "ditahan";
};

export type CalendarDayData = {
  tanggal: string;
  total_slot: number;
  slot_bebas: number;
  warna: string;
  hari_ditutup_admin?: boolean;
  ditutup_seharian?: boolean;
  rentang_tersedia: { awal: string; akhir: string }[];
  rentang_terbooking: CalendarSlotBooking[];
  rentang_libur?: { awal: string; akhir: string }[];
};

type TutorScheduleViewerProps = {
  tutorNim: string;
  tutorName: string;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatClockTime(time: string): string {
  return time.slice(0, 5);
}

function authHeaders(): HeadersInit {
  const token = sessionStorage.getItem("logix_access_token");
  if (!token) throw new Error("Your session has ended. Please sign in again.");
  return { Authorization: `Bearer ${token}` };
}

export default function TutorScheduleViewer({
  tutorNim,
  tutorName,
}: TutorScheduleViewerProps) {
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [calendarDays, setCalendarDays] = useState<CalendarDayData[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState<string>("");

  const todayString = formatDate(new Date());

  // Fetch tutor calendar for the selected month
  useEffect(() => {
    if (!tutorNim) return;

    const start = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
    const end = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0);
    const query = new URLSearchParams({
      awal: formatDate(start),
      akhir: formatDate(end),
    });

    const controller = new AbortController();
    setLoading(true);
    setError("");

    apiRequest<CalendarDayData[]>(
      `/tutor/${encodeURIComponent(tutorNim)}/kalender?${query}`,
      {
        signal: controller.signal,
        headers: authHeaders(),
      },
    )
      .then((data) => {
        setCalendarDays(data);
        // Default selectedDate to first date with bookings/blocks or first date
        if (data.length > 0 && !selectedDate) {
          const firstWithActivity =
            data.find(
              (d) =>
                d.rentang_terbooking.length > 0 ||
                (d.rentang_libur && d.rentang_libur.length > 0) ||
                d.ditutup_seharian ||
                d.hari_ditutup_admin,
            ) || data[0];
          setSelectedDate(firstWithActivity.tanggal);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load tutor availability calendar.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [tutorNim, calendarMonth]);

  // Calendar 42-day grid
  const monthFirst = new Date(
    calendarMonth.getFullYear(),
    calendarMonth.getMonth(),
    1,
  );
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

  const calendarMonthLabel = calendarMonth.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const selectedDayData = calendarDays.find((d) => d.tanggal === selectedDate);

  // Month Statistics (Booked, Pending, Blocked)
  const totalBookedSessions = calendarDays.reduce(
    (acc, day) =>
      acc + day.rentang_terbooking.filter((b) => b.status === "terpakai").length,
    0,
  );
  const totalPendingSessions = calendarDays.reduce(
    (acc, day) =>
      acc + day.rentang_terbooking.filter((b) => b.status === "ditahan").length,
    0,
  );
  const totalBlockedEntries = calendarDays.reduce(
    (acc, day) =>
      acc +
      (day.hari_ditutup_admin || day.ditutup_seharian ? 1 : 0) +
      (day.rentang_libur?.length ?? 0),
    0,
  );

  return (
    <div className="tutor-schedule-viewer-container">
      <div className="tutor-schedule-header">
        <div>
          <span className="section-kicker">SCHEDULE & AVAILABILITY</span>
          <h3>{tutorName}</h3>
          <p className="tutor-schedule-meta">NIM: {tutorNim}</p>
        </div>

        <div className="tutor-schedule-stats-pills">
          <div className="schedule-stat-pill booked">
            <span className="stat-count">{totalBookedSessions}</span>
            <span className="stat-label">Booked</span>
          </div>
          <div className="schedule-stat-pill pending">
            <span className="stat-count">{totalPendingSessions}</span>
            <span className="stat-label">Pending</span>
          </div>
          <div className="schedule-stat-pill blocked">
            <span className="stat-count">{totalBlockedEntries}</span>
            <span className="stat-label">Blocked</span>
          </div>
        </div>
      </div>

      {error && <p className="form-message error">{error}</p>}

      <div className="tutor-schedule-main-layout">
        {/* Left: Monthly Calendar */}
        <div className="tutor-schedule-calendar-pane">
          <div className="calendar-month">
            <h4>{calendarMonthLabel}</h4>
            <div className="calendar-controls">
              <button
                type="button"
                className="button-secondary calendar-today"
                onClick={() => {
                  const now = new Date();
                  setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  setSelectedDate(todayString);
                }}
              >
                Today
              </button>
              <button
                type="button"
                className="button-secondary calendar-arrow"
                aria-label="Previous month"
                onClick={() => {
                  setCalendarMonth(
                    (m) => new Date(m.getFullYear(), m.getMonth() - 1, 1),
                  );
                }}
              >
                ‹
              </button>
              <button
                type="button"
                className="button-secondary calendar-arrow"
                aria-label="Next month"
                onClick={() => {
                  setCalendarMonth(
                    (m) => new Date(m.getFullYear(), m.getMonth() + 1, 1),
                  );
                }}
              >
                ›
              </button>
            </div>
          </div>

          <div className="month-calendar" role="grid">
            {WEEKDAYS.map((day) => (
              <div className="calendar-weekday" role="columnheader" key={day}>
                {day}
              </div>
            ))}
            {calendarGridDates.map((date) => {
              const dateString = formatDate(date);
              const inMonth = date.getMonth() === calendarMonth.getMonth();
              const dayData = calendarDays.find((d) => d.tanggal === dateString);
              const bookedRanges = dayData?.rentang_terbooking ?? [];
              const blockedRanges = (dayData?.rentang_libur ?? []).map((r) => ({
                awal: r.awal,
                akhir: r.akhir,
                status: "libur" as const,
              }));
              const allTimeEntries = [...bookedRanges, ...blockedRanges].sort(
                (a, b) => a.awal.localeCompare(b.awal),
              );
              const isFullDayBlocked = Boolean(
                dayData?.hari_ditutup_admin || dayData?.ditutup_seharian,
              );
              const isSelected = selectedDate === dateString;
              const isToday = dateString === todayString;

              return (
                <button
                  key={dateString}
                  type="button"
                  className={[
                    "calendar-day",
                    inMonth ? "" : "outside-month",
                    isSelected ? "selected" : "",
                    isToday ? "today" : "",
                    isFullDayBlocked ? "availability-day-blocked" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => setSelectedDate(dateString)}
                >
                  <span className="calendar-day-number">{date.getDate()}</span>

                  {dayData?.hari_ditutup_admin && (
                    <span className="calendar-day-status">Admin closed</span>
                  )}
                  {!dayData?.hari_ditutup_admin && dayData?.ditutup_seharian && (
                    <span className="calendar-day-status">Blocked</span>
                  )}

                  {/* Booked, Pending, and Blocked time range chips */}
                  {!dayData?.ditutup_seharian &&
                    allTimeEntries.slice(0, 2).map((range) => (
                      <span
                        key={`${range.awal}-${range.akhir}-${range.status}`}
                        className={`calendar-availability-chip availability-time-${range.status}`}
                        title={
                          range.status === "terpakai"
                            ? "Booked class"
                            : range.status === "ditahan"
                              ? "Pending (waiting payment)"
                              : "Blocked time"
                        }
                      >
                        {formatClockTime(range.awal)}–{formatClockTime(range.akhir)}
                      </span>
                    ))}
                  {!dayData?.ditutup_seharian && allTimeEntries.length > 2 && (
                    <small className="calendar-booking-more">
                      +{allTimeEntries.length - 2} more
                    </small>
                  )}
                </button>
              );
            })}
          </div>

          {loading && <p className="catalog-state">Loading tutor schedule...</p>}
        </div>

        {/* Right: Selected Day Inspector */}
        <aside className="tutor-schedule-day-inspector">
          <div className="day-inspector-header">
            <h4>
              {selectedDate
                ? new Date(`${selectedDate}T00:00:00`).toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })
                : "Select a date"}
            </h4>
            {selectedDate === todayString && <span className="today-badge">Today</span>}
          </div>

          {selectedDayData ? (
            <div className="day-inspector-body">
              {/* Booked & Pending Teaching Sessions */}
              <div className="inspector-section">
                <span className="inspector-section-title">
                  Teaching Schedule ({selectedDayData.rentang_terbooking.length})
                </span>
                {selectedDayData.rentang_terbooking.length ? (
                  <ul className="inspector-booking-list">
                    {selectedDayData.rentang_terbooking.map((b, idx) => (
                      <li
                        key={idx}
                        className={`inspector-booking-item ${b.status}`}
                      >
                        <div className="booking-time">
                          <span className="booking-dot"></span>
                          <strong>
                            {formatClockTime(b.awal)} – {formatClockTime(b.akhir)}
                          </strong>
                        </div>
                        <span className={`booking-status-tag ${b.status}`}>
                          {b.status === "terpakai" ? "Booked" : "Pending"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="inspector-empty-text">No booked or pending classes on this date.</p>
                )}
              </div>

              {/* Blocked / Unavailable Times */}
              <div className="inspector-section">
                <span className="inspector-section-title">
                  Blocked Times (
                  {(selectedDayData.hari_ditutup_admin || selectedDayData.ditutup_seharian ? 1 : 0) +
                    (selectedDayData.rentang_libur?.length ?? 0)}
                  )
                </span>
                {selectedDayData.hari_ditutup_admin ||
                selectedDayData.ditutup_seharian ||
                (selectedDayData.rentang_libur && selectedDayData.rentang_libur.length > 0) ? (
                  <ul className="inspector-booking-list">
                    {selectedDayData.hari_ditutup_admin && (
                      <li className="inspector-booking-item libur">
                        <div className="booking-time">
                          <span className="booking-dot"></span>
                          <strong>All Day</strong>
                        </div>
                        <span className="booking-status-tag libur">Admin Closed</span>
                      </li>
                    )}
                    {selectedDayData.ditutup_seharian && (
                      <li className="inspector-booking-item libur">
                        <div className="booking-time">
                          <span className="booking-dot"></span>
                          <strong>All Day</strong>
                        </div>
                        <span className="booking-status-tag libur">Blocked</span>
                      </li>
                    )}
                    {(selectedDayData.rentang_libur ?? []).map((range, idx) => (
                      <li key={idx} className="inspector-booking-item libur">
                        <div className="booking-time">
                          <span className="booking-dot"></span>
                          <strong>
                            {formatClockTime(range.awal)} – {formatClockTime(range.akhir)}
                          </strong>
                        </div>
                        <span className="booking-status-tag libur">Blocked</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="inspector-empty-text">
                    No blocked times on this date.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="inspector-empty-text">
              Click on any date in the calendar to inspect teaching hours and blocked times.
            </p>
          )}

          <div className="tutor-schedule-legend">
            <span className="legend-title">Legend</span>
            <div className="legend-items">
              <div>
                <span className="calendar-legend-swatch booked" /> Booked Class
              </div>
              <div>
                <span className="calendar-legend-swatch pending" /> Pending Payment
              </div>
              <div>
                <span className="calendar-legend-swatch blocked" /> Blocked / Unavailable
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
