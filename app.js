const API_BASE = "https://www.googleapis.com/youtube/v3";
const STORAGE_KEY = "yt-chrono-api-key";

const form = document.querySelector("#playlist-form");
const apiKeyInput = document.querySelector("#api-key");
const rememberKeyInput = document.querySelector("#remember-key");
const channelsInput = document.querySelector("#channels");
const dateFromInput = document.querySelector("#date-from");
const dateToInput = document.querySelector("#date-to");
const sortOrderInput = document.querySelector("#sort-order");
const maxPerChannelInput = document.querySelector("#max-per-channel");
const submitButton = document.querySelector("#submit-button");
const clearButton = document.querySelector("#clear-button");
const copyLinksButton = document.querySelector("#copy-links-button");
const statusEl = document.querySelector("#status");
const summaryEl = document.querySelector("#summary");
const resultsEl = document.querySelector("#results");

let currentVideos = [];

loadSavedApiKey();

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const apiKey = apiKeyInput.value.trim();
  const channelInputs = parseChannelLines(channelsInput.value);
  const dateFrom = dateFromInput.value;
  const dateTo = dateToInput.value;
  const sortOrder = sortOrderInput.value;
  const maxPerChannel = parseOptionalPositiveInt(maxPerChannelInput.value);

  if (!apiKey) {
    setStatus("Please enter a YouTube Data API key.", true);
    return;
  }

  if (channelInputs.length === 0) {
    setStatus("Please enter at least one YouTube channel handle or URL.", true);
    return;
  }

  if (dateFrom && dateTo && Date.parse(dateFrom) > Date.parse(dateTo)) {
    setStatus("The From date must be earlier than or equal to the To date.", true);
    return;
  }

  saveOrForgetApiKey(apiKey);
  setLoading(true);
  clearResults();

  try {
    setStatus(`Resolving ${channelInputs.length} channel(s)...`);

    const allVideos = [];
    const seenVideoIds = new Set();

    for (let i = 0; i < channelInputs.length; i += 1) {
      const parsed = parseChannelInput(channelInputs[i]);
      const channel = await resolveChannel(parsed, apiKey);

      setStatus(
        `Channel ${i + 1}/${channelInputs.length}: ${channel.title}\nFetching uploads playlist...`
      );

      const videoIds = await fetchUploadVideoIds({
        playlistId: channel.uploadsPlaylistId,
        apiKey,
        maxPerChannel,
        onProgress: (count) => {
          setStatus(
            `Channel ${i + 1}/${channelInputs.length}: ${channel.title}\nFetched ${count} video ID(s)...`
          );
        },
      });

      setStatus(
        `Channel ${i + 1}/${channelInputs.length}: ${channel.title}\nFetching video details...`
      );

      const videos = await fetchVideoDetails(videoIds, apiKey);

      for (const video of videos) {
        if (!seenVideoIds.has(video.id)) {
          seenVideoIds.add(video.id);
          allVideos.push(video);
        }
      }
    }

    const filtered = filterAndSortVideos(allVideos, { dateFrom, dateTo, sortOrder });
    currentVideos = filtered;
    renderVideos(filtered);

    const rangeText = describeRange(dateFrom, dateTo);
    setStatus(`Done. Loaded ${allVideos.length} unique video(s); ${filtered.length} match ${rangeText}.`);
  } catch (error) {
    console.error(error);
    setStatus(error.message || String(error), true);
  } finally {
    setLoading(false);
  }
});

clearButton.addEventListener("click", () => {
  clearResults();
  setStatus("Ready.");
});

copyLinksButton.addEventListener("click", async () => {
  if (currentVideos.length === 0) return;
  const links = currentVideos.map((video) => `https://www.youtube.com/watch?v=${video.id}`).join("\n");
  await navigator.clipboard.writeText(links);
  setStatus(`Copied ${currentVideos.length} video link(s) to the clipboard.`);
});

function loadSavedApiKey() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    apiKeyInput.value = saved;
    rememberKeyInput.checked = true;
  }
}

function saveOrForgetApiKey(apiKey) {
  if (rememberKeyInput.checked) {
    localStorage.setItem(STORAGE_KEY, apiKey);
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

function parseChannelLines(text) {
  return text
    .split(/[\n,]+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseOptionalPositiveInt(value) {
  if (!value.trim()) return null;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed < 1) return null;
  return parsed;
}

function parseChannelInput(rawInput) {
  const raw = rawInput.trim().replace(/\/$/, "");

  let pathSegments = null;
  if (/^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i.test(raw)) {
    const url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
    pathSegments = url.pathname.split("/").filter(Boolean);
  }

  if (pathSegments) {
    const [first, second] = pathSegments;

    if (first?.startsWith("@")) {
      return { type: "handle", value: first };
    }

    if (first === "channel" && second) {
      return { type: "id", value: second };
    }

    if (first === "user" && second) {
      return { type: "username", value: second };
    }

    throw new Error(
      `Unsupported channel URL: ${rawInput}. Use @handle, /@handle, /channel/UC..., or /user/...`
    );
  }

  if (raw.startsWith("UC") && raw.length >= 20) {
    return { type: "id", value: raw };
  }

  if (raw.startsWith("@")) {
    return { type: "handle", value: raw };
  }

  return { type: "handle", value: `@${raw}` };
}

async function resolveChannel(parsedInput, apiKey) {
  const params = {
    part: "snippet,contentDetails",
    maxResults: "1",
  };

  if (parsedInput.type === "handle") {
    params.forHandle = parsedInput.value;
  } else if (parsedInput.type === "id") {
    params.id = parsedInput.value;
  } else if (parsedInput.type === "username") {
    params.forUsername = parsedInput.value;
  } else {
    throw new Error(`Unsupported channel input type: ${parsedInput.type}`);
  }

  const data = await youtubeGet("channels", params, apiKey);
  const channel = data.items?.[0];

  if (!channel) {
    throw new Error(`Could not find channel for input: ${parsedInput.value}`);
  }

  const uploadsPlaylistId = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsPlaylistId) {
    throw new Error(`Could not find uploads playlist for channel: ${channel.snippet?.title || channel.id}`);
  }

  return {
    id: channel.id,
    title: channel.snippet?.title || channel.id,
    uploadsPlaylistId,
  };
}

async function fetchUploadVideoIds({ playlistId, apiKey, maxPerChannel, onProgress }) {
  const ids = [];
  let pageToken = "";

  do {
    const data = await youtubeGet(
      "playlistItems",
      {
        part: "contentDetails",
        playlistId,
        maxResults: "50",
        pageToken,
      },
      apiKey
    );

    for (const item of data.items || []) {
      const id = item.contentDetails?.videoId;
      if (id) ids.push(id);
      if (maxPerChannel && ids.length >= maxPerChannel) break;
    }

    onProgress?.(ids.length);
    if (maxPerChannel && ids.length >= maxPerChannel) break;
    pageToken = data.nextPageToken || "";
  } while (pageToken);

  return ids;
}

async function fetchVideoDetails(videoIds, apiKey) {
  const videos = [];

  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    const data = await youtubeGet(
      "videos",
      {
        part: "snippet,contentDetails",
        id: batch.join(","),
        maxResults: "50",
      },
      apiKey
    );

    for (const item of data.items || []) {
      const snippet = item.snippet || {};
      videos.push({
        id: item.id,
        title: snippet.title || "Untitled video",
        channelTitle: snippet.channelTitle || "Unknown channel",
        publishedAt: snippet.publishedAt,
        publishedAtMs: Date.parse(snippet.publishedAt),
        thumbnailUrl:
          snippet.thumbnails?.medium?.url ||
          snippet.thumbnails?.default?.url ||
          "",
        duration: item.contentDetails?.duration || "",
      });
    }
  }

  return videos.filter((video) => Number.isFinite(video.publishedAtMs));
}

function filterAndSortVideos(videos, { dateFrom, dateTo, sortOrder }) {
  const fromMs = dateFrom ? Date.parse(`${dateFrom}T00:00:00.000Z`) : -Infinity;
  const toMs = dateTo ? Date.parse(`${dateTo}T23:59:59.999Z`) : Infinity;

  return videos
    .filter((video) => video.publishedAtMs >= fromMs && video.publishedAtMs <= toMs)
    .sort((a, b) => {
      const diff = a.publishedAtMs - b.publishedAtMs;
      return sortOrder === "desc" ? -diff : diff;
    });
}

async function youtubeGet(resource, params, apiKey) {
  const url = new URL(`${API_BASE}/${resource}`);
  url.search = new URLSearchParams({ ...params, key: apiKey }).toString();

  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data.error?.message || `${response.status} ${response.statusText}`;
    throw new Error(`YouTube API error: ${message}`);
  }

  return data;
}

function renderVideos(videos) {
  resultsEl.innerHTML = "";
  summaryEl.textContent = videos.length === 0 ? "No matching videos." : `${videos.length} video(s).`;
  copyLinksButton.disabled = videos.length === 0;

  const fragment = document.createDocumentFragment();

  for (const video of videos) {
    const item = document.createElement("li");
    item.className = "video-card";

    const image = document.createElement("img");
    image.className = "thumbnail";
    image.alt = "";
    image.loading = "lazy";
    image.src = video.thumbnailUrl;

    const content = document.createElement("div");

    const link = document.createElement("a");
    link.className = "video-title";
    link.href = `https://www.youtube.com/watch?v=${video.id}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = video.title;

    const meta = document.createElement("div");
    meta.className = "video-meta";
    meta.textContent = `${formatDate(video.publishedAt)} · ${video.channelTitle}`;

    content.append(link, meta);
    item.append(image, content);
    fragment.append(item);
  }

  resultsEl.append(fragment);
}

function formatDate(isoDate) {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
  }).format(new Date(isoDate));
}

function describeRange(dateFrom, dateTo) {
  if (dateFrom && dateTo) return `the range ${dateFrom} to ${dateTo}`;
  if (dateFrom) return `videos from ${dateFrom} onward`;
  if (dateTo) return `videos up to ${dateTo}`;
  return "the selected filters";
}

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}

function setLoading(isLoading) {
  submitButton.disabled = isLoading;
  submitButton.textContent = isLoading ? "Fetching..." : "Fetch videos";
}

function clearResults() {
  currentVideos = [];
  resultsEl.innerHTML = "";
  summaryEl.textContent = "No videos loaded yet.";
  copyLinksButton.disabled = true;
}
