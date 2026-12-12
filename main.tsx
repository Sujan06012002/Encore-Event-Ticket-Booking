import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Ticket,
  MapPin,
  LogOut,
  Search,
  SlidersHorizontal,
  X,
  Plus,
  Minus,
  ArrowUpRight,
} from "lucide-react";
import "@fontsource-variable/manrope";
import "@fontsource-variable/space-grotesk";
import "./style.css";
import { Poster } from "./Poster";
type Show = {
  id: number;
  name: string;
  category: string;
  venue: string;
  date: string;
  price: number;
  seats: number;
  code: string;
};
type Booking = Show & {
  event: number;
  total: number;
  status: string;
  tickets: number;
  bookedAt: string;
};
type Session = { token: string; email: string; role: string };
type Mode =
  "New event" | "Edit" | "Add seats" | "Delete" | "Book" | "Cancel booking";
const money = (value: number) =>
  "₹" + value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const when = (date: string) =>
  new Date(date).toLocaleString("en-IN", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const brand = (
  <strong className="flex items-center gap-2 text-3xl">
    <Ticket className="logo" size={36} />
    encore
  </strong>
);
const local = (date: string) =>
  new Date(Date.parse(date) - new Date(date).getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
const fields = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form)) as Record<string, string>;
function App() {
  const [session, setSession] = useState<Session | null>(() =>
    JSON.parse(sessionStorage.encore || "null"),
  );
  const [signup, toggle] = useState(false),
    [mine, page] = useState(false),
    [filters, expand] = useState(false);
  const [events, setEvents] = useState<Show[]>([]),
    [bookings, setBookings] = useState<Booking[]>([]);
  const [error, warn] = useState(""),
    [busy, lock] = useState(false),
    [query, search] = useState("");
  const [mode, setMode] = useState<Mode>(),
    [selected, pick] = useState<Show>(),
    [count, quantity] = useState(1);
  const [version, refresh] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const admin = session?.role === "admin";
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  function signOut() {
    sessionStorage.removeItem("encore");
    setSession(null);
    toggle(false);
    page(false);
    search("");
    expand(false);
    setMode(undefined);
    setEvents([]);
    setBookings([]);
    warn("");
  }
  async function api(path: string, method = "GET", body?: unknown) {
    const r = await fetch("/api/" + path, {
      method,
      headers: {
        Authorization: "Bearer " + session?.token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (r.status === 204) return;
    const data = await r.json();
    if (!r.ok) {
      if (session && r.status === 401) signOut();
      throw Error(data.error);
    }
    return data;
  }
  useEffect(() => {
    if (!session) return;
    let active = true;
    api(mine ? "bookings/me" : "events/search?" + query)
      .then((rows) => {
        if (active) (mine ? setBookings : setEvents)(rows);
      })
      .catch((e) => {
        if (active) warn(e.message);
      });
    return () => {
      active = false;
    };
  }, [session, mine, query, version]);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    lock(true);
    warn("");
    try {
      await action();
    } catch (e) {
      warn((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const notice = error && (
    <div role="alert" className="text-red-700 my-3">
      {error}
    </div>
  );
  if (!session)
    return (
      <main className="login">
        <section className="hidden md:block">
          <Poster id={1} />
          <h1>See it live.</h1>
          <p>Music, theatre, sport and more.</p>
        </section>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const body = fields(e.currentTarget);
            run(async () => {
              const data = await api(
                "auth/" + (signup ? "register" : "login"),
                "POST",
                body,
              );
              sessionStorage.encore = JSON.stringify(data);
              setSession(data);
            });
          }}
        >
          {brand}
          <h2 className="mt-10">
            {signup ? "Create your account" : "Welcome back"}
          </h2>
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              minLength={8}
              required
              placeholder="At least 8 characters"
            />
          </label>
          {notice}
          <button disabled={busy} className="dark w-full mt-6">
            {signup ? "Create account" : "Sign in"}
          </button>
          <button
            type="button"
            className="w-full mt-2"
            onClick={() => {
              toggle(!signup);
              warn("");
            }}
          >
            {signup ? "Back to sign in" : "Sign up"}
          </button>
        </form>
      </main>
    );
  function open(m: Mode, e?: Show) {
    warn("");
    pick(e);
    quantity(1);
    setMode(m);
    dialog.current?.showModal();
  }
  function close() {
    dialog.current?.close();
    setMode(undefined);
    warn("");
  }
  async function submit(data: Record<string, string>) {
    const url = "events/" + selected?.id;
    switch (mode) {
      case "Book":
        await api(url + "/book", "POST", { tickets: count });
        page(true);
        break;
      case "Cancel booking":
        await api("bookings/" + selected?.id + "/cancel", "POST");
        break;
      case "Add seats":
        await api(url + "/add-seats", "POST", { seats: +data.seats });
        break;
      case "Delete":
        await api(url, "DELETE");
        break;
      default:
        await api(selected ? url : "events", selected ? "PUT" : "POST", {
          ...data,
          expectedSeats: selected?.seats,
          date: new Date(data.date).toISOString(),
          price: +data.price,
          seats: +data.seats,
        });
    }
    close();
    refresh((v) => v + 1);
  }
  const started = (e: Show) => Date.parse(e.date) <= Date.now();
  const details = (e: Show) => (
    <>
      <h2>{e.name}</h2>
      <p className="flex items-center gap-1">
        <MapPin size={15} />
        {e.venue}
      </p>
    </>
  );
  return (
    <>
      <header>
        <nav>
          {brand}
          <div className="flex gap-1">
            {["Explore", "My bookings"].map((s, i) => (
              <button
                key={s}
                className={mine === !!i ? "active" : ""}
                onClick={() => {
                  page(!!i);
                  warn("");
                  search("");
                  expand(false);
                  refresh((v) => v + 1);
                }}
              >
                {s}
              </button>
            ))}
          </div>
          <button
            aria-label="Sign out"
            title={"Sign out of " + session.email}
            onClick={signOut}
          >
            <span className="hidden md:block">{session.email}</span>
            <LogOut size={18} />
          </button>
        </nav>
      </header>
      <main>
        <div className="flex justify-between items-center">
          <h1>
            {mine ? "My bookings" : "Explore events"}
            <b>.</b>
          </h1>
          {admin && !mine && (
            <button className="dark" onClick={() => open("New event")}>
              <Plus size={17} />
              New event
            </button>
          )}
        </div>
        {!mode && notice}
        {mine ? (
          <section className="grid gap-5">
            {!bookings.length && (
              <p>No bookings yet. Find your first event in Explore.</p>
            )}
            {bookings.map((b) => (
              <article className="stub" key={b.id}>
                <div className="md:w-60">
                  <Poster id={b.event} />
                </div>
                <div className="flex-1">
                  <small>{when(b.date)}</small>
                  {details(b)}
                  <p className="text-sm mt-2">
                    #{b.id} · Booked {when(b.bookedAt)}
                  </p>
                </div>
                <div>
                  <small>{b.status}</small>
                  <p>
                    {b.tickets} ticket{b.tickets !== 1 ? "s" : ""}
                  </p>
                  <strong>{money(b.total)}</strong>
                </div>
                {b.status === "confirmed" && !started(b) && (
                  <button
                    className="outlineBtn"
                    onClick={() => open("Cancel booking", b)}
                  >
                    Cancel booking
                  </button>
                )}
              </article>
            ))}
          </section>
        ) : (
          <>
            <form
              key={version}
              onSubmit={(e) => {
                e.preventDefault();
                warn("");
                search(
                  new URLSearchParams(
                    Object.entries(fields(e.currentTarget)).filter(
                      ([, v]) => v,
                    ),
                  ).toString(),
                );
              }}
            >
              <div className="flex gap-2">
                <input
                  aria-label="Search by event name"
                  placeholder="Search events"
                  name="name"
                  defaultValue={new URLSearchParams(query).get("name") || ""}
                />
                <button
                  type="button"
                  className="outlineBtn"
                  onClick={() => expand(!filters)}
                >
                  <SlidersHorizontal size={17} />
                  Filters
                </button>
                <button aria-label="Search" className="dark">
                  <Search size={18} />
                  <span className="hidden sm:block">Search</span>
                </button>
              </div>
              <div
                className={
                  filters
                    ? "grid sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-4"
                    : "hidden"
                }
              >
                {[
                  "venue",
                  "category",
                  "from",
                  "to",
                  "minPrice",
                  "maxPrice",
                ].map((f, i) => (
                  <label key={f}>
                    {
                      [
                        "Venue",
                        "Category",
                        "From (UTC)",
                        "To (UTC)",
                        "Min ₹",
                        "Max ₹",
                      ][i]
                    }
                    <input
                      name={f}
                      defaultValue={new URLSearchParams(query).get(f) || ""}
                      type={i < 2 ? "text" : i < 4 ? "date" : "number"}
                      min={i >= 4 ? 0 : undefined}
                      step={i >= 4 ? ".01" : undefined}
                    />
                  </label>
                ))}
              </div>
            </form>
            <div className="flex items-center gap-3 my-6">
              <strong>
                {events.length} event{events.length === 1 ? "" : "s"}
              </strong>
              <hr className="flex-1" />
              {query && (
                <button
                  onClick={() => {
                    search("");
                    refresh((v) => v + 1);
                    warn("");
                  }}
                >
                  Clear search
                </button>
              )}
              <p>Earliest first</p>
            </div>
            <section className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {!events.length && <p>No upcoming events match.</p>}
              {events.map((e) => (
                <article key={e.id}>
                  <div className="relative">
                    <Poster id={e.id} />
                    <span className="tag">{e.category}</span>
                  </div>
                  <div className="p-5">
                    <small>{when(e.date)}</small>
                    {details(e)}
                    <div className="flex items-center justify-between border-t mt-5 pt-4">
                      <div>
                        <strong className="text-xl">{money(e.price)}</strong>
                        <p className="text-xs">{e.seats} seats left</p>
                      </div>
                      <button
                        className="dark"
                        disabled={!e.seats || started(e)}
                        onClick={() => open("Book", e)}
                      >
                        {started(e)
                          ? "Started"
                          : !e.seats
                            ? "Sold out"
                            : "Book"}
                        <ArrowUpRight size={17} />
                      </button>
                    </div>
                    {admin && (
                      <div className="flex justify-between mt-3">
                        {(["Edit", "Add seats", "Delete"] as const).map((m) => (
                          <button key={m} onClick={() => open(m, e)}>
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </section>
          </>
        )}
      </main>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
      >
        {mode && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = fields(e.currentTarget);
              run(() => submit(data));
            }}
          >
            <div className="flex items-center justify-between">
              <h2>{mode}</h2>
              <button
                type="button"
                disabled={busy}
                aria-label="Close"
                onClick={close}
              >
                <X />
              </button>
            </div>
            {mode === "New event" || mode === "Edit" ? (
              <>
                {(
                  [
                    "name",
                    "code",
                    "venue",
                    "category",
                    "date",
                    "price",
                    "seats",
                  ] as const
                ).map((key, i) => (
                  <label key={key}>
                    {
                      [
                        "Event name",
                        "Event code",
                        "Venue",
                        "Category",
                        "Starts (local time)",
                        "Ticket price (₹)",
                        "Available seats",
                      ][i]
                    }
                    <input
                      required
                      name={key}
                      type={
                        i < 4 ? "text" : i === 4 ? "datetime-local" : "number"
                      }
                      min={i > 4 ? 0 : undefined}
                      step={i === 5 ? ".01" : undefined}
                      defaultValue={
                        selected &&
                        (key === "date" ? local(selected.date) : selected[key])
                      }
                    />
                  </label>
                ))}
              </>
            ) : (
              selected && (
                <>
                  <p className="my-4">
                    {selected.name} · {when(selected.date)}
                  </p>
                  {mode === "Book" ? (
                    <div className="flex justify-between items-center">
                      <button
                        aria-label="Fewer tickets"
                        disabled={count <= 1}
                        type="button"
                        onClick={() => quantity(count - 1)}
                      >
                        <Minus />
                      </button>
                      {count} ticket{count > 1 ? "s" : ""}
                      <button
                        aria-label="More tickets"
                        disabled={count >= selected.seats}
                        type="button"
                        onClick={() => quantity(count + 1)}
                      >
                        <Plus />
                      </button>
                      <strong>{money(count * selected.price)}</strong>
                    </div>
                  ) : mode === "Add seats" ? (
                    <label>
                      Additional seats
                      <input
                        type="number"
                        name="seats"
                        min="1"
                        required
                        defaultValue="1"
                      />
                    </label>
                  ) : (
                    <p>This action cannot be undone.</p>
                  )}
                </>
              )
            )}
            {notice}
            <button disabled={busy} className="dark w-full mt-6">
              {
                {
                  Book: "Confirm booking",
                  "Add seats": "Update seats",
                  "Cancel booking": "Yes, cancel",
                  Delete: "Delete event",
                  "New event": "Save event",
                  Edit: "Save event",
                }[mode]
              }
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
