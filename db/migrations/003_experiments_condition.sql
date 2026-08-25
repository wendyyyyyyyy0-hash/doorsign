alter table experiments
  add column if not exists condition_code text not null default 'adhoc',
  add column if not exists trial_index integer not null default 0;

create index if not exists experiments_condition_idx on experiments (condition_code, trial_index);
