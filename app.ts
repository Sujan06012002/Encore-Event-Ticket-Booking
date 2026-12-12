import { label, quantity, schema, idOf } from "./validation";
import express, {
  type RequestHandler,
  type ErrorRequestHandler,
} from "express";
import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} from "node:crypto";
import { z } from "zod";
const random = () => randomBytes(32).toString("hex");
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const credentials = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
});
class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function createApp(file: string) {
  const app = express(),
    db = new DatabaseSync(file);
  db.exec(`
PRAGMA busy_timeout=5000;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,salt TEXT,hash BLOB,role TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user INTEGER REFERENCES users,expires INTEGER);
`);
  function account(input: unknown, role = "user") {
    const { email, password } = credentials.parse(input);
    const salt = random();
    const result = db
      .prepare(
        "INSERT OR IGNORE INTO users(email,salt,hash,role) VALUES(?,?,?,?)",
      )
      .run(email, salt, scryptSync(password, salt, 64), role);
    if (!result.changes) throw new Failure(409, "Email already registered");
  }
  app.use(express.json({ limit: "16kb" }));
  for (const action of ["register", "login"]) {
    app.post("/api/auth/" + action, (req, res) => {
      const { email, password } = credentials.parse(req.body);
      if (action === "register") account(req.body);
      const user = db
        .prepare("SELECT * FROM users WHERE email=?")
        .get(email) as
        | { id: number; salt: string; hash: Uint8Array; role: string }
        | undefined;
      if (
        !user ||
        !timingSafeEqual(user.hash, scryptSync(password, user.salt, 64))
      )
        throw new Failure(401, "Incorrect email or password");
      const token = random();
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
        digest(token),
        user.id,
        Date.now() + 86400000,
      );
      res
        .status(action === "register" ? 201 : 200)
        .json({ email, token, role: user.role });
    });
  }
  app.use("/api", (req, res, next) => {
    const key = req.headers.authorization?.match(
      /^Bearer ([a-f0-9]{64})$/,
    )?.[1];
    const user =
      key &&
      db
        .prepare(
          "SELECT id,role FROM users JOIN sessions ON users.id=sessions.user WHERE token=? AND expires>?",
        )
        .get(digest(key), Date.now());
    if (!user) throw new Failure(401, "Please sign in again");
    res.locals.user = user;
    next();
  });
  db.exec(
    `CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT,code TEXT UNIQUE COLLATE NOCASE,name TEXT,venue TEXT,category TEXT,date TEXT,price INTEGER,seats INTEGER CHECK(seats>=0));`,
  );
  const admin: RequestHandler = (_, res, next) => {
    if (res.locals.user.role !== "admin")
      throw new Failure(403, "Administrator access required");
    next();
  };
  const event = (id: number) => {
    const row = db.prepare("SELECT * FROM events WHERE id=?").get(id);
    if (!row) throw new Failure(404, "Event not found");
    return row as { id: number; date: string; price: number; seats: number };
  };
  const publicEvent = (row: Record<string, unknown>) => ({
    ...row,
    price: Number(row.price) / 100,
  });
  const base = "/api/events";
  const save: RequestHandler = (req, res) => {
    const id = req.params.id ? idOf(req.params.id) : 0;
    const e = schema.parse(req.body);
    if (id) {
      const current = event(id);
      if (
        req.body.expectedSeats !== undefined &&
        current.seats !== req.body.expectedSeats
      )
        throw new Failure(
          409,
          "Seat availability changed. Close and refresh Explore before editing.",
        );
    }
    if (
      db.prepare("SELECT id FROM events WHERE code=? AND id<>?").get(e.code, id)
    )
      throw new Failure(409, "Event code already exists");
    const data = [
      e.code,
      e.name,
      e.venue,
      e.category,
      e.date,
      Math.round(e.price * 100),
      e.seats,
    ];
    const result = id
      ? db
          .prepare(
            "UPDATE events SET code=?,name=?,venue=?,category=?,date=?,price=?,seats=? WHERE id=?",
          )
          .run(...data, id)
      : db
          .prepare(
            "INSERT INTO events(code,name,venue,category,date,price,seats) VALUES(?,?,?,?,?,?,?)",
          )
          .run(...data);
    res
      .status(id ? 200 : 201)
      .json(publicEvent(event(id || Number(result.lastInsertRowid))));
  };
  app.post(base, admin, save);
  app.put(base + "/:id", admin, save);
  app.delete(base + "/:id", admin, (req, res) => {
    const id = idOf(req.params.id);
    event(id);
    if (db.prepare("SELECT 1 FROM bookings WHERE event=?").get(id))
      throw new Failure(409, "Events with booking history cannot be deleted");
    db.prepare("DELETE FROM events WHERE id=?").run(id);
    res.sendStatus(204);
  });
  app.post(base + "/:id/add-seats", admin, (req, res) => {
    const id = idOf(req.params.id);
    const { seats } = z.object({ seats: quantity }).parse(req.body);
    event(id);
    db.prepare("UPDATE events SET seats=seats+? WHERE id=?").run(seats, id);
    res.json(publicEvent(event(id)));
  });
  const filter = z
    .object({
      name: label,
      venue: label,
      category: label,
      from: z.iso.date(),
      to: z.iso.date(),
      minPrice: z.coerce.number().nonnegative(),
      maxPrice: z.coerce.number().nonnegative(),
    })
    .partial();
  app.get([base, base + "/search"], (req, res) => {
    const q = filter.parse(req.query);
    const rows = db
      .prepare(
        `SELECT * FROM events WHERE date>?
AND instr(lower(name),lower(?)) AND instr(lower(venue),lower(?)) AND instr(lower(category),lower(?))
AND substr(date,1,10) BETWEEN ? AND ? AND price BETWEEN ? AND ? ORDER BY date`,
      )
      .all(
        new Date().toISOString(),
        q.name ?? "",
        q.venue ?? "",
        q.category ?? "",
        q.from ?? "",
        q.to ?? "9999-12-31",
        Math.round((q.minPrice ?? 0) * 100),
        Math.round((q.maxPrice ?? 1e6) * 100),
      );
    res.json(rows.map(publicEvent));
  });
  db.exec(
    `CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY,user INTEGER REFERENCES users,event INTEGER REFERENCES events,tickets INTEGER,total INTEGER,bookedAt TEXT,status TEXT);`,
  );
  function transaction<T>(work: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function upcoming(id: number) {
    const e = event(id);
    if (Date.parse(e.date) <= Date.now())
      throw new Failure(409, "Event has already started");
    return e;
  }
  const bookingView = `SELECT b.*,e.name,e.date,e.venue,e.category,e.code FROM bookings b JOIN events e ON e.id=b.event`;
  app.post(base + "/:id/book", (req, res) => {
    const { tickets } = z.object({ tickets: quantity }).parse(req.body);
    const booking = transaction(() => {
      const e = upcoming(idOf(req.params.id));
      if (tickets > e.seats)
        throw new Failure(400, "Not enough seats available");
      db.prepare("UPDATE events SET seats=seats-? WHERE id=?").run(
        tickets,
        e.id,
      );
      const result = db
        .prepare(
          "INSERT INTO bookings(user,event,tickets,total,bookedAt,status) VALUES(?,?,?,?,?,'confirmed')",
        )
        .run(
          res.locals.user.id,
          e.id,
          tickets,
          e.price * tickets,
          new Date().toISOString(),
        );
      return {
        ...db
          .prepare(bookingView + " WHERE b.id=?")
          .get(result.lastInsertRowid),
        total: (tickets * e.price) / 100,
      };
    });
    res.status(201).json(booking);
  });
  app.get("/api/bookings/me", (_, res) => {
    res.json(
      db
        .prepare(bookingView + " WHERE user=? ORDER BY b.id DESC")
        .all(res.locals.user.id)
        .map((b) => ({ ...b, total: Number(b.total) / 100 })),
    );
  });
  app.post("/api/bookings/:id/cancel", (req, res) => {
    transaction(() => {
      const id = idOf(req.params.id);
      const b = db.prepare("SELECT * FROM bookings WHERE id=?").get(id);
      if (!b) throw new Failure(404, "Booking not found");
      if (b.user !== res.locals.user.id)
        throw new Failure(403, "Only the booking owner can cancel");
      if (b.status !== "confirmed")
        throw new Failure(409, "Booking already cancelled");
      upcoming(Number(b.event));
      db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(id);
      db.prepare("UPDATE events SET seats=seats+? WHERE id=?").run(
        b.tickets,
        b.event,
      );
    });
    res.json({ status: "cancelled" });
  });
  const errors: ErrorRequestHandler = (err, req, res, next) => {
    if (err instanceof Failure)
      res.status(err.status).json({ error: err.message });
    else if (err instanceof z.ZodError)
      res.status(400).json({
        error: err.issues
          .map((i) => i.path.join(".") + " " + i.message)
          .join(", "),
      });
    else if (err.status === 400)
      res.status(400).json({ error: "Invalid JSON" });
    else {
      console.error(err);
      res.status(500).json({ error: "Internal error" });
    }
  };
  app.use(errors);
  return { app, db, account };
}
