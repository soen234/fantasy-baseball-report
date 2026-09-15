/**
 * Yahoo Fantasy 응답 파싱 헬퍼 + 리그 스탯 카테고리 정의.
 * weekly-report-html.ts 와 backfill-history.ts 가 공유한다.
 */
export interface StatMeta {
  abbr: string;
  name: string;
  nameKo: string;
  group: "batting" | "pitching";
  higherBetter: boolean;
  displayOnly: boolean;
}

export const STAT_MAP: Record<string, StatMeta> = {
  "60": {
    abbr: "H/AB",
    name: "Hits/At Bats",
    nameKo: "안타/타수",
    group: "batting",
    higherBetter: true,
    displayOnly: true,
  },
  "7": {
    abbr: "R",
    name: "Runs",
    nameKo: "득점",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "8": {
    abbr: "H",
    name: "Hits",
    nameKo: "안타",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "12": {
    abbr: "HR",
    name: "Home Runs",
    nameKo: "홈런",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "13": {
    abbr: "RBI",
    name: "RBI",
    nameKo: "타점",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "18": {
    abbr: "BB",
    name: "Walks",
    nameKo: "볼넷",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "21": {
    abbr: "K",
    name: "Strikeouts",
    nameKo: "삼진",
    group: "batting",
    higherBetter: false,
    displayOnly: false,
  },
  "23": {
    abbr: "TB",
    name: "Total Bases",
    nameKo: "루타",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "52": {
    abbr: "A",
    name: "Assists",
    nameKo: "어시스트",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "3": {
    abbr: "AVG",
    name: "Batting Average",
    nameKo: "타율",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "4": {
    abbr: "OBP",
    name: "On-base Pct",
    nameKo: "출루율",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "5": {
    abbr: "SLG",
    name: "Slugging Pct",
    nameKo: "장타율",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "62": {
    abbr: "NSB",
    name: "Net Stolen Bases",
    nameKo: "순도루",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "66": {
    abbr: "SLAM",
    name: "Grand Slams",
    nameKo: "만루홈런",
    group: "batting",
    higherBetter: true,
    displayOnly: false,
  },
  "50": {
    abbr: "IP",
    name: "Innings Pitched",
    nameKo: "이닝",
    group: "pitching",
    higherBetter: true,
    displayOnly: true,
  },
  "28": {
    abbr: "W",
    name: "Wins",
    nameKo: "승",
    group: "pitching",
    higherBetter: true,
    displayOnly: false,
  },
  "29": {
    abbr: "L",
    name: "Losses",
    nameKo: "패",
    group: "pitching",
    higherBetter: false,
    displayOnly: false,
  },
  "30": {
    abbr: "CG",
    name: "Complete Games",
    nameKo: "완투",
    group: "pitching",
    higherBetter: true,
    displayOnly: false,
  },
  "42": {
    abbr: "K(P)",
    name: "Strikeouts",
    nameKo: "탈삼진",
    group: "pitching",
    higherBetter: true,
    displayOnly: false,
  },
  "46": {
    abbr: "GIDP",
    name: "GIDP Induced",
    nameKo: "병살타유발",
    group: "pitching",
    higherBetter: true,
    displayOnly: false,
  },
  "49": {
    abbr: "TB(P)",
    name: "TB Allowed",
    nameKo: "피루타",
    group: "pitching",
    higherBetter: false,
    displayOnly: false,
  },
  "26": {
    abbr: "ERA",
    name: "ERA",
    nameKo: "평균자책",
    group: "pitching",
    higherBetter: false,
    displayOnly: false,
  },
  "27": {
    abbr: "WHIP",
    name: "WHIP",
    nameKo: "WHIP",
    group: "pitching",
    higherBetter: false,
    displayOnly: false,
  },
  "56": {
    abbr: "K/BB",
    name: "K/BB Ratio",
    nameKo: "K/BB",
    group: "pitching",
    higherBetter: true,
    displayOnly: false,
  },
  "73": {
    abbr: "RAPP",
    name: "Relief Apps",
    nameKo: "구원등판",
    group: "pitching",
    higherBetter: true,
    displayOnly: false,
  },
  "83": {
    abbr: "QS",
    name: "Quality Starts",
    nameKo: "퀄리티스타트",
    group: "pitching",
    higherBetter: true,
    displayOnly: false,
  },
  "90": {
    abbr: "NSVH",
    name: "Net SV+HLD",
    nameKo: "순세홀",
    group: "pitching",
    higherBetter: true,
    displayOnly: false,
  },
};

// ─── Helpers ──────────────────────────────────
export function extractTeamInfo(teamArr: any[]) {
  const flat = teamArr[0];
  let key = "",
    id = "",
    name = "";
  const managers: string[] = [];
  let moves = 0,
    waiverPriority = 0;
  for (const item of flat) {
    if (item?.team_key) key = item.team_key;
    if (item?.team_id) id = item.team_id;
    if (item?.name) name = item.name;
    if (item?.number_of_moves !== undefined) moves = item.number_of_moves;
    if (item?.waiver_priority !== undefined)
      waiverPriority = item.waiver_priority;
    if (item?.managers) {
      for (const m of item.managers) {
        if (m?.manager?.nickname) managers.push(m.manager.nickname);
      }
    }
  }
  return { key, id, name, managers, moves, waiverPriority };
}

export function extractStats(teamArr: any[]): Record<string, string> {
  const stats: Record<string, string> = {};
  for (const entry of teamArr) {
    if (entry?.team_stats?.stats) {
      for (const s of entry.team_stats.stats) {
        stats[s.stat.stat_id] = s.stat.value;
      }
    }
  }
  return stats;
}

export function extractStandings(teamArr: any[]) {
  for (const entry of teamArr) {
    if (entry?.team_standings) {
      const s = entry.team_standings;
      return {
        rank: parseInt(s.rank),
        wins: parseInt(s.outcome_totals.wins),
        losses: parseInt(s.outcome_totals.losses),
        ties: parseInt(s.outcome_totals.ties),
        pct: s.outcome_totals.percentage,
      };
    }
  }
  return { rank: 0, wins: 0, losses: 0, ties: 0, pct: ".000" };
}

export function extractPoints(teamArr: any[]): string {
  for (const entry of teamArr) {
    if (entry?.team_points) return entry.team_points.total;
  }
  return "0";
}

export function compareStats(
  v1: string,
  v2: string,
  higherBetter: boolean,
): "t1" | "t2" | "tie" {
  const n1 = parseFloat(v1) || 0;
  const n2 = parseFloat(v2) || 0;
  if (n1 === n2) return "tie";
  if (higherBetter) return n1 > n2 ? "t1" : "t2";
  return n1 < n2 ? "t1" : "t2";
}
