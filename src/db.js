// Opens the file-backed SQLite database used by the server and the seed script.
//
// Uses node:sqlite, the SQLite driver built into Node.js (22.13+), so there is no
// native package to compile during npm install.

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'app.db');

// mustExist = true for the server (fail clearly if init-db was never run)
function openDb({ mustExist = false } = {}) {
  if (mustExist && !fs.existsSync(DB_PATH)) {
    throw new Error(`Database not found at ${DB_PATH}. Run "npm run init-db" first.`);
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON'); // SQLite enforces foreign keys only when this is on
  return db;
}

module.exports = { openDb, DB_PATH };
