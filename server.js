import express from "express";
import pg from "pg";
import dotenv from "dotenv";
dotenv.config();
const app = express();
app.use(express.json());
app.use(express.static("public"));

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  family: 4, // FORCE IPv4
});

pool
  .query("SELECT NOW()")
  .then(() => console.log("DB Connected ✅"))
  .catch((err) => console.error("DB Error ❌", err.message));

function msToDuration(ms) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

app.post("/upload-song", async (req, res) => {
  try {
    const {
      title,
      artist,
      scale,
      capo_fret,
      unique_chords,
      duration_ms,
      sync_data,
    } = req.body;

    // 1. Check if exists
    const existing = await pool.query(
      `SELECT id, is_updated FROM public.songs WHERE title = $1 AND artist = $2`,
      [title, artist],
    );

    // 2. If exists
    if (existing.rows.length > 0) {
      const song = existing.rows[0];

      if (song.is_updated) {
        return res.json({ action: "Skipped", message: "Already Updated" });
      }

      // update fields
      await pool.query(
        `UPDATE public.songs
         SET chords = $1,
             chord_progression = $2,
             scale = $3,
             capo_fret = $4,
             duration = $5,
             is_updated = true
         WHERE id = $6`,
        [
          unique_chords,
          JSON.stringify(sync_data),
          scale,
          capo_fret,
          msToDuration(duration_ms),
          song.id,
        ],
      );

      return res.json({ action: "Updated" });
    }

    // 3. If NOT exists → insert
    await pool.query(
      `INSERT INTO public.songs
       (title, artist, chords, chord_progression, scale, capo_fret, duration, is_updated)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true)`,
      [
        title,
        artist,
        unique_chords,
        JSON.stringify(sync_data),
        scale,
        capo_fret,
        msToDuration(duration_ms),
      ],
    );

    return res.json({ action: "Inserted" });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
app.get("/", (_req, res) => {
  res.sendFile("index.html", { root: "public" });
});

app.listen(3000, () => console.log("Running on http://localhost:3000"));
