const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const cron = require("node-cron");
const fs = require("fs");
require("dotenv").config();

const { createClient } = require("@libsql/client");

const app = express();

app.use(cors());
app.use(express.json());
app.use("/uploads", express.static("uploads"));

/* ===============================
   BANCO TURSO (LIBSQL)
================================*/

const db = createClient({
  url: process.env.DATABASE_URL,
  authToken: process.env.DATABASE_TOKEN
});

async function initDB() {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS pacientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      telefone TEXT,
      email TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS consultas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paciente_id INTEGER,
      data_consulta TEXT NOT NULL,
      hora_consulta TEXT NOT NULL,
      observacoes TEXT,
      status TEXT DEFAULT 'agendada',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS gravacoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      consulta_id INTEGER,
      arquivo_audio TEXT NOT NULL,
      duracao INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  console.log("Banco conectado ao Turso");
}

initDB();

/* ===============================
   UPLOAD DE AUDIO
================================*/

if (!fs.existsSync("uploads")) {
  fs.mkdirSync("uploads");
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/");
  },
  filename: (req, file, cb) => {
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9.]/g, "_");
    cb(null, Date.now() + "-" + cleanName);
  }
});

const fileFilter = (req, file, cb) => {
  const allowedTypes = [
    "audio/webm",
    "audio/mp3",
    "audio/mpeg",
    "audio/wav",
    "audio/ogg"
  ];

  if (allowedTypes.includes(file.mimetype)) cb(null, true);
  else cb(new Error("Tipo de arquivo não suportado"), false);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 50 * 1024 * 1024 }
});

/* ===============================
   PACIENTES
================================*/

app.get("/pacientes", async (req, res) => {
  try {
    const result = await db.execute("SELECT * FROM pacientes ORDER BY nome");
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/pacientes", async (req, res) => {
  try {
    const { nome, telefone, email } = req.body;

    const result = await db.execute({
      sql: "INSERT INTO pacientes (nome, telefone, email) VALUES (?, ?, ?)",
      args: [nome, telefone, email]
    });

    res.json({
      id: result.lastInsertRowid,
      nome,
      telefone,
      email
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ===============================
   CONSULTAS
================================*/

app.get("/consultas", async (req, res) => {
  try {
    const result = await db.execute(`
      SELECT c.*, p.nome as paciente_nome
      FROM consultas c
      LEFT JOIN pacientes p ON c.paciente_id = p.id
      ORDER BY c.data_consulta DESC, c.hora_consulta DESC
    `);

    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/consultas", async (req, res) => {
  try {
    const { paciente_id, data_consulta, hora_consulta, observacoes } = req.body;

    const result = await db.execute({
      sql: `
        INSERT INTO consultas
        (paciente_id, data_consulta, hora_consulta, observacoes)
        VALUES (?, ?, ?, ?)
      `,
      args: [paciente_id, data_consulta, hora_consulta, observacoes]
    });

    res.json({
      id: result.lastInsertRowid,
      ...req.body
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/consultas/:id", async (req, res) => {
  try {
    const { paciente_id, data_consulta, hora_consulta, observacoes, status } =
      req.body;

    await db.execute({
      sql: `
        UPDATE consultas
        SET paciente_id=?, data_consulta=?, hora_consulta=?, observacoes=?, status=?
        WHERE id=?
      `,
      args: [
        paciente_id,
        data_consulta,
        hora_consulta,
        observacoes,
        status,
        req.params.id
      ]
    });

    res.json({ message: "Atualizado" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/consultas/:id", async (req, res) => {
  try {
    await db.execute({
      sql: "DELETE FROM consultas WHERE id=?",
      args: [req.params.id]
    });

    res.json({ message: "Removido" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ===============================
   GRAVACOES
================================*/

app.post("/gravacoes", upload.single("audio"), async (req, res) => {
  try {
    const { consulta_id, duracao } = req.body;

    const file = req.file;

    const result = await db.execute({
      sql: `
        INSERT INTO gravacoes (consulta_id, arquivo_audio, duracao)
        VALUES (?, ?, ?)
      `,
      args: [consulta_id, file.filename, duracao || 0]
    });

    res.json({
      id: result.lastInsertRowid,
      arquivo: file.filename,
      url: `/uploads/${file.filename}`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/gravacoes/:consulta_id", async (req, res) => {
  try {
    const result = await db.execute({
      sql: "SELECT * FROM gravacoes WHERE consulta_id=? ORDER BY created_at DESC",
      args: [req.params.consulta_id]
    });

    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/gravacoes/:id", async (req, res) => {
  try {
    const result = await db.execute({
      sql: "SELECT * FROM gravacoes WHERE id=?",
      args: [req.params.id]
    });

    const gravacao = result.rows[0];

    if (gravacao) {
      const filePath = path.join(__dirname, "uploads", gravacao.arquivo_audio);

      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);

      await db.execute({
        sql: "DELETE FROM gravacoes WHERE id=?",
        args: [req.params.id]
      });
    }

    res.json({ message: "Removido" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ===============================
   CRON LEMBRETES
================================*/

cron.schedule("* * * * *", async () => {
  try {
    const agora = new Date();
    const dataHoje = agora.toISOString().split("T")[0];

    const hora =
      agora.getHours().toString().padStart(2, "0") +
      ":" +
      agora.getMinutes().toString().padStart(2, "0");

    const result = await db.execute({
      sql: `
        SELECT c.*, p.nome
        FROM consultas c
        JOIN pacientes p ON c.paciente_id=p.id
        WHERE data_consulta=? AND hora_consulta>=?
      `,
      args: [dataHoje, hora]
    });

    if (result.rows.length > 0) {
      console.log("Consultas próximas:", result.rows.length);
    }
  } catch (err) {
    console.log(err);
  }
});

/* ===============================
   SERVER
================================*/

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("Servidor rodando porta", PORT);
});