// Tests SMTP authentication against md-in-59.webhostbox.net:465 with the two
// username variants the owner provided, to find which account the password
// belongs to. The password is read from the SMTP_TEST_PASSWORD env var so it
// never appears in this file or in the terminal.
import nodemailer from 'nodemailer'

const HOST = 'md-in-59.webhostbox.net'
const PORT = 465
const PASSWORD = process.env.SMTP_TEST_PASSWORD || ''
const CANDIDATES = ['noreply@3boxeshrms.com', 'noreply@3boxesjobs.com']

if (!PASSWORD) {
  console.error('Set SMTP_TEST_PASSWORD (do not paste it into the script)')
  process.exit(1)
}

for (const user of CANDIDATES) {
  const transporter = nodemailer.createTransport({
    host: HOST,
    port: PORT,
    secure: true, // 465 = implicit TLS
    auth: { user, pass: PASSWORD },
    connectionTimeout: 20000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  })
  try {
    await transporter.verify()
    console.log(`AUTH OK    : ${user}`)
    transporter.close()
  } catch (error) {
    console.log(`AUTH FAIL  : ${user} — ${String(error && error.message).slice(0, 160)}`)
  }
}
process.exit(0)
