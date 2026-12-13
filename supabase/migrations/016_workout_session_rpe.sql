-- Migration 016: Add overall workout Session RPE (1-10 scale) to workouts table

alter table public.workouts
  add column if not exists session_rpe smallint;

alter table public.workouts
  drop constraint if exists workouts_session_rpe_check;

alter table public.workouts
  add constraint workouts_session_rpe_check
  check (session_rpe is null or (session_rpe >= 1 and session_rpe <= 10));
