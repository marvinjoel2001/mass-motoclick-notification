const { initDb } = require("../models/db");

(async () => {
  try {
    await initDb();
    console.log("Base sql.js inicializada en backend/data/notifdrive.sqlite");
    process.exit(0);
  } catch (error) {
    console.error("Error inicializando DB:", error);
    process.exit(1);
  }
})();
