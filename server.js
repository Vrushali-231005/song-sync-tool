import express from "express";
import pg from "pg";
import dotenv from "dotenv";
dotenv.config();
const app = express();
app.use(express.json());
app.use(express.static("public"));

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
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
      forceInsert, // 👈 new
      forceUpdateId, // 👈 new
    } = req.body;

    // 1. exact match
    const exact = await pool.query(
      `SELECT id, is_updated FROM songs WHERE LOWER(title)=LOWER($1) AND LOWER(artist)=LOWER($2)`,
      [title, artist],
    );

    if (exact.rows.length > 0) {
      const song = exact.rows[0];

      if (song.is_updated) {
        return res.json({ action: "Skipped" });
      }

      await pool.query(
        `UPDATE songs
         SET chords=$1, chord_progression=$2, scale=$3, capo_fret=$4, duration=$5, is_updated=true
         WHERE id=$6`,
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

    // 2. same title (duplicate check)
    const sameTitle = await pool.query(
      `SELECT id, artist FROM songs WHERE LOWER(title)=LOWER($1)`,
      [title],
    );

    if (sameTitle.rows.length > 0 && !forceInsert && !forceUpdateId) {
      return res.json({
        action: "Duplicate",
        matches: sameTitle.rows,
      });
    }

    // 3. force update existing
    if (forceUpdateId) {
      await pool.query(
        `UPDATE songs
         SET artist=$1, chords=$2, chord_progression=$3, scale=$4, capo_fret=$5, duration=$6, is_updated=true
         WHERE id=$7`,
        [
          artist,
          unique_chords,
          JSON.stringify(sync_data),
          scale,
          capo_fret,
          msToDuration(duration_ms),
          forceUpdateId,
        ],
      );

      return res.json({ action: "Updated" });
    }

    // 4. insert new
    await pool.query(
      `INSERT INTO songs
       (title, artist, chords, chord_progression, scale, capo_fret, duration, is_updated)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true)`,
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
