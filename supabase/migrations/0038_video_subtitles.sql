-- Phụ đề in vào video (chạy SAU 0037).
-- `subtitles`: các dòng phụ đề người dùng đã chỉnh + kiểu chữ ({v:1, segments:[{s,e,t}], style:{...}}).
-- `subtitled_path`: bản video đã in phụ đề (tạo ở trình duyệt bằng ffmpeg.wasm, tải thẳng lên bucket social-videos);
-- video gốc giữ nguyên, từng bài chọn dùng bản nào bằng options.useSubtitled.
alter table public.social_videos
  add column if not exists subtitles jsonb,
  add column if not exists subtitled_path text check (subtitled_path is null or length(subtitled_path) <= 300),
  add column if not exists subtitled_size bigint check (subtitled_size is null or subtitled_size >= 0),
  add column if not exists subtitled_at timestamptz;
