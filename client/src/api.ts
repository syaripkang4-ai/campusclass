// Lapisan data lokal untuk versi standalone (Vercel).
//
// Versi Muse memakai server actions + database SQLite bersama. Versi ini
// menggantikannya dengan penyimpanan di localStorage browser, dengan
// antarmuka metode yang sama persis seperti yang dipakai App.tsx.
// Konsekuensinya: data (akun, pemesanan, notifikasi) hanya tersimpan di
// browser masing-masing pengguna dan tidak terbagi antarperangkat.

export interface User {
  id: number;
  name: string;
  nim: string;
  prodi: string;
  email: string;
  phone: string;
  notifEnabled: boolean;
  reminderEnabled: boolean;
  darkMode: boolean;
  sessionToken: string;
}

export interface Room {
  id: number;
  code: string;
  building: string;
  floor: number;
  capacity: number;
  status: "tersedia" | "digunakan" | "maintenance";
  facilities: string[];
}

export interface Booking {
  id: number;
  roomId: number;
  roomCode: string;
  building: string;
  capacity: number;
  date: string;
  startTime: string;
  endTime: string;
  purpose: string;
  note: string;
  status: "aktif" | "dibatalkan" | "selesai";
  createdAt: string;
}

export interface Notif {
  id: number;
  kind: "berhasil" | "pengingat" | "dibatalkan" | "informasi";
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

interface UserRow extends Omit<User, "sessionToken"> {
  passwordHash: string;
}

interface BookingRow {
  id: number;
  userId: number;
  roomId: number;
  date: string;
  startTime: string;
  endTime: string;
  purpose: string;
  note: string;
  status: Booking["status"];
  createdAt: string;
}

interface NotifRow extends Omit<Notif, "isRead"> {
  userId: number;
  isRead: boolean;
}

interface SessionRow {
  userId: number;
  tokenHash: string;
  expiresAt: number;
}

interface Db {
  users: UserRow[];
  rooms: Room[];
  bookings: BookingRow[];
  notifications: NotifRow[];
  sessions: SessionRow[];
  nextId: { user: number; room: number; booking: number; notif: number };
}

const DB_KEY = "krk-db-v1";
const SESSION_ERROR = "Sesi Anda berakhir. Silakan keluar dan masuk kembali.";
const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function fmtDateID(iso: string): string {
  const [y = 1970, m = 1, d = 1] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1] ?? ""} ${y}`;
}

function isoDate(offsetDays: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function sha256Hex(text: string): Promise<string> {
  if (crypto?.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

function hashPassword(nim: string, password: string): Promise<string> {
  return sha256Hex(`krk:${nim}:${password}`);
}

function toUser(u: UserRow, sessionToken = ""): User {
  return {
    id: u.id, name: u.name, nim: u.nim, prodi: u.prodi, email: u.email, phone: u.phone,
    notifEnabled: u.notifEnabled, reminderEnabled: u.reminderEnabled, darkMode: u.darkMode,
    sessionToken,
  };
}

async function seedDb(): Promise<Db> {
  const overrides: Record<string, { capacity: number; status: "tersedia" | "digunakan" }> = {
    A101: { capacity: 40, status: "tersedia" },
    A102: { capacity: 40, status: "digunakan" },
    A103: { capacity: 30, status: "tersedia" },
    B201: { capacity: 50, status: "tersedia" },
    B202: { capacity: 40, status: "tersedia" },
  };
  const capacities = [40, 30, 50, 40, 60, 35];
  const facilitySets = [
    ["Proyektor", "AC", "Papan Tulis", "WiFi"],
    ["AC", "Papan Tulis", "WiFi"],
    ["Proyektor", "AC", "WiFi", "Sound System"],
    ["AC", "Papan Tulis"],
    ["Proyektor", "AC", "Papan Tulis", "WiFi", "Sound System"],
  ];
  const rooms: Room[] = [];
  let idx = 0;
  for (const letter of ["A", "B", "C", "D"]) {
    for (let floor = 1; floor <= 3; floor++) {
      for (let n = 1; n <= 10; n++) {
        const code = `${letter}${floor}${String(n).padStart(2, "0")}`;
        const ov = overrides[code];
        rooms.push({
          id: idx + 1, code, building: `Gedung ${letter}`, floor,
          capacity: ov?.capacity ?? capacities[idx % capacities.length] ?? 40,
          status: ov?.status ?? (idx % 3 === 1 ? "digunakan" : "tersedia"),
          facilities: facilitySets[idx % facilitySets.length] ?? [],
        });
        idx++;
      }
    }
  }
  const used = rooms.filter((r) => r.status === "digunakan").length;
  const diff = 42 - used;
  if (diff !== 0) {
    const from = diff > 0 ? "tersedia" : "digunakan";
    const to = diff > 0 ? "digunakan" : "tersedia";
    const candidates = rooms.filter((r) => !overrides[r.code] && r.status === from);
    const step = candidates.length / Math.abs(diff);
    for (let i = 0; i < Math.abs(diff); i++) {
      const pick = candidates[Math.floor(i * step + step / 2)];
      if (pick) pick.status = to;
    }
  }
  const demo: UserRow = {
    id: 1, name: "Nur Muhammad Iqbalu Dluha", nim: "240S13006", prodi: "Sistem Informasi",
    email: "", phone: "", passwordHash: await hashPassword("240S13006", "kampus123"),
    notifEnabled: true, reminderEnabled: true, darkMode: false,
  };
  const byCode = new Map(rooms.map((r) => [r.code, r]));
  const tomorrow = isoDate(1);
  const yesterday = isoDate(-1);
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const bookings: BookingRow[] = [];
  const a101 = byCode.get("A101");
  const b201 = byCode.get("B201");
  if (a101 && b201) {
    bookings.push(
      { id: 1, userId: demo.id, roomId: a101.id, date: tomorrow, startTime: "08:00", endTime: "10:00",
        purpose: "Rapat", note: "Rapat koordinasi tim", status: "aktif",
        createdAt: new Date(now - 2 * hour).toISOString() },
      { id: 2, userId: demo.id, roomId: b201.id, date: yesterday, startTime: "13:00", endTime: "15:00",
        purpose: "Diskusi Kelompok", note: "", status: "dibatalkan",
        createdAt: new Date(now - 26 * hour).toISOString() },
    );
  }
  const notifications: NotifRow[] = [
    { id: 1, userId: demo.id, kind: "berhasil", title: "Pemesanan berhasil",
      body: `Ruangan A101 telah berhasil dipesan pada ${fmtDateID(tomorrow)}.`,
      isRead: false, createdAt: new Date(now - 2 * hour).toISOString() },
    { id: 2, userId: demo.id, kind: "pengingat", title: "Pengingat jadwal",
      body: `Ruangan A101 akan digunakan pada ${fmtDateID(tomorrow)} pukul 08:00.`,
      isRead: false, createdAt: new Date(now - 4 * hour).toISOString() },
    { id: 3, userId: demo.id, kind: "dibatalkan", title: "Pemesanan dibatalkan",
      body: "Pemesanan ruangan B201 telah dibatalkan.",
      isRead: false, createdAt: new Date(now - 26 * hour).toISOString() },
    { id: 4, userId: demo.id, kind: "informasi", title: "Informasi",
      body: `Terdapat maintenance di gedung C pada ${fmtDateID(isoDate(2))}.`,
      isRead: false, createdAt: new Date(now - 30 * hour).toISOString() },
  ];
  return {
    users: [demo], rooms, bookings, notifications, sessions: [],
    nextId: { user: 2, room: rooms.length + 1, booking: bookings.length + 1, notif: notifications.length + 1 },
  };
}

let dbCache: Db | null = null;

async function loadDb(): Promise<Db> {
  if (dbCache) return dbCache;
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Db;
      if (parsed && Array.isArray(parsed.rooms) && parsed.rooms.length > 0) {
        dbCache = parsed;
        return dbCache;
      }
    }
  } catch {
    // Data rusak: buat ulang dari seed.
  }
  dbCache = await seedDb();
  saveDb();
  return dbCache;
}

function saveDb(): void {
  if (!dbCache) return;
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(dbCache));
  } catch {
    // Penyimpanan diblokir: aplikasi tetap jalan dari memori.
  }
}

async function createSession(db: Db, userId: number): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  db.sessions.push({ userId, tokenHash: await sha256Hex(token), expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000 });
  saveDb();
  return token;
}

async function isAuthorized(db: Db, userId: number, token: string): Promise<boolean> {
  if (!token) return false;
  const hash = await sha256Hex(token);
  const session = db.sessions.find((s) => s.tokenHash === hash);
  return !!session && session.userId === userId && session.expiresAt > Date.now();
}

function myBookings(db: Db, userId: number): Booking[] {
  return db.bookings
    .filter((b) => b.userId === userId)
    .sort((a, b) => `${b.date}${b.startTime}`.localeCompare(`${a.date}${a.startTime}`))
    .map((b) => {
      const room = db.rooms.find((r) => r.id === b.roomId);
      return {
        id: b.id, roomId: b.roomId, roomCode: room?.code ?? "", building: room?.building ?? "",
        capacity: room?.capacity ?? 0, date: b.date, startTime: b.startTime, endTime: b.endTime,
        purpose: b.purpose, note: b.note, status: b.status, createdAt: b.createdAt,
      };
    });
}

function pushNotif(db: Db, userId: number, kind: Notif["kind"], title: string, body: string): void {
  db.notifications.push({
    id: db.nextId.notif++, userId, kind, title, body, isRead: false,
    createdAt: new Date().toISOString(),
  });
}

type AuthResult = { ok: boolean; error: string | null; user: User | null };

export const api = {
  async login(args: { nim: string; password: string }): Promise<AuthResult> {
    const db = await loadDb();
    const nim = args.nim.trim();
    const user = db.users.find((u) => u.nim === nim);
    if (!user) return { ok: false, error: "NIM / Username tidak ditemukan. Silakan daftar terlebih dahulu.", user: null };
    if ((await hashPassword(nim, args.password)) !== user.passwordHash)
      return { ok: false, error: "Password salah. Periksa kembali password Anda.", user: null };
    return { ok: true, error: null, user: toUser(user, await createSession(db, user.id)) };
  },

  async register(args: { name: string; nim: string; prodi: string; password: string }): Promise<AuthResult> {
    const db = await loadDb();
    const nim = args.nim.trim();
    if (db.users.some((u) => u.nim === nim))
      return { ok: false, error: "NIM tersebut sudah terdaftar. Silakan masuk.", user: null };
    const user: UserRow = {
      id: db.nextId.user++, name: args.name.trim(), nim, prodi: args.prodi.trim(),
      email: "", phone: "", passwordHash: await hashPassword(nim, args.password),
      notifEnabled: true, reminderEnabled: true, darkMode: false,
    };
    db.users.push(user);
    pushNotif(db, user.id, "informasi", "Selamat datang",
      `Halo ${user.name}, akun Anda berhasil dibuat. Selamat menggunakan Sistem Informasi Ketersediaan Ruangan Kampus.`);
    const sessionToken = await createSession(db, user.id);
    saveDb();
    return { ok: true, error: null, user: toUser(user, sessionToken) };
  },

  async logout(args: { userId: number; sessionToken: string }): Promise<{ ok: boolean }> {
    const db = await loadDb();
    const hash = await sha256Hex(args.sessionToken);
    db.sessions = db.sessions.filter((s) => s.tokenHash !== hash);
    saveDb();
    return { ok: true };
  },

  async resetPassword(args: { nim: string; currentPassword: string; newPassword: string }) {
    const db = await loadDb();
    const nim = args.nim.trim();
    const user = db.users.find((u) => u.nim === nim);
    if (!user) return { ok: false, error: "NIM tidak ditemukan." };
    if ((await hashPassword(nim, args.currentPassword)) !== user.passwordHash)
      return { ok: false, error: "Password saat ini salah. Periksa kembali password Anda." };
    user.passwordHash = await hashPassword(nim, args.newPassword);
    db.sessions = db.sessions.filter((s) => s.userId !== user.id);
    saveDb();
    return { ok: true, error: null as string | null };
  },

  async getHome(args: { userId: number; sessionToken: string }) {
    const db = await loadDb();
    if (!(await isAuthorized(db, args.userId, args.sessionToken))) throw new Error(SESSION_ERROR);
    const user = db.users.find((u) => u.id === args.userId);
    const rooms = [...db.rooms].sort((a, b) => a.code.localeCompare(b.code));
    const today = isoDate(0);
    return {
      user: user ? toUser(user) : null,
      stats: {
        total: rooms.length,
        tersedia: rooms.filter((r) => r.status === "tersedia").length,
        digunakan: rooms.filter((r) => r.status === "digunakan").length,
        maintenance: rooms.filter((r) => r.status === "maintenance").length,
      },
      buildings: [...new Set(rooms.map((r) => r.building))],
      unread: db.notifications.filter((n) => n.userId === args.userId && !n.isRead).length,
      upcoming: myBookings(db, args.userId)
        .filter((b) => b.status === "aktif" && b.date >= today)
        .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
        .slice(0, 3),
      availableRooms: rooms.filter((r) => r.status === "tersedia").slice(0, 4),
    };
  },

  async listRooms(args: { search: string; building: string; status: "" | Room["status"] }) {
    const db = await loadDb();
    const rooms = [...db.rooms].sort((a, b) => a.code.localeCompare(b.code));
    const q = args.search.trim().toLowerCase();
    return {
      rooms: rooms.filter(
        (r) =>
          (!q || r.code.toLowerCase().includes(q) || r.building.toLowerCase().includes(q)) &&
          (!args.building || r.building === args.building) &&
          (!args.status || r.status === args.status),
      ),
      total: rooms.length,
    };
  },

  async getRoomSchedule(args: { roomId: number; date: string }) {
    const db = await loadDb();
    return {
      schedule: db.bookings
        .filter((b) => b.roomId === args.roomId && b.date === args.date && b.status === "aktif")
        .sort((a, b) => a.startTime.localeCompare(b.startTime))
        .map((b) => ({ startTime: b.startTime, endTime: b.endTime, purpose: b.purpose })),
    };
  },

  async createBooking(args: {
    userId: number; sessionToken: string; roomId: number; date: string;
    startTime: string; endTime: string; purpose: string; note: string;
  }): Promise<{ ok: boolean; error: string | null; bookingId: number | null }> {
    const db = await loadDb();
    if (!(await isAuthorized(db, args.userId, args.sessionToken)))
      return { ok: false, error: SESSION_ERROR, bookingId: null };
    if (args.endTime <= args.startTime)
      return { ok: false, error: "Waktu selesai harus setelah waktu mulai.", bookingId: null };
    if (args.date < isoDate(0))
      return { ok: false, error: "Tanggal pemesanan tidak boleh di masa lalu.", bookingId: null };
    const room = db.rooms.find((r) => r.id === args.roomId);
    if (!room) return { ok: false, error: "Ruangan tidak ditemukan.", bookingId: null };
    if (room.status === "maintenance")
      return { ok: false, error: `Ruangan ${room.code} sedang maintenance dan belum bisa dipesan.`, bookingId: null };
    const clash = db.bookings.find(
      (b) => b.roomId === args.roomId && b.date === args.date && b.status === "aktif" &&
        args.startTime < b.endTime && args.endTime > b.startTime,
    );
    if (clash)
      return { ok: false, error: `Ruangan ${room.code} sudah dipesan pukul ${clash.startTime} - ${clash.endTime} pada tanggal tersebut. Pilih waktu lain.`, bookingId: null };
    const booking: BookingRow = {
      id: db.nextId.booking++, userId: args.userId, roomId: args.roomId, date: args.date,
      startTime: args.startTime, endTime: args.endTime, purpose: args.purpose.trim(),
      note: args.note.trim(), status: "aktif", createdAt: new Date().toISOString(),
    };
    db.bookings.push(booking);
    pushNotif(db, args.userId, "berhasil", "Pemesanan berhasil",
      `Ruangan ${room.code} telah berhasil dipesan pada ${fmtDateID(args.date)}.`);
    pushNotif(db, args.userId, "pengingat", "Pengingat jadwal",
      `Ruangan ${room.code} akan digunakan pada ${fmtDateID(args.date)} pukul ${args.startTime}.`);
    saveDb();
    return { ok: true, error: null, bookingId: booking.id };
  },

  async cancelBooking(args: { userId: number; sessionToken: string; bookingId: number }) {
    const db = await loadDb();
    if (!(await isAuthorized(db, args.userId, args.sessionToken)))
      return { ok: false, error: SESSION_ERROR as string | null };
    const booking = db.bookings.find((b) => b.id === args.bookingId && b.userId === args.userId);
    if (!booking) return { ok: false, error: "Pemesanan tidak ditemukan." };
    if (booking.status !== "aktif") return { ok: false, error: "Pemesanan ini sudah tidak aktif." };
    const room = db.rooms.find((r) => r.id === booking.roomId);
    booking.status = "dibatalkan";
    pushNotif(db, args.userId, "dibatalkan", "Pemesanan dibatalkan",
      `Pemesanan ruangan ${room?.code ?? ""} pada ${fmtDateID(booking.date)} telah dibatalkan.`);
    saveDb();
    return { ok: true, error: null as string | null };
  },

  async listMyBookings(args: { userId: number; sessionToken: string }) {
    const db = await loadDb();
    if (!(await isAuthorized(db, args.userId, args.sessionToken))) throw new Error(SESSION_ERROR);
    return { bookings: myBookings(db, args.userId) };
  },

  async listNotifications(args: { userId: number; sessionToken: string }) {
    const db = await loadDb();
    if (!(await isAuthorized(db, args.userId, args.sessionToken))) throw new Error(SESSION_ERROR);
    return {
      notifications: db.notifications
        .filter((n) => n.userId === args.userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
        .map((n): Notif => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, isRead: n.isRead, createdAt: n.createdAt })),
    };
  },

  async markNotificationsRead(args: { userId: number; sessionToken: string }): Promise<{ ok: boolean }> {
    const db = await loadDb();
    if (!(await isAuthorized(db, args.userId, args.sessionToken))) return { ok: false };
    for (const n of db.notifications) if (n.userId === args.userId) n.isRead = true;
    saveDb();
    return { ok: true };
  },

  async updateProfile(args: {
    userId: number; sessionToken: string; name: string; prodi: string; email: string; phone: string;
  }): Promise<{ ok: boolean; user: User | null }> {
    const db = await loadDb();
    if (!(await isAuthorized(db, args.userId, args.sessionToken))) return { ok: false, user: null };
    const user = db.users.find((u) => u.id === args.userId);
    if (!user) return { ok: false, user: null };
    user.name = args.name.trim();
    user.prodi = args.prodi.trim();
    user.email = args.email.trim();
    user.phone = args.phone.trim();
    saveDb();
    return { ok: true, user: toUser(user) };
  },

  async updateSettings(args: {
    userId: number; sessionToken: string;
    notifEnabled: boolean; reminderEnabled: boolean; darkMode: boolean;
  }): Promise<{ ok: boolean; user: User | null }> {
    const db = await loadDb();
    if (!(await isAuthorized(db, args.userId, args.sessionToken))) return { ok: false, user: null };
    const user = db.users.find((u) => u.id === args.userId);
    if (!user) return { ok: false, user: null };
    user.notifEnabled = args.notifEnabled;
    user.reminderEnabled = args.reminderEnabled;
    user.darkMode = args.darkMode;
    saveDb();
    return { ok: true, user: toUser(user) };
  },
};

export type HomeData = Awaited<ReturnType<typeof api.getHome>>;
