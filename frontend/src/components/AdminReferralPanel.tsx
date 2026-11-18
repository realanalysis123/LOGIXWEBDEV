import { useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "../lib/api";

type ReferralStatusFilter = "semua" | "tersedia" | "terpakai" | "nonaktif";
type ReferralStatusCode = "tersedia" | "terpakai" | "kedaluwarsa" | "nonaktif";
type CreateMode = "single" | "batch";

export type AdminReferralItem = {
  kode: string;
  diskon_persen: number;
  aktif: boolean;
  maks_pemakaian: number | null;
  jumlah_terpakai: number;
  sisa_kuota: number | null;
  kedaluwarsa: boolean;
  status_kode: ReferralStatusCode;
  berlaku_sampai: string | null;
  catatan: string | null;
  dibuat_oleh: string | null;
  nama_pembuat: string | null;
  dibuat: string | null;
  total_pendaftaran: number;
  pemakai_terakhir: {
    no_pendaftaran: number;
    nama: string;
    status: string;
    tanggal_daftar: string;
  } | null;
};

type AdminReferralPanelProps = {
  formatDateTime: (value: string) => string;
  formatStatus: (value: string) => string;
};

const FILTER_LABELS: Record<ReferralStatusFilter, string> = {
  semua: "All",
  tersedia: "Available",
  terpakai: "Redeemed",
  nonaktif: "Inactive / Expired",
};

const CODE_STATUS_LABELS: Record<ReferralStatusCode, string> = {
  tersedia: "Available",
  terpakai: "Redeemed",
  kedaluwarsa: "Expired",
  nonaktif: "Inactive",
};

function authHeaders(): HeadersInit {
  const token = sessionStorage.getItem("logix_access_token");
  if (!token) throw new Error("Your session has ended. Please sign in again.");
  return { Authorization: `Bearer ${token}` };
}

function toIsoOrNull(localDateTime: string): string | null {
  const trimmed = localDateTime.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export default function AdminReferralPanel({
  formatDateTime,
  formatStatus,
}: AdminReferralPanelProps) {
  const [items, setItems] = useState<AdminReferralItem[]>([]);
  const [filterStatus, setFilterStatus] = useState<ReferralStatusFilter>("semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);

  const [createMode, setCreateMode] = useState<CreateMode>("single");
  const [singleCode, setSingleCode] = useState("");
  const [discountPct, setDiscountPct] = useState("10");
  const [unlimitedUses, setUnlimitedUses] = useState(false);
  const [maxUses, setMaxUses] = useState("1");
  const [expiresAt, setExpiresAt] = useState("");
  const [note, setNote] = useState("");
  const [batchCount, setBatchCount] = useState("4");
  const [batchPrefix, setBatchPrefix] = useState("LGX");

  const [createBusy, setCreateBusy] = useState(false);
  const [actionBusyCode, setActionBusyCode] = useState<string | null>(null);
  const [recentCodes, setRecentCodes] = useState<string[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ status: filterStatus });
    if (searchQuery.trim()) params.set("q", searchQuery.trim());

    setLoading(true);
    setError("");
    apiRequest<AdminReferralItem[]>(`/admin/referral?${params}`, {
      signal: controller.signal,
      headers: authHeaders(),
    })
      .then(setItems)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load referral codes.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [filterStatus, searchQuery, refreshVersion]);

  async function copyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(label);
      window.setTimeout(() => {
        setCopiedCode((current) => (current === label ? null : current));
      }, 1800);
    } catch {
      setError("Clipboard permission denied. Please copy the code manually.");
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateBusy(true);
    setError("");
    setNotice("");

    const parsedDiscount = Number(discountPct);
    const parsedMaxUses = unlimitedUses ? null : Math.max(1, Number(maxUses) || 1);
    const isoExpiry = toIsoOrNull(expiresAt);
    const cleanNote = note.trim() || null;

    if (!Number.isFinite(parsedDiscount) || parsedDiscount <= 0 || parsedDiscount > 100) {
      setError("Discount percentage must be between 1 and 100.");
      setCreateBusy(false);
      return;
    }

    try {
      if (createMode === "single") {
        const created = await apiRequest<AdminReferralItem>("/admin/referral", {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            kode: singleCode.trim().toUpperCase() || null,
            diskon_persen: parsedDiscount,
            maks_pemakaian: parsedMaxUses,
            berlaku_sampai: isoExpiry,
            catatan: cleanNote,
          }),
        });
        setRecentCodes([created.kode]);
        setSingleCode("");
        setNote("");
        setNotice(`Referral code ${created.kode} created.`);
      } else {
        const count = Math.min(50, Math.max(1, Number(batchCount) || 1));
        const created = await apiRequest<{ dibuat: number; items: AdminReferralItem[] }>(
          "/admin/referral/batch",
          {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({
              jumlah: count,
              prefix: batchPrefix.trim().toUpperCase() || "LGX",
              diskon_persen: parsedDiscount,
              maks_pemakaian: parsedMaxUses,
              berlaku_sampai: isoExpiry,
              catatan: cleanNote,
            }),
          },
        );
        setRecentCodes(created.items.map((item) => item.kode));
        setNote("");
        setNotice(`Generated ${created.dibuat} unique referral codes.`);
      }
      setRefreshVersion((current) => current + 1);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to create referral code.",
      );
    } finally {
      setCreateBusy(false);
    }
  }

  async function toggleCodeActive(item: AdminReferralItem) {
    setActionBusyCode(item.kode);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/admin/referral/${encodeURIComponent(item.kode)}`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ aktif: !item.aktif }),
      });
      setNotice(
        !item.aktif
          ? `Code ${item.kode} reactivated.`
          : `Code ${item.kode} deactivated.`,
      );
      setRefreshVersion((current) => current + 1);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update referral code.",
      );
    } finally {
      setActionBusyCode(null);
    }
  }

  async function deleteCode(item: AdminReferralItem) {
    setActionBusyCode(item.kode);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/admin/referral/${encodeURIComponent(item.kode)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      setRecentCodes((current) => current.filter((code) => code !== item.kode));
      setNotice(`Code ${item.kode} deleted.`);
      setRefreshVersion((current) => current + 1);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to delete referral code.",
      );
    } finally {
      setActionBusyCode(null);
    }
  }

  return (
    <section className="catalog-section referral-admin-panel" aria-labelledby="referral-admin-title">
      <div className="catalog-section-heading">
        <div>
          <span className="section-kicker">ADMIN DESK · REFERRAL CODES</span>
          <h2 id="referral-admin-title">Create and manage 10% referral codes</h2>
        </div>
        <span className="selection-count">{items.length} codes</span>
      </div>

      <form className="referral-admin-creator" onSubmit={(event) => void handleCreate(event)}>
        <div className="referral-creator-top">
          <div className="payment-status-tabs" role="group" aria-label="Code creation mode">
            <button
              type="button"
              className={createMode === "single" ? "payment-status-tab active" : "payment-status-tab"}
              onClick={() => setCreateMode("single")}
            >
              Single code
            </button>
            <button
              type="button"
              className={createMode === "batch" ? "payment-status-tab active" : "payment-status-tab"}
              onClick={() => setCreateMode("batch")}
            >
              Batch generate (class group)
            </button>
          </div>
          <span className="referral-creator-hint">
            {createMode === "single"
              ? "Leave code blank to auto-generate a random LGX code."
              : "Generate 1 unique single-use code per student who posted an IG Story."}
          </span>
        </div>

        <div className="referral-creator-grid">
          {createMode === "single" ? (
            <label>
              Custom code (optional)
              <input
                type="text"
                value={singleCode}
                maxLength={50}
                placeholder="Auto-generate (e.g. LGX-7K2M9Q)"
                onChange={(event) => setSingleCode(event.target.value.toUpperCase().replace(/\s+/g, ""))}
              />
            </label>
          ) : (
            <>
              <label>
                Number of codes (1–50)
                <input
                  type="number"
                  min={1}
                  max={50}
                  required
                  value={batchCount}
                  onChange={(event) => setBatchCount(event.target.value)}
                />
              </label>
              <label>
                Code prefix
                <input
                  type="text"
                  minLength={2}
                  maxLength={12}
                  required
                  value={batchPrefix}
                  onChange={(event) => setBatchPrefix(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                />
              </label>
            </>
          )}

          <label>
            Discount (%)
            <input
              type="number"
              min={1}
              max={100}
              step="1"
              required
              value={discountPct}
              onChange={(event) => setDiscountPct(event.target.value)}
            />
          </label>

          <label>
            Usage limit
            <div className="referral-limit-row">
              <input
                type="number"
                min={1}
                max={1000}
                disabled={unlimitedUses}
                value={unlimitedUses ? "" : maxUses}
                placeholder={unlimitedUses ? "Unlimited" : "1"}
                onChange={(event) => setMaxUses(event.target.value)}
              />
              <label className="referral-checkbox">
                <input
                  type="checkbox"
                  checked={unlimitedUses}
                  onChange={(event) => setUnlimitedUses(event.target.checked)}
                />
                Unlimited
              </label>
            </div>
          </label>

          <label>
            Expires at (optional)
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
            />
          </label>

          <label className="referral-note-field">
            Recipient / class note (optional)
            <input
              type="text"
              maxLength={180}
              placeholder={createMode === "batch" ? "e.g. Calculus Class IG Story · 15 Nov" : "e.g. Alya - IG Story 15 Nov"}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
        </div>

        <div className="referral-creator-actions">
          <button className="button-primary" type="submit" disabled={createBusy}>
            {createBusy
              ? "Creating..."
              : createMode === "single"
                ? "Create referral code"
                : `Generate ${Math.min(50, Math.max(1, Number(batchCount) || 1))} unique codes`}
          </button>
        </div>
      </form>

      {recentCodes.length > 0 && (
        <div className="referral-recent-banner" role="status">
          <div className="referral-recent-head">
            <strong>Ready to send ({recentCodes.length})</strong>
            <button
              type="button"
              className="button-secondary"
              onClick={() => void copyText("ALL", recentCodes.join("\n"))}
            >
              {copiedCode === "ALL" ? "Copied all!" : "Copy all"}
            </button>
          </div>
          <div className="referral-recent-chips">
            {recentCodes.map((code) => (
              <button
                key={code}
                type="button"
                className="referral-copy-chip"
                onClick={() => void copyText(code, code)}
              >
                <code>{code}</code>
                <span>{copiedCode === code ? "Copied" : "Copy"}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="referral-toolbar">
        <div className="payment-status-tabs" role="group" aria-label="Filter referral codes">
          {(Object.keys(FILTER_LABELS) as ReferralStatusFilter[]).map((statusKey) => (
            <button
              key={statusKey}
              type="button"
              className={filterStatus === statusKey ? "payment-status-tab active" : "payment-status-tab"}
              aria-pressed={filterStatus === statusKey}
              onClick={() => setFilterStatus(statusKey)}
            >
              {FILTER_LABELS[statusKey]}
            </button>
          ))}
        </div>
        <input
          className="referral-search-input"
          type="search"
          placeholder="Search code or note..."
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
        />
      </div>

      {notice && <p className="form-message success" role="status">{notice}</p>}
      {error && <p className="form-message error" role="alert">{error}</p>}

      {loading ? (
        <p className="catalog-state">Loading referral codes...</p>
      ) : items.length === 0 ? (
        <p className="catalog-state">No referral codes match this filter yet.</p>
      ) : (
        <div className="referral-code-grid">
          {items.map((item) => {
            const busy = actionBusyCode === item.kode;
            const statusClass =
              item.status_kode === "tersedia"
                ? "payment-status-diterima"
                : item.status_kode === "terpakai"
                  ? "payment-status-menunggu"
                  : "payment-status-ditolak";
            return (
              <article className="payment-proof-card referral-code-card" key={item.kode}>
                <div className="payment-proof-card-top">
                  <div className="referral-code-title">
                    <code className="referral-code-badge">{item.kode}</code>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => void copyText(item.kode, item.kode)}
                    >
                      {copiedCode === item.kode ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <span className={`payment-status-pill ${statusClass}`}>
                    {CODE_STATUS_LABELS[item.status_kode]}
                  </span>
                </div>

                <div className="payment-proof-meta">
                  <span>Discount</span>
                  <strong>{item.diskon_persen}% OFF</strong>
                  <span>Usage</span>
                  <strong>
                    {item.maks_pemakaian === null
                      ? `${item.jumlah_terpakai} used (Unlimited)`
                      : `${item.jumlah_terpakai} / ${item.maks_pemakaian} used`}
                  </strong>
                  <span>Note</span>
                  <strong>{item.catatan || "—"}</strong>
                  <span>Expires</span>
                  <strong>{item.berlaku_sampai ? formatDateTime(item.berlaku_sampai) : "No expiration"}</strong>
                  {item.pemakai_terakhir && (
                    <>
                      <span>Redeemed by</span>
                      <strong>
                        #{item.pemakai_terakhir.no_pendaftaran} · {item.pemakai_terakhir.nama} ({formatStatus(item.pemakai_terakhir.status)})
                      </strong>
                    </>
                  )}
                </div>

                <div className="referral-card-actions">
                  <button
                    type="button"
                    className="button-secondary"
                    disabled={busy}
                    onClick={() => void toggleCodeActive(item)}
                  >
                    {busy ? "Saving..." : item.aktif ? "Deactivate" : "Reactivate"}
                  </button>
                  {item.total_pendaftaran === 0 && (
                    <button
                      type="button"
                      className="customer-cancel-button"
                      disabled={busy}
                      onClick={() => void deleteCode(item)}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
