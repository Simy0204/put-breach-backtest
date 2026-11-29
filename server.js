// Starts the web server. Usage: npm start  (optional: PORT=4000 npm start)

const { openDb } = require('./src/db');
const { createApp } = require('./src/app');

const PORT = Number(process.env.PORT) || 3000;

let db;
try {
  db = openDb({ mustExist: true });
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const server = createApp(db).listen(PORT, () => {
  console.log(`Put Strike Breach Backtest running at http://localhost:${PORT}`);
});

// Close the database cleanly on Ctrl+C
process.on('SIGINT', () => {
  server.close();
  db.close();
  console.log('\nServer stopped.');
  process.exit(0);
});
