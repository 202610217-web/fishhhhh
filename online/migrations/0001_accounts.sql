-- 계정: 아이디와 비밀번호 해시만 저장한다 (원문 비밀번호는 어디에도 남기지 않는다)
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,      -- 대소문자를 구분하지 않는 비교용
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  algo TEXT NOT NULL,                 -- 나중에 방식을 바꿔도 옛 계정을 알아볼 수 있게
  created_at INTEGER NOT NULL
);
-- 로그인 상태: 쿠키 값 자체가 아니라 그 해시만 저장한다
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id, expires_at);
