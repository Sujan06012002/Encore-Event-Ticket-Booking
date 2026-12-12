import test, { after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { createApp } from "../app";
const dir = mkdtempSync(tmpdir() + "/encore-");
const file = dir + "/test.db";
const { app, db, account } = createApp(file);
after(() => {
  db.close();
  rmSync(dir, { recursive: true });
});
const api = request(app);
const credentials = { email: "fan@example.com", password: "longpassword" };
const register = "/api/auth/register",
  login = "/api/auth/login",
  events = "/api/events";
let fan: string, admin: string;
test("registration cannot elevate privileges", async () => {
  await api.post(register).send({ email: "bad" }).expect(400);
  const r = await api
    .post(register)
    .send({ ...credentials, role: "admin" })
    .expect(201);
  assert.equal(r.body.role, "user");
  await api.post(register).send(credentials).expect(409);
});
test("login issues a bearer token and protects events", async () => {
  await api
    .post(login)
    .send({ ...credentials, password: "wrongpassword" })
    .expect(401);
  fan =
    "Bearer " +
    (await api.post(login).send(credentials).expect(200)).body.token;
  await api.get(events).expect(401);
  await api
    .get(events)
    .set("Authorization", fan + "x")
    .expect(401);
  await api.get(events).set("Authorization", fan).expect(200, []);
});
const show = {
  code: "LIVE",
  name: "Night Drive",
  venue: "The Hall",
  category: "Music",
  date: "2099-01-01T15:00:00Z",
  price: 10.25,
  seats: 3,
};
const auth = "Authorization";
const path = events + "/1";
const list = async () =>
  (await api.get(events).set(auth, fan).expect(200)).body;
test("admin can create and users can only read", async () => {
  const manager = { ...credentials, email: "manager@example.org" };
  account(manager, "admin");
  admin = "Bearer " + (await api.post(login).send(manager)).body.token;
  await api.post(events).set(auth, fan).send(show).expect(403);
  await api.post(events).set(auth, admin).send(show).expect(201);
  await api.post(events).set(auth, admin).send(show).expect(409);
  await api
    .post(events)
    .set(auth, admin)
    .send({ ...show, code: "OLD", date: "2020-01-01T12:00:00Z" })
    .expect(201);
  assert.equal((await list()).length, 1);
});
test("combined filters and inclusive price boundaries", async () => {
  for (const [query, count] of Object.entries({
    "name=drive&venue=hall&category=music&from=2099-01-01&to=2099-01-01&minPrice=10.25&maxPrice=10.25": 1,
    "venue=park": 0,
    "maxPrice=10": 0,
    "from=2100-01-01": 0,
  })) {
    const r = await api
      .get(events + "/search?" + query)
      .set(auth, fan)
      .expect(200);
    assert.equal(r.body.length, count);
  }
});
test("updates respect unique codes and seat changes require admin", async () => {
  await api
    .put(path)
    .set(auth, admin)
    .send({ ...show, code: "old" })
    .expect(409);
  await api
    .put(path)
    .set(auth, admin)
    .send({ ...show, name: "New name" })
    .expect(200);
  await api
    .post(path + "/add-seats")
    .set(auth, fan)
    .send({ seats: 2 })
    .expect(403);
  await api
    .post(path + "/add-seats")
    .set(auth, admin)
    .send({ seats: -1 })
    .expect(400);
  await api
    .post(path + "/add-seats")
    .set(auth, admin)
    .send({ seats: 2 })
    .expect(200);
  assert.equal((await list())[0].seats, 5);
});
const book = (tickets: unknown, id = 1) =>
  api
    .post(events + "/" + id + "/book")
    .set(auth, fan)
    .send({ tickets });
const mine = "/api/bookings/me";
const cancel = (token: string, id = 1) =>
  api.post("/api/bookings/" + id + "/cancel").set(auth, token);
for (const n of [0, -1, 1.5, 6, "2", null])
  test("reject " + JSON.stringify(n) + " without seat changes", async () => {
    await book(n).expect(400);
    assert.equal((await list())[0].seats, 5);
  });
test("past events cannot be booked", async () => {
  await book(1, 2).expect(409);
});
test("competing requests cannot oversell", async () => {
  assert.deepEqual(
    (await Promise.all([book(3), book(3)])).map((r) => r.status).sort(),
    [201, 400],
  );
  assert.equal((await list())[0].seats, 2);
});
test("private booking history preserves purchase price", async () => {
  await api
    .put(path)
    .set(auth, admin)
    .send({ ...show, seats: 2, price: 20 })
    .expect(200);
  await api.get(mine).set(auth, admin).expect(200, []);
  const [b] = (await api.get(mine).set(auth, fan).expect(200)).body;
  assert.equal(b.total, 30.75);
  assert.equal(b.status, "confirmed");
  assert.ok(Date.parse(b.bookedAt));
  await api.delete(path).set(auth, admin).expect(409);
});
test("only owner can return seats exactly once", async () => {
  await cancel(admin).expect(403);
  await cancel(fan).expect(200);
  await cancel(fan).expect(409);
  assert.equal((await list())[0].seats, 5);
  assert.equal(
    (await api.get(mine).set(auth, fan)).body[0].status,
    "cancelled",
  );
});
test("cannot cancel after start", async () => {
  await book(1).expect(201);
  db.exec("UPDATE events SET date='2000-01-01T00:00:00.000Z' WHERE id=1");
  await cancel(fan, 2).expect(409);
});
test("only admin can delete unbooked event", async () => {
  await api
    .delete(events + "/2")
    .set(auth, fan)
    .expect(403);
  await api
    .delete(events + "/2")
    .set(auth, admin)
    .expect(204);
  await api
    .delete(events + "/2")
    .set(auth, admin)
    .expect(404);
});
test("stale admin form cannot undo a reservation", async () => {
  const { body } = await api
    .post(events)
    .set(auth, admin)
    .send({ ...show, code: "STALE" })
    .expect(201);
  await book(1, body.id).expect(201);
  await api
    .put(events + "/" + body.id)
    .set(auth, admin)
    .send({ ...body, expectedSeats: 3 })
    .expect(409);
  assert.equal((await list())[0].seats, 2);
});
