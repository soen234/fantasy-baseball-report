#!/usr/bin/env tsx
/**
 * 과거 주차 history 백필.
 *
 * history.json 의 각 주차 항목은 "그 주가 끝난 시점의 누적 순위"여야 하는데,
 * CI 가 멈춘 기간(2026-07-27 ~)의 주차는 기록이 없다. Yahoo 는 주차별 스코어보드를
 * 보관하므로, 1주차부터 N주차까지의 카테고리 승/패/무를 스코어보드에서 다시 합산해
 * N주차 종료 시점 누적 순위를 재구성한다. 로토 점수는 그 주 스코어보드만으로 계산한다
 * (weekly-report-html.ts 와 동일한 알고리즘).
 *
 * 사용법: npx tsx src/scripts/backfill-history.ts --from 18 --to 24 [--dry-run] [--force]
 *   --to 생략 시 current_week - 1 (마지막으로 끝난 주차)
 *   검증: 마지막 완료 주차까지의 재구성 누적이 Yahoo 공식 순위와 다르면 --force 없이는 중단.
 */
import "dotenv/config";
import * as fs from "fs";
import * as path from "path";
import { getStandings, getScoreboard } from "../api/yahoo.js";
import {
  STAT_MAP,
  extractTeamInfo,
  extractStats,
  extractStandings,
  compareStats,
} from "../reports/yahooParse.js";

const LEAGUE_KEY = "469.l.18247";

interface HistoryTeam {
  key: string;
  name: string;
  rank: number;
  wins: number;
  losses: number;
  ties: number;
  pct: string;
  rotoPoints: number;
}
interface HistoryWeek {
  week: number;
  teams: HistoryTeam[];
}
interface WLT {
  w: number;
  l: number;
  t: number;
}

function parseArgs() {
  const argv = process.argv.slice(2);
  const get = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    from: parseInt(get("--from") ?? "18"),
    to: get("--to") ? parseInt(get("--to")!) : undefined,
    dryRun: argv.includes("--dry-run"),
    force: argv.includes("--force"),
  };
}

/** 스코어보드 한 주 → 팀별 카테고리 W/L/T 와 팀별 주간 스탯 */
function parseWeekScoreboard(raw: any) {
  const wlt: Record<string, WLT> = {};
  const stats: Record<string, Record<string, string>> = {};
  const names: Record<string, string> = {};
  const matchupsObj = raw.fantasy_content.league[1].scoreboard[0].matchups;
  for (const idx of Object.keys(matchupsObj)) {
    if (idx === "count") continue;
    const m = matchupsObj[idx].matchup[0].teams;
    const t1 = extractTeamInfo(m[0].team);
    const t2 = extractTeamInfo(m[1].team);
    const s1 = extractStats(m[0].team);
    const s2 = extractStats(m[1].team);
    stats[t1.key] = s1;
    stats[t2.key] = s2;
    names[t1.key] = t1.name;
    names[t2.key] = t2.name;
    wlt[t1.key] ??= { w: 0, l: 0, t: 0 };
    wlt[t2.key] ??= { w: 0, l: 0, t: 0 };
    // Yahoo 가 판정한 카테고리 승자(stat_winners)를 그대로 쓴다. 표시값(소수 3자리 등)으로
    // 다시 비교하면 비율 스탯의 동점 판정이 어긋나 공식 순위와 달라진다.
    const statWinners: any[] = matchupsObj[idx].matchup.stat_winners ?? [];
    if (statWinners.length > 0) {
      for (const sw of statWinners) {
        const w = sw.stat_winner;
        if (String(w.is_tied) === "1") {
          wlt[t1.key].t++;
          wlt[t2.key].t++;
        } else if (w.winner_team_key === t1.key) {
          wlt[t1.key].w++;
          wlt[t2.key].l++;
        } else {
          wlt[t2.key].w++;
          wlt[t1.key].l++;
        }
      }
    } else {
      // 폴백: 값 비교 (weekly-report-html.ts 의 라이브 주차 로직과 동일)
      for (const [statId, meta] of Object.entries(STAT_MAP)) {
        if (meta.displayOnly) continue;
        const r = compareStats(s1[statId] ?? "0", s2[statId] ?? "0", meta.higherBetter);
        if (r === "t1") {
          wlt[t1.key].w++;
          wlt[t2.key].l++;
        } else if (r === "t2") {
          wlt[t2.key].w++;
          wlt[t1.key].l++;
        } else {
          wlt[t1.key].t++;
          wlt[t2.key].t++;
        }
      }
    }
  }
  return { wlt, stats, names };
}

/** weekly-report-html.ts 의 로토 계산과 동일: 카테고리별 순위(동점은 평균 순위) → (팀수+1-순위) 합 */
function computeRoto(
  teamKeys: string[],
  stats: Record<string, Record<string, string>>,
): Record<string, number> {
  const n = teamKeys.length;
  const roto: Record<string, number> = {};
  for (const k of teamKeys) roto[k] = 0;
  for (const [statId, meta] of Object.entries(STAT_MAP)) {
    if (meta.displayOnly) continue;
    const entries = teamKeys.map((k) => ({
      key: k,
      v: parseFloat(stats[k]?.[statId] ?? "0") || 0,
      rank: 0,
    }));
    if (entries.every((e) => e.v === entries[0].v)) {
      entries.forEach((e) => (e.rank = (n + 1) / 2));
    } else {
      entries.sort((a, b) => (meta.higherBetter ? b.v - a.v : a.v - b.v));
      let i = 0;
      while (i < entries.length) {
        let j = i;
        while (j < entries.length && entries[j].v === entries[i].v) j++;
        const avg = (i + 1 + j) / 2;
        for (let k = i; k < j; k++) entries[k].rank = avg;
        i = j;
      }
    }
    for (const e of entries) roto[e.key] += n + 1 - e.rank;
  }
  return roto;
}

function pctOf(x: WLT): string {
  const g = x.w + x.l + x.t;
  return g > 0 ? ((x.w + x.t * 0.5) / g).toFixed(3) : ".000";
}

async function main() {
  const { from, to: toArg, dryRun, force } = parseArgs();

  const standingsRaw = await getStandings(LEAGUE_KEY);
  const league = standingsRaw.fantasy_content.league[0];
  const currentWeek = parseInt(league.current_week);
  const lastDone = currentWeek - 1;
  const to = toArg ?? lastDone;
  if (from < 1 || to > lastDone || from > to) {
    throw new Error(`잘못된 범위: ${from}~${to} (완료된 주차는 1~${lastDone})`);
  }

  // 공식 순위 (검증용) + 팀 목록
  const official: Record<string, WLT & { name: string; rank: number }> = {};
  const teamsObj = standingsRaw.fantasy_content.league[1].standings[0].teams;
  for (const idx of Object.keys(teamsObj)) {
    if (idx === "count") continue;
    const arr = teamsObj[idx].team;
    const info = extractTeamInfo(arr);
    const st = extractStandings(arr);
    official[info.key] = { name: info.name, rank: st.rank, w: st.wins, l: st.losses, t: st.ties };
  }
  const teamKeys = Object.keys(official);

  // 1 ~ lastDone 주차 스코어보드 (누적 재구성 + 검증에 모두 필요)
  console.log(`📥 스코어보드 1~${lastDone}주차 조회 중...`);
  const weeks: Record<number, ReturnType<typeof parseWeekScoreboard>> = {};
  const CONC = 4;
  for (let w = 1; w <= lastDone; w += CONC) {
    const batch = [];
    for (let k = w; k < Math.min(w + CONC, lastDone + 1); k++) {
      batch.push(getScoreboard(LEAGUE_KEY, k).then((raw) => (weeks[k] = parseWeekScoreboard(raw))));
    }
    await Promise.all(batch);
  }

  // 누적
  const cum: Record<number, Record<string, WLT>> = {};
  const running: Record<string, WLT> = {};
  for (const k of teamKeys) running[k] = { w: 0, l: 0, t: 0 };
  for (let w = 1; w <= lastDone; w++) {
    for (const k of teamKeys) {
      const x = weeks[w].wlt[k] ?? { w: 0, l: 0, t: 0 };
      running[k] = { w: running[k].w + x.w, l: running[k].l + x.l, t: running[k].t + x.t };
    }
    cum[w] = JSON.parse(JSON.stringify(running));
  }

  // 검증: lastDone 까지 누적 == Yahoo 공식 순위
  let mismatches = 0;
  console.log(`\n🔎 검증: 재구성 누적(~${lastDone}주) vs Yahoo 공식 순위`);
  for (const k of teamKeys) {
    const a = cum[lastDone][k], b = official[k];
    const ok = a.w === b.w && a.l === b.l && a.t === b.t;
    if (!ok) mismatches++;
    console.log(`  ${ok ? "✅" : "❌"} ${b.name.padEnd(14)} 재구성 ${a.w}-${a.l}-${a.t} | 공식 ${b.w}-${b.l}-${b.t}`);
  }
  if (mismatches > 0 && !force) {
    throw new Error(`${mismatches}개 팀 불일치. 재구성 방식이 Yahoo 집계와 다릅니다. --force 로 강행 가능.`);
  }

  // history 로드 + 기존 기록과의 비교(정보용)
  const historyPath = path.join(process.cwd(), "data", "history.json");
  const history: { weeks: HistoryWeek[] } = fs.existsSync(historyPath)
    ? JSON.parse(fs.readFileSync(historyPath, "utf-8"))
    : { weeks: [] };
  const prev = history.weeks.find((h) => h.week === from - 1);
  if (prev) {
    const diffs = prev.teams.filter((t) => {
      const c = cum[from - 1][t.key];
      return c && (c.w !== t.wins || c.l !== t.losses || c.t !== t.ties);
    }).length;
    console.log(`\nℹ️  기존 ${from - 1}주차 기록 vs 재구성: ${diffs}개 팀에서 차이 (기록은 주 마감 전 스냅샷이라 약간 다를 수 있음)`);
  }

  // 항목 생성
  const built: HistoryWeek[] = [];
  for (let w = from; w <= to; w++) {
    const roto = computeRoto(teamKeys, weeks[w].stats);
    const teams: HistoryTeam[] = teamKeys.map((k) => {
      const c = cum[w][k];
      return {
        key: k,
        name: weeks[w].names[k] ?? official[k].name,
        rank: 0,
        wins: c.w,
        losses: c.l,
        ties: c.t,
        pct: pctOf(c),
        rotoPoints: roto[k],
      };
    });
    teams.sort((a, b) => parseFloat(b.pct) - parseFloat(a.pct) || b.wins - a.wins || a.name.localeCompare(b.name));
    teams.forEach((t, i) => (t.rank = i + 1));
    built.push({ week: w, teams });
    const top = teams.slice(0, 3).map((t) => `${t.rank}.${t.name}(${t.wins}-${t.losses}-${t.ties}, roto ${t.rotoPoints})`).join("  ");
    console.log(`  W${String(w).padStart(2)}: ${top}`);
  }

  if (dryRun) {
    console.log("\n🧪 dry-run: history.json 은 수정하지 않았습니다.");
    return;
  }
  for (const entry of built) {
    const i = history.weeks.findIndex((h) => h.week === entry.week);
    if (i >= 0) history.weeks[i] = entry;
    else history.weeks.push(entry);
  }
  history.weeks.sort((a, b) => a.week - b.week);
  fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), "utf-8");
  console.log(`\n📁 history.json 갱신: ${from}~${to}주차 (${history.weeks.length} weeks 총)`);
}

main().catch((err) => {
  console.error("❌", err.message);
  process.exit(1);
});
