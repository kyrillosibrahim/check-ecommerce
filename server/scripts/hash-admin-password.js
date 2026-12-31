// Builds one ADMIN_ACCOUNTS entry for a dashboard account. The password is typed
// hidden and only its bcrypt hash is printed — paste the JSON into the host's
// ADMIN_ACCOUNTS env var (a JSON array of these entries).
//
//   node scripts/hash-admin-password.js
const readline = require('readline');
const bcrypt = require('bcryptjs');

function ask(question, { hidden = false } = {}) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Echo nothing while the password is typed.
      rl._writeToOutput = s => { if (s.startsWith(question)) rl.output.write(s); };
    }
    rl.question(question, answer => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()); });
  });
}

(async () => {
  const username = (await ask('Username: ')).toLowerCase();
  const password = await ask('Password (hidden): ', { hidden: true });
  const confirm = await ask('Repeat password: ', { hidden: true });
  if (!username || password.length < 10) return console.error('Username required and password must be at least 10 characters.');
  if (password !== confirm) return console.error('Passwords do not match.');

  const isOwner = /^y/i.test(await ask('Full access owner account? (y/N): '));
  const entry = {
    username,
    passwordHash: await bcrypt.hash(password, 12),
    isOwner,
    sessionHours: isOwner ? 720 : 12,
    persistent: isOwner,
    alertOnLogin: !isOwner,
  };
  console.log('\nADMIN_ACCOUNTS entry:\n' + JSON.stringify(entry));
})();
