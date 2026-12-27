-- 플레이어마다 섬 하나: 골드, 가방, 어항, 도감, 낚싯대를 data(JSON)에 담는다.
-- conn: 지금 접속한 연결의 번호. 저장할 때마다 확인해서, 두 기기가 동시에 저장해 골드나 물고기가 복사되는 일을 막는다.
CREATE TABLE islands (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  conn TEXT NOT NULL,
  room TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
