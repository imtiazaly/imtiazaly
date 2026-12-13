import fs from "node:fs";

const GITHUB_API = "https://api.github.com/graphql";
const USERNAME = process.env.GITHUB_USERNAME || "imtiazaly";
const TOKEN = process.env.GH_PAT || process.env.GITHUB_TOKEN;
const OUTPUT_FILE = "engineering_activity.svg";

const LEVEL_COLORS = {
  NONE: "#161d24",
  FIRST_QUARTILE: "#0f424a",
  SECOND_QUARTILE: "#166c75",
  THIRD_QUARTILE: "#1ea0aa",
  FOURTH_QUARTILE: "#2ce0e8",
};

async function graphqlQuery(query, variables) {
  if (!TOKEN) throw new Error("Missing GH_PAT or GITHUB_TOKEN.");
  const res = await fetch(GITHUB_API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "imtiazaly-profile-stats",
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  const payload = await res.json();
  if (payload.errors) throw new Error(JSON.stringify(payload.errors));
  return payload.data;
}

async function fetchOverview(login) {
  const query = `
    query($login: String!) {
      user(login: $login) {
        createdAt
        repositories(privacy: PUBLIC, isFork: false) { totalCount }
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalPullRequestReviewContributions
          contributionCalendar {
            totalContributions
            weeks { contributionDays { contributionCount contributionLevel } }
          }
        }
      }
    }`;
  return (await graphqlQuery(query, { login })).user;
}

async function fetchYearTotal(login, year) {
  const query = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {> git commit -m "chore: add engineering activity svg"
>> git push
Generated engineering_activity.svg successfully.
warning: in the working copy of 'engineering_activity.svg', LF will be replaced by CRLF the next time Git touches it
[main 8503a16] chore: add engineering activity svg
 1 file changed, 405 insertions(+)
 create mode 100644 engineering_activity.svg
Enumerating objects: 4, done.
Counting objects: 100% (4/4), done.
Delta compression using up to 4 threads
Compressing objects: 100% (3/3), done.
Writing objects: 100% (3/3), 2.91 KiB | 1.45 MiB/s, done.
Total 3 (delta 1), reused 0 (delta 0), pack-reused 0 (from 0)
remote: Resolving deltas: 100% (1/1), completed with 1 local object.
To https://github.com/imtiazaly/imtiazaly.git
   a1c66d0..8503a16  main -> main
PS D:\for CV\Web Applications\imtiazaly>





      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          contributionCalendar { totalContributions }
        }
      }
    }`;
  const data = await graphqlQuery(query, {
    login,
    from: `${year}-01-01T00:00:00Z`,
    to: `${year}-12-31T23:59:59Z`,
  });
  return data.user.contributionsCollection.contributionCalendar
    .totalContributions;
}

function buildSvg(user, yearlyTotals) {
  const cc = user.contributionsCollection;
  const cal = cc.contributionCalendar;
  const weeks = cal.weeks;

  const activeDays = weeks
    .flatMap((w) => w.contributionDays)
    .filter((d) => d.contributionCount > 0).length;
  const lifetime = yearlyTotals.reduce((sum, [, total]) => sum + total, 0);
  const memberSince = new Date(user.createdAt).getUTCFullYear();

  const metrics = [
    [lifetime.toLocaleString("en-US"), "LIFETIME CONTRIBUTIONS"],
    [
      cal.totalContributions.toLocaleString("en-US"),
      "CONTRIBUTIONS / 365 DAYS",
    ],
    [
      cc.totalCommitContributions.toLocaleString("en-US"),
      "COMMIT CONTRIBUTIONS / 365D",
    ],
    [activeDays.toLocaleString("en-US"), "ACTIVE DAYS / 365 DAYS"],
    [
      cc.totalPullRequestContributions.toLocaleString("en-US"),
      "PULL REQUESTS / 365 DAYS",
    ],
    [
      cc.totalPullRequestReviewContributions.toLocaleString("en-US"),
      "PR REVIEWS / 365 DAYS",
    ],
    [
      user.repositories.totalCount.toLocaleString("en-US"),
      "PUBLIC REPOSITORIES",
    ],
    [String(memberSince), "GITHUB MEMBER SINCE"],
  ];

  const width = 960;
  const padX = 32;
  const colsPerRow = 12;
  const yearRows = Math.ceil(yearlyTotals.length / colsPerRow);
  const barsTop = 398;
  const barRowH = 110;
  const height = barsTop + yearRows * barRowH + 54;

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Engineering Activity">`,
    `<defs>`,
    `  <linearGradient id="barGrad" x1="0%" y1="0%" x2="0%" y2="100%">`,
    `    <stop offset="0%" stop-color="#2ce0e8" />`,
    `    <stop offset="100%" stop-color="#14969e" />`,
    `  </linearGradient>`,
    `</defs>`,
    `<rect width="${width}" height="${height}" rx="12" fill="#0d1117" stroke="#21262d" stroke-width="1" />`,
    `<text x="${padX}" y="42" fill="#f0f6fc" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="22" font-weight="700">Engineering activity</text>`,
    `<text x="${padX}" y="64" fill="#7d8590" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="12">Public + private activity available through GitHub</text>`,
  ];

  const colW = (width - padX * 2) / 4;
  metrics.forEach(([val, label], idx) => {
    const row = Math.floor(idx / 4);
    const col = idx % 4;
    const x = padX + col * colW;
    const y = 104 + row * 64;
    parts.push(
      `<text x="${x.toFixed(1)}" y="${y}" fill="#f0f6fc" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="24" font-weight="700">${val}</text>`,
    );
    parts.push(
      `<text x="${x.toFixed(1)}" y="${y + 18}" fill="#7d8590" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5" font-weight="600" letter-spacing="0.6">${label}</text>`,
    );
  });

  parts.push(
    `<text x="${padX}" y="228" fill="#8b949e" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="12" font-weight="600">Contribution calendar / last 365 days (UTC)</text>`,
  );
  const numWeeks = Math.max(weeks.length, 1);
  const availW = width - padX * 2;
  const step = availW / numWeeks;
  const cell = Math.max(Math.min(step - 3, 13.5), 8);
  const calY = 242;

  weeks.forEach((week, wIdx) => {
    const x = padX + wIdx * step;
    week.contributionDays.forEach((day, dIdx) => {
      const y = calY + dIdx * (cell + 3);
      const color = LEVEL_COLORS[day.contributionLevel] || "#161d24";
      parts.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="2" fill="${color}" />`,
      );
    });
  });

  parts.push(
    `<text x="${padX}" y="378" fill="#8b949e" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="12" font-weight="600">Contributions by calendar year</text>`,
  );
  const maxYearVal = Math.max(...yearlyTotals.map(([, v]) => v), 1);
  const barW = 34;
  const slotW = (width - padX * 2) / colsPerRow;
  const maxBarH = 58;

  yearlyTotals.forEach(([yr, count], idx) => {
    const r = Math.floor(idx / colsPerRow);
    const c = idx % colsPerRow;
    const cx = padX + c * slotW + slotW / 2;
    const baseY = barsTop + r * barRowH + 72;
    const barH = count > 0 ? Math.max((count / maxYearVal) * maxBarH, 4) : 2;
    const barFill = count > 0 ? "url(#barGrad)" : "#21262d";

    parts.push(
      `<text x="${cx.toFixed(1)}" y="${(baseY - barH - 6).toFixed(1)}" text-anchor="middle" fill="#c9d1d9" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5" font-weight="600">${count.toLocaleString("en-US")}</text>`,
    );
    parts.push(
      `<rect x="${(cx - barW / 2).toFixed(1)}" y="${(baseY - barH).toFixed(1)}" width="${barW}" height="${barH.toFixed(1)}" rx="3" fill="${barFill}" />`,
    );
    parts.push(
      `<text x="${cx.toFixed(1)}" y="${baseY + 16}" text-anchor="middle" fill="#7d8590" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5">${yr}</text>`,
    );
  });

  const nowUtc =
    new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const footerY = height - 28;
  parts.push(
    `<text x="${padX}" y="${footerY}" fill="#6e7681" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5">Totals follow GitHub contribution rules. Inaccessible activity may be anonymized or excluded.</text>`,
  );
  parts.push(
    `<text x="${padX}" y="${footerY + 15}" fill="#6e7681" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5">Updated ${nowUtc}</text>`,
  );
  parts.push(`</svg>`);
  return parts.join("\n");
}

const user = await fetchOverview(USERNAME);
const startYear = new Date(user.createdAt).getUTCFullYear();
const endYear = new Date().getUTCFullYear();
const yearlyTotals = [];
for (let yr = startYear; yr <= endYear; yr++) {
  yearlyTotals.push([yr, await fetchYearTotal(USERNAME, yr)]);
}
fs.writeFileSync(OUTPUT_FILE, buildSvg(user, yearlyTotals), "utf8");
console.log(`Generated ${OUTPUT_FILE} successfully.`);
