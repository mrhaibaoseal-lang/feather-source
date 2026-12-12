// 私人 Feather / AltStore 來源：即時從你的 GitHub Releases 產生 source.json
// 網址：https://<worker>.workers.dev/<SECRET>/source.json
// 環境變數：GITHUB_USER（vars）、SECRET、GH_TOKEN（secrets，GH_TOKEN 可省略但建議設）
// 推播：排程每 5 分鐘看一次各 App 最新版，交給 lazytodo-muse Worker 的 PushHub（Service Binding PUSH）
//       推 Bark「XX 可以更新了」。沒有綁 PUSH 就什麼都不做。第一次只記下現有版本，不會一次跳很多則。
const MAX_VERSIONS = 10;
const CACHE_SECONDS = 60;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname !== `/${env.SECRET}/source.json`) return new Response("Not found", { status: 404 });

    const cache = caches.default;
    const cacheKey = new Request(url.toString());
    if (!url.searchParams.has("fresh")) {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    }

    const source = await buildSource(env);
    const res = new Response(JSON.stringify(source, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${CACHE_SECONDS}`,
      },
    });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  },

  async scheduled(event, env, ctx) {
    if (!env.PUSH) return;
    ctx.waitUntil((async () => {
      const source = await buildSource(env, { withTags: true });
      const latest = source.apps
        .map((a) => ({ repo: a._repo, tag: a._tag, name: a.name, version: a.version, build: a.versions[0]?.buildVersion, notes: a.versions[0]?.localizedDescription, icon: a.iconURL }))
        .filter((a) => a.repo && a.tag);
      if (latest.length) await env.PUSH.releases(latest);
    })());
  },
};

async function buildSource(env, { withTags = false } = {}) {
    const gh = (path) =>
      fetch(`https://api.github.com${path}`, {
        headers: {
          "User-Agent": "feather-source-worker",
          Accept: "application/vnd.github+json",
          ...(env.GH_TOKEN ? { Authorization: `Bearer ${env.GH_TOKEN}` } : {}),
        },
      }).then((r) => (r.ok ? r.json() : []));

    const repos = (await gh(`/users/${env.GITHUB_USER}/repos?per_page=100&sort=pushed`))
      .filter((r) => !r.fork && !r.archived);

    const perRepo = await Promise.all(
      repos.map(async (repo) => {
        // GitHub 的 releases 列表不是依發佈時間排序（實測像是依 tag 字串排，v0.9 會排在 v0.11 前面），
        // 所以多抓一些，自己依 published_at 由新到舊排，最新版才會是 versions[0]。
        const releases = (await gh(`/repos/${repo.full_name}/releases?per_page=100`))
          .filter((r) => !r.draft && r.published_at)
          .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
        const versions = [];
        let meta = null, icon = "", latestTag = "";
        for (const rel of releases) {
          const m = (rel.body || "").match(/<!-- feather (\{.*?\}) -->/s);
          const ipa = rel.assets.find((a) => a.name.endsWith(".ipa"));
          if (!m || !ipa) continue;
          const info = JSON.parse(m[1]);
          if (!meta) {
            meta = info;
            latestTag = rel.tag_name;
            icon = rel.assets.find((a) => a.name === "feather-icon.png")?.browser_download_url || "";
          }
          if (info.bundleIdentifier !== meta.bundleIdentifier) continue;
          versions.push({
            version: info.version,
            buildVersion: info.buildVersion,
            date: rel.published_at,
            localizedDescription: (rel.body || "").replace(/<!-- feather .*? -->/s, "").trim(),
            downloadURL: ipa.browser_download_url,
            size: ipa.size,
            minOSVersion: info.minOSVersion,
          });
          if (versions.length >= MAX_VERSIONS) break;
        }
        if (!meta) return null;
        const latest = versions[0];
        return {
          name: meta.name,
          bundleIdentifier: meta.bundleIdentifier,
          developerName: env.DEVELOPER_NAME || env.GITHUB_USER,
          localizedDescription: meta.description || meta.name,
          iconURL: icon || `https://github.com/${env.GITHUB_USER}.png?size=512`, // Feather 不接受空字串
          tintColor: env.TINT || "#7B6CF6",
          versions,
          // 舊版 AltStore 欄位（相容用）
          version: latest.version,
          versionDate: latest.date,
          downloadURL: latest.downloadURL,
          size: latest.size,
          ...(withTags ? { _repo: repo.name, _tag: latestTag } : {}),
        };
      })
    );

    const source = {
      name: env.SOURCE_NAME || "我的私人商店",
      identifier: `io.github.${env.GITHUB_USER}.private`.toLowerCase(),
      apps: perRepo.filter(Boolean),
      news: [],
    };
    return source;
}
