import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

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
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hashPassword(nim: string, password: string): Promise<string> {
  return sha256Hex(`krk:${nim}:${password}`);
}

/* ---------- Autentikasi sesi (diverifikasi server) ---------- */
const SESSION_ERROR = "Sesi Anda berakhir. Silakan keluar dan masuk kembali.";
const sessionField = z.string().min(1).max(200);

async function createSession(ctx: Ctx, userId: number): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const db = ctx.db<typeof schema>();
  await db.insert(schema.sessions).values({
    userId,
    tokenHash: await sha256Hex(token),
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });
  return token;
}

async function isAuthorized(ctx: Ctx, userId: number, token: string): Promise<boolean> {
  if (!token) return false;
  const db = ctx.db<typeof schema>();
  const [session] = await db
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.tokenHash, await sha256Hex(token)))
    .limit(1);
  return !!session && session.userId === userId && session.expiresAt.getTime() > Date.now();
}

const userShape = z.object({
  id: z.number(),
  name: z.string(),
  nim: z.string(),
  prodi: z.string(),
  email: z.string(),
  phone: z.string(),
  notifEnabled: z.boolean(),
  reminderEnabled: z.boolean(),
  darkMode: z.boolean(),
  sessionToken: z.string(),
});

type UserRow = typeof schema.users.$inferSelect;
function toUser(u: UserRow, sessionToken = ""): z.infer<typeof userShape> {
  return {
    id: u.id,
    name: u.name,
    nim: u.nim,
    prodi: u.prodi,
    email: u.email,
    phone: u.phone,
    notifEnabled: u.notifEnabled === 1,
    reminderEnabled: u.reminderEnabled === 1,
    darkMode: u.darkMode === 1,
    sessionToken,
  };
}

const roomShape = z.object({
  id: z.number(),
  code: z.string(),
  building: z.string(),
  floor: z.number(),
  capacity: z.number(),
  status: z.enum(["tersedia", "digunakan", "maintenance"]),
  facilities: z.array(z.string()),
});

type RoomRow = typeof schema.rooms.$inferSelect;
function toRoom(r: RoomRow): z.infer<typeof roomShape> {
  return {
    id: r.id,
    code: r.code,
    building: r.building,
    floor: r.floor,
    capacity: r.capacity,
    status: r.status,
    facilities: r.facilities ? r.facilities.split(",") : [],
  };
}

const bookingShape = z.object({
  id: z.number(),
  roomId: z.number(),
  roomCode: z.string(),
  building: z.string(),
  capacity: z.number(),
  date: z.string(),
  startTime: z.string(),
  endTime: z.string(),
  purpose: z.string(),
  note: z.string(),
  status: z.enum(["aktif", "dibatalkan", "selesai"]),
  createdAt: z.string(),
});

async function myBookings(ctx: Ctx, userId: number) {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ b: schema.bookings, r: schema.rooms })
    .from(schema.bookings)
    .innerJoin(schema.rooms, eq(schema.bookings.roomId, schema.rooms.id))
    .where(eq(schema.bookings.userId, userId))
    .orderBy(desc(schema.bookings.date), desc(schema.bookings.startTime));
  return rows.map(({ b, r }) => ({
    id: b.id,
    roomId: b.roomId,
    roomCode: r.code,
    building: r.building,
    capacity: r.capacity,
    date: b.date,
    startTime: b.startTime,
    endTime: b.endTime,
    purpose: b.purpose,
    note: b.note,
    status: b.status,
    createdAt: b.createdAt.toISOString(),
  }));
}

const authResponse = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  user: userShape.nullable(),
});

export const Actions = {
  seedDatabase: defineAction({
    description:
      "Mengisi database pertama kali dengan katalog 120 ruangan kampus, akun demo dari desain, dan contoh notifikasi; tidak melakukan apa-apa bila data sudah ada.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean(), rooms: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.rooms).limit(1);
      if (existing.length > 0) {
        const all = await db.select().from(schema.rooms);
        return { seeded: false, rooms: all.length };
      }

      // Katalog ruangan sesuai desain: Gedung A-D, 120 ruangan,
      // 78 tersedia / 42 digunakan / 0 maintenance.
      const overrides: Record<string, { capacity: number; status: "tersedia" | "digunakan" }> = {
        A101: { capacity: 40, status: "tersedia" },
        A102: { capacity: 40, status: "digunakan" },
        A103: { capacity: 30, status: "tersedia" },
        B201: { capacity: 50, status: "tersedia" },
        B202: { capacity: 40, status: "tersedia" },
      };
      const capacities = [40, 30, 50, 40, 60, 35];
      const facilitySets = [
        "Proyektor,AC,Papan Tulis,WiFi",
        "AC,Papan Tulis,WiFi",
        "Proyektor,AC,WiFi,Sound System",
        "AC,Papan Tulis",
        "Proyektor,AC,Papan Tulis,WiFi,Sound System",
      ];
      type NewRoom = typeof schema.rooms.$inferInsert;
      const roomRows: NewRoom[] = [];
      let idx = 0;
      for (const letter of ["A", "B", "C", "D"]) {
        for (let floor = 1; floor <= 3; floor++) {
          for (let n = 1; n <= 10; n++) {
            const code = `${letter}${floor}${String(n).padStart(2, "0")}`;
            const ov = overrides[code];
            roomRows.push({
              code,
              building: `Gedung ${letter}`,
              floor,
              capacity: ov?.capacity ?? capacities[idx % capacities.length] ?? 40,
              status: ov?.status ?? (idx % 3 === 1 ? "digunakan" : "tersedia"),
              facilities: facilitySets[idx % facilitySets.length] ?? "",
            });
            idx++;
          }
        }
      }
      // Sesuaikan jumlah "digunakan" menjadi tepat 42 seperti desain,
      // tersebar merata agar daftar awal tidak didominasi satu status.
      const used = roomRows.filter((r) => r.status === "digunakan").length;
      const diff = 42 - used;
      if (diff !== 0) {
        const from = diff > 0 ? "tersedia" : "digunakan";
        const to = diff > 0 ? "digunakan" : "tersedia";
        const candidates = roomRows.filter((r) => !overrides[r.code] && r.status === from);
        const step = candidates.length / Math.abs(diff);
        for (let i = 0; i < Math.abs(diff); i++) {
          const pick = candidates[Math.floor(i * step + step / 2)];
          if (pick) pick.status = to;
        }
      }
      await db.insert(schema.rooms).values(roomRows);
      const rooms = await db.select().from(schema.rooms);
      const byCode = new Map(rooms.map((r) => [r.code, r]));

      const [demo] = await db
        .insert(schema.users)
        .values({
          name: "Nur Muhammad Iqbalu Dluha",
          nim: "240S13006",
          prodi: "Sistem Informasi",
          passwordHash: await hashPassword("240S13006", "kampus123"),
        })
        .returning();
      if (!demo) throw new Error("Gagal membuat akun demo");

      const tomorrow = isoDate(1);
      const yesterday = isoDate(-1);
      const a101 = byCode.get("A101");
      const b201 = byCode.get("B201");
      if (a101 && b201) {
        await db.insert(schema.bookings).values([
          {
            userId: demo.id,
            roomId: a101.id,
            date: tomorrow,
            startTime: "08:00",
            endTime: "10:00",
            purpose: "Rapat",
            note: "Rapat koordinasi tim",
            status: "aktif",
          },
          {
            userId: demo.id,
            roomId: b201.id,
            date: yesterday,
            startTime: "13:00",
            endTime: "15:00",
            purpose: "Diskusi Kelompok",
            note: "",
            status: "dibatalkan",
          },
        ]);
      }
      const now = Date.now();
      const hour = 60 * 60 * 1000;
      await db.insert(schema.notifications).values([
        {
          userId: demo.id,
          kind: "berhasil",
          title: "Pemesanan berhasil",
          body: `Ruangan A101 telah berhasil dipesan pada ${fmtDateID(tomorrow)}.`,
          createdAt: new Date(now - 2 * hour),
        },
        {
          userId: demo.id,
          kind: "pengingat",
          title: "Pengingat jadwal",
          body: `Ruangan A101 akan digunakan pada ${fmtDateID(tomorrow)} pukul 08:00.`,
          createdAt: new Date(now - 4 * hour),
        },
        {
          userId: demo.id,
          kind: "dibatalkan",
          title: "Pemesanan dibatalkan",
          body: "Pemesanan ruangan B201 telah dibatalkan.",
          createdAt: new Date(now - 26 * hour),
        },
        {
          userId: demo.id,
          kind: "informasi",
          title: "Informasi",
          body: `Terdapat maintenance di gedung C pada ${fmtDateID(isoDate(2))}.`,
          createdAt: new Date(now - 30 * hour),
        },
      ]);
      ctx.invalidateQueries();
      return { seeded: true, rooms: rooms.length };
    },
  }),

  login: defineAction({
    description: "Masuk dengan NIM/username dan password yang terdaftar di database.",
    request: z.object({
      nim: z.string().trim().min(1, "NIM / Username wajib diisi").max(40),
      password: z.string().min(1, "Password wajib diisi").max(100),
    }),
    response: authResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [user] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.nim, args.nim))
        .limit(1);
      if (!user) return { ok: false, error: "NIM / Username tidak ditemukan. Silakan daftar terlebih dahulu.", user: null };
      const hash = await hashPassword(args.nim, args.password);
      if (hash !== user.passwordHash)
        return { ok: false, error: "Password salah. Periksa kembali password Anda.", user: null };
      const sessionToken = await createSession(ctx, user.id);
      return { ok: true, error: null, user: toUser(user, sessionToken) };
    },
  }),

  register: defineAction({
    description: "Mendaftarkan akun mahasiswa baru (nama, NIM, program studi, password) ke database.",
    request: z.object({
      name: z.string().trim().min(3, "Nama minimal 3 karakter").max(80),
      nim: z.string().trim().min(4, "NIM minimal 4 karakter").max(40),
      prodi: z.string().trim().min(1, "Program studi wajib diisi").max(80),
      password: z.string().min(6, "Password minimal 6 karakter").max(100),
    }),
    response: authResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [existing] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.nim, args.nim))
        .limit(1);
      if (existing)
        return { ok: false, error: "NIM tersebut sudah terdaftar. Silakan masuk.", user: null };
      const [user] = await db
        .insert(schema.users)
        .values({
          name: args.name,
          nim: args.nim,
          prodi: args.prodi,
          passwordHash: await hashPassword(args.nim, args.password),
        })
        .returning();
      if (!user) return { ok: false, error: "Pendaftaran gagal, coba lagi.", user: null };
      await db.insert(schema.notifications).values({
        userId: user.id,
        kind: "informasi",
        title: "Selamat datang",
        body: `Halo ${args.name}, akun Anda berhasil dibuat. Selamat menggunakan Sistem Informasi Ketersediaan Ruangan Kampus.`,
      });
      const sessionToken = await createSession(ctx, user.id);
      ctx.invalidateQueries();
      return { ok: true, error: null, user: toUser(user, sessionToken) };
    },
  }),

  logout: defineAction({
    description: "Mengakhiri sesi pengguna yang sedang masuk (mencabut token sesi di server).",
    request: z.object({
      userId: z.number().int().positive(),
      sessionToken: sessionField,
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.sessions)
        .where(eq(schema.sessions.tokenHash, await sha256Hex(args.sessionToken)));
      return { ok: true };
    },
  }),

  resetPassword: defineAction({
    description:
      "Mengatur ulang password akun setelah memverifikasi password saat ini, lalu mencabut semua sesi lama.",
    request: z.object({
      nim: z.string().trim().min(1, "NIM wajib diisi").max(40),
      currentPassword: z.string().min(1, "Password saat ini wajib diisi").max(100),
      newPassword: z.string().min(6, "Password baru minimal 6 karakter").max(100),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [user] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.nim, args.nim))
        .limit(1);
      if (!user) return { ok: false, error: "NIM tidak ditemukan." };
      const currentHash = await hashPassword(args.nim, args.currentPassword);
      if (currentHash !== user.passwordHash)
        return { ok: false, error: "Password saat ini salah. Periksa kembali password Anda." };
      await db
        .update(schema.users)
        .set({ passwordHash: await hashPassword(args.nim, args.newPassword) })
        .where(eq(schema.users.id, user.id));
      await db.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
      return { ok: true, error: null };
    },
  }),

  getHome: defineAction({
    description:
      "Mengambil data dashboard: profil pengguna, statistik ruangan, daftar gedung, jumlah notifikasi belum dibaca, dan pemesanan mendatang.",
    request: z.object({ userId: z.number().int().positive(), sessionToken: sessionField }),
    response: z.object({
      user: userShape.nullable(),
      stats: z.object({
        total: z.number(),
        tersedia: z.number(),
        digunakan: z.number(),
        maintenance: z.number(),
      }),
      buildings: z.array(z.string()),
      unread: z.number(),
      upcoming: z.array(bookingShape),
      availableRooms: z.array(roomShape),
    }),
    async handler(ctx, args) {
      if (!(await isAuthorized(ctx, args.userId, args.sessionToken)))
        throw new Error(SESSION_ERROR);
      const db = ctx.db<typeof schema>();
      const [user] = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, args.userId))
        .limit(1);
      const rooms = await db.select().from(schema.rooms).orderBy(asc(schema.rooms.code));
      const notifs = await db
        .select()
        .from(schema.notifications)
        .where(
          and(eq(schema.notifications.userId, args.userId), eq(schema.notifications.isRead, 0)),
        );
      const bookings = await myBookings(ctx, args.userId);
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
        unread: notifs.length,
        upcoming: bookings
          .filter((b) => b.status === "aktif" && b.date >= today)
          .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`))
          .slice(0, 3),
        availableRooms: rooms.filter((r) => r.status === "tersedia").slice(0, 4).map(toRoom),
      };
    },
  }),

  listRooms: defineAction({
    description: "Mencari dan memfilter daftar ruangan berdasarkan kata kunci, gedung, dan status.",
    request: z.object({
      search: z.string().max(60).default(""),
      building: z.string().max(40).default(""),
      status: z.enum(["", "tersedia", "digunakan", "maintenance"]).default(""),
    }),
    response: z.object({ rooms: z.array(roomShape), total: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rooms = await db.select().from(schema.rooms).orderBy(asc(schema.rooms.code));
      const q = args.search.trim().toLowerCase();
      const filtered = rooms.filter(
        (r) =>
          (!q || r.code.toLowerCase().includes(q) || r.building.toLowerCase().includes(q)) &&
          (!args.building || r.building === args.building) &&
          (!args.status || r.status === args.status),
      );
      return { rooms: filtered.map(toRoom), total: rooms.length };
    },
  }),

  getRoomSchedule: defineAction({
    description: "Mengambil jadwal pemesanan aktif sebuah ruangan pada tanggal tertentu.",
    request: z.object({
      roomId: z.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({
      schedule: z.array(
        z.object({
          startTime: z.string(),
          endTime: z.string(),
          purpose: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.bookings)
        .where(
          and(
            eq(schema.bookings.roomId, args.roomId),
            eq(schema.bookings.date, args.date),
            eq(schema.bookings.status, "aktif"),
          ),
        )
        .orderBy(asc(schema.bookings.startTime));
      return {
        schedule: rows.map((b) => ({
          startTime: b.startTime,
          endTime: b.endTime,
          purpose: b.purpose,
        })),
      };
    },
  }),

  createBooking: defineAction({
    description:
      "Membuat pemesanan ruangan baru setelah memeriksa bentrok jadwal, lalu mengirim notifikasi keberhasilan dan pengingat.",
    request: z.object({
      userId: z.number().int().positive(),
      sessionToken: sessionField,
      roomId: z.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid"),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/),
      purpose: z.string().trim().min(1, "Keperluan wajib dipilih").max(60),
      note: z.string().trim().max(200).default(""),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      bookingId: z.number().nullable(),
    }),
    async handler(ctx, args) {
      if (!(await isAuthorized(ctx, args.userId, args.sessionToken)))
        return { ok: false, error: SESSION_ERROR, bookingId: null };
      const db = ctx.db<typeof schema>();
      if (args.endTime <= args.startTime)
        return { ok: false, error: "Waktu selesai harus setelah waktu mulai.", bookingId: null };
      if (args.date < isoDate(0))
        return { ok: false, error: "Tanggal pemesanan tidak boleh di masa lalu.", bookingId: null };
      const [room] = await db
        .select()
        .from(schema.rooms)
        .where(eq(schema.rooms.id, args.roomId))
        .limit(1);
      if (!room) return { ok: false, error: "Ruangan tidak ditemukan.", bookingId: null };
      if (room.status === "maintenance")
        return { ok: false, error: `Ruangan ${room.code} sedang maintenance dan belum bisa dipesan.`, bookingId: null };
      const sameDay = await db
        .select()
        .from(schema.bookings)
        .where(
          and(
            eq(schema.bookings.roomId, args.roomId),
            eq(schema.bookings.date, args.date),
            eq(schema.bookings.status, "aktif"),
          ),
        );
      const clash = sameDay.find(
        (b) => args.startTime < b.endTime && args.endTime > b.startTime,
      );
      if (clash)
        return {
          ok: false,
          error: `Ruangan ${room.code} sudah dipesan pukul ${clash.startTime} - ${clash.endTime} pada tanggal tersebut. Pilih waktu lain.`,
          bookingId: null,
        };
      const [booking] = await db
        .insert(schema.bookings)
        .values({
          userId: args.userId,
          roomId: args.roomId,
          date: args.date,
          startTime: args.startTime,
          endTime: args.endTime,
          purpose: args.purpose,
          note: args.note,
          status: "aktif",
        })
        .returning();
      if (!booking) return { ok: false, error: "Pemesanan gagal disimpan.", bookingId: null };
      await db.insert(schema.notifications).values([
        {
          userId: args.userId,
          kind: "berhasil",
          title: "Pemesanan berhasil",
          body: `Ruangan ${room.code} telah berhasil dipesan pada ${fmtDateID(args.date)}.`,
        },
        {
          userId: args.userId,
          kind: "pengingat",
          title: "Pengingat jadwal",
          body: `Ruangan ${room.code} akan digunakan pada ${fmtDateID(args.date)} pukul ${args.startTime}.`,
        },
      ]);
      ctx.invalidateQueries();
      return { ok: true, error: null, bookingId: booking.id };
    },
  }),

  cancelBooking: defineAction({
    description: "Membatalkan pemesanan aktif milik pengguna dan mengirim notifikasi pembatalan.",
    request: z.object({
      userId: z.number().int().positive(),
      sessionToken: sessionField,
      bookingId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      if (!(await isAuthorized(ctx, args.userId, args.sessionToken)))
        return { ok: false, error: SESSION_ERROR };
      const db = ctx.db<typeof schema>();
      const [booking] = await db
        .select()
        .from(schema.bookings)
        .where(
          and(eq(schema.bookings.id, args.bookingId), eq(schema.bookings.userId, args.userId)),
        )
        .limit(1);
      if (!booking) return { ok: false, error: "Pemesanan tidak ditemukan." };
      if (booking.status !== "aktif")
        return { ok: false, error: "Pemesanan ini sudah tidak aktif." };
      const [room] = await db
        .select()
        .from(schema.rooms)
        .where(eq(schema.rooms.id, booking.roomId))
        .limit(1);
      await db
        .update(schema.bookings)
        .set({ status: "dibatalkan" })
        .where(eq(schema.bookings.id, booking.id));
      await db.insert(schema.notifications).values({
        userId: args.userId,
        kind: "dibatalkan",
        title: "Pemesanan dibatalkan",
        body: `Pemesanan ruangan ${room?.code ?? ""} pada ${fmtDateID(booking.date)} telah dibatalkan.`,
      });
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  listMyBookings: defineAction({
    description: "Mengambil seluruh jadwal dan riwayat pemesanan milik pengguna yang sedang masuk.",
    request: z.object({ userId: z.number().int().positive(), sessionToken: sessionField }),
    response: z.object({ bookings: z.array(bookingShape) }),
    async handler(ctx, args) {
      if (!(await isAuthorized(ctx, args.userId, args.sessionToken)))
        throw new Error(SESSION_ERROR);
      return { bookings: await myBookings(ctx, args.userId) };
    },
  }),

  listNotifications: defineAction({
    description: "Mengambil daftar notifikasi pengguna yang sedang masuk, terbaru lebih dulu.",
    request: z.object({ userId: z.number().int().positive(), sessionToken: sessionField }),
    response: z.object({
      notifications: z.array(
        z.object({
          id: z.number(),
          kind: z.enum(["berhasil", "pengingat", "dibatalkan", "informasi"]),
          title: z.string(),
          body: z.string(),
          isRead: z.boolean(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      if (!(await isAuthorized(ctx, args.userId, args.sessionToken)))
        throw new Error(SESSION_ERROR);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.notifications)
        .where(eq(schema.notifications.userId, args.userId))
        .orderBy(desc(schema.notifications.createdAt), desc(schema.notifications.id));
      return {
        notifications: rows.map((n) => ({
          id: n.id,
          kind: n.kind,
          title: n.title,
          body: n.body,
          isRead: n.isRead === 1,
          createdAt: n.createdAt.toISOString(),
        })),
      };
    },
  }),

  markNotificationsRead: defineAction({
    description: "Menandai semua notifikasi pengguna yang sedang masuk sebagai sudah dibaca.",
    request: z.object({ userId: z.number().int().positive(), sessionToken: sessionField }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      if (!(await isAuthorized(ctx, args.userId, args.sessionToken))) return { ok: false };
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.notifications)
        .set({ isRead: 1 })
        .where(eq(schema.notifications.userId, args.userId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateProfile: defineAction({
    description: "Memperbarui data diri pengguna (nama, program studi, email, nomor telepon).",
    request: z.object({
      userId: z.number().int().positive(),
      sessionToken: sessionField,
      name: z.string().trim().min(3, "Nama minimal 3 karakter").max(80),
      prodi: z.string().trim().min(1, "Program studi wajib diisi").max(80),
      email: z.string().trim().max(100).default(""),
      phone: z.string().trim().max(30).default(""),
    }),
    response: z.object({ ok: z.boolean(), user: userShape.nullable() }),
    async handler(ctx, args) {
      if (!(await isAuthorized(ctx, args.userId, args.sessionToken)))
        return { ok: false, user: null };
      const db = ctx.db<typeof schema>();
      const [user] = await db
        .update(schema.users)
        .set({ name: args.name, prodi: args.prodi, email: args.email, phone: args.phone })
        .where(eq(schema.users.id, args.userId))
        .returning();
      ctx.invalidateQueries();
      return { ok: !!user, user: user ? toUser(user) : null };
    },
  }),

  updateSettings: defineAction({
    description: "Menyimpan pengaturan pengguna: notifikasi, pengingat jadwal, dan mode gelap.",
    request: z.object({
      userId: z.number().int().positive(),
      sessionToken: sessionField,
      notifEnabled: z.boolean(),
      reminderEnabled: z.boolean(),
      darkMode: z.boolean(),
    }),
    response: z.object({ ok: z.boolean(), user: userShape.nullable() }),
    async handler(ctx, args) {
      if (!(await isAuthorized(ctx, args.userId, args.sessionToken)))
        return { ok: false, user: null };
      const db = ctx.db<typeof schema>();
      const [user] = await db
        .update(schema.users)
        .set({
          notifEnabled: args.notifEnabled ? 1 : 0,
          reminderEnabled: args.reminderEnabled ? 1 : 0,
          darkMode: args.darkMode ? 1 : 0,
        })
        .where(eq(schema.users.id, args.userId))
        .returning();
      ctx.invalidateQueries();
      return { ok: !!user, user: user ? toUser(user) : null };
    },
  }),
} satisfies ActionsModule;
