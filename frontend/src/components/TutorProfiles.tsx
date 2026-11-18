import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { apiMediaUrl, apiRequest } from "../lib/api";
import TutorScheduleViewer from "./TutorScheduleViewer";

export type TutorProfile = {
  nim: string;
  nama: string;
  prodi: string;
  foto_url: string | null;
  deskripsi: string | null;
  pencapaian: string[];
  mata_kuliah?: string[];
};

type TutorProfilesProps = {
  isAdmin: boolean;
  isTutor: boolean;
};

type ProfileResponse = Omit<TutorProfile, "mata_kuliah">;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const CROP_STAGE_SIZE = 280;

function authHeaders(): HeadersInit {
  const token = sessionStorage.getItem("logix_access_token");
  if (!token) throw new Error("Your session has ended. Please sign in again.");
  return { Authorization: `Bearer ${token}` };
}

function profilePath(isAdmin: boolean, nim: string) {
  return isAdmin
    ? `/admin/tutor/${encodeURIComponent(nim)}/profil`
    : "/tutor/profil-saya";
}

function ProfileAvatar({
  profile,
  large = false,
}: {
  profile: Pick<TutorProfile, "nama" | "foto_url">;
  large?: boolean;
}) {
  return profile.foto_url ? (
    <img
      className={large ? "tutor-profile-photo large" : "tutor-profile-photo"}
      src={apiMediaUrl(profile.foto_url)}
      alt={`Photo of ${profile.nama}`}
    />
  ) : (
    <span
      className={large ? "tutor-profile-placeholder large" : "tutor-profile-placeholder"}
      aria-hidden="true"
    >
      {profile.nama.trim().charAt(0).toUpperCase()}
    </span>
  );
}

function PhotoCropDialog({
  source,
  onCancel,
  onConfirm,
}: {
  source: string;
  onCancel: () => void;
  onConfirm: (photo: Blob) => Promise<void>;
}) {
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dragStart = useRef<{ pointerX: number; pointerY: number; x: number; y: number } | null>(null);

  const baseScale = dimensions
    ? CROP_STAGE_SIZE / Math.min(dimensions.width, dimensions.height)
    : 1;
  const renderedWidth = dimensions ? dimensions.width * baseScale * zoom : CROP_STAGE_SIZE;
  const renderedHeight = dimensions ? dimensions.height * baseScale * zoom : CROP_STAGE_SIZE;

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      setDimensions({ width: image.naturalWidth, height: image.naturalHeight });
      setZoom(1);
      setOffset({
        x: (CROP_STAGE_SIZE - image.naturalWidth * CROP_STAGE_SIZE / Math.min(image.naturalWidth, image.naturalHeight)) / 2,
        y: (CROP_STAGE_SIZE - image.naturalHeight * CROP_STAGE_SIZE / Math.min(image.naturalWidth, image.naturalHeight)) / 2,
      });
    };
    image.onerror = () => setError("Unable to open this photo. Choose a valid image file.");
    image.src = source;
  }, [source]);

  function clampOffset(x: number, y: number, width = renderedWidth, height = renderedHeight) {
    return {
      x: Math.min(0, Math.max(CROP_STAGE_SIZE - width, x)),
      y: Math.min(0, Math.max(CROP_STAGE_SIZE - height, y)),
    };
  }

  function changeZoom(nextZoom: number) {
    if (!dimensions) return;
    const nextWidth = dimensions.width * baseScale * nextZoom;
    const nextHeight = dimensions.height * baseScale * nextZoom;
    setOffset((current) =>
      clampOffset(
        current.x - (nextWidth - renderedWidth) / 2,
        current.y - (nextHeight - renderedHeight) / 2,
        nextWidth,
        nextHeight,
      ),
    );
    setZoom(nextZoom);
  }

  function beginDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dimensions) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      x: offset.x,
      y: offset.y,
    };
    setDragging(true);
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragStart.current) return;
    setOffset(
      clampOffset(
        dragStart.current.x + event.clientX - dragStart.current.pointerX,
        dragStart.current.y + event.clientY - dragStart.current.pointerY,
      ),
    );
  }

  function endDrag() {
    dragStart.current = null;
    setDragging(false);
  }

  async function createCroppedPhoto(): Promise<Blob> {
    const image = new Image();
    image.src = source;
    await image.decode();

    const scale = baseScale * zoom;
    const sourceSize = CROP_STAGE_SIZE / scale;
    const sourceX = Math.max(0, Math.min(image.naturalWidth - sourceSize, -offset.x / scale));
    const sourceY = Math.max(0, Math.min(image.naturalHeight - sourceSize, -offset.y / scale));
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not process this photo.");
    context.drawImage(
      image,
      sourceX,
      sourceY,
      sourceSize,
      sourceSize,
      0,
      0,
      canvas.width,
      canvas.height,
    );

    const encode = (type: string, quality: number) =>
      new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => blob ? resolve(blob) : reject(new Error("Unable to process the photo.")),
          type,
          quality,
        );
      });

    try {
      let photo = await encode("image/webp", 0.9);
      if (photo.size > MAX_PHOTO_BYTES) photo = await encode("image/webp", 0.75);
      if (photo.size > MAX_PHOTO_BYTES) photo = await encode("image/jpeg", 0.75);
      if (photo.size > MAX_PHOTO_BYTES) {
        throw new Error("The cropped photo is still over 2 MB. Choose a different image.");
      }
      return photo;
    } catch (cropError) {
      if (cropError instanceof Error && cropError.message.includes("cropped photo")) throw cropError;
      const photo = await encode("image/jpeg", 0.75);
      if (photo.size > MAX_PHOTO_BYTES) {
        throw new Error("The cropped photo is over 2 MB. Choose a different image.");
      }
      return photo;
    }
  }

  async function confirmCrop() {
    setSaving(true);
    setError("");
    try {
      const photo = await createCroppedPhoto();
      await onConfirm(photo);
    } catch (cropError) {
      setError(cropError instanceof Error ? cropError.message : "Unable to process the photo.");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onCancel();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onCancel, saving]);

  return (
    <div
      className="tutor-profile-backdrop photo-crop-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onCancel();
      }}
    >
      <section
        className="tutor-profile-dialog photo-crop-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="photo-crop-title"
      >
        <h2 id="photo-crop-title">Adjust profile photo</h2>
        <p className="photo-crop-instructions">Drag the photo to reposition it. Use the slider to zoom in or out.</p>
        <div
          className={dragging ? "photo-crop-stage dragging" : "photo-crop-stage"}
          onPointerDown={beginDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          {dimensions ? (
            <img
              src={source}
              alt="Pratinjau foto yang sedang disesuaikan"
              draggable={false}
              style={{
                width: renderedWidth,
                height: renderedHeight,
                left: offset.x,
                top: offset.y,
              }}
            />
          ) : (
            <span className="catalog-state">{error || "Loading photo..."}</span>
          )}
        </div>
        <label className="photo-crop-zoom">
          Zoom
          <input
            type="range"
            min="1"
            max="3"
            step="0.01"
            value={zoom}
            onChange={(event) => changeZoom(Number(event.target.value))}
            disabled={!dimensions || saving}
          />
        </label>
        {error && <p className="form-message error" role="alert">{error}</p>}
        <div className="tutor-profile-actions">
          <button className="button-primary" type="button" onClick={() => void confirmCrop()} disabled={!dimensions || saving}>
            {saving ? "Uploading..." : "Use photo"}
          </button>
          <button className="button-secondary" type="button" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        </div>
      </section>
    </div>
  );
}

function ProfileEditor({
  profile,
  canEdit,
  isAdmin,
  onSaved,
}: {
  profile: ProfileResponse;
  canEdit: boolean;
  isAdmin: boolean;
  onSaved: (profile: ProfileResponse) => void;
}) {
  const [deskripsi, setDeskripsi] = useState(profile.deskripsi ?? "");
  const [phone, setPhone] = useState((profile as any).phone ?? "");
  const [pencapaian, setPencapaian] = useState(profile.pencapaian.join("\n"));
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cropSource, setCropSource] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await apiRequest<ProfileResponse>(
        profilePath(isAdmin, profile.nim),
        {
          method: "PUT",
          headers: {
            ...authHeaders(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            nama: profile.nama,
            prodi: profile.prodi,
            deskripsi: deskripsi.trim() || null,
            pencapaian: pencapaian.split(/\r?\n/),
            phone: phone.trim() || null,
          }),
        },
      );
      setDeskripsi(saved.deskripsi ?? "");
      setPencapaian(saved.pencapaian.join("\n"));
      onSaved(saved);
      setNotice("Profile saved.");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to save the profile. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!cropSource) return;
    return () => URL.revokeObjectURL(cropSource);
  }, [cropSource]);

  function selectPhoto(file: File | undefined) {
    if (!file) return;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP photo.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError("The photo must be no larger than 2 MB.");
      return;
    }
    setCropSource(URL.createObjectURL(file));
  }

  async function uploadPhoto(photo: Blob) {
    setPhotoBusy(true);
    setError("");
    setNotice("");
    try {
      const formData = new FormData();
      formData.append("file", photo, "tutor-profile.webp");
      const result = await apiRequest<{ foto_url: string }>(
        isAdmin
          ? `/admin/tutor/${encodeURIComponent(profile.nim)}/profil/foto`
          : "/tutor/profil-saya/foto",
        {
          method: "POST",
          headers: authHeaders(),
          body: formData,
        },
      );
      onSaved({ ...profile, foto_url: result.foto_url });
      setNotice("Profile photo updated.");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to upload the photo. Please try again.",
      );
      throw requestError;
    } finally {
      setPhotoBusy(false);
    }
  }

  async function deletePhoto() {
    setPhotoBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest<{ message: string }>(
        isAdmin
          ? `/admin/tutor/${encodeURIComponent(profile.nim)}/profil/foto`
          : "/tutor/profil-saya/foto",
        { method: "DELETE", headers: authHeaders() },
      );
      onSaved({ ...profile, foto_url: null });
      setNotice("Profile photo deleted.");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to delete the photo. Please try again.",
      );
    } finally {
      setPhotoBusy(false);
    }
  }

  return (
    <div className="tutor-profile-detail">
      <div className="tutor-profile-identity">
        <label
          className="tutor-profile-avatar-upload"
          title={photoBusy ? "Photo is being processed" : "Click to change profile photo"}
        >
          <ProfileAvatar profile={profile} large />
          <span className="tutor-profile-avatar-overlay">
            {photoBusy ? "..." : "Change photo"}
          </span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Upload or change profile photo"
            onChange={(event) => {
                selectPhoto(event.target.files?.[0]);
              event.currentTarget.value = "";
            }}
            disabled={photoBusy}
          />
        </label>
        <div>
          <span className="section-kicker">TUTOR PROFILE</span>
          <h2>{profile.nama}</h2>
          <p>{profile.prodi}</p>
        </div>
      </div>

      {canEdit ? (
        <form className="tutor-profile-form" onSubmit={(event) => void saveProfile(event)}>
          <div className="tutor-profile-fields">
            <label className="tutor-profile-wide">
                Phone Number
                <input
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="Enter phone number"
                />
              </label>
              <label className="tutor-profile-wide">
              Short description
              <textarea
                value={deskripsi}
                onChange={(event) => setDeskripsi(event.target.value)}
                maxLength={500}
                rows={4}
                placeholder="Describe your teaching areas and experience."
              />
              <span className="field-hint">{deskripsi.length}/500 karakter</span>
            </label>
            <label className="tutor-profile-wide">
                Phone Number
                <input
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="Enter phone number"
                />
              </label>
              <label className="tutor-profile-wide">
              Achievements
              <textarea
                value={pencapaian}
                onChange={(event) => setPencapaian(event.target.value)}
                rows={5}
                placeholder="One achievement per line, up to 8"
              />
              <span className="field-hint">One per line · up to 8, 120 characters each</span>
            </label>
          </div>
          {error && <p className="form-message error" role="alert">{error}</p>}
          {notice && <p className="form-message success" role="status">{notice}</p>}
          <div className="tutor-profile-actions">
            <button className="button-primary" type="submit" disabled={saving || photoBusy}>
              {saving ? "Saving..." : "Save profile"}
            </button>
            {profile.foto_url && (
              <button
                className="button-secondary"
                type="button"
                onClick={() => void deletePhoto()}
                disabled={photoBusy}
              >
                Delete photo
              </button>
            )}
          </div>
          <p className="tutor-photo-hint">JPEG, PNG, or WebP · 2 MB maximum</p>
        </form>
      ) : (
        <div className="tutor-profile-public">
          <section>
            <h3>About the tutor</h3>
            <p>{profile.deskripsi || "No profile information has been added yet."}</p>
          </section>
          <section>
            <h3>Achievements</h3>
            {profile.pencapaian.length ? (
              <ul>{profile.pencapaian.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
            ) : (
              <p>No achievements have been added yet.</p>
            )}
          </section>
        </div>
      )}
      {cropSource && (
        <PhotoCropDialog
          source={cropSource}
          onCancel={() => setCropSource(null)}
          onConfirm={async (photo) => {
            await uploadPhoto(photo);
            setCropSource(null);
          }}
        />
      )}
    </div>
  );
}

export default function TutorProfiles({ isAdmin, isTutor }: TutorProfilesProps) {
  const [tutors, setTutors] = useState<TutorProfile[]>([]);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [selectedNim, setSelectedNim] = useState("");
  const [adminTab, setAdminTab] = useState<"profile" | "schedule">("profile");
  const [nimInput, setNimInput] = useState("");
  const [loadingList, setLoadingList] = useState(isAdmin);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isAdmin) {
      setLoadingList(true);
      Promise.resolve()
        .then(() => apiRequest<TutorProfile[]>("/tutor", { headers: authHeaders() }))
        .then((items) => {
          setTutors(items);
          setError("");
        })
        .catch((requestError: unknown) => {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load the tutor list.",
          );
        })
        .finally(() => setLoadingList(false));
      return;
    }

    if (!isTutor) return;
    setLoadingProfile(true);
    Promise.resolve()
      .then(() => apiRequest<ProfileResponse>("/tutor/profil-saya", { headers: authHeaders() }))
      .then(setProfile)
      .catch((requestError: unknown) => {
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load the tutor profile.",
        );
      })
      .finally(() => setLoadingProfile(false));
  }, [isAdmin, isTutor]);

  useEffect(() => {
    if (!isAdmin || !selectedNim) {
      if (isAdmin) setProfile(null);
      return;
    }

    const controller = new AbortController();
    setLoadingProfile(true);
    setProfile(null);
    setError("");
    Promise.resolve()
      .then(() => apiRequest<ProfileResponse>(profilePath(true, selectedNim), {
        headers: authHeaders(),
        signal: controller.signal,
      }))
      .then(setProfile)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setProfile(null);
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load the tutor profile.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingProfile(false);
      });

    return () => controller.abort();
  }, [isAdmin, selectedNim]);

  const selectedSummary = useMemo(
    () => tutors.find((item) => item.nim === selectedNim),
    [selectedNim, tutors],
  );

  function updateProfile(saved: ProfileResponse) {
    setProfile(saved);
    setTutors((current) =>
      current.map((item) => item.nim === saved.nim ? { ...item, ...saved } : item),
    );
  }

  return (
    <section className="catalog-section tutor-profiles-page" aria-labelledby="tutor-profiles-title">
      <div className="catalog-section-heading">
        <div>
          <span className="section-kicker">{isAdmin ? "ADMIN WORKSPACE" : "YOUR ACCOUNT"}</span>
          <h2 id="tutor-profiles-title">{isAdmin ? "Tutor profiles" : "My profile"}</h2>
        </div>
      </div>

      {isAdmin && (
        <div className="tutor-profile-admin-layout">
          <aside className="tutor-profile-directory" aria-label="Tutor directory">
            <form
              className="tutor-profile-search"
              onSubmit={(event) => {
                event.preventDefault();
                setSelectedNim(nimInput.trim());
              }}
            >
              <label htmlFor="tutor-profile-nim">Open profile by student ID</label>
              <div>
                <input
                  id="tutor-profile-nim"
                  value={nimInput}
                  onChange={(event) => setNimInput(event.target.value)}
                  placeholder="Enter tutor student ID"
                />
                <button className="button-secondary" type="submit" disabled={!nimInput.trim()}>
                  Open
                </button>
              </div>
            </form>
            <h3>Active tutors</h3>
            {loadingList ? (
              <p className="catalog-state">Loading tutors...</p>
            ) : tutors.length ? (
              <div className="tutor-profile-list">
                {tutors.map((item) => (
                  <button
                    className={selectedNim === item.nim ? "tutor-profile-list-item selected" : "tutor-profile-list-item"}
                    key={item.nim}
                    type="button"
                    onClick={() => {
                      setNimInput(item.nim);
                      setSelectedNim(item.nim);
                    }}
                  >
                    <ProfileAvatar profile={item} />
                    <span><strong>{item.nama}</strong><small>{item.prodi}</small></span>
                    <span aria-hidden="true">→</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="catalog-state">There are no active tutors.</p>
            )}
          </aside>
          <div className="tutor-profile-admin-detail">
            {error && <p className="form-message error" role="alert">{error}</p>}
            {loadingProfile ? (
              <p className="catalog-state">Loading profile...</p>
            ) : profile ? (
              <div className="tutor-admin-detail-wrap">
                <div className="tutor-admin-view-tabs" role="tablist">
                  <button
                    type="button"
                    className={`tutor-admin-tab ${adminTab === "profile" ? "active" : ""}`}
                    onClick={() => setAdminTab("profile")}
                  >
                    Profile Information
                  </button>
                  <button
                    type="button"
                    className={`tutor-admin-tab ${adminTab === "schedule" ? "active" : ""}`}
                    onClick={() => setAdminTab("schedule")}
                  >
                    Teaching Schedule & Calendar 📅
                  </button>
                </div>
                {adminTab === "profile" ? (
                  <ProfileEditor key={profile.nim} profile={profile} canEdit isAdmin onSaved={updateProfile} />
                ) : (
                  <TutorScheduleViewer tutorNim={profile.nim} tutorName={profile.nama} />
                )}
              </div>
            ) : (
              <p className="catalog-state">Select a tutor or enter a student ID to view and edit their profile.</p>
            )}
          </div>
        </div>
      )}

      {!isAdmin && (
        error ? (
          <p className="form-message error" role="alert">{error}</p>
        ) : loadingProfile ? (
          <p className="catalog-state">Loading profile...</p>
        ) : profile ? (
          <ProfileEditor key={profile.nim} profile={profile} canEdit isAdmin={false} onSaved={updateProfile} />
        ) : (
          <p className="catalog-state">A tutor profile is not available for this account.</p>
        )
      )}

      {isAdmin && selectedSummary && profile && (
        <p className="field-hint">Selected profile: {selectedSummary.nama} · ID {selectedSummary.nim}</p>
      )}
    </section>
  );
}

export function TutorProfileDialog({
  tutor,
  subjectNames,
  isAdmin = false,
  onClose,
}: {
  tutor: TutorProfile;
  subjectNames: Record<string, string>;
  isAdmin?: boolean;
  onClose: () => void;
}) {
  const [dialogTab, setDialogTab] = useState<"profile" | "schedule">("profile");
  const [showPhoto, setShowPhoto] = useState(false);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (showPhoto) setShowPhoto(false);
        else onClose();
      }
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, showPhoto]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  return createPortal(
    <>
    <div
      className="tutor-profile-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="tutor-profile-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tutor-profile-dialog-title"
      >
        <button className="tutor-profile-dialog-close" type="button" onClick={onClose} aria-label="Close profile">
          ×
        </button>
        <div className="tutor-profile-identity">
          {tutor.foto_url ? (
            <button
              className="tutor-profile-photo-button"
              type="button"
              aria-label={`View photo of ${tutor.nama}`}
              onClick={() => setShowPhoto(true)}
            >
              <ProfileAvatar profile={tutor} large />
            </button>
          ) : (
            <ProfileAvatar profile={tutor} large />
          )}
          <div>
            <span className="section-kicker">TUTOR</span>
            <h2 id="tutor-profile-dialog-title">{tutor.nama}</h2>
            <p>{tutor.prodi}</p>
          </div>
        </div>
        {tutor.mata_kuliah?.length ? (
          <div className="tutor-profile-subjects">
            {tutor.mata_kuliah.map((code) => {
              const name = subjectNames[code] || code;
              return <span key={code}>{name}</span>;
            })}
          </div>
        ) : null}
        {isAdmin && (
          <div className="tutor-dialog-view-tabs">
            <button
              type="button"
              className={`tutor-dialog-tab ${dialogTab === "profile" ? "active" : ""}`}
              onClick={() => setDialogTab("profile")}
            >
              Profile
            </button>
            <button
              type="button"
              className={`tutor-dialog-tab ${dialogTab === "schedule" ? "active" : ""}`}
              onClick={() => setDialogTab("schedule")}
            >
              Schedule & Calendar 📅
            </button>
          </div>
        )}

        {dialogTab === "profile" ? (
          <div className="tutor-profile-public">
            <section>
              <h3>About the tutor</h3>
              <p>{tutor.deskripsi || "No profile information has been added yet."}</p>
            </section>
            <section>
              <h3>Achievements</h3>
              {tutor.pencapaian.length ? (
                <ul>{tutor.pencapaian.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
              ) : (
                <p>No achievements have been added yet.</p>
              )}
            </section>
          </div>
        ) : (
          <div className="tutor-profile-dialog-schedule">
            <TutorScheduleViewer tutorNim={tutor.nim} tutorName={tutor.nama} />
          </div>
        )}
      </section>
    </div>
    {showPhoto && tutor.foto_url && (
      <div
        className="tutor-profile-photo-backdrop"
        role="presentation"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowPhoto(false);
        }}
      >
        <section
          className="tutor-profile-photo-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={`Photo of ${tutor.nama}`}
        >
          <button
            className="tutor-profile-dialog-close"
            type="button"
            onClick={() => setShowPhoto(false)}
            aria-label="Close photo"
          >
            ×
          </button>
          <img src={apiMediaUrl(tutor.foto_url)} alt={`Photo of ${tutor.nama}`} />
        </section>
      </div>
    )}
    </>,
    document.body,
  );
}
