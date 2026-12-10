import { randomUUID } from 'node:crypto';
import { generateRandomNickname } from '../utils/nickname.js';
import { badRequest } from '../utils/AppError.js';

export class ScoreRepositoryPg {
  constructor(pool) {
    this.pool = pool;
  }

  async create({ userId, kills, points, durationMs, nickname, sector = 1, isDaily = false, jti = null }) {
    const id = randomUUID();
    const suppliedNickname = typeof nickname === 'string' && nickname.trim() ? nickname.trim() : null;
    const safeSector = Math.max(1, Math.min(10, Number.parseInt(sector, 10) || 1));
    const client = await this.pool.connect();
    let row;
    try {
      await client.query('BEGIN');
      const userRes = await client.query('SELECT nickname FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const storedNickname = userRes.rows[0]?.nickname?.trim();
      const finalNickname = suppliedNickname || storedNickname || generateRandomNickname();
      const { rows } = await client.query(
        `INSERT INTO scores (id, user_id, kills, points, duration_ms, nickname, sector, is_daily, jti)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, user_id, kills, points, duration_ms, nickname, sector, is_daily, created_at`,
        [id, userId, kills, points, durationMs, finalNickname, safeSector, Boolean(isDaily), jti]
      );
      if (suppliedNickname || !storedNickname) {
        await client.query('UPDATE users SET nickname = $1 WHERE id = $2', [finalNickname, userId]);
      }
      await client.query('COMMIT');
      row = rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      if (error.code === '23505' && error.constraint === 'scores_jti_unique') {
        throw badRequest('Esta sesión de partida ya fue utilizada para guardar una puntuación.', 'MATCH_TOKEN_REPLAYED');
      }
      throw error;
    } finally {
      client.release();
    }
    return {
      id: row.id,
      userId: row.user_id,
      kills: row.kills,
      points: row.points,
      durationMs: row.duration_ms,
      nickname: row.nickname,
      sector: row.sector || 1,
      isDaily: Boolean(row.is_daily),
      createdAt: row.created_at.toISOString()
    };
  }

  async mine(userId) {
    const { rows } = await this.pool.query(
      `SELECT s.id, s.user_id, s.kills, s.points, s.duration_ms, s.sector, s.is_daily, s.created_at,
              COALESCE(NULLIF(TRIM(s.nickname), ''), NULLIF(TRIM(u.nickname), '')) AS nickname
       FROM scores s JOIN users u ON u.id = s.user_id
       WHERE s.user_id = $1 AND u.status <> 'deleted'
       ORDER BY s.points DESC, s.duration_ms ASC LIMIT 50`,
      [userId]
    );
    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      nickname: row.nickname || 'Slayer',
      sector: row.sector || 1,
      isDaily: Boolean(row.is_daily),
      kills: row.kills,
      points: row.points,
      durationMs: row.duration_ms,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at
    }));
  }

  async top(limitOrOpts = 10) {
    const opts = typeof limitOrOpts === 'number' ? { limit: limitOrOpts } : (limitOrOpts || {});
    const safeLimit = Math.max(1, Math.min(200, Number.parseInt(opts.limit ?? 10, 10) || 10));
    const period = ['day', 'week', 'all'].includes(opts.period) ? opts.period : 'all';
    const dailyOnly = Boolean(opts.dailyOnly);

    const filters = ["u.status <> 'deleted'", 's.points > 0'];
    if (period === 'day') {
      filters.push("(s.created_at AT TIME ZONE 'Europe/Madrid')::date = (NOW() AT TIME ZONE 'Europe/Madrid')::date");
    } else if (period === 'week') {
      filters.push("s.created_at >= NOW() - INTERVAL '7 days'");
    }
    if (dailyOnly) {
      filters.push('s.is_daily = TRUE');
    }

    const { rows } = await this.pool.query(
      `SELECT best.user_id,
              best.nickname,
              best.email,
              best.points,
              best.kills,
              best.sector,
              best.duration_ms,
              best.created_at
       FROM (
         SELECT DISTINCT ON (u.id)
                u.id AS user_id,
                COALESCE(NULLIF(TRIM(u.nickname), ''), NULLIF(TRIM(s.nickname), '')) AS nickname,
                u.email,
                s.points::int AS points,
                s.kills,
                s.sector,
                s.duration_ms,
                s.created_at
         FROM scores s
         JOIN users u ON u.id = s.user_id
         WHERE ${filters.join(' AND ')}
         ORDER BY u.id, s.points DESC, s.duration_ms ASC, s.created_at ASC, s.id ASC
       ) best
       ORDER BY best.points DESC, best.duration_ms ASC, best.created_at ASC
       LIMIT $1`,
      [safeLimit]
    );
    return rows.map((row) => ({
      userId: row.user_id,
      nickname: row.nickname || null,
      email: row.email,
      points: row.points,
      kills: row.kills,
      sector: row.sector || 1,
      durationMs: row.duration_ms,
      createdAt: row.created_at?.toISOString?.() ?? row.created_at
    }));
  }

  async personalStats(userId, { recentLimit = 10 } = {}) {
    const activeFilter = `s.user_id = $1 AND u.status <> 'deleted'`;
    // Las consultas leen la misma foto de la base de datos (REPEATABLE READ): si entra una partida
    // a mitad, no aparece en unas cifras sí y en otras no.
    const client = await this.pool.connect();
    let totals;
    let recent;
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      // Totales y días jugados en una sola pasada: se agrupa primero por día (hora de España)
      // y luego se suman los grupos, en vez de recorrer el historial dos veces.
      totals = await client.query(
        `WITH per_day AS (
           SELECT TO_CHAR(s.created_at AT TIME ZONE 'Europe/Madrid', 'YYYY-MM-DD') AS day,
                  COUNT(*)::int AS matches,
                  SUM(s.kills)::bigint AS kills,
                  SUM(s.points)::bigint AS points,
                  MAX(s.points)::int AS best_points,
                  MAX(s.sector)::int AS max_sector,
                  SUM(s.duration_ms)::bigint AS duration_ms,
                  COUNT(*) FILTER (WHERE s.is_daily)::int AS daily_matches
           FROM scores s JOIN users u ON u.id = s.user_id
           WHERE ${activeFilter}
           GROUP BY 1
         )
         SELECT COALESCE(SUM(matches), 0)::int AS matches_played,
                COALESCE(SUM(kills), 0)::bigint AS total_kills,
                COALESCE(SUM(points), 0)::bigint AS total_points,
                COALESCE(MAX(best_points), 0)::int AS best_points,
                COALESCE(MAX(max_sector), 0)::int AS max_sector,
                COALESCE(SUM(duration_ms), 0)::bigint AS total_duration_ms,
                COALESCE(SUM(daily_matches), 0)::int AS daily_matches,
                COALESCE(ARRAY_AGG(day ORDER BY day), '{}') AS played_days
         FROM per_day`,
        [userId]
      );
      // Usa el índice (user_id, created_at DESC): no hace falta ordenar todo el historial del jugador
      recent = await client.query(
        `SELECT s.points, s.kills, s.sector, s.is_daily, s.created_at
         FROM scores s JOIN users u ON u.id = s.user_id
         WHERE ${activeFilter}
         ORDER BY s.created_at DESC
         LIMIT $2`,
        [userId, recentLimit]
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    const row = totals.rows[0] || {};
    return {
      matchesPlayed: row.matches_played || 0,
      totalKills: Number(row.total_kills || 0),
      totalPoints: Number(row.total_points || 0),
      bestPoints: row.best_points || 0,
      maxSector: row.max_sector || 0,
      totalDurationMs: Number(row.total_duration_ms || 0),
      dailyMatches: row.daily_matches || 0,
      playedDays: row.played_days || [],
      recent: recent.rows.reverse().map((r) => ({
        points: r.points,
        kills: r.kills,
        sector: r.sector || 1,
        isDaily: Boolean(r.is_daily),
        createdAt: r.created_at?.toISOString?.() ?? r.created_at
      }))
    };
  }

  async stats() {
    const { rows } = await this.pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM scores s JOIN users u ON u.id = s.user_id WHERE u.status <> 'deleted') AS matches_played,
         (SELECT COALESCE(SUM(s.kills), 0)::int FROM scores s JOIN users u ON u.id = s.user_id WHERE u.status <> 'deleted') AS total_kills,
         (SELECT COALESCE(MAX(s.sector), 0)::int FROM scores s JOIN users u ON u.id = s.user_id WHERE u.status <> 'deleted') AS max_sector,
         (SELECT COUNT(*)::int FROM users WHERE status <> 'deleted') AS registered_players`
    );
    const row = rows[0] || {};
    return {
      matchesPlayed: row.matches_played || 0,
      totalKills: row.total_kills || 0,
      maxSector: row.max_sector || 0,
      registeredPlayers: row.registered_players || 0
    };
  }
}
