const API = "https://api.github.com";
const OWNER = "nar4frame";
const REPO = "nar4frame-v5";
const BRANCH = "main";

const HOMEPAGE_PATH = "data/homepage.json";
const PHOTOS_PATH = "data/photos.json";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function gh(path, token, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "nar4frame-v5-admin",
      ...(options.headers || {})
    }
  });

  const raw = await response.text();
  let data = {};

  try {
    data = JSON.parse(raw);
  } catch {
    data = { message: raw };
  }

  if (!response.ok) {
    throw new Error(
      `GitHub API ${response.status}: ${data.message || "Unknown error"}`
    );
  }

  return data;
}

function decodeBase64UTF8(content) {
  const binary = atob(content.replace(/\n/g, ""));
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeBase64UTF8(value) {
  return btoa(unescape(encodeURIComponent(value)));
}

async function readFile(path, token) {
  const file = await gh(
    `/repos/${OWNER}/${REPO}/contents/${path}?ref=${BRANCH}`,
    token
  );

  return {
    data: JSON.parse(decodeBase64UTF8(file.content)),
    sha: file.sha
  };
}

function authorized(request, env) {
  return env.ADMIN_KEY &&
    request.headers.get("X-Admin-Key") === env.ADMIN_KEY;
}

const EMPTY_CONFIG = {
  featuredLandscape: "",
  featuredNature: "",
  landscapeCover: "",
  natureCover: ""
};

// PUBLIC: GET HOMEPAGE SELECTIONS
export async function onRequestGet({ env }) {
  try {
    const token = env.GITHUB_TOKEN;

    if (!token) {
      return json({ success: false, error: "GITHUB_TOKEN is missing." }, 500);
    }

    const [{ data: config }, { data: photos }] = await Promise.all([
      readFile(HOMEPAGE_PATH, token),
      readFile(PHOTOS_PATH, token)
    ]);

    const photoList = Array.isArray(photos) ? photos : [];

    function findPhoto(id, category) {
      if (!id) return null;

      return photoList.find(photo =>
        photo.id === id && photo.category === category
      ) || null;
    }

    return json({
      success: true,
      config: {
        ...EMPTY_CONFIG,
        ...config
      },
      selectedPhotos: {
        featuredLandscape: findPhoto(config.featuredLandscape, "landscape"),
        featuredNature: findPhoto(config.featuredNature, "nature"),
        landscapeCover: findPhoto(config.landscapeCover, "landscape"),
        natureCover: findPhoto(config.natureCover, "nature")
      }
    });

  } catch (error) {
    return json({
      success: false,
      error: error.message || "Could not load homepage settings."
    }, 500);
  }
}

// ADMIN: SAVE HOMEPAGE SELECTIONS
export async function onRequestPost({ request, env }) {
  try {
    if (!authorized(request, env)) {
      return json({ success: false, error: "Invalid Admin Key." }, 401);
    }

    const token = env.GITHUB_TOKEN;

    if (!token) {
      return json({ success: false, error: "GITHUB_TOKEN is missing." }, 500);
    }

    const body = await request.json();

    const config = {
      featuredLandscape: String(body.featuredLandscape || ""),
      featuredNature: String(body.featuredNature || ""),
      landscapeCover: String(body.landscapeCover || ""),
      natureCover: String(body.natureCover || "")
    };

    const { data: photos } = await readFile(PHOTOS_PATH, token);
    const photoList = Array.isArray(photos) ? photos : [];

    const slots = [
      ["featuredLandscape", "landscape"],
      ["featuredNature", "nature"],
      ["landscapeCover", "landscape"],
      ["natureCover", "nature"]
    ];

    for (const [key, category] of slots) {
      const id = config[key];

      if (!id) continue;

      const photo = photoList.find(item => item.id === id);

      if (!photo) {
        return json({
          success: false,
          error: `Selected photo for ${key} was not found.`
        }, 400);
      }

      if (photo.category !== category) {
        return json({
          success: false,
          error: `Invalid collection for ${key}.`
        }, 400);
      }
    }

    const { sha } = await readFile(HOMEPAGE_PATH, token);

    await gh(
      `/repos/${OWNER}/${REPO}/contents/${HOMEPAGE_PATH}`,
      token,
      {
        method: "PUT",
        body: JSON.stringify({
          message: "Update homepage photo selections",
          content: encodeBase64UTF8(
            JSON.stringify(config, null, 2)
          ),
          branch: BRANCH,
          sha
        })
      }
    );

    return json({
      success: true,
      message: "Homepage selections saved.",
      config
    });

  } catch (error) {
    return json({
      success: false,
      error: error.message || "Could not save homepage settings."
    }, 500);
  }
}
