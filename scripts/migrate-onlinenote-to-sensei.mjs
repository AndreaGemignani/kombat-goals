#!/usr/bin/env node
// ============================================================================
// SURGICAL ONE-SHOT MIGRATION: OnlineNote (Supabase) -> Kombat Goals (Neon)
// Exclusively migrates the owner's Kompai profile, daily_tasks, prompts,
// telegram_updates, and shared_notes ONLY into the `sensei` user account!
//
// Usage (PowerShell):
//   $env:TARGET_DATABASE_URL = "postgres://...neon..."
//   # Option A (Supabase REST + Service Role Key):
//   $env:SOURCE_SUPABASE_URL = "https://ivrrkjatjnljqhzwajan.supabase.co"
//   $env:SOURCE_SUPABASE_SERVICE_KEY = "sb_secret_..."
//   # Option B (Direct Supabase Postgres URL):
//   # $env:SOURCE_SUPABASE_DB_URL = "postgres://..."
//
//   node scripts/migrate-onlinenote-to-sensei.mjs           # DRY RUN (safe, writes nothing)
//   node scripts/migrate-onlinenote-to-sensei.mjs --apply   # APPLY MIGRATION
// ============================================================================

import pg from 'pg';

const { Pool } = pg;

const APPLY = process.argv.includes('--apply');
const TARGET_USER_QUERY = (process.env.TARGET_USERNAME || 'sensei').trim();
const TARGET_DB_URL = (process.env.TARGET_DATABASE_URL || process.env.DATABASE_URL || '').trim();
const SOURCE_DB_URL = (process.env.SOURCE_SUPABASE_DB_URL || '').trim();
const SOURCE_SB_URL = (process.env.SOURCE_SUPABASE_URL || 'https://ivrrkjatjnljqhzwajan.supabase.co')
  .trim()
  .replace(/\/+$/, '');
const SOURCE_SB_KEY = (
  process.env.SOURCE_SUPABASE_SERVICE_KEY ||
  process.env.SB_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  ''
).trim();
const FILTER_OWNER_ID = (process.env.SOURCE_OWNER_ID || '').trim();
const FILTER_CHAT_ID = (process.env.SOURCE_TELEGRAM_CHAT_ID || '').trim();

if (!TARGET_DB_URL || !/^postgres(ql)?:\/\//i.test(TARGET_DB_URL)) {
  console.error('❌ Imposta TARGET_DATABASE_URL (o DATABASE_URL) con la connection string Neon PostgreSQL.');
  process.exit(1);
}

if (!SOURCE_DB_URL && !SOURCE_SB_KEY) {
  console.error(
    '❌ Imposta SOURCE_SUPABASE_SERVICE_KEY (con SOURCE_SUPABASE_URL) oppure SOURCE_SUPABASE_DB_URL.'
  );
  process.exit(1);
}

async function fetchFromSupabaseRest(table, query = 'select=*') {
  const res = await fetch(`${SOURCE_SB_URL}/rest/v1/${table}?${query}`, {
    headers: {
      apikey: SOURCE_SB_KEY,
      Authorization: `Bearer ${SOURCE_SB_KEY}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Supabase REST ${table} failed [${res.status}]: ${await res.text()}`);
  }
  return res.json();
}

async function readSourceData() {
  if (SOURCE_DB_URL) {
    const srcPool = new Pool({
      connectionString: SOURCE_DB_URL,
      ssl: { rejectUnauthorized: false },
    });
    try {
      const [owners, tasks, prompts, updates, shared] = await Promise.all([
        srcPool.query('SELECT * FROM public.task_owners ORDER BY created_at ASC'),
        srcPool.query('SELECT * FROM public.daily_tasks ORDER BY task_date ASC, created_at ASC'),
        srcPool.query('SELECT * FROM public.telegram_prompts ORDER BY created_at DESC LIMIT 200'),
        srcPool.query('SELECT * FROM public.telegram_updates ORDER BY update_id DESC LIMIT 500'),
        srcPool.query('SELECT * FROM public.shared_notes ORDER BY created_at ASC'),
      ]);
      return {
        owners: owners.rows,
        tasks: tasks.rows,
        prompts: prompts.rows,
        updates: updates.rows,
        shared: shared.rows,
      };
    } finally {
      await srcPool.end();
    }
  }

  const [owners, tasks, prompts, updates, shared] = await Promise.all([
    fetchFromSupabaseRest('task_owners', 'select=*&order=created_at.asc'),
    fetchFromSupabaseRest('daily_tasks', 'select=*&order=task_date.asc,created_at.asc'),
    fetchFromSupabaseRest('telegram_prompts', 'select=*&order=created_at.desc&limit=200'),
    fetchFromSupabaseRest('telegram_updates', 'select=*&order=update_id.desc&limit=500'),
    fetchFromSupabaseRest('shared_notes', 'select=*&order=created_at.asc'),
  ]);
  return { owners, tasks, prompts, updates, shared };
}

function normDueTime(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  return s.length >= 5 ? s.slice(0, 5) : null;
}

function normIso(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? String(raw) : d.toISOString();
}

async function main() {
  console.log(`\n=== MIGRAZIONE CHIRURGICA ONLINENOTE -> KOMBAT GOALS (${APPLY ? 'APPLY' : 'DRY-RUN'}) ===\n`);

  const targetPool = new Pool({
    connectionString: TARGET_DB_URL,
    ssl: { rejectUnauthorized: false },
  });

  try {
    // 1. Verify EXACTLY ONE target user (`sensei`) on Neon DB
    const userRes = await targetPool.query(
      `SELECT id, username, display_name, notes_unlocked
       FROM users
       WHERE is_bot = 0 AND (LOWER(username) = LOWER($1) OR LOWER(display_name) = LOWER($1))`,
      [TARGET_USER_QUERY]
    );

    if (userRes.rows.length !== 1) {
      console.error(
        `❌ Trovati ${userRes.rows.length} utenti corrispondenti a "${TARGET_USER_QUERY}" su Neon (atteso esattamente 1):`,
        userRes.rows
      );
      process.exit(1);
    }

    const sensei = userRes.rows[0];
    console.log(
      `✅ Account target confermato: id=${sensei.id}, username="${sensei.username}", display_name="${sensei.display_name}", notes_unlocked=${sensei.notes_unlocked}`
    );

    // 2. Read source data from Supabase
    const src = await readSourceData();
    console.log(
      `📦 Sorgente Supabase: ${src.owners.length} task_owners, ${src.tasks.length} daily_tasks, ${src.prompts.length} prompts, ${src.updates.length} updates, ${src.shared.length} shared_notes`
    );

    // 3. Pick ONLY the owner's linked profile
    let candidates = src.owners;
    if (FILTER_OWNER_ID) {
      candidates = candidates.filter((o) => String(o.id) === FILTER_OWNER_ID);
    } else if (FILTER_CHAT_ID) {
      candidates = candidates.filter((o) => String(o.telegram_chat_id) === FILTER_CHAT_ID);
    } else {
      const linked = candidates.filter((o) => o.telegram_chat_id !== null && o.telegram_chat_id !== undefined);
      if (linked.length === 1) candidates = linked;
    }

    if (candidates.length !== 1) {
      console.error(
        '❌ Impossibile selezionare univocamente il tuo task_owner su Supabase. Specifica SOURCE_OWNER_ID o SOURCE_TELEGRAM_CHAT_ID tra questi:'
      );
      for (const o of src.owners) {
        const cnt = src.tasks.filter((t) => t.owner_id === o.id).length;
        console.error(
          `   - id=${o.id} | telegram_chat_id=${o.telegram_chat_id} | @${o.telegram_username || '-'} | tasks=${cnt}`
        );
      }
      process.exit(1);
    }

    const owner = candidates[0];
    const myTasks = src.tasks.filter((t) => t.owner_id === owner.id);
    const myTaskIds = new Set(myTasks.map((t) => t.id));
    const myPrompts = src.prompts.filter((p) => myTaskIds.has(p.task_id));

    console.log(
      `🎯 Owner sorgente selezionato: id=${owner.id}, telegram_chat_id=${owner.telegram_chat_id}, @${owner.telegram_username || '-'}, tz=${owner.timezone}`
    );
    console.log(
      `   -> Da migrare SOLO su user_id=${sensei.id} (${sensei.username}): ${myTasks.length} task, ${myPrompts.length} prompts, ${src.updates.length} telegram_updates, ${src.shared.length} shared_notes`
    );

    if (!APPLY) {
      console.log('\nℹ️ DRY-RUN completato: nessuna scrittura effettuata su Neon.');
      console.log('   Se tutto corrisponde, rilancia con: node scripts/migrate-onlinenote-to-sensei.mjs --apply\n');
      return;
    }

    // 4. Apply inside a single transaction
    const client = await targetPool.connect();
    try {
      await client.query('BEGIN');

      // Unlock OnlineNote ONLY for sensei
      await client.query('UPDATE users SET notes_unlocked = 1 WHERE id = $1', [sensei.id]);

      // Upsert Kompai profile ONLY for sensei
      await client.query(
        `INSERT INTO kompai_profiles (user_id, pair_code, telegram_chat_id, telegram_username, timezone, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id) DO UPDATE SET
           pair_code = EXCLUDED.pair_code,
           telegram_chat_id = EXCLUDED.telegram_chat_id,
           telegram_username = EXCLUDED.telegram_username,
           timezone = EXCLUDED.timezone`,
        [
          sensei.id,
          owner.pair_code,
          owner.telegram_chat_id ?? null,
          owner.telegram_username ?? null,
          owner.timezone || 'Europe/Rome',
          normIso(owner.created_at) || new Date().toISOString(),
        ]
      );

      for (const t of myTasks) {
        await client.query(
          `INSERT INTO daily_tasks (
             id, user_id, task_date, title, due_time, completed, completed_at,
             reminded_at, snoozed_until, position, created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (id) DO NOTHING`,
          [
            t.id,
            sensei.id,
            String(t.task_date).slice(0, 10),
            String(t.title),
            normDueTime(t.due_time),
            t.completed ? 1 : 0,
            normIso(t.completed_at),
            normIso(t.reminded_at),
            normIso(t.snoozed_until),
            Number(t.position || 0),
            normIso(t.created_at) || new Date().toISOString(),
            normIso(t.updated_at) || new Date().toISOString(),
          ]
        );
      }

      for (const p of myPrompts) {
        await client.query(
          `INSERT INTO telegram_prompts (id, user_id, chat_id, task_id, message_id, answered, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (id) DO NOTHING`,
          [
            p.id,
            sensei.id,
            p.chat_id,
            p.task_id,
            p.message_id ?? null,
            p.answered ? 1 : 0,
            normIso(p.created_at) || new Date().toISOString(),
          ]
        );
      }

      for (const u of src.updates) {
        await client.query(
          `INSERT INTO telegram_updates (update_id, created_at)
           VALUES ($1, $2)
           ON CONFLICT (update_id) DO NOTHING`,
          [u.update_id, normIso(u.created_at) || new Date().toISOString()]
        );
      }

      for (const s of src.shared) {
        await client.query(
          `INSERT INTO shared_notes (
             id, owner_user_id, token_hash, owner_secret_hash, title, content_json, version, is_snapshot, created_at, updated_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9)
           ON CONFLICT (token_hash) DO NOTHING`,
          [
            s.id,
            sensei.id,
            s.token_hash,
            s.owner_secret_hash,
            String(s.title || ''),
            typeof s.content_json === 'string' ? s.content_json : JSON.stringify(s.content_json),
            Number(s.version || 1),
            normIso(s.created_at) || new Date().toISOString(),
            normIso(s.updated_at) || new Date().toISOString(),
          ]
        );
      }

      await client.query('COMMIT');
      console.log('\n🎉 MIGRAZIONE COMPLETATA CON SUCCESSO ESCLUSIVAMENTE SU `sensei`!');
      console.log('   Prossimi passi:');
      console.log('   1. Fai login su Kombat Goals come `sensei` -> Labs -> OnlineNote (già sbloccato!).');
      console.log('   2. Importa le tue note private dal browser usando "Importa backup da OnlineNote".');
      console.log('   3. Fai deploy di workers/kompai-worker, attiva il webhook e spegni il vecchio cron Supabase.\n');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } finally {
    await targetPool.end();
  }
}

main().catch((err) => {
  console.error('❌ Errore migrazione:', err);
  process.exit(1);
});
