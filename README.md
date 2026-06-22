# YouTube Chronological Channel Mixer

A tiny static website that merges uploaded videos from one or more YouTube channels and sorts them by publish date.

It uses only:

- `index.html`
- `styles.css`
- `app.js`
- YouTube Data API v3

No build step, no backend, no npm install.

## What it does

- Accepts one or more channel inputs, one per line.
- Supports:
  - `@handle`
  - `handle`
  - `https://www.youtube.com/@handle`
  - `https://www.youtube.com/channel/UC...`
  - old `https://www.youtube.com/user/...` URLs
- Lets you choose optional From and To dates.
- Sorts older-to-newer by default, or newer-to-older.
- Shows a list of videos with title, thumbnail, channel name, and publish date.
- Lets you copy all resulting video links.

## How to run locally

Because this is a browser app that calls the YouTube API, it is better to run it through a tiny local web server rather than opening `index.html` directly.

If you have Python installed:

```bash
cd youtube-chrono-playlist
python -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

## YouTube API key

Create a Google Cloud project, enable **YouTube Data API v3**, and create an API key.

When hosting on GitHub Pages, restrict the key:

- Application restriction: Websites
- Website referrer: your GitHub Pages URL, for example `https://YOUR_USER.github.io/YOUR_REPO/*`
- API restriction: YouTube Data API v3

For local testing, either temporarily leave website restrictions off, or add localhost referrers such as:

```text
http://localhost:8000/*
http://127.0.0.1:8000/*
```

## Deploy on GitHub Pages

1. Create a new GitHub repository.
2. Upload these files to the repository root:
   - `index.html`
   - `styles.css`
   - `app.js`
   - `README.md`
3. In the repository, go to **Settings → Pages**.
4. Select the main branch as the source.
5. Open the GitHub Pages URL once it is published.

## Notes and limitations

- This fetches public channel/video metadata only.
- It does not create a real playlist in your YouTube account.
- Large channels can use many API calls because the YouTube API returns playlist items in pages of up to 50.
- Some videos may not be returned if they are private, deleted, or otherwise unavailable through the API.
- The app uses `snippet.publishedAt`, which is the public publish time, not always the original upload time.
