const { createDatabase } = require('./db.cjs');
const { createApp } = require('./app.cjs');
const db = createDatabase(process.env);
const port = Number(process.env.PORT || 3000);
const server = createApp(db, process.env.SESSION_SECRET).listen(port, '0.0.0.0', () => console.log('LMS đang nghe tại cổng ' + port));
function stop() {
  server.close(() => db.close().catch(console.error));
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
