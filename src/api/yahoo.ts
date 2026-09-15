import { loadToken, isTokenExpired } from "../auth/token.js";
import { refreshAccessToken } from "../auth/oauth.js";
import type { YahooToken } from "../types/yahoo.js";

/**
 * 인증 모드 2종
 * - oauth  : 공식 OAuth 호스트(fantasysports.yahooapis.com). Yahoo 개발자 앱 승인이 필요하며,
 *            2026-07-27부터 이 앱은 403(앱 미승인)으로 차단된 상태. 신규 승인은 미국·캐나다 전용.
 * - cookie : Yahoo 팬터지 웹 프론트엔드가 쓰는 읽기 전용 호스트(pub-api-ro.fantasysports.yahoo.com).
 *            브라우저 로그인 세션 쿠키만으로 동작하고 앱 승인 게이트가 없다.
 *            비공식 내부 경로라 예고 없이 바뀔 수 있으므로 oauth 경로는 삭제하지 말 것.
 *            .env 의 YAHOO_SESSION_COOKIE 가 설정돼 있으면 자동으로 이 모드를 쓴다.
 */
const OAUTH_BASE_URL = "https://fantasysports.yahooapis.com/fantasy/v2";
const COOKIE_BASE_URL = "https://pub-api-ro.fantasysports.yahoo.com/fantasy/v2";

type AuthMode = "oauth" | "cookie";

/** 현재 인증 모드 (YAHOO_SESSION_COOKIE 유무로 결정) */
export function getAuthMode(): AuthMode {
  return process.env.YAHOO_SESSION_COOKIE?.trim() ? "cookie" : "oauth";
}

let modeAnnounced = false;

// 동시 호출 시 갱신을 한 번만 수행하기 위한 캐시
let refreshPromise: Promise<YahooToken> | null = null;

/** 유효한 액세스 토큰 반환 (만료 시 자동 갱신, 중복 방지) */
async function getValidToken(): Promise<YahooToken> {
  const token = loadToken();
  if (!token) {
    throw new Error("인증이 필요합니다. `fb auth` 를 먼저 실행하세요.");
  }

  if (isTokenExpired(token)) {
    if (!refreshPromise) {
      console.log("🔄 토큰 갱신 중...");
      refreshPromise = refreshAccessToken(token.refresh_token).finally(() => {
        refreshPromise = null;
      });
    }
    return await refreshPromise;
  }

  return token;
}

/** Yahoo Fantasy API 호출 (JSON 응답). 인증 모드에 따라 호스트·헤더가 달라진다. */
export async function yahooApi(path: string): Promise<any> {
  const mode = getAuthMode();
  if (!modeAnnounced) {
    modeAnnounced = true;
    if (mode === "cookie") console.log("🍪 Yahoo 인증 모드: cookie (pub-api-ro)");
  }

  const base = mode === "cookie" ? COOKIE_BASE_URL : OAUTH_BASE_URL;
  const url = `${base}${path}${path.includes("?") ? "&" : "?"}format=json`;

  const headers: Record<string, string> = {};
  if (mode === "cookie") {
    headers.Cookie = process.env.YAHOO_SESSION_COOKIE!.trim();
  } else {
    const token = await getValidToken();
    headers.Authorization = `Bearer ${token.access_token}`;
  }

  const res = await fetch(url, { headers });

  if (!res.ok) {
    const err = await res.text();
    if (mode === "cookie" && res.status === 401) {
      throw new Error(
        `Yahoo 세션 쿠키가 만료됐거나 유효하지 않습니다 (401). ` +
          `브라우저에서 Yahoo에 다시 로그인한 뒤 .env 의 YAHOO_SESSION_COOKIE 를 갱신하세요.\n${err}`,
      );
    }
    throw new Error(`Yahoo API 에러 (${res.status}): ${err}`);
  }

  return res.json();
}

/** 내 리그 목록 가져오기 */
export async function getMyLeagues(season?: string) {
  const gameKey = season ? `mlb.s.${season}` : "mlb";
  const data = await yahooApi(
    `/users;use_login=1/games;game_keys=${gameKey}/leagues`,
  );
  return data;
}

/** 리그 순위 */
export async function getStandings(leagueKey: string) {
  return yahooApi(`/league/${leagueKey}/standings`);
}

/** 리그 스코어보드 */
export async function getScoreboard(leagueKey: string, week?: number) {
  const weekParam = week ? `;week=${week}` : "";
  return yahooApi(`/league/${leagueKey}/scoreboard${weekParam}`);
}

/** 드래프트 결과 */
export async function getDraftResults(leagueKey: string) {
  return yahooApi(`/league/${leagueKey}/draftresults`);
}

/** 팀 로스터 */
export async function getRoster(teamKey: string) {
  return yahooApi(`/team/${teamKey}/roster/players`);
}

/** 리그 설정 */
export async function getLeagueSettings(leagueKey: string) {
  return yahooApi(`/league/${leagueKey}/settings`);
}

/** 선수 검색 */
export async function searchPlayers(leagueKey: string, search: string) {
  return yahooApi(
    `/league/${leagueKey}/players;search=${encodeURIComponent(search)}`,
  );
}

/** 리그 트랜잭션 */
export async function getTransactions(leagueKey: string) {
  return yahooApi(`/league/${leagueKey}/transactions`);
}

/** 팀 스탯 */
export async function getTeamStats(teamKey: string) {
  return yahooApi(`/team/${teamKey}/stats`);
}

/** Hot Players (lastweek AR 기준) */
export async function getHotPlayers(
  leagueKey: string,
  position: "B" | "P",
  count = 3,
) {
  const pos = position === "B" ? "B" : "P";
  return yahooApi(
    `/league/${leagueKey}/players;status=T;position=${pos};sort=AR;sort_type=lastweek;count=${count}/stats;type=lastweek`,
  );
}

/** FA (Free Agent) 목록 */
export async function getFreeAgents(leagueKey: string, position?: string) {
  const posParam = position ? `;position=${position}` : "";
  return yahooApi(`/league/${leagueKey}/players;status=FA${posParam}`);
}
