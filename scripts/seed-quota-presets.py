#!/usr/bin/env python3
"""
為「域名使用時間控管」新增常用網站預設群組（冪等、只新增不覆蓋）。

用法：
  python3 scripts/seed-quota-presets.py <dns_monitor.db>          # 僅首次種入（已種過則略過）
  python3 scripts/seed-quota-presets.py <dns_monitor.db> --force  # 忽略旗標，補回缺少的預設群組
  python3 scripts/seed-quota-presets.py <dns_monitor.db> --dry-run

規則：
  - 以群組名稱（不分大小寫）判斷是否已存在，已存在的群組一律不修改。
  - 種入完成後寫入 quota_settings.preset_sites_seeded_v1 旗標，
    之後刪除某個預設群組不會在下次同步時又被加回（除非使用 --force）。
  - 預設皆為「自動計時」模式，超過上限才會封鎖；可在介面「⏱️ 時間控管」隨時調整。
"""
import json
import sqlite3
import sys

SEED_FLAG_KEY = "preset_sites_seeded_v1"

# (群組名稱, 平日上限分鐘, 假日上限分鐘, 連續間隔分鐘, 網域清單)
PRESETS = [
    ("TikTok", 30, 60, 5, ["*.tiktok.com", "*.tiktokv.com", "*.tiktokcdn.com", "*.byteoversea.com", "*.musical.ly"]),
    ("Facebook", 30, 90, 10, ["*.facebook.com", "*.fbcdn.net", "*.fb.com"]),
    ("X (Twitter)", 20, 60, 10, ["*.twitter.com", "*.x.com", "*.twimg.com"]),
    ("Netflix", 60, 180, 10, ["*.netflix.com", "*.nflxvideo.net", "*.nflximg.net", "*.nflxext.com", "*.nflxso.net"]),
    ("Roblox", 30, 90, 10, ["*.roblox.com", "*.rbxcdn.com"]),
    ("Discord", 60, 120, 10, ["*.discord.com", "*.discordapp.com", "*.discordapp.net", "*.discord.gg", "*.discord.media"]),
    ("Twitch", 30, 90, 10, ["*.twitch.tv", "*.ttvnw.net", "*.jtvnw.net"]),
    ("Bilibili", 30, 90, 10, ["*.bilibili.com", "*.bilivideo.com", "*.hdslb.com"]),
]


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    flags = {a for a in sys.argv[1:] if a.startswith("--")}
    if len(args) != 1:
        print("用法: seed-quota-presets.py <dns_monitor.db> [--force] [--dry-run]", file=sys.stderr)
        return 2

    force = "--force" in flags
    dry_run = "--dry-run" in flags

    conn = sqlite3.connect(args[0], timeout=20)
    conn.execute("PRAGMA busy_timeout = 5000")
    cur = conn.cursor()

    tables = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if "quota_groups" not in tables or "quota_settings" not in tables:
        print("   ⚠️ 尚未建立 quota 資料表（請先執行一次 quota_enforcer.py），略過預設群組", file=sys.stderr)
        conn.close()
        return 0

    cur.execute("SELECT value FROM quota_settings WHERE key = ?", (SEED_FLAG_KEY,))
    seeded = cur.fetchone() is not None
    if seeded and not force:
        print("   ✅ 常用網站預設群組已種入過（略過；加 --force 可補回缺少的群組）")
        conn.close()
        return 0

    cur.execute("SELECT LOWER(group_name) FROM quota_groups")
    existing = {r[0] for r in cur.fetchall()}
    cur.execute("SELECT COALESCE(MAX(sort_order), -1) FROM quota_groups")
    next_order = int(cur.fetchone()[0]) + 1

    added = []
    for name, weekday, weekend, gap, domains in PRESETS:
        if name.lower() in existing:
            continue
        added.append(name)
        if dry_run:
            continue
        cur.execute(
            """
            INSERT INTO quota_groups (
                group_name, enabled, weekday_limit, weekend_limit,
                gap_threshold, domains_json, force_mode, sort_order
            ) VALUES (?, 1, ?, ?, ?, ?, 'auto', ?)
            """,
            (name, weekday, weekend, gap, json.dumps(domains, ensure_ascii=False), next_order),
        )
        next_order += 1

    if not dry_run:
        cur.execute(
            "INSERT OR REPLACE INTO quota_settings (key, value, updated_at) VALUES (?, '1', CURRENT_TIMESTAMP)",
            (SEED_FLAG_KEY,),
        )
        conn.commit()
    conn.close()

    prefix = "（試跑）將新增" if dry_run else "已新增"
    if added:
        print(f"   ✅ {prefix}常用網站群組：{', '.join(added)}")
    else:
        print("   ✅ 常用網站預設群組皆已存在（無需新增）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
