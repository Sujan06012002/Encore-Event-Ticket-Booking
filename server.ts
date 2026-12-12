import { createApp } from "./app";
import { seed } from "./seed";
import express from "express";
const { app, db, account } = createApp(process.env.DB_FILE || "encore.db");
if (process.argv.includes("--admin")) {
  account(
    { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
    "admin",
  );
  console.log("Administrator created");
  db.close();
} else {
  if (process.argv.includes("--seed")) seed(db);
  app.use(express.static("dist"));
  const port = Number(process.env.PORT || 3000);
  app.listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
}
