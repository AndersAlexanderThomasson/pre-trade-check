create table if not exists settings (
  owner_key text primary key,
  ppg_duration_s integer not null default 45,
  voice_duration_s integer not null default 20,
  updated_at timestamptz not null default now()
);

create table if not exists baselines (
  id text primary key,
  owner_key text not null,
  kind text not null,
  hr_bpm double precision,
  rmssd_ms double precision,
  sdnn_ms double precision,
  signal_quality text,
  pitch_hz double precision,
  voiced_ratio double precision,
  pause_ratio double precision,
  pause_count integer,
  speaking_pace double precision,
  reaction_median_ms double precision,
  reaction_sd_ms double precision,
  nogo_errors integer,
  duration_s double precision,
  created_at timestamptz not null default now()
);

create index if not exists baselines_owner_idx on baselines (owner_key, created_at desc);

create table if not exists checkins (
  id text primary key,
  owner_key text not null,
  status text not null default 'open',
  ticker text not null,
  direction text not null,
  setup_type text,
  caffeine boolean,
  sleep_quality integer,
  calm_focus integer,
  rationale text,
  ppg_skipped boolean not null default false,
  ppg_manual boolean not null default false,
  hr_bpm double precision,
  rmssd_ms double precision,
  sdnn_ms double precision,
  signal_quality text,
  ppg_duration_s double precision,
  voice_skipped boolean not null default false,
  pitch_hz double precision,
  pitch_deviation_pct double precision,
  voiced_ratio double precision,
  pause_count integer,
  pause_ratio double precision,
  speaking_pace double precision,
  voice_duration_s double precision,
  reaction_skipped boolean not null default false,
  reaction_median_ms double precision,
  reaction_sd_ms double precision,
  nogo_errors integer,
  go_misses integer,
  trial_count integer,
  ampel text,
  ampel_phase text,
  ampel_breakdown jsonb,
  outcome text,
  r_multiple double precision,
  pnl double precision,
  rule_adherence text,
  tags jsonb,
  reflection text,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists checkins_owner_idx on checkins (owner_key, created_at desc);
create index if not exists checkins_owner_status_idx on checkins (owner_key, status);
