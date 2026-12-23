# Campaign Engine

A lightweight Node.js app for preparing campaign content. Load a campaign JSON for the live page, or upload a PDF containing X/Twitter intent links to preview or download a standalone HTML page.

## Features

- Browse campaign content with **Copy** and **Post on X** buttons
- Filter tweets by **Hindi / English** and free-text search
- Configure page text through the JSON `config` block
- Sign in to the admin tools to load campaign JSON or generate standalone HTML from PDF link annotations
- Uploaded campaign data persists in private Vercel Blob storage

---

## Project structure

```
server.js                          ← Express server
public/
  index.html                       ← Single-page UI
  template.tweetbank.json          ← Downloadable starter template
  assets/
    styles/styles.css
    scripts/scripts.js
lib/
  extract.js                       ← Extracts linked tweets from PDF annotations
  render.js                        ← Renders standalone HTML pages
```

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure admin accounts

Add one or more accounts to the `UPLOAD_USERS` object near the top of `server.js`:

```js
const UPLOAD_USERS = {
  admin: 'replace-with-a-strong-password',
  // Passwords may use the explicit base64: prefix:
  // editor: 'base64:cGFzc3dvcmQ=',
};
```

Base64 is encoding, not encryption. Avoid committing real passwords, and use HTTPS when deploying.

Set `PORT=3004` in `.env` if you want to override the default local port.

### 3. Run

```bash
node server.js
```

Open [http://localhost:3004](http://localhost:3004).

---

## Preparing a campaign

1. Download the template from the UI (or from `/template.tweetbank.json`)
2. Fill in the `config` block and replace the `tweets` array
3. Sign in through **Admin tools** and load the JSON file

The live page updates with the uploaded campaign content.

To create a portable page from a PDF, sign in, select the PDF, enter a title, then choose **Preview HTML** or **Download HTML**. The extractor reads PDF link annotations; the PDF itself is not saved.

### `config` fields

| Key | What it controls |
|---|---|
| `page_title` | Browser tab title |
| `site_title_prefix` | Header — plain text before the highlight |
| `site_title_highlight` | Header — highlighted word (amber colour) |
| `site_subtitle` | Header — small monospace subtitle |
| `stat_icon` | Stats bar — emoji/icon |
| `stat_text` | Stats bar — text next to the icon |
| `hero_tag` | Small uppercase tag above the heading |
| `hero_heading_prefix` | Heading — plain text |
| `hero_heading_highlight` | Heading — italic highlight (rust colour) |
| `hero_heading_suffix` | Heading — plain text after highlight |
| `hero_description` | Subheading paragraph |

### Tweet object

Each entry in `tweets` requires only one field:

```json
{ "text": "Your tweet text here.\n@Handle #Hashtag\nhttps://source.link" }
```

Tweets containing Devanagari characters are automatically tagged as Hindi and appear under the Hindi filter.

---

## API

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/tweets` | — | Returns the current tweets array |
| GET | `/api/config` | — | Returns the current config object |
| POST | `/api/login` | — | Starts an admin session using the configured username and password |
| GET | `/api/session` | Admin cookie | Checks whether the session is active |
| POST | `/api/upload` | Admin cookie | Replaces the active campaign JSON |
| POST | `/api/pdf-html` | Admin cookie | Returns a standalone HTML preview or download from a PDF |

JSON upload request body:
```json
{
  "config": { … },
  "tweets": [ … ]
}
```

---

## Deploying to Vercel

The app runs as a standard Node/Express server. Add a `vercel.json`:

```json
{
  "version": 2,
  "builds": [{ "src": "server.js", "use": "@vercel/node" }],
  "routes": [{ "src": "/(.*)", "dest": "server.js" }]
}
```

Configure `UPLOAD_USERS` in `server.js` before deployment. Uploaded campaign JSON is stored in private Blob storage.
