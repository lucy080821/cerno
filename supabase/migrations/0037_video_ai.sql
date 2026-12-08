-- AI đọc lời thoại của video (speech-to-text) rồi viết caption/tiêu đề có hook (chạy SAU 0036).
-- Lời thoại + gợi ý AI nằm ở social_videos (chỉ service role ghi); cài đặt tự phân tích ở social_ai_prefs.
-- Key nhận dạng giọng nói (ElevenLabs) dùng chung bảng ai_user_keys với key viết caption (provider 'elevenlabs').

alter table public.ai_user_keys drop constraint if exists ai_user_keys_provider_check;
alter table public.ai_user_keys add constraint ai_user_keys_provider_check
  check (provider in ('anthropic', 'openai', 'openai_compatible', 'elevenlabs'));

alter table public.social_videos
  add column if not exists transcript jsonb,
  add column if not exists ai_draft jsonb,
  add column if not exists analysis_status text not null default 'none'
    check (analysis_status in ('none', 'running', 'done', 'no_speech', 'failed')),
  add column if not exists analysis_error text check (analysis_error is null or length(analysis_error) <= 300),
  add column if not exists analysis_started_at timestamptz,
  add column if not exists analyzed_at timestamptz;

-- Người dùng KHÔNG ghi trực tiếp các cột mới (grant update ở 0036 chỉ gồm title, note, tags, updated_at).

create table if not exists public.social_ai_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  auto_analyze boolean not null default false,
  language text not null default 'auto' check (language in ('auto', 'vi', 'en')),
  updated_at timestamptz not null default now()
);
alter table public.social_ai_prefs enable row level security;
create policy sap_read on public.social_ai_prefs for select using (user_id = auth.uid());
revoke all on public.social_ai_prefs from anon, authenticated;
grant select on public.social_ai_prefs to authenticated;
