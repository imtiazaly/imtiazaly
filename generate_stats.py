
import os
from datetime import datetime, timezone
import requests

GITHUB_API = "https://api.github.com/graphql"
USERNAME = os.getenv("GITHUB_USERNAME", "imtiazaly")
TOKEN = os.getenv("GH_PAT") or os.getenv("GITHUB_TOKEN")
OUTPUT_FILE = "engineering_activity.svg"

LEVEL_COLORS = {
    "NONE": "#161d24",
    "FIRST_QUARTILE": "#0f424a",
    "SECOND_QUARTILE": "#166c75",
    "THIRD_QUARTILE": "#1ea0aa",
    "FOURTH_QUARTILE": "#2ce0e8",
}


def graphql_query(query: str, variables: dict) -> dict:
    if not TOKEN:
        raise RuntimeError("Missing GH_PAT or GITHUB_TOKEN environment variable.")
    resp = requests.post(
        GITHUB_API,
        json={"query": query, "variables": variables},
        headers={"Authorization": f"Bearer {TOKEN}"},
        timeout=30,
    )
    resp.raise_for_status()
    payload = resp.json()
    if "errors" in payload:
        raise RuntimeError(f"GraphQL errors: {payload['errors']}")
    return payload["data"]


def fetch_overview(username: str) -> dict:
    query = """
    query($login: String!) {
      user(login: $login) {
        createdAt
        repositories(privacy: PUBLIC, isFork: false) {
          totalCount
        }
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalPullRequestReviewContributions
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                contributionCount
                contributionLevel
              }
            }
          }
        }
      }
    }
    """
    return graphql_query(query, {"login": username})["user"]


def fetch_year_total(username: str, year: int) -> int:
    query = """
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          contributionCalendar {
            totalContributions
          }
        }
      }
    }
    """
    data = graphql_query(
        query,
        {
            "login": username,
            "from": f"{year}-01-01T00:00:00Z",
            "to": f"{year}-12-31T23:59:59Z",
        },
    )
    return data["user"]["contributionsCollection"]["contributionCalendar"]["totalContributions"]


def build_svg(user: dict, yearly_totals: list[tuple[int, int]]) -> str:
    cc = user["contributionsCollection"]
    cal = cc["contributionCalendar"]
    weeks = cal["weeks"]

    active_days = sum(
        1
        for week in weeks
        for day in week["contributionDays"]
        if day["contributionCount"] > 0
    )
    lifetime = sum(total for _, total in yearly_totals)
    member_since = datetime.fromisoformat(user["createdAt"].replace("Z", "+00:00")).year

    metrics = [
        (f"{lifetime:,}", "LIFETIME CONTRIBUTIONS"),
        (f"{cal['totalContributions']:,}", "CONTRIBUTIONS / 365 DAYS"),
        (f"{cc['totalCommitContributions']:,}", "COMMIT CONTRIBUTIONS / 365D"),
        (f"{active_days:,}", "ACTIVE DAYS / 365 DAYS"),
        (f"{cc['totalPullRequestContributions']:,}", "PULL REQUESTS / 365 DAYS"),
        (f"{cc['totalPullRequestReviewContributions']:,}", "PR REVIEWS / 365 DAYS"),
        (f"{user['repositories']['totalCount']:,}", "PUBLIC REPOSITORIES"),
        (str(member_since), "GITHUB MEMBER SINCE"),
    ]

    # Layout dimensions
    width = 960
    pad_x = 32
    cols_per_row = 12
    year_rows = (len(yearly_totals) + cols_per_row - 1) // cols_per_row
    bars_top = 398
    bar_row_h = 110
    height = bars_top + year_rows * bar_row_h + 54

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="100%" role="img" aria-label="Engineering Activity">',
        "<defs>",
        '  <linearGradient id="barGrad" x1="0%" y1="0%" x2="0%" y2="100%">',
        '    <stop offset="0%" stop-color="#2ce0e8" />',
        '    <stop offset="100%" stop-color="#14969e" />',
        "  </linearGradient>",
        "</defs>",
        f'<rect width="{width}" height="{height}" rx="12" fill="#0d1117" stroke="#21262d" stroke-width="1" />',
        # Header
        f'<text x="{pad_x}" y="42" fill="#f0f6fc" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="22" font-weight="700">Engineering activity</text>',
        f'<text x="{pad_x}" y="64" fill="#7d8590" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="12">Public + private activity available through GitHub</text>',
    ]

    # 2x4 Metrics Grid
    col_w = (width - pad_x * 2) / 4
    for idx, (val, label) in enumerate(metrics):
        row = idx // 4
        col = idx % 4
        x = pad_x + col * col_w
        y = 104 + row * 64
        parts.append(
            f'<text x="{x:.1f}" y="{y}" fill="#f0f6fc" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="24" font-weight="700">{val}</text>'
        )
        parts.append(
            f'<text x="{x:.1f}" y="{y + 18}" fill="#7d8590" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5" font-weight="600" letter-spacing="0.6">{label}</text>'
        )

    # 365-Day Contribution Calendar
    parts.append(
        f'<text x="{pad_x}" y="228" fill="#8b949e" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="12" font-weight="600">Contribution calendar / last 365 days (UTC)</text>'
    )
    num_weeks = max(len(weeks), 1)
    avail_w = width - pad_x * 2
    step = avail_w / num_weeks
    cell = max(min(step - 3, 13.5), 8)
    cal_y = 242
    for w_idx, week in enumerate(weeks):
        x = pad_x + w_idx * step
        for d_idx, day in enumerate(week["contributionDays"]):
            y = cal_y + d_idx * (cell + 3)
            color = LEVEL_COLORS.get(day["contributionLevel"], "#161d24")
            parts.append(
                f'<rect x="{x:.1f}" y="{y:.1f}" width="{cell:.1f}" height="{cell:.1f}" rx="2" fill="{color}" />'
            )

    # Yearly Bar Chart
    parts.append(
        f'<text x="{pad_x}" y="378" fill="#8b949e" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="12" font-weight="600">Contributions by calendar year</text>'
    )
    max_year_val = max((v for _, v in yearly_totals), default=1) or 1
    bar_w = 34
    slot_w = (width - pad_x * 2) / cols_per_row
    max_bar_h = 58

    for idx, (yr, count) in enumerate(yearly_totals):
        r = idx // cols_per_row
        c = idx % cols_per_row
        cx = pad_x + c * slot_w + slot_w / 2
        base_y = bars_top + r * bar_row_h + 72
        bar_h = max((count / max_year_val) * max_bar_h, 4) if count > 0 else 2
        bar_fill = "url(#barGrad)" if count > 0 else "#21262d"

        parts.append(
            f'<text x="{cx:.1f}" y="{base_y - bar_h - 6:.1f}" text-anchor="middle" fill="#c9d1d9" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5" font-weight="600">{count:,}</text>'
        )
        parts.append(
            f'<rect x="{cx - bar_w / 2:.1f}" y="{base_y - bar_h:.1f}" width="{bar_w}" height="{bar_h:.1f}" rx="3" fill="{bar_fill}" />'
        )
        parts.append(
            f'<text x="{cx:.1f}" y="{base_y + 16}" text-anchor="middle" fill="#7d8590" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5">{yr}</text>'
        )

    # Footer
    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    footer_y = height - 28
    parts.append(
        f'<text x="{pad_x}" y="{footer_y}" fill="#6e7681" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5">Totals follow GitHub contribution rules. Inaccessible activity may be anonymized or excluded.</text>'
    )
    parts.append(
        f'<text x="{pad_x}" y="{footer_y + 15}" fill="#6e7681" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="10.5">Updated {now_utc}</text>'
    )
    parts.append("</svg>")
    return "\n".join(parts)


def main() -> None:
    user = fetch_overview(USERNAME)
    start_year = datetime.fromisoformat(user["createdAt"].replace("Z", "+00:00")).year
    end_year = datetime.now(timezone.utc).year
    yearly_totals = [(yr, fetch_year_total(USERNAME, yr)) for yr in range(start_year, end_year + 1)]
    svg = build_svg(user, yearly_totals)
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        f.write(svg)
    print(f"Generated {OUTPUT_FILE} successfully.")


if __name__ == "__main__":
    main()