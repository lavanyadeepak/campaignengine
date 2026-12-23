const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('node:crypto');
const { put, get } = require('@vercel/blob');
require('dotenv').config();
const { extractTweets } = require('./lib/extract');
const { renderStandaloneHtml } = require('./lib/render');

const UPLOAD_USERS = {
  campaignuser: 'base64:eCQqZWkyZ1ZkUGlK',
};
const AUTH_COOKIE = 'campaign_engine_session';
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const AUTH_SIGNING_KEY = crypto.createHash('sha256')
  .update('campaign-engine-session:')
  .update(JSON.stringify(UPLOAD_USERS))
  .digest();

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const TEMPLATE_PATH = path.join(__dirname, 'public', 'template.tweetbank.json');
const BLOB_PATHNAME = 'current.tweetbank.json'; // stable name, no random suffix

function readJsonIfExists(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function validateTweetbankData(data) {
  if (!data || typeof data !== 'object') return { ok: false, error: 'Invalid JSON object.' };
  if (!data.config || typeof data.config !== 'object' || Array.isArray(data.config)) {
    return { ok: false, error: 'Missing/invalid `config` object.' };
  }
  if (!Array.isArray(data.tweets)) return { ok: false, error: 'Missing/invalid `tweets` array.' };
  for (let i = 0; i < data.tweets.length; i++) {
    const tweet = data.tweets[i];
    if (!tweet || typeof tweet !== 'object') return { ok: false, error: `Tweet #${i + 1} must be an object.` };
    if (typeof tweet.text !== 'string') return { ok: false, error: `Tweet #${i + 1} missing string \`text\`.` };
  }
  return { ok: true };
}

// ── Blob helpers ──────────────────────────────────────────────────────────────
// Read the blob by pathname so this works with a private Blob store too. Private
// blob URLs cannot be fetched directly without the SDK's authentication.
async function readCurrentFromBlob() {
  try {
    const result = await get(BLOB_PATHNAME, { access: 'private' });
    if (!result || result.statusCode !== 200) return null;
    return await new Response(result.stream).json();
  } catch {
    return null;
  }
}

async function writeCurrentToBlob(data) {
  await put(BLOB_PATHNAME, JSON.stringify(data, null, 2) + '\n', {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false,      // keep the pathname stable so we can find it again
    allowOverwrite: true,        // required when re-using the same pathname
  });
}

// In-memory cache for the lifetime of a single serverless instance.
// Not guaranteed to persist across invocations — that's what the blob is for.
let currentData = null;

async function getCurrentData() {
  if (currentData) return currentData;
  currentData =
    (await readCurrentFromBlob()) ??
    readJsonIfExists(TEMPLATE_PATH) ??
    { config: {}, tweets: [] };
  return currentData;
}

// ── API: get all tweets ──────────────────────────────────────────────────────
app.get('/api/tweets', async (req, res) => {
  const data = await getCurrentData();
  res.json(data.tweets ?? []);
});

// ── API: get config ─────────────────────────────────────────────────────────
app.get('/api/config', async (req, res) => {
  const data = await getCurrentData();
  res.json(data.config ?? {});
});

function cookieValue(req, name) {
  const cookies = String(req.headers.cookie || '').split(';');
  const entry = cookies.find((cookie) => cookie.trim().startsWith(`${name}=`));
  return entry ? entry.trim().slice(name.length + 1) : '';
}

function signSession(expiry) {
  const payload = String(expiry);
  const signature = crypto.createHmac('sha256', AUTH_SIGNING_KEY).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function isAuthenticated(req) {
  const [expiry, signature, extra] = cookieValue(req, AUTH_COOKIE).split('.');
  if (extra !== undefined || !/^\d+$/.test(expiry || '') || Number(expiry) <= Math.floor(Date.now() / 1000)) return false;
  const expected = crypto.createHmac('sha256', AUTH_SIGNING_KEY).update(expiry).digest();
  let actual;
  try {
    actual = Buffer.from(signature, 'base64url');
  } catch {
    return false;
  }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function requireUploadAuth(req, res, next) {
  if (!isAuthenticated(req)) return res.status(401).json({ error: 'Please sign in to continue.' });
  next();
}

function decodeStoredPassword(value) {
  if (!value.startsWith('base64:')) return value;
  return Buffer.from(value.slice('base64:'.length), 'base64').toString('utf8');
}

function passwordsMatch(provided, stored) {
  const expected = crypto.createHash('sha256').update(decodeStoredPassword(stored)).digest();
  const actual = crypto.createHash('sha256').update(provided).digest();
  return crypto.timingSafeEqual(actual, expected);
}

function setSessionCookie(req, res) {
  const expiry = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const secure = req.secure || process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  res.setHeader('Set-Cookie', `${AUTH_COOKIE}=${signSession(expiry)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure ? '; Secure' : ''}`);
}

app.post('/api/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const storedPassword = Object.prototype.hasOwnProperty.call(UPLOAD_USERS, username)
    ? UPLOAD_USERS[username]
    : null;
  if (typeof storedPassword !== 'string' || !passwordsMatch(password, storedPassword)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }
  setSessionCookie(req, res);
  return res.json({ ok: true });
});

app.get('/api/session', requireUploadAuth, (req, res) => res.json({ authenticated: true }));

// ── API: upload tweetbank JSON ───────────────────────────────────────────────
app.post('/api/upload', requireUploadAuth, async (req, res) => {
  const data = req.body;
  const v = validateTweetbankData(data);
  if (!v.ok) return res.status(400).json({ error: v.error });

  currentData = data;
  try {
    await writeCurrentToBlob(currentData);
  } catch (err) {
    console.error('Blob write failed:', err);
    return res.status(500).json({ error: 'Failed to persist to Blob storage.' });
  }

  res.json({ ok: true, tweets: currentData.tweets.length });
});

// Generate a standalone HTML campaign page from a PDF's tweet-link annotations.
const multer = require('multer');
const pdfUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 } });

app.post('/api/pdf-html', requireUploadAuth, pdfUpload.single('pdf'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a PDF file first.' });
  let tweets;
  try {
    tweets = await extractTweets(req.file.buffer);
  } catch (err) {
    console.error('PDF extraction failed:', err);
    return res.status(400).json({ error: 'That file could not be read as a PDF. Check that it is not damaged or password protected.' });
  }
  if (!tweets.length) {
    return res.status(400).json({ error: 'No tweet links found. The PDF needs twitter.com/intent/tweet?text=… links.' });
  }

  const title = String(req.body.title || '').trim().slice(0, 100) || 'Campaign tweets';
  const html = renderStandaloneHtml(title, tweets);
  if (req.body.action === 'download') return res.attachment('campaign-tweets.html').type('html').send(html);
  return res.type('html').send(html);
});

app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'The PDF is over 4 MB. Split it and try again.' });
  console.error('Request failed:', err);
  return res.status(500).json({ error: 'Something went wrong. Try again.' });
});

// ── Start server (local/dev) ──────────────────────────────────────────────────
if (require.main === module) {
  const PORT = process.env.PORT || 3004;
  app.listen(PORT, () => {
    console.log(`\n🐾 Campaign Engine running at http://localhost:${PORT}\n`);
  });
}

module.exports = app;
