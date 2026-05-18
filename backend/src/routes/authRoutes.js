const express = require("express");
const { createToken, hashPassword, requireAuth } = require("../middleware/auth");
const { initDb } = require("../models/db");

const router = express.Router();

router.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: "Usuario y password requeridos" });

    const db = await initDb();
    const user = await db.getRepository("User").findOneBy({ username });
    if (!user) return res.status(401).json({ error: "Credenciales invalidas" });

    const passwordHash = hashPassword(password, user.passwordSalt);
    if (passwordHash !== user.passwordHash) return res.status(401).json({ error: "Credenciales invalidas" });

    return res.json({
      token: createToken(user),
      user: { id: user.id, username: user.username, role: user.role },
    });
  } catch (error) {
    console.error("login error:", error);
    return res.status(500).json({ error: "No se pudo iniciar sesion" });
  }
});

router.get("/me", requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

module.exports = router;
