import type { DatabaseSync } from "node:sqlite";
export function seed(db: DatabaseSync) {
  const rows = [
    ["Midnight Frequencies", "Echo Arena, Bengaluru", "Music", 1299, 86],
    ["Design in Motion", "The Foundry, Mumbai", "Conference", 850, 32],
    ["The Last Act", "Studio Nine, Kolkata", "Theatre", 499, 17],
    ["Summer Circuit", "City Stadium, Pune", "Sports", 350, 0],
    ["Analog Dreams", "The Loft, Hyderabad", "Music", 999, 54],
    ["The Open Canvas", "Gallery 12, Delhi", "Art", 650, 12],
  ] as const;
  rows.forEach(([name, venue, category, price, seats], i) => {
    const date = new Date(Date.now() + (7 + i * 4) * 86400000);
    date.setUTCHours(13 + (i % 3), 0, 0, 0);
    db.prepare(
      "INSERT OR IGNORE INTO events(code,name,venue,category,date,price,seats) VALUES(?,?,?,?,?,?,?)",
    ).run(
      "ENC-10" + i,
      name,
      venue,
      category,
      date.toISOString(),
      price * 100,
      seats,
    );
  });
}
