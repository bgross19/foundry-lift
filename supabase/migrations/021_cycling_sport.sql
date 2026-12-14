-- Allow 'bike' (cycling) as a valid sport on planned_workouts
alter table public.planned_workouts
  drop constraint if exists planned_workouts_sport_check;

alter table public.planned_workouts
  add constraint planned_workouts_sport_check
  check (sport in ('run', 'bike', 'strength', 'mobility', 'physical_therapy'));
