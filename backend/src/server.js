const http = require('http');
const app = require('./app');
const env = require('./config/env');
const realtime = require('./services/realtime');

const server = http.createServer(app);
realtime.init(server);

server.listen(env.port, env.host, () => {
  console.log(`Apnajoda backend running on http://localhost:${env.port}`);
  // "Your turn" pushes for unanswered chats. Started here, not in app.js,
  // so tests that load the app never start a timer.
  require('./services/replyReminderService').start();
  // No 9 PM "Aaj ke 5 are here" push: today's picks are no longer on Home.
  // Accounts deleted more than 30 days ago are removed for good.
  require('./jobs/cleanupDeletedUsers').start();
  // Stories: deleted (row and photo) once their 24 hours are up.
  require('./jobs/cleanupStories').start();
  require('./jobs/cleanupDeletedPosts').start();
  // Ludo: the 30-second turn clocks of games that were on before a restart.
  require('./services/ludoService').resumeTimers().catch(() => undefined);
  // Once per new app version: a push to every phone with what is new in it.
  require('./services/versionAnnouncement').start();
});
