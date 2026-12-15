import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, setFailureNoticeText } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import kampusImg from "./assets/universitas-alma-ata.jpeg";

const FIELDS = actionFields<typeof Actions>();

type User = NonNullable<ApiResponse<typeof api, "login">["user"]>;
type Room = ApiResponse<typeof api, "listRooms">["rooms"][number];
type Booking = ApiResponse<typeof api, "listMyBookings">["bookings"][number];
type Notif = ApiResponse<typeof api, "listNotifications">["notifications"][number];
type RoomStatus = Room["status"];
type Tab = "beranda" | "jadwal" | "ruangan" | "profil";
type Overlay = "none" | "pesan" | "konfirmasi" | "sukses" | "notifikasi";
type ProfileSub = "none" | "data" | "riwayat" | "pengaturan" | "bantuan";

interface Draft {
  room: Room;
  date: string;
  startTime: string;
  endTime: string;
  purpose: string;
  note: string;
}

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const PURPOSES = [
  "Kuliah", "Rapat", "Diskusi Kelompok", "Seminar",
  "Praktikum", "Ujian", "Kegiatan Organisasi", "Lainnya",
];
const TIMES = Array.from({ length: 15 }, (_, i) => `${String(7 + i).padStart(2, "0")}:00`);

function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function fmtDate(iso: string, withDay = false): string {
  const d = new Date(`${iso}T00:00:00`);
  const base = `${d.getDate()} ${MONTHS[d.getMonth()] ?? ""} ${d.getFullYear()}`;
  return withDay ? `${DAYS[d.getDay()] ?? ""}, ${base}` : base;
}
function relTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const sameDay = d.toDateString() === now.toDateString();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === yesterday.toDateString()) return "Kemarin";
  return `${d.getDate()} ${MONTHS[d.getMonth()] ?? ""} ${d.getFullYear()}`;
}

const STATUS_META: Record<RoomStatus, { label: string; pill: string; dot: string }> = {
  tersedia: { label: "Tersedia", pill: "bg-[var(--mint)] text-[var(--mint-ink)]", dot: "#a7e3cc" },
  digunakan: { label: "Digunakan", pill: "bg-[var(--yellow)] text-[var(--yellow-ink)]", dot: "#ffc400" },
  maintenance: { label: "Maintenance", pill: "bg-[#bfe6f7] text-[#0b4a66]", dot: "#29b6e8" },
};

/* ---------- Ikon garis (gaya Lucide) ---------- */
const PATHS: Record<string, ReactNode> = {
  home: <path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22v-8h6v8" />,
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  landmark: <path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2 3 7h18z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.6 2.9-5.5 6.5-5.5s6.5 1.9 6.5 5.5M16 4.6a3.5 3.5 0 0 1 0 6.8M17.5 14.7c2.4.6 4 2.4 4 5.3" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3" />
    </>
  ),
  sliders: <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h13M20 18h0M16 4v4M10 10v4M19 16v4" />,
  chevL: <path d="m15 18-6-6 6-6" />,
  chevR: <path d="m9 18 6-6-6-6" />,
  chevD: <path d="m6 9 6 6 6-6" />,
  bell: <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" />,
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M9.9 4.24A9.5 9.5 0 0 1 12 4c6.5 0 10 8 10 8a13.16 13.16 0 0 1-1.67 2.68M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 8 10 8a9.74 9.74 0 0 0 5.39-1.61M2 2l20 20" />
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  building: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="1" />
      <path d="M9 21v-4h6v4M9 7h.01M12 7h.01M15 7h.01M9 11h.01M12 11h.01M15 11h.01" />
    </>
  ),
  door: (
    <>
      <path d="M13 4h3a2 2 0 0 1 2 2v14M2 20h20M13 20h9M10 12v.01" />
      <path d="M13 4 5 6v14h8z" />
    </>
  ),
  check: <path d="M20 6 9 17l-5-5" />,
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 5-5.5" />
    </>
  ),
  xCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 16v-4M12 8h.01" />
    </>
  ),
  fileCheck: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M9 15l2 2 4-4" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" />
    </>
  ),
  logout: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  wifi: <path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01" />,
  monitor: (
    <>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  snow: <path d="M12 2v20M4 6l16 12M20 6L4 18M12 2l-2 3M12 2l2 3M12 22l-2-3M12 22l2-3" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
};

function Icon({ name, size = 22, className = "" }: { name: string; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

function Avatar({ name, size = 56 }: { name: string; size?: number }) {
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full bg-[#d7e3ee] font-bold text-[#5f7d99]"
      style={{ width: size, height: size, fontSize: size * 0.34 }}
      aria-hidden="true"
    >
      {initials || <Icon name="user" size={size * 0.55} />}
    </div>
  );
}

function StatusPill({ status }: { status: RoomStatus }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-semibold ${meta.pill}`}>
      {meta.label}
    </span>
  );
}

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-[15px] text-[var(--ink)] outline-none placeholder:text-[var(--dim)] focus:border-[#7ea6c9] focus:ring-2 focus:ring-[#7ea6c9]/40";
const labelCls = "mb-1.5 block text-sm font-medium text-[var(--text)]";
const btnPrimary =
  "w-full rounded-xl bg-gradient-to-r from-[#14507e] via-[#17608f] to-[#1b8fc4] px-4 py-3.5 text-[15px] font-bold text-white shadow-[0_10px_24px_rgba(20,80,126,0.35)] transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60";
/* Tombol halaman login dipertahankan seperti desain semula */
const btnLogin =
  "w-full rounded-xl bg-[var(--btn)] px-4 py-3.5 text-[15px] font-bold text-[var(--btn-ink)] shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60";
const cardCls =
  "rounded-2xl border border-[var(--border)]/70 bg-[var(--surface)]/95 shadow-[0_10px_30px_rgba(13,47,79,0.14)] backdrop-blur";

/* ---------- Layar autentikasi (sesuai desain login) ---------- */
function AuthScreen({ onLogin }: { onLogin: (u: User) => void }) {
  const [mode, setMode] = useState<"login" | "daftar" | "lupa">("login");
  const [nim, setNim] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [prodi, setProdi] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const login = useMutation({
    mutationFn: () => api.login({ nim: nim.trim(), password }),
    onSuccess: (res) => {
      if (res.ok && res.user) onLogin(res.user);
      else setError(res.error ?? "Gagal masuk.");
    },
    onError: () => setError("Tidak dapat terhubung ke server. Coba lagi."),
  });
  const register = useMutation({
    mutationFn: () => api.register({ name: name.trim(), nim: nim.trim(), prodi: prodi.trim(), password }),
    onSuccess: (res) => {
      if (res.ok && res.user) onLogin(res.user);
      else setError(res.error ?? "Pendaftaran gagal.");
    },
    onError: () => setError("Tidak dapat terhubung ke server. Coba lagi."),
  });
  const reset = useMutation({
    mutationFn: () =>
      api.resetPassword({ nim: nim.trim(), currentPassword, newPassword: password }),
    onSuccess: (res) => {
      if (res.ok) {
        setMode("login");
        setPassword("");
        setCurrentPassword("");
        setError("");
        setNotice("Password berhasil diatur ulang. Silakan masuk dengan password baru.");
      } else setError(res.error ?? "Gagal mengatur ulang password.");
    },
    onError: () => setError("Tidak dapat terhubung ke server. Coba lagi."),
  });
  const pending = login.isPending || register.isPending || reset.isPending;

  function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!nim.trim()) return setError("NIM / Username wajib diisi.");
    if (mode === "daftar") {
      if (name.trim().length < 3) return setError("Nama lengkap minimal 3 karakter.");
      if (!prodi.trim()) return setError("Program studi wajib diisi.");
      if (password.length < 6) return setError("Password minimal 6 karakter.");
      register.mutate();
    } else if (mode === "lupa") {
      if (!currentPassword)
        return setError("Password saat ini wajib diisi untuk verifikasi keamanan.");
      if (password.length < 6) return setError("Password baru minimal 6 karakter.");
      reset.mutate();
    } else {
      if (!password) return setError("Password wajib diisi.");
      login.mutate();
    }
  }

  const titles = {
    login: "Login untuk melanjutkan",
    daftar: "Buat akun untuk melanjutkan",
    lupa: "Atur ulang password Anda",
  } as const;

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <img
        src={kampusImg}
        alt="Gedung Universitas Alma Ata"
        className="absolute inset-0 h-full w-full scale-105 object-cover object-[58%_center] blur-[2px]"
      />
      <div className="absolute inset-0 bg-[#d7e6f2]/30" />
      <SafeAreaTopScrim backgroundColor="transparent" />
      <main className="relative z-10 mx-auto flex min-h-dvh w-full max-w-md flex-col px-6 pb-safe pt-16 sm:pt-24">
        <div className="anim-rise">
          <h1 className="text-center text-[22px] font-extrabold leading-tight text-[#12283e] min-[400px]:text-[26px]">
            <span className="block whitespace-nowrap">Ketersediaan Ruang Kosong</span>
            <span className="block">Kampus</span>
          </h1>
          <p className="mt-4 text-center text-[15px] text-[#22384f]">{titles[mode]}</p>
        </div>

        <form noValidate onSubmit={submit} className="anim-rise mt-10 space-y-3.5" style={{ animationDelay: "80ms" }}>
          {mode === "daftar" && (
            <>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#33506c]">
                  <Icon name="user" size={19} />
                </span>
                <input
                  {...FIELDS.register.name}
                  aria-label="Nama lengkap"
                  placeholder="Nama lengkap"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={`${inputCls} border-0 pl-11 shadow-sm`}
                />
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#33506c]">
                  <Icon name="landmark" size={19} />
                </span>
                <input
                  {...FIELDS.register.prodi}
                  aria-label="Program studi"
                  placeholder="Program studi (mis. Sistem Informasi)"
                  value={prodi}
                  onChange={(e) => setProdi(e.target.value)}
                  className={`${inputCls} border-0 pl-11 shadow-sm`}
                />
              </div>
            </>
          )}
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#33506c]">
              <Icon name="user" size={19} />
            </span>
            <input
              {...FIELDS.login.nim}
              aria-label="NIM / Username"
              placeholder="NIM / Username"
              autoComplete="username"
              value={nim}
              onChange={(e) => setNim(e.target.value)}
              className={`${inputCls} border-0 pl-11 shadow-sm`}
            />
          </div>
          {mode === "lupa" && (
            <>
              <p className="px-1 text-center text-[13px] leading-snug text-[#22384f]">
                Demi keamanan, masukkan password saat ini untuk verifikasi. Bila benar-benar
                lupa, hubungi admin program studi.
              </p>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#33506c]">
                  <Icon name="lock" size={19} />
                </span>
                <input
                  aria-label="Password saat ini"
                  placeholder="Password saat ini"
                  type={showPw ? "text" : "password"}
                  autoComplete="current-password"
                  {...FIELDS.resetPassword.currentPassword}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={`${inputCls} border-0 pl-11 shadow-sm`}
                />
              </div>
            </>
          )}
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[#33506c]">
              <Icon name="lock" size={19} />
            </span>
            <input
              aria-label={mode === "lupa" ? "Password baru" : "Password"}
              placeholder={mode === "lupa" ? "Password baru" : "Password"}
              type={showPw ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              {...FIELDS.login.password}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${inputCls} border-0 pl-11 pr-12 shadow-sm`}
            />
            <button
              type="button"
              aria-label={showPw ? "Sembunyikan password" : "Tampilkan password"}
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-[#33506c]"
            >
              <Icon name={showPw ? "eyeOff" : "eye"} size={20} />
            </button>
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-[#fdecea] px-4 py-3 text-sm font-medium text-[#8c2b20] shadow-sm">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-xl bg-[#e2f4ea] px-4 py-3 text-sm font-medium text-[#14532d] shadow-sm">
              {notice}
            </p>
          )}

          <button type="submit" disabled={pending} className={btnLogin}>
            {pending
              ? "Memproses…"
              : mode === "login"
                ? "Masuk"
                : mode === "daftar"
                  ? "Daftar"
                  : "Atur Ulang Password"}
          </button>
        </form>

        {mode === "login" ? (
          <button
            type="button"
            onClick={() => {
              setMode("lupa");
              setError("");
              setNotice("");
            }}
            className="mx-auto mt-4 px-4 py-2 text-sm font-bold text-[#12283e]"
          >
            Lupa password?
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError("");
              setNotice("");
            }}
            className="mx-auto mt-4 px-4 py-2 text-sm font-bold text-[#12283e]"
          >
            Kembali ke halaman masuk
          </button>
        )}

        {mode === "login" && (
          <button
            type="button"
            onClick={() => {
              setNim("240S13006");
              setPassword("kampus123");
              setError("");
            }}
            className="anim-rise mx-auto mt-6 rounded-full bg-white/80 px-4 py-2 text-[13px] font-medium text-[#33506c] shadow-sm backdrop-blur"
          >
            Akun demo — NIM <b>240S13006</b> · Password <b>kampus123</b> (ketuk untuk mengisi)
          </button>
        )}

        <div className="mt-auto pb-8 pt-10">
          {mode !== "daftar" ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl bg-white px-4 py-4 shadow-md">
              <span className="text-sm text-[#5f7d99]">Belum punya akun?</span>
              <button
                type="button"
                onClick={() => {
                  setMode("daftar");
                  setError("");
                  setNotice("");
                }}
                className="px-1 text-sm font-extrabold text-[#173f63]"
              >
                Daftar
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-2xl bg-white px-4 py-4 shadow-md">
              <span className="text-sm text-[#5f7d99]">Sudah punya akun?</span>
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError("");
                }}
                className="px-1 text-sm font-extrabold text-[#173f63]"
              >
                Masuk
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

/* ---------- Komponen bersama ---------- */
function Header({
  title,
  onBack,
  unread = 0,
  onBell,
  variant = "default",
}: {
  title: string;
  onBack?: () => void;
  unread?: number;
  onBell?: () => void;
  variant?: "default" | "hero";
}) {
  const hero = variant === "hero";
  return (
    <header
      className={`sticky top-0 z-30 pt-safe backdrop-blur-xl ${
        hero
          ? "border-b border-white/10 bg-[#08263f]/80 shadow-[0_8px_24px_rgba(8,38,63,0.35)]"
          : "border-b border-[var(--border)]/50 bg-[var(--surface)]/65"
      }`}
    >
      <div className="mx-auto flex w-full max-w-5xl items-center gap-1 px-4 py-3">
        {onBack && (
          <button
            type="button"
            aria-label="Kembali"
            onClick={onBack}
            className={`-ml-2 flex h-10 w-10 items-center justify-center rounded-full transition ${
              hero ? "text-white hover:bg-white/15" : "text-[var(--text)] hover:bg-[var(--surface-soft)]"
            }`}
          >
            <Icon name="chevL" size={24} />
          </button>
        )}
        <h2 className={`text-[19px] font-extrabold ${hero ? "text-white" : "text-[var(--text)]"}`}>{title}</h2>
        <div className="ml-auto">
          {onBell && (
            <button
              type="button"
              aria-label={unread > 0 ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"}
              onClick={onBell}
              className={`relative flex h-10 w-10 items-center justify-center rounded-full transition ${
                hero ? "text-white hover:bg-white/15" : "text-[var(--text)] hover:bg-[var(--surface-soft)]"
              }`}
            >
              <Icon name="bell" size={22} />
              {unread > 0 && (
                <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#e02424] px-1 text-[10px] font-bold text-white">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

/* ---------- Banner foto Gedung Universitas Alma Ata ---------- */
const BANNER_TONES = {
  navy: "from-[#08263f]/95 via-[#14507e]/35 to-[#29b6e8]/10",
  teal: "from-[#063f3a]/95 via-[#0f766e]/35 to-[#2dd4bf]/10",
  violet: "from-[#2e1065]/95 via-[#6d28d9]/35 to-[#c084fc]/10",
  amber: "from-[#451a03]/95 via-[#b45309]/35 to-[#fbbf24]/10",
  emerald: "from-[#052e22]/95 via-[#15803d]/35 to-[#4ade80]/10",
} as const;
type BannerTone = keyof typeof BANNER_TONES;

function CampusBanner({
  title,
  subtitle,
  className = "h-32 sm:h-40",
  hideChip = false,
  tone = "navy",
  children,
}: {
  title?: string;
  subtitle?: string;
  className?: string;
  hideChip?: boolean;
  tone?: BannerTone;
  children?: ReactNode;
}) {
  return (
    <section
      className={`anim-rise relative overflow-hidden rounded-3xl shadow-[0_10px_28px_rgba(18,40,62,0.28)] ${className}`}
    >
      <img
        src={kampusImg}
        alt="Gedung Universitas Alma Ata"
        className="absolute inset-0 h-full w-full object-cover object-[center_38%]"
      />
      <div
        className={`absolute inset-0 bg-gradient-to-t ${BANNER_TONES[tone]}`}
        aria-hidden="true"
      />
      <div
        className="absolute -right-10 -top-14 h-40 w-40 rounded-full border-[14px] border-white/15"
        aria-hidden="true"
      />
      <div
        className="absolute -left-12 bottom-6 h-28 w-28 rounded-full border-[10px] border-white/10"
        aria-hidden="true"
      />
      {!hideChip && (
        <span className="absolute right-3 top-3 rounded-full bg-[#ffc400] px-2.5 py-1 text-[11px] font-extrabold text-[#4a3800] shadow-md">
          Universitas Alma Ata
        </span>
      )}
      <div className="absolute inset-x-0 bottom-0 p-4 text-white sm:p-5">
        {children ?? (
          <>
            {title && (
              <h3 className="text-[19px] font-extrabold leading-tight drop-shadow-sm">{title}</h3>
            )}
            {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-white/85">{subtitle}</p>}
          </>
        )}
      </div>
    </section>
  );
}

function CampusThumb({ className = "h-14 w-14 rounded-xl" }: { className?: string }) {
  return <img src={kampusImg} alt="" aria-hidden="true" className={`shrink-0 object-cover ${className}`} />;
}

function RoomCard({ room, onClick }: { room: Room; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Ruangan ${room.code}, ${room.building}, kapasitas ${room.capacity}, ${STATUS_META[room.status].label}`}
      className={`${cardCls} flex w-full items-center gap-3.5 p-4 text-left transition hover:-translate-y-0.5 hover:shadow-[0_8px_20px_rgba(23,63,99,0.16)] active:scale-[0.99]`}
    >
      <CampusThumb />
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold text-[var(--text)]">{room.building}</span>
        <span className="block text-[17px] font-extrabold leading-snug text-[var(--ink)]">{room.code}</span>
        <span className="block text-[13px] text-[var(--dim)]">Kapasitas {room.capacity}</span>
      </span>
      <StatusPill status={room.status} />
      <Icon name="chevR" size={18} className="shrink-0 text-[var(--dim)]" />
    </button>
  );
}

function BookingCard({
  booking,
  onCancel,
  cancelling,
}: {
  booking: Booking;
  onCancel?: (b: Booking) => void;
  cancelling?: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const statusMeta =
    booking.status === "aktif"
      ? { label: "Aktif", cls: "bg-[var(--mint)] text-[var(--mint-ink)]" }
      : booking.status === "dibatalkan"
        ? { label: "Dibatalkan", cls: "bg-[#f9d7d2] text-[#8c2b20]" }
        : { label: "Selesai", cls: "bg-[var(--surface-soft)] text-[var(--dim)]" };
  return (
    <article className={`${cardCls} p-4`}>
      <div className="flex items-start gap-3.5">
        <CampusThumb />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-[var(--text)]">{booking.building}</p>
          <p className="text-[17px] font-extrabold leading-snug text-[var(--ink)]">
            {booking.roomCode}
            <span className="ml-2 align-middle text-[13px] font-medium text-[var(--dim)]">
              Kapasitas {booking.capacity}
            </span>
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusMeta.cls}`}>
          {statusMeta.label}
        </span>
      </div>
      <dl className="mt-3 space-y-1.5 text-sm text-[var(--text)]">
        <div className="flex items-center gap-2.5">
          <Icon name="calendar" size={17} className="text-[var(--dim)]" />
          <span>{fmtDate(booking.date, true)}</span>
        </div>
        <div className="flex items-center gap-2.5">
          <Icon name="clock" size={17} className="text-[var(--dim)]" />
          <span>
            {booking.startTime} - {booking.endTime}
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <Icon name="fileCheck" size={17} className="text-[var(--dim)]" />
          <span>
            Keperluan: <b>{booking.purpose}</b>
            {booking.note ? <span className="text-[var(--dim)]"> · {booking.note}</span> : null}
          </span>
        </div>
      </dl>
      {onCancel && booking.status === "aktif" && (
        <div className="mt-3.5">
          {confirm ? (
            <div className="flex items-center gap-2">
              <p className="flex-1 text-sm font-medium text-[var(--text)]">Batalkan pemesanan ini?</p>
              <button
                type="button"
                onClick={() => setConfirm(false)}
                className="rounded-lg bg-[var(--surface-soft)] px-3.5 py-2 text-sm font-bold text-[var(--text)]"
              >
                Tidak
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={() => onCancel(booking)}
                className="rounded-lg bg-[#c0392b] px-3.5 py-2 text-sm font-bold text-white disabled:opacity-60"
              >
                {cancelling ? "Membatalkan…" : "Ya, Batalkan"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirm(true)}
              className="rounded-lg bg-[#fdecea] px-3.5 py-2 text-sm font-bold text-[#a93226]"
            >
              Batalkan Pemesanan
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function EmptyState({ icon, title, body }: { icon: string; title: string; body: string }) {
  return (
    <div className={`${cardCls} anim-rise px-6 py-10 text-center`}>
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[var(--surface-soft)] text-[var(--dim)]">
        <Icon name={icon} size={30} />
      </div>
      <p className="mt-4 font-bold text-[var(--ink)]">{title}</p>
      <p className="mx-auto mt-1 max-w-xs text-sm text-[var(--dim)]">{body}</p>
    </div>
  );
}

function Loading() {
  return (
    <div className="space-y-3 px-4 py-2" aria-label="Memuat data">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-24 animate-pulse rounded-2xl bg-[var(--surface)]/70" />
      ))}
    </div>
  );
}

/* ---------- Aplikasi utama ---------- */
export function App() {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = localStorage.getItem("krk-user");
      const parsed = raw ? (JSON.parse(raw) as User) : null;
      return parsed && typeof parsed.sessionToken === "string" && parsed.sessionToken
        ? parsed
        : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    setFailureNoticeText((_error, message) =>
      message ? `Terjadi kesalahan: ${message}` : "Terjadi kesalahan. Silakan coba lagi.",
    );
  }, []);

  function handleLogin(u: User) {
    localStorage.setItem("krk-user", JSON.stringify(u));
    setUser(u);
  }
  function handleLogout() {
    if (user) {
      void api
        .logout({ userId: user.id, sessionToken: user.sessionToken })
        .catch(() => undefined);
    }
    localStorage.removeItem("krk-user");
    setUser(null);
  }
  function handleUserUpdate(u: User) {
    const merged = user && !u.sessionToken ? { ...u, sessionToken: user.sessionToken } : u;
    localStorage.setItem("krk-user", JSON.stringify(merged));
    setUser(merged);
  }

  if (!user) return <AuthScreen onLogin={handleLogin} />;
  return (
    <div className={user.darkMode ? "dark" : ""}>
      <MainApp user={user} onLogout={handleLogout} onUserUpdate={handleUserUpdate} />
    </div>
  );
}

function MainApp({
  user,
  onLogout,
  onUserUpdate,
}: {
  user: User;
  onLogout: () => void;
  onUserUpdate: (u: User) => void;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("beranda");
  const [overlay, setOverlay] = useState<Overlay>("none");
  const [profileSub, setProfileSub] = useState<ProfileSub>("none");
  const [detailRoom, setDetailRoom] = useState<Room | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [building, setBuilding] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | RoomStatus>("");
  const [toast, setToast] = useState("");

  const home = useQuery({
    queryKey: ["home", user.id],
    queryFn: () => api.getHome({ userId: user.id, sessionToken: user.sessionToken }),
  });
  const rooms = useQuery({
    queryKey: ["rooms", search, building, statusFilter],
    queryFn: () => api.listRooms({ search, building, status: statusFilter }),
    enabled: tab === "ruangan",
  });
  const bookings = useQuery({
    queryKey: ["bookings", user.id],
    queryFn: () => api.listMyBookings({ userId: user.id, sessionToken: user.sessionToken }),
    enabled: tab === "jadwal" || overlay === "notifikasi" || profileSub === "riwayat",
  });
  const notifications = useQuery({
    queryKey: ["notifications", user.id],
    queryFn: () => api.listNotifications({ userId: user.id, sessionToken: user.sessionToken }),
    enabled: overlay === "notifikasi",
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["home", user.id] });
    void queryClient.invalidateQueries({ queryKey: ["rooms"] });
    void queryClient.invalidateQueries({ queryKey: ["bookings", user.id] });
    void queryClient.invalidateQueries({ queryKey: ["notifications", user.id] });
  };

  const cancel = useMutation({
    mutationFn: (b: Booking) => api.cancelBooking({ userId: user.id, sessionToken: user.sessionToken, bookingId: b.id }),
    onSuccess: (res) => {
      setToast(res.ok ? "Pemesanan berhasil dibatalkan." : (res.error ?? "Gagal membatalkan."));
      invalidateAll();
    },
    onError: () => setToast("Gagal membatalkan pemesanan. Coba lagi."),
  });

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  const isDashboard = overlay === "none" && profileSub === "none" && tab === "beranda";
  const unread = home.data?.unread ?? 0;
  const buildings = home.data?.buildings ?? ["Gedung A", "Gedung B", "Gedung C", "Gedung D"];
  const showBottomNav = overlay === "none" || overlay === "notifikasi";

  function goRooms(opts: { search?: string; building?: string; status?: "" | RoomStatus }) {
    if (opts.search !== undefined) setSearch(opts.search);
    if (opts.building !== undefined) setBuilding(opts.building);
    if (opts.status !== undefined) setStatusFilter(opts.status);
    setOverlay("none");
    setProfileSub("none");
    setTab("ruangan");
  }
  function switchTab(t: Tab) {
    setTab(t);
    setOverlay("none");
    setProfileSub("none");
    setDetailRoom(null);
  }

  return (
    <div className={`app-bg min-h-dvh text-[var(--text)] ${isDashboard ? "dashboard-bg" : ""}`}>
      {overlay === "pesan" && draft ? (
        <BookingForm
          draft={draft}
          onBack={() => setOverlay("none")}
          onNext={(d) => {
            setDraft(d);
            setOverlay("konfirmasi");
          }}
        />
      ) : overlay === "konfirmasi" && draft ? (
        <ConfirmBooking
          user={user}
          draft={draft}
          onBack={() => setOverlay("pesan")}
          onCancel={() => setOverlay("none")}
          onDone={() => {
            invalidateAll();
            setOverlay("sukses");
          }}
        />
      ) : overlay === "sukses" && draft ? (
        <SuccessScreen
          draft={draft}
          onSchedule={() => switchTab("jadwal")}
          onHome={() => switchTab("beranda")}
        />
      ) : overlay === "notifikasi" ? (
        <NotificationsScreen
          user={user}
          notifications={notifications.data?.notifications ?? []}
          bookings={bookings.data?.bookings ?? []}
          loading={notifications.isPending}
          onBack={() => setOverlay("none")}
          onRead={invalidateAll}
        />
      ) : profileSub !== "none" ? (
        <ProfileSubScreen
          sub={profileSub}
          user={user}
          bookings={bookings.data?.bookings ?? []}
          bookingsLoading={bookings.isPending}
          onBack={() => setProfileSub("none")}
          onUserUpdate={onUserUpdate}
          onToast={setToast}
          onCancelBooking={(b) => cancel.mutate(b)}
          cancelling={cancel.isPending}
        />
      ) : tab === "beranda" ? (
        <Dashboard
          user={user}
          home={home.data}
          loading={home.isPending}
          unread={unread}
          buildings={buildings}
          onBell={() => setOverlay("notifikasi")}
          onSearch={(q) => goRooms({ search: q, building: "", status: "" })}
          onBuilding={(b) => goRooms({ building: b, search: "", status: "" })}
          onStatus={(s) => goRooms({ status: s, search: "", building: "" })}
          onRoom={setDetailRoom}
          onSchedule={() => switchTab("jadwal")}
        />
      ) : tab === "ruangan" ? (
        <>
          <Header title="Daftar Ruangan" onBack={() => switchTab("beranda")} unread={unread} onBell={() => setOverlay("notifikasi")} />
          <main className="mx-auto w-full max-w-5xl px-4 pb-32">
            <CampusBanner
              tone="teal"
              title="Ruangan Kampus"
              subtitle="Temukan ruangan kosong di Gedung A–D Universitas Alma Ata."
              className="mb-3.5 h-28 sm:h-36"
            />
            <div className="anim-rise space-y-3">
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--dim)]">
                  <Icon name="search" size={20} />
                </span>
                <input
                  {...FIELDS.listRooms.search}
                  aria-label="Cari ruangan"
                  placeholder="Cari ruangan…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={`${inputCls} border-0 py-4 pl-12 shadow-[0_2px_10px_rgba(23,63,99,0.10)]`}
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Hapus pencarian"
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[var(--dim)]"
                  >
                    <Icon name="x" size={18} />
                  </button>
                )}
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text)]">
                  <Icon name="sliders" size={20} />
                </span>
                <select
                  aria-label="Filter Gedung"
                  value={building}
                  onChange={(e) => setBuilding(e.target.value)}
                  className={`${inputCls} appearance-none border-0 py-4 pl-12 pr-11 shadow-[0_2px_10px_rgba(23,63,99,0.10)]`}
                >
                  <option value="">Filter Gedung — Semua Gedung</option>
                  {buildings.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[var(--dim)]">
                  <Icon name="chevD" size={18} />
                </span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Filter status ruangan">
                {(
                  [
                    ["", "Semua"],
                    ["tersedia", "Tersedia"],
                    ["digunakan", "Digunakan"],
                    ["maintenance", "Maintenance"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={statusFilter === value}
                    onClick={() => setStatusFilter(value)}
                    className={`rounded-full px-4 py-2 text-sm font-bold shadow-sm transition ${
                      statusFilter === value
                        ? "bg-[var(--accent)] text-[var(--surface)]"
                        : "bg-[var(--surface)] text-[var(--text)]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {rooms.isPending ? (
              <div className="mt-4">
                <Loading />
              </div>
            ) : rooms.error ? (
              <p role="alert" className="mt-4 rounded-2xl bg-[#fdecea] px-4 py-3 text-sm font-medium text-[#8c2b20]">
                Gagal memuat ruangan.{" "}
                <button type="button" className="font-bold underline" onClick={() => void rooms.refetch()}>
                  Coba lagi
                </button>
              </p>
            ) : (rooms.data?.rooms.length ?? 0) === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icon="search"
                  title="Ruangan tidak ditemukan"
                  body="Tidak ada ruangan yang cocok dengan pencarian dan filter Anda. Coba kata kunci atau gedung lain."
                />
              </div>
            ) : (
              <>
                <p className="mt-4 text-sm font-medium text-[var(--text)]/80">
                  Menampilkan {rooms.data?.rooms.length} dari {rooms.data?.total} ruangan
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {rooms.data?.rooms.map((room, i) => (
                    <div key={room.id} className="anim-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                      <RoomCard room={room} onClick={() => setDetailRoom(room)} />
                    </div>
                  ))}
                </div>
              </>
            )}
          </main>
        </>
      ) : tab === "jadwal" ? (
        <ScheduleScreen
          bookings={bookings.data?.bookings ?? []}
          loading={bookings.isPending}
          unread={unread}
          onBack={() => switchTab("beranda")}
          onBell={() => setOverlay("notifikasi")}
          onFindRoom={() => goRooms({ search: "", building: "", status: "tersedia" })}
          onCancel={(b) => cancel.mutate(b)}
          cancelling={cancel.isPending}
        />
      ) : (
        <ProfileScreen
          user={user}
          unread={unread}
          onBack={() => switchTab("beranda")}
          onBell={() => setOverlay("notifikasi")}
          onOpen={setProfileSub}
          onLogout={onLogout}
        />
      )}

      {detailRoom && (
        <RoomDetail
          room={detailRoom}
          onClose={() => setDetailRoom(null)}
          onBook={(room) => {
            setDetailRoom(null);
            setDraft({
              room,
              date: todayISO(),
              startTime: "08:00",
              endTime: "10:00",
              purpose: "",
              note: "",
            });
            setOverlay("pesan");
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className="anim-rise fixed bottom-24 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 rounded-2xl bg-[#173f63] px-4 py-3.5 text-center text-sm font-semibold text-white shadow-xl"
        >
          {toast}
        </div>
      )}

      {showBottomNav && (
        <nav
          aria-label="Navigasi utama"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)]/60 bg-[var(--surface)]/85 pb-safe shadow-[0_-8px_28px_rgba(13,47,79,0.18)] backdrop-blur-xl"
        >
          <div className="mx-auto grid w-full max-w-xl grid-cols-4">
            {(
              [
                ["beranda", "Beranda", "home"],
                ["jadwal", "Jadwal", "calendar"],
                ["ruangan", "Ruangan", "landmark"],
                ["profil", "Profil", "user"],
              ] as const
            ).map(([value, label, icon]) => {
              const active = tab === value && overlay === "none";
              return (
                <button
                  key={value}
                  type="button"
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                  onClick={() => switchTab(value)}
                  className={`flex flex-col items-center gap-0.5 py-2.5 text-[12px] transition ${
                    active ? "font-extrabold text-[var(--ink)]" : "font-medium text-[var(--dim)]"
                  }`}
                >
                  <Icon name={icon} size={23} />
                  {label}
                  <span className={`h-1 w-6 rounded-full ${active ? "bg-gradient-to-r from-[#14507e] to-[#29b6e8]" : "bg-transparent"}`} />
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}

/* ---------- Dashboard (sesuai desain) ---------- */
function Dashboard({
  user,
  home,
  loading,
  unread,
  buildings,
  onBell,
  onSearch,
  onBuilding,
  onStatus,
  onRoom,
  onSchedule,
}: {
  user: User;
  home: ApiResponse<typeof api, "getHome"> | undefined;
  loading: boolean;
  unread: number;
  buildings: string[];
  onBell: () => void;
  onSearch: (q: string) => void;
  onBuilding: (b: string) => void;
  onStatus: (s: "" | RoomStatus) => void;
  onRoom: (r: Room) => void;
  onSchedule: () => void;
}) {
  const [q, setQ] = useState("");
  const stats = home?.stats ?? { total: 0, tersedia: 0, digunakan: 0, maintenance: 0 };
  const firstName = user.name.split(" ").slice(0, 2).join(" ");

  const statCards = [
    { label: "Total Ruangan", value: stats.total, icon: "building", color: "#29b6e8", bg: "#e1f4fc", status: "" as const },
    { label: "Tersedia", value: stats.tersedia, icon: "door", color: "#1e9e75", bg: "#e2f4ea", status: "tersedia" as const },
    { label: "Digunakan", value: stats.digunakan, icon: "lock", color: "#d9a400", bg: "#fff3cf", status: "digunakan" as const },
  ];

  return (
    <>
      <Header title="Dashboard" unread={unread} onBell={onBell} variant="hero" />
      <main className="mx-auto w-full max-w-5xl px-4 pb-32">
        <CampusBanner className="mt-4 h-52 shadow-[0_18px_40px_rgba(8,38,63,0.45)] ring-1 ring-white/25 sm:h-60">
          <div className="flex items-center gap-3.5">
            <div className="shrink-0 rounded-full ring-2 ring-white/80">
              <Avatar name={user.name} size={54} />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-[21px] font-extrabold leading-tight drop-shadow-sm">
                Halo, {firstName}
              </h3>
              <p className="text-sm leading-snug text-white/90">
                Selamat datang di Sistem Informasi Ketersediaan Ruangan Kampus
              </p>
            </div>
          </div>
        </CampusBanner>

        <section className="mt-5 grid grid-cols-3 gap-3" aria-label="Statistik ruangan">
          {statCards.map((c, i) => (
            <button
              key={c.label}
              type="button"
              aria-label={`${c.label}: ${c.value}. Lihat daftar ruangan`}
              onClick={() => onStatus(c.status)}
              className={`${cardCls} anim-rise px-2 py-4 text-center transition hover:-translate-y-0.5 active:scale-[0.98]`}
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <span
                className="mx-auto flex h-10 w-10 items-center justify-center rounded-full"
                style={{ backgroundColor: c.bg, color: c.color }}
              >
                <Icon name={c.icon} size={21} />
              </span>
              <span className="font-display mt-1.5 block text-[28px] font-extrabold leading-none text-[var(--text)]">
                {loading ? "…" : c.value}
              </span>
              <span className="mt-1 block text-[12.5px] font-medium text-[var(--dim)]">{c.label}</span>
            </button>
          ))}
        </section>

        <form
          className="anim-rise mt-5"
          style={{ animationDelay: "120ms" }}
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(q.trim());
          }}
        >
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--dim)]">
              <Icon name="search" size={20} />
            </span>
            <input
              {...FIELDS.listRooms.search}
              aria-label="Cari nama ruangan, gedung"
              placeholder="Cari nama ruangan, gedung…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className={`${inputCls} border-0 py-4 pl-12 shadow-[0_2px_10px_rgba(23,63,99,0.10)]`}
            />
          </div>
        </form>

        <div className="anim-rise relative mt-3.5" style={{ animationDelay: "160ms" }}>
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text)]">
            <Icon name="sliders" size={20} />
          </span>
          <select
            aria-label="Filter Gedung"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) onBuilding(e.target.value);
            }}
            className={`${inputCls} appearance-none border-0 py-4 pl-12 pr-11 shadow-[0_2px_10px_rgba(23,63,99,0.10)]`}
          >
            <option value="">Filter Gedung</option>
            {buildings.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[var(--dim)]">
            <Icon name="chevD" size={18} />
          </span>
        </div>

        <section className={`${cardCls} anim-rise mt-5 p-4`} style={{ animationDelay: "200ms" }} aria-label="Status ruangan">
          <h3 className="text-[16px] font-extrabold text-[var(--ink)]">Status Ruangan</h3>
          <div className="mt-2 divide-y divide-[var(--border)]/60">
            {(
              [
                ["tersedia", "Tersedia", stats.tersedia],
                ["digunakan", "Digunakan", stats.digunakan],
                ["maintenance", "Maintenance", stats.maintenance],
              ] as const
            ).map(([status, label, value]) => (
              <button
                key={status}
                type="button"
                aria-label={`Lihat ruangan ${label}, ${value} ruangan`}
                onClick={() => onStatus(status)}
                className="flex w-full items-center gap-3 py-3 text-left"
              >
                <span
                  className="h-5 w-5 shrink-0 rounded-full"
                  style={{ backgroundColor: STATUS_META[status].dot }}
                />
                <span className="flex-1 text-[15px] text-[var(--ink)]">{label}</span>
                <span className="text-[16px] font-extrabold text-[var(--ink)]">{loading ? "…" : value}</span>
                <Icon name="chevR" size={16} className="text-[var(--dim)]" />
              </button>
            ))}
          </div>
          {stats.total > 0 && (
            <div
              className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-[var(--surface-soft)]"
              role="img"
              aria-label={`Dari ${stats.total} ruangan, ${stats.tersedia} tersedia dan ${stats.digunakan} digunakan`}
            >
              <div style={{ width: `${(stats.tersedia / stats.total) * 100}%`, backgroundColor: "#7fd6b5" }} />
              <div style={{ width: `${(stats.digunakan / stats.total) * 100}%`, backgroundColor: "#ffc400" }} />
              <div style={{ width: `${(stats.maintenance / stats.total) * 100}%`, backgroundColor: "#29b6e8" }} />
            </div>
          )}
        </section>

        {(home?.upcoming.length ?? 0) > 0 && (
          <section className="anim-rise mt-6" style={{ animationDelay: "240ms" }}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[16px] font-extrabold text-[var(--ink)]">Jadwal Mendatang Saya</h3>
              <button type="button" onClick={onSchedule} className="px-2 py-1 text-sm font-bold text-[var(--text)]">
                Lihat Semua
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {home?.upcoming.map((b) => (
                <BookingCard key={b.id} booking={b} />
              ))}
            </div>
          </section>
        )}

        {(home?.availableRooms.length ?? 0) > 0 && (
          <section className="anim-rise mt-6" style={{ animationDelay: "280ms" }}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[16px] font-extrabold text-[var(--ink)]">Ruangan Tersedia</h3>
              <button
                type="button"
                onClick={() => onStatus("tersedia")}
                className="px-2 py-1 text-sm font-bold text-[var(--text)]"
              >
                Lihat Semua
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {home?.availableRooms.map((room) => (
                <RoomCard key={room.id} room={room} onClick={() => onRoom(room)} />
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
}

/* ---------- Jadwal ---------- */
function ScheduleScreen({
  bookings,
  loading,
  unread,
  onBack,
  onBell,
  onFindRoom,
  onCancel,
  cancelling,
}: {
  bookings: Booking[];
  loading: boolean;
  unread: number;
  onBack: () => void;
  onBell: () => void;
  onFindRoom: () => void;
  onCancel: (b: Booking) => void;
  cancelling: boolean;
}) {
  const today = todayISO();
  const upcoming = useMemo(
    () =>
      bookings
        .filter((b) => b.status === "aktif" && b.date >= today)
        .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)),
    [bookings, today],
  );
  const history = bookings.filter((b) => !(b.status === "aktif" && b.date >= today));

  return (
    <>
      <Header title="Jadwal Saya" onBack={onBack} unread={unread} onBell={onBell} />
      <main className="mx-auto w-full max-w-5xl px-4 pb-32">
        <CampusBanner
          tone="violet"
          title="Jadwal Pemesanan Saya"
          subtitle="Ruangan yang Anda pesan di Universitas Alma Ata."
          className="mb-4 h-28 sm:h-36"
        />
        {loading ? (
          <Loading />
        ) : bookings.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="Belum ada jadwal pemesanan"
            body="Anda belum pernah memesan ruangan. Temukan ruangan yang tersedia dan pesan untuk kegiatan Anda."
          />
        ) : (
          <>
            <h3 className="anim-rise mb-3 mt-1 text-[16px] font-extrabold text-[var(--ink)]">
              Pemesanan Mendatang ({upcoming.length})
            </h3>
            {upcoming.length === 0 ? (
              <EmptyState
                icon="calendar"
                title="Tidak ada pemesanan mendatang"
                body="Semua pemesanan Anda sudah lewat atau dibatalkan. Pesan ruangan baru kapan pun Anda butuh."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {upcoming.map((b, i) => (
                  <div key={b.id} className="anim-rise" style={{ animationDelay: `${i * 50}ms` }}>
                    <BookingCard booking={b} onCancel={onCancel} cancelling={cancelling} />
                  </div>
                ))}
              </div>
            )}
            {history.length > 0 && (
              <>
                <h3 className="mb-3 mt-7 text-[16px] font-extrabold text-[var(--ink)]">
                  Riwayat Pemesanan ({history.length})
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {history.map((b) => (
                    <BookingCard key={b.id} booking={b} />
                  ))}
                </div>
              </>
            )}
          </>
        )}
        <button type="button" onClick={onFindRoom} className={`${btnPrimary} mt-6`}>
          Cari Ruangan Tersedia
        </button>
      </main>
    </>
  );
}

/* ---------- Detail ruangan (lembar bawah) ---------- */
function RoomDetail({
  room,
  onClose,
  onBook,
}: {
  room: Room;
  onClose: () => void;
  onBook: (r: Room) => void;
}) {
  const today = todayISO();
  const schedule = useQuery({
    queryKey: ["room-schedule", room.id, today],
    queryFn: () => api.getRoomSchedule({ roomId: room.id, date: today }),
  });
  const facilityIcon = (f: string) =>
    f === "WiFi" ? "wifi" : f === "AC" ? "snow" : f === "Proyektor" ? "monitor" : "checkCircle";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Detail ruangan ${room.code}`}>
      <button type="button" aria-label="Tutup detail ruangan" onClick={onClose} className="absolute inset-0 bg-[#12283e]/50 backdrop-blur-[2px]" />
      <div className="anim-sheet relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe sm:rounded-3xl">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[var(--border)] sm:hidden" />
        <CampusBanner
          tone="teal"
          title={`${room.code} · ${room.building}`}
          subtitle={`Lantai ${room.floor} · Kapasitas ${room.capacity} orang`}
          className="mb-4 h-36 sm:h-44"
        />
        <div className="flex items-start gap-3.5">
          <CampusThumb className="h-14 w-14 rounded-2xl" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--text)]">
              {room.building} · Lantai {room.floor}
            </p>
            <h3 className="text-2xl font-extrabold leading-tight text-[var(--ink)]">{room.code}</h3>
            <p className="flex items-center gap-1.5 text-sm text-[var(--dim)]">
              <Icon name="users" size={16} /> Kapasitas {room.capacity} orang
            </p>
          </div>
          <StatusPill status={room.status} />
        </div>

        <h4 className="mt-5 text-sm font-extrabold uppercase tracking-wide text-[var(--dim)]">Fasilitas</h4>
        <div className="mt-2 flex flex-wrap gap-2">
          {room.facilities.map((f) => (
            <span
              key={f}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-soft)] px-3 py-1.5 text-[13px] font-semibold text-[var(--text)]"
            >
              <Icon name={facilityIcon(f)} size={15} /> {f}
            </span>
          ))}
        </div>

        <h4 className="mt-5 text-sm font-extrabold uppercase tracking-wide text-[var(--dim)]">
          Jadwal Hari Ini · {fmtDate(today)}
        </h4>
        {schedule.isPending ? (
          <p className="mt-2 text-sm text-[var(--dim)]">Memuat jadwal…</p>
        ) : (schedule.data?.schedule.length ?? 0) === 0 ? (
          <p className="mt-2 rounded-xl bg-[#e2f4ea] px-3.5 py-2.5 text-sm font-medium text-[#14532d]">
            Belum ada pemesanan hari ini. Ruangan bebas dipesan.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {schedule.data?.schedule.map((s, i) => (
              <li
                key={i}
                className="flex items-center gap-2.5 rounded-xl bg-[var(--surface-soft)] px-3.5 py-2.5 text-sm text-[var(--text)]"
              >
                <Icon name="clock" size={16} className="text-[var(--dim)]" />
                <b>
                  {s.startTime} - {s.endTime}
                </b>
                <span className="text-[var(--dim)]">{s.purpose}</span>
              </li>
            ))}
          </ul>
        )}

        {room.status === "maintenance" ? (
          <p className="mt-5 rounded-xl bg-[#fdecea] px-4 py-3 text-center text-sm font-semibold text-[#8c2b20]">
            Ruangan sedang maintenance dan belum bisa dipesan.
          </p>
        ) : (
          <button type="button" onClick={() => onBook(room)} className={`${btnPrimary} mt-5`}>
            Pesan Ruangan {room.code}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="mt-2 w-full rounded-xl px-4 py-3 text-sm font-bold text-[var(--text)]"
        >
          Tutup
        </button>
      </div>
    </div>
  );
}

/* ---------- Pesan Ruangan (sesuai desain) ---------- */
function BookingForm({
  draft,
  onBack,
  onNext,
}: {
  draft: Draft;
  onBack: () => void;
  onNext: (d: Draft) => void;
}) {
  const [date, setDate] = useState(draft.date);
  const [startTime, setStartTime] = useState(draft.startTime);
  const [endTime, setEndTime] = useState(draft.endTime);
  const [purpose, setPurpose] = useState(draft.purpose);
  const [note, setNote] = useState(draft.note);
  const [error, setError] = useState("");
  const room = draft.room;

  const schedule = useQuery({
    queryKey: ["room-schedule", room.id, date],
    queryFn: () => api.getRoomSchedule({ roomId: room.id, date }),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date),
  });
  const booked = schedule.data?.schedule ?? [];
  const clash = booked.find((s) => startTime < s.endTime && endTime > s.startTime);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!date) return setError("Tanggal wajib dipilih.");
    if (date < todayISO()) return setError("Tanggal pemesanan tidak boleh di masa lalu.");
    if (endTime <= startTime) return setError("Waktu selesai harus setelah waktu mulai.");
    if (!purpose) return setError("Keperluan wajib dipilih.");
    if (clash)
      return setError(
        `Ruangan sudah dipesan pukul ${clash.startTime} - ${clash.endTime} pada tanggal tersebut. Pilih waktu lain.`,
      );
    setError("");
    onNext({ room, date, startTime, endTime, purpose, note: note.trim() });
  }

  const selectCls = `${inputCls} appearance-none pr-11`;
  const chevron = (
    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[var(--dim)]">
      <Icon name="chevD" size={18} />
    </span>
  );

  return (
    <>
      <Header title="Pesan Ruangan" onBack={onBack} />
      <main className="mx-auto w-full max-w-2xl px-4 pb-10">
        <section className={`${cardCls} anim-rise overflow-hidden`}>
          <div className="relative">
            <img
              src={kampusImg}
              alt="Gedung Universitas Alma Ata"
              className="h-36 w-full object-cover object-[center_38%] sm:h-44"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-[#063f3a]/55 via-transparent to-transparent"
              aria-hidden="true"
            />
            <span className="absolute right-3 top-3 rounded-full bg-[#ffc400] px-2.5 py-1 text-[11px] font-extrabold text-[#4a3800] shadow-md">
              Universitas Alma Ata
            </span>
          </div>
          <div className="flex items-center gap-3.5 p-4">
            <div className="flex-1">
              <h3 className="text-[19px] font-extrabold leading-tight text-[var(--ink)]">{room.code}</h3>
              <p className="text-sm text-[var(--text)]">{room.building}</p>
              <p className="flex items-center gap-1.5 text-[13px] text-[var(--dim)]">
                <Icon name="users" size={15} /> Kapasitas {room.capacity}
              </p>
            </div>
            <StatusPill status={room.status} />
          </div>
        </section>

        <form noValidate onSubmit={submit} className="anim-rise mt-6 space-y-5" style={{ animationDelay: "70ms" }}>
          <div>
            <label htmlFor="bk-date" className={`${labelCls} font-bold`}>
              Tanggal
            </label>
            <div className="relative">
              <input
                id="bk-date"
                type="date"
                min={todayISO()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`${inputCls} pr-11 font-semibold`}
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[var(--dim)]">
                <Icon name="calendar" size={19} />
              </span>
            </div>
            {date && <p className="mt-1.5 text-[13px] text-[var(--text)]/80">{fmtDate(date, true)}</p>}
          </div>

          {booked.length > 0 && (
            <div className="rounded-2xl bg-[#fff8e1] p-4 text-sm text-[#6b5200]">
              <p className="font-bold">Sudah dipesan pada tanggal ini:</p>
              <ul className="mt-1 space-y-0.5">
                {booked.map((s, i) => (
                  <li key={i}>
                    {s.startTime} - {s.endTime} · {s.purpose}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="bk-start" className={labelCls}>
                Waktu Mulai
              </label>
              <div className="relative">
                <select id="bk-start" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={selectCls}>
                  {TIMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                {chevron}
              </div>
            </div>
            <div>
              <label htmlFor="bk-end" className={labelCls}>
                Waktu Selesai
              </label>
              <div className="relative">
                <select id="bk-end" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={selectCls}>
                  {TIMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                {chevron}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="bk-purpose" className={labelCls}>
              Keperluan
            </label>
            <div className="relative">
              <select
                id="bk-purpose"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className={`${selectCls} ${purpose ? "" : "text-[var(--dim)]"}`}
              >
                <option value="">Pilih keperluan</option>
                {PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              {chevron}
            </div>
          </div>

          <div>
            <label htmlFor="bk-note" className={labelCls}>
              Catatan (opsional)
            </label>
            <textarea
              id="bk-note"
              {...FIELDS.createBooking.note}
              rows={3}
              placeholder="Contoh: Rapat koordinasi tim…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={`${inputCls} resize-none`}
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-[#fdecea] px-4 py-3 text-sm font-medium text-[#8c2b20]">
              {error}
            </p>
          )}

          <div className="pt-4">
            <button type="submit" className={btnPrimary}>
              Pesan
            </button>
          </div>
        </form>
      </main>
    </>
  );
}

/* ---------- Konfirmasi Pemesanan (sesuai desain) ---------- */
function ConfirmBooking({
  user,
  draft,
  onBack,
  onCancel,
  onDone,
}: {
  user: User;
  draft: Draft;
  onBack: () => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [error, setError] = useState("");
  const create = useMutation({
    mutationFn: () =>
      api.createBooking({
        userId: user.id,
        sessionToken: user.sessionToken,
        roomId: draft.room.id,
        date: draft.date,
        startTime: draft.startTime,
        endTime: draft.endTime,
        purpose: draft.purpose,
        note: draft.note,
      }),
    onSuccess: (res) => {
      if (res.ok) onDone();
      else setError(res.error ?? "Pemesanan gagal. Coba lagi.");
    },
    onError: () => setError("Tidak dapat terhubung ke server. Coba lagi."),
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <Header title="Konfirmasi Pemesanan" onBack={onBack} />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pb-safe">
        <div className="anim-pop mx-auto mt-6 relative">
          <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#d7e3ee] text-[#5f7d99]">
            <Icon name="fileCheck" size={46} />
          </div>
          <span className="absolute -bottom-1 -right-1 flex h-9 w-9 items-center justify-center rounded-full border-4 border-[var(--surface)] bg-gradient-to-br from-[#14507e] to-[#29b6e8] text-white">
            <Icon name="check" size={17} />
          </span>
        </div>
        <h3 className="anim-rise mx-auto mt-7 max-w-sm text-center text-[20px] font-extrabold leading-snug text-[var(--text)]">
          Apakah Anda yakin ingin memesan ruangan ini?
        </h3>

        <CampusBanner
          title={`${draft.room.code} · ${draft.room.building}`}
          subtitle={`${fmtDate(draft.date)} · ${draft.startTime} - ${draft.endTime}`}
          className="mt-6 h-28 sm:h-36"
        />

        <section className={`${cardCls} anim-rise mt-4 p-5`} style={{ animationDelay: "80ms" }} aria-label="Ringkasan pemesanan">
          <dl className="space-y-3.5 text-[15px] text-[var(--text)]">
            <div className="flex items-center gap-3">
              <Icon name="users" size={19} className="shrink-0 text-[var(--dim)]" />
              <span>
                {draft.room.code} - {draft.room.building}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Icon name="calendar" size={19} className="shrink-0 text-[var(--dim)]" />
              <span>{fmtDate(draft.date)}</span>
            </div>
            <div className="flex items-center gap-3">
              <Icon name="clock" size={19} className="shrink-0 text-[var(--dim)]" />
              <span>
                {draft.startTime} - {draft.endTime}
              </span>
            </div>
            <div className="flex items-center gap-3 pt-1">
              <span>
                Keperluan: <b>{draft.purpose}</b>
              </span>
            </div>
            {draft.note && (
              <div className="flex items-center gap-3">
                <span className="text-[var(--dim)]">Catatan: {draft.note}</span>
              </div>
            )}
          </dl>
        </section>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-[#fdecea] px-4 py-3 text-sm font-medium text-[#8c2b20]">
            {error}
          </p>
        )}

        <div className="mt-auto grid grid-cols-2 gap-3 pb-6 pt-10">
          <button
            type="button"
            onClick={onCancel}
            disabled={create.isPending}
            className="rounded-xl bg-[#dde6ee] px-4 py-3.5 text-[15px] font-bold text-[var(--text)] transition active:scale-[0.99] disabled:opacity-60"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => create.mutate()}
            disabled={create.isPending}
            className="rounded-xl bg-[var(--btn)] px-4 py-3.5 text-[15px] font-bold text-[var(--btn-ink)] shadow-sm transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
          >
            {create.isPending ? "Memproses…" : "Konfirmasi"}
          </button>
        </div>
      </main>
    </div>
  );
}

function SuccessScreen({
  draft,
  onSchedule,
  onHome,
}: {
  draft: Draft;
  onSchedule: () => void;
  onHome: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col items-center px-4 pb-safe pt-safe">
      <div className="anim-pop mt-14 flex h-28 w-28 items-center justify-center rounded-full bg-[#cdeeda] text-[#1e9e75]">
        <Icon name="check" size={56} />
      </div>
      <h3 className="anim-rise mt-7 text-center text-[22px] font-extrabold text-[var(--text)]">
        Pemesanan Berhasil!
      </h3>
      <p className="anim-rise mt-2 max-w-sm text-center text-[15px] leading-relaxed text-[var(--text)]/85" style={{ animationDelay: "70ms" }}>
        Ruangan <b>{draft.room.code}</b> ({draft.room.building}) telah berhasil dipesan pada{" "}
        {fmtDate(draft.date)} pukul {draft.startTime} - {draft.endTime} untuk {draft.purpose}.
      </p>
      <CampusBanner
        tone="emerald"
        title={`${draft.room.code} · ${draft.room.building}`}
        subtitle="Sampai jumpa di Universitas Alma Ata!"
        className="mt-7 h-36 w-full sm:h-44"
      />
      <div className="mt-auto grid w-full gap-3 pb-6 pt-12 sm:grid-cols-2">
        <button
          type="button"
          onClick={onHome}
          className="rounded-xl bg-[#dde6ee] px-4 py-3.5 text-[15px] font-bold text-[var(--text)]"
        >
          Kembali ke Beranda
        </button>
        <button type="button" onClick={onSchedule} className={btnPrimary}>
          Lihat Jadwal Saya
        </button>
      </div>
    </main>
  );
}

/* ---------- Notifikasi (sesuai desain) ---------- */
function NotificationsScreen({
  user,
  notifications,
  bookings,
  loading,
  onBack,
  onRead,
}: {
  user: User;
  notifications: Notif[];
  bookings: Booking[];
  loading: boolean;
  onBack: () => void;
  onRead: () => void;
}) {
  const [tab, setTab] = useState<"notifikasi" | "riwayat">("notifikasi");
  const markRead = useMutation({
    mutationFn: () => api.markNotificationsRead({ userId: user.id, sessionToken: user.sessionToken }),
    onSuccess: onRead,
    onError: () => {},
  });
  useEffect(() => {
    const t = setTimeout(() => markRead.mutate(), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const kindMeta: Record<Notif["kind"], { icon: string; bg: string; color: string }> = {
    berhasil: { icon: "checkCircle", bg: "#cdeeda", color: "#1e9e75" },
    pengingat: { icon: "calendar", bg: "#d7e3ee", color: "#5f7d99" },
    dibatalkan: { icon: "xCircle", bg: "#f9d7d2", color: "#c0392b" },
    informasi: { icon: "info", bg: "#d3ecfa", color: "#1b7fae" },
  };

  return (
    <>
      <Header title="Notifikasi" onBack={onBack} />
      <main className="mx-auto w-full max-w-3xl px-4 pb-32">
        <CampusBanner
          tone="amber"
          title="Informasi Kampus"
          subtitle="Pemesanan dan pengingat ruangan Universitas Alma Ata."
          className="mb-3.5 h-28 sm:h-36"
        />
        <div className="anim-rise grid grid-cols-2 gap-2" role="tablist" aria-label="Notifikasi dan riwayat">
          {(
            [
              ["notifikasi", "Notifikasi"],
              ["riwayat", "Riwayat"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={`rounded-xl px-4 py-3 text-[15px] font-bold transition ${
                tab === value
                  ? "bg-[var(--btn)] text-[var(--btn-ink)] shadow-sm"
                  : "bg-[#e3eaf1] text-[var(--text)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "notifikasi" ? (
          loading ? (
            <div className="mt-4">
              <Loading />
            </div>
          ) : notifications.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon="bell"
                title="Belum ada notifikasi"
                body="Notifikasi pemesanan, pengingat jadwal, dan informasi kampus akan muncul di sini."
              />
            </div>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {notifications.map((n, i) => {
                const meta = kindMeta[n.kind];
                return (
                  <li
                    key={n.id}
                    className={`${cardCls} anim-rise flex items-start gap-3.5 p-4 ${n.isRead ? "" : "ring-2 ring-[#7ea6c9]/50"}`}
                    style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}
                  >
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: meta.bg, color: meta.color }}
                    >
                      <Icon name={meta.icon} size={22} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-extrabold text-[var(--text)]">{n.title}</span>
                      <span className="mt-0.5 block text-sm leading-snug text-[var(--dim)]">{n.body}</span>
                      <span className="mt-1 block text-[13px] text-[var(--dim)]">{relTime(n.createdAt)}</span>
                    </span>
                    {!n.isRead && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#e02424]" aria-label="Belum dibaca" />}
                  </li>
                );
              })}
            </ul>
          )
        ) : bookings.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon="calendar"
              title="Belum ada riwayat pemesanan"
              body="Riwayat pemesanan ruangan Anda akan tercatat di sini."
            />
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {bookings.map((b) => (
              <BookingCard key={b.id} booking={b} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}

/* ---------- Profil (sesuai desain) ---------- */
function ProfileScreen({
  user,
  unread,
  onBack,
  onBell,
  onOpen,
  onLogout,
}: {
  user: User;
  unread: number;
  onBack: () => void;
  onBell: () => void;
  onOpen: (s: ProfileSub) => void;
  onLogout: () => void;
}) {
  const [confirmLogout, setConfirmLogout] = useState(false);
  const menu: { sub: ProfileSub; label: string; icon: string }[] = [
    { sub: "data", label: "Data Diri", icon: "user" },
    { sub: "riwayat", label: "Riwayat Pemesanan", icon: "calendar" },
    { sub: "pengaturan", label: "Pengaturan", icon: "gear" },
    { sub: "bantuan", label: "Bantuan", icon: "help" },
  ];
  return (
    <>
      <Header title="Profil" onBack={onBack} unread={unread} onBell={onBell} />
      <main className="mx-auto w-full max-w-2xl px-4 pb-32">
        <section className="anim-rise">
          <CampusBanner tone="emerald" className="h-40 sm:h-48" />
          <div className="relative z-10 -mt-12 flex flex-col items-center text-center">
            <div className="rounded-full shadow-lg ring-4 ring-[var(--surface)]">
              <Avatar name={user.name} size={92} />
            </div>
            <h3 className="mt-3 text-[19px] font-extrabold leading-tight text-[var(--text)]">{user.name}</h3>
            <p className="mt-1 text-sm font-medium text-[var(--dim)]">NIM {user.nim}</p>
            <p className="text-sm text-[var(--dim)]">Prodi {user.prodi}</p>
          </div>
        </section>

        <nav className={`${cardCls} anim-rise mt-7 divide-y divide-[var(--border)]/70 overflow-hidden`} style={{ animationDelay: "70ms" }} aria-label="Menu profil">
          {menu.map((m) => (
            <button
              key={m.sub}
              type="button"
              onClick={() => onOpen(m.sub)}
              className="flex w-full items-center gap-3.5 px-4 py-4 text-left transition hover:bg-[var(--surface-soft)]"
            >
              <Icon name={m.icon} size={21} className="text-[var(--text)]" />
              <span className="flex-1 text-[15px] font-medium text-[var(--text)]">{m.label}</span>
              <Icon name="chevR" size={17} className="text-[var(--dim)]" />
            </button>
          ))}
        </nav>

        {confirmLogout ? (
          <div className={`${cardCls} anim-rise mt-5 p-4 text-center`}>
            <p className="font-bold text-[var(--ink)]">Keluar dari akun?</p>
            <p className="mt-1 text-sm text-[var(--dim)]">Anda harus masuk lagi untuk memesan ruangan.</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setConfirmLogout(false)}
                className="rounded-xl bg-[var(--surface-soft)] px-4 py-3 text-sm font-bold text-[var(--text)]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-xl bg-[#c0392b] px-4 py-3 text-sm font-bold text-white"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            className="anim-rise mt-5 flex w-full items-center justify-center gap-2.5 rounded-xl bg-[var(--btn)] px-4 py-3.5 text-[15px] font-bold text-[var(--btn-ink)] shadow-sm transition hover:brightness-105 active:scale-[0.99]"
            style={{ animationDelay: "120ms" }}
          >
            <Icon name="logout" size={19} /> Keluar
          </button>
        )}
      </main>
    </>
  );
}

function Toggle({
  label,
  body,
  checked,
  onChange,
}: {
  label: string;
  body: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3.5 px-4 py-4">
      <div className="flex-1">
        <p className="text-[15px] font-semibold text-[var(--ink)]">{label}</p>
        <p className="text-[13px] text-[var(--dim)]">{body}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-8 w-[52px] shrink-0 rounded-full transition ${checked ? "bg-[#1e9e75]" : "bg-[#b9c9d8]"}`}
      >
        <span
          className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? "left-[24px]" : "left-1"}`}
        />
      </button>
    </div>
  );
}

function ProfileSubScreen({
  sub,
  user,
  bookings,
  bookingsLoading,
  onBack,
  onUserUpdate,
  onToast,
  onCancelBooking,
  cancelling,
}: {
  sub: ProfileSub;
  user: User;
  bookings: Booking[];
  bookingsLoading: boolean;
  onBack: () => void;
  onUserUpdate: (u: User) => void;
  onToast: (msg: string) => void;
  onCancelBooking: (b: Booking) => void;
  cancelling: boolean;
}) {
  const titles: Record<Exclude<ProfileSub, "none">, string> = {
    data: "Data Diri",
    riwayat: "Riwayat Pemesanan",
    pengaturan: "Pengaturan",
    bantuan: "Bantuan",
  };
  const [name, setName] = useState(user.name);
  const [prodi, setProdi] = useState(user.prodi);
  const [email, setEmail] = useState(user.email);
  const [phone, setPhone] = useState(user.phone);
  const [error, setError] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const saveProfile = useMutation({
    mutationFn: () =>
      api.updateProfile({ userId: user.id, sessionToken: user.sessionToken, name: name.trim(), prodi: prodi.trim(), email: email.trim(), phone: phone.trim() }),
    onSuccess: (res) => {
      if (res.ok && res.user) {
        onUserUpdate(res.user);
        onToast("Data diri berhasil disimpan.");
        onBack();
      } else setError("Gagal menyimpan data diri.");
    },
    onError: () => setError("Tidak dapat terhubung ke server. Coba lagi."),
  });
  const saveSettings = useMutation({
    mutationFn: (s: { notifEnabled: boolean; reminderEnabled: boolean; darkMode: boolean }) =>
      api.updateSettings({ userId: user.id, sessionToken: user.sessionToken, ...s }),
    onSuccess: (res) => {
      if (res.ok && res.user) onUserUpdate(res.user);
    },
    onError: () => onToast("Gagal menyimpan pengaturan."),
  });

  const faqs = [
    {
      q: "Bagaimana cara memesan ruangan?",
      a: "Buka menu Ruangan, cari ruangan yang berstatus Tersedia, ketuk ruangan tersebut, lalu tekan Pesan Ruangan. Isi tanggal, waktu, dan keperluan, kemudian konfirmasi pemesanan Anda.",
    },
    {
      q: "Mengapa pemesanan saya ditolak?",
      a: "Pemesanan ditolak apabila ruangan sudah dipesan pada tanggal dan jam yang sama, atau ruangan sedang maintenance. Periksa jadwal ruangan pada tanggal tersebut dan pilih waktu lain.",
    },
    {
      q: "Bagaimana cara membatalkan pemesanan?",
      a: "Buka menu Jadwal, temukan pemesanan yang masih aktif, lalu tekan Batalkan Pemesanan. Anda akan menerima notifikasi pembatalan.",
    },
    {
      q: "Apa arti status ruangan?",
      a: "Tersedia berarti ruangan kosong dan dapat dipesan. Digunakan berarti ruangan sedang dipakai. Maintenance berarti ruangan sedang dalam perawatan dan belum dapat dipesan.",
    },
    {
      q: "Saya lupa password, bagaimana?",
      a: "Pada halaman masuk, ketuk Lupa password?, masukkan NIM, password saat ini untuk verifikasi keamanan, dan password baru. Setelah itu masuk kembali dengan password baru tersebut. Bila benar-benar lupa password saat ini, hubungi admin program studi.",
    },
  ];

  return (
    <>
      <Header title={titles[sub as Exclude<ProfileSub, "none">]} onBack={onBack} />
      <main className="mx-auto w-full max-w-2xl px-4 pb-16">
        <CampusBanner
          tone="teal"
          title="Universitas Alma Ata"
          hideChip
          className="mb-4 h-24 sm:h-28"
        />
        {sub === "data" && (
          <form
            noValidate
            className="anim-rise space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim().length < 3) return setError("Nama minimal 3 karakter.");
              if (!prodi.trim()) return setError("Program studi wajib diisi.");
              if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
                return setError("Format email tidak valid.");
              setError("");
              saveProfile.mutate();
            }}
          >
            <div className="flex flex-col items-center pb-1 pt-2">
              <Avatar name={user.name} size={80} />
              <p className="mt-3 text-sm font-medium text-[var(--dim)]">NIM {user.nim}</p>
            </div>
            <div>
              <label htmlFor="pf-name" className={labelCls}>
                Nama Lengkap
              </label>
              <input id="pf-name" {...FIELDS.updateProfile.name} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="pf-prodi" className={labelCls}>
                Program Studi
              </label>
              <input id="pf-prodi" {...FIELDS.updateProfile.prodi} value={prodi} onChange={(e) => setProdi(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor="pf-email" className={labelCls}>
                Email
              </label>
              <input
                {...FIELDS.updateProfile.email}
                id="pf-email"
                type="email"
                placeholder="nama@kampus.ac.id"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="pf-phone" className={labelCls}>
                Nomor Telepon
              </label>
              <input
                {...FIELDS.updateProfile.phone}
                id="pf-phone"
                type="tel"
                placeholder="08xxxxxxxxxx"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputCls}
              />
            </div>
            {error && (
              <p role="alert" className="rounded-xl bg-[#fdecea] px-4 py-3 text-sm font-medium text-[#8c2b20]">
                {error}
              </p>
            )}
            <button type="submit" disabled={saveProfile.isPending} className={btnPrimary}>
              {saveProfile.isPending ? "Menyimpan…" : "Simpan Perubahan"}
            </button>
          </form>
        )}

        {sub === "riwayat" &&
          (bookingsLoading ? (
            <Loading />
          ) : bookings.length === 0 ? (
            <EmptyState
              icon="calendar"
              title="Belum ada riwayat pemesanan"
              body="Pemesanan ruangan yang Anda buat akan tercatat di sini."
            />
          ) : (
            <div className="grid gap-3">
              {bookings.map((b) => (
                <BookingCard
                  key={b.id}
                  booking={b}
                  onCancel={b.status === "aktif" && b.date >= todayISO() ? onCancelBooking : undefined}
                  cancelling={cancelling}
                />
              ))}
            </div>
          ))}

        {sub === "pengaturan" && (
          <div className={`${cardCls} anim-rise divide-y divide-[var(--border)]/70 overflow-hidden`}>
            <Toggle
              label="Notifikasi"
              body="Terima notifikasi pemesanan dan informasi kampus"
              checked={user.notifEnabled}
              onChange={(v) =>
                saveSettings.mutate({ notifEnabled: v, reminderEnabled: user.reminderEnabled, darkMode: user.darkMode })
              }
            />
            <Toggle
              label="Pengingat Jadwal"
              body="Ingatkan sebelum ruangan digunakan"
              checked={user.reminderEnabled}
              onChange={(v) =>
                saveSettings.mutate({ notifEnabled: user.notifEnabled, reminderEnabled: v, darkMode: user.darkMode })
              }
            />
            <Toggle
              label="Mode Gelap"
              body="Tampilan gelap yang nyaman di mata"
              checked={user.darkMode}
              onChange={(v) =>
                saveSettings.mutate({ notifEnabled: user.notifEnabled, reminderEnabled: user.reminderEnabled, darkMode: v })
              }
            />
          </div>
        )}

        {sub === "bantuan" && (
          <div className="anim-rise space-y-3">
            {faqs.map((f, i) => (
              <div key={f.q} className={`${cardCls} overflow-hidden`}>
                <button
                  type="button"
                  aria-expanded={openFaq === i}
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="flex w-full items-center gap-3 px-4 py-4 text-left"
                >
                  <span className="flex-1 text-[15px] font-bold text-[var(--ink)]">{f.q}</span>
                  <span className={`text-[var(--dim)] transition-transform ${openFaq === i ? "rotate-180" : ""}`}>
                    <Icon name="chevD" size={18} />
                  </span>
                </button>
                {openFaq === i && (
                  <p className="px-4 pb-4 text-sm leading-relaxed text-[var(--text)]/90">{f.a}</p>
                )}
              </div>
            ))}
            <div className={`${cardCls} p-4 text-sm leading-relaxed text-[var(--text)]`}>
              <p className="font-bold text-[var(--ink)]">Masih butuh bantuan?</p>
              <p className="mt-1">
                Hubungi bagian sarana dan prasarana kampus pada jam kerja, atau sampaikan kendala Anda
                melalui dosen wali / admin program studi.
              </p>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
