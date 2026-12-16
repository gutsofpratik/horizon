use crate::api::{
    Intent, Memory, Message, Run, RunEvent, RunResult, RunStatus, Session, Skill, Workspace, now_ms,
};
use anyhow::{Context, Result, bail, ensure};
use fs2::FileExt;
use rusqlite::{Connection, OptionalExtension, Row, Transaction, params};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use std::{
    fs::{self, File, OpenOptions},
    path::{Path, PathBuf},
    sync::Mutex,
};
use uuid::Uuid;

pub struct Store {
    db: Mutex<Connection>,
    _lock: File,
}

#[derive(Debug)]
pub struct Edit {
    pub id: i64,
    pub run_id: String,
    pub root: PathBuf,
    pub path: String,
    pub before: Option<String>,
    pub after: String,
}

const SCHEMA: &str = "
CREATE TABLE workspace(id TEXT PRIMARY KEY, root TEXT NOT NULL UNIQUE);
CREATE TABLE session(id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspace(id), title TEXT NOT NULL, created_ms INTEGER NOT NULL);
CREATE TABLE runs(id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES session(id), intent TEXT NOT NULL, status TEXT NOT NULL, created_ms INTEGER NOT NULL, result TEXT);
CREATE TABLE message(id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES session(id), run_id TEXT NOT NULL REFERENCES runs(id), role TEXT NOT NULL, content TEXT NOT NULL);
CREATE INDEX message_session ON message(session_id,id);
CREATE TABLE event(run_id TEXT NOT NULL REFERENCES runs(id), sequence INTEGER NOT NULL, time_ms INTEGER NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(run_id,sequence));
CREATE TABLE edit(id INTEGER PRIMARY KEY, run_id TEXT NOT NULL REFERENCES runs(id), path TEXT NOT NULL, before_text TEXT, after_text TEXT NOT NULL, status TEXT NOT NULL);
CREATE INDEX edit_run ON edit(run_id,status,id);
CREATE TABLE memory(id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspace(id), text TEXT NOT NULL, source_path TEXT NOT NULL, source_hash TEXT NOT NULL, created_ms INTEGER NOT NULL, valid INTEGER NOT NULL);
CREATE INDEX memory_workspace ON memory(workspace_id,valid,created_ms);
CREATE TABLE skill(id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspace(id), source_path TEXT NOT NULL, source_hash TEXT NOT NULL, UNIQUE(workspace_id,source_path));";

const TOOL_SCHEMA:&str="
CREATE TABLE IF NOT EXISTS tool_state(run_id TEXT NOT NULL REFERENCES runs(id), kind TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(run_id,kind,key));
CREATE VIRTUAL TABLE IF NOT EXISTS memory_search USING fts5(text,source_path,content='memory',content_rowid='rowid');
CREATE TRIGGER IF NOT EXISTS memory_fts_insert AFTER INSERT ON memory BEGIN
  INSERT INTO memory_search(rowid,text,source_path) VALUES(new.rowid,new.text,new.source_path);
END;
CREATE TRIGGER IF NOT EXISTS memory_fts_delete AFTER DELETE ON memory BEGIN
  INSERT INTO memory_search(memory_search,rowid,text,source_path) VALUES('delete',old.rowid,old.text,old.source_path);
END;
INSERT INTO memory_search(memory_search) VALUES('rebuild');";

impl Store {
    pub fn open(dir: &Path) -> Result<Self> {
        fs::create_dir_all(dir)?;
        let lock = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(dir.join("harness.lock"))?;
        FileExt::try_lock_exclusive(&lock)
            .context("this harness state directory is already in use")?;
        let mut db = Connection::open(dir.join("harness.sqlite"))?;
        db.execute_batch(
            "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;",
        )?;
        match db.pragma_query_value(None, "user_version", |r| r.get::<_, u32>(0))? {
            0 => {
                let tx = db.transaction()?;
                tx.execute_batch(SCHEMA)?;
                tx.execute_batch(TOOL_SCHEMA)?;
                tx.pragma_update(None, "user_version", 2)?;
                tx.commit()?;
            }
            1 => {
                let tx = db.transaction()?;
                tx.execute_batch(TOOL_SCHEMA)?;
                tx.pragma_update(None, "user_version", 2)?;
                tx.commit()?;
            }
            2 => (),
            version => bail!("unsupported state schema {version}"),
        }
        Ok(Self {
            db: Mutex::new(db),
            _lock: lock,
        })
    }

    pub(crate) fn put_tool_state(
        &self,
        run_id: &str,
        kind: &str,
        key: &str,
        value: &Value,
    ) -> Result<()> {
        self.db.lock().unwrap().execute(
            "INSERT INTO tool_state VALUES(?1,?2,?3,?4) ON CONFLICT(run_id,kind,key) DO UPDATE SET value=excluded.value",
            params![run_id,kind,key,encode(value)?])?;
        Ok(())
    }

    pub(crate) fn tool_state(&self, run_id: &str, kind: &str) -> Result<Vec<Value>> {
        let db = self.db.lock().unwrap();
        let mut statement =
            db.prepare("SELECT value FROM tool_state WHERE run_id=?1 AND kind=?2 ORDER BY rowid")?;
        Ok(statement
            .query_map(params![run_id, kind], |row| decode(0, row.get(0)?))?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub(crate) fn search_memory_ids(
        &self,
        workspace_id: &str,
        words: &[String],
        limit: u32,
    ) -> Result<Vec<String>> {
        if words.is_empty() {
            return Ok(Vec::new());
        }
        let query = words
            .iter()
            .map(|word| format!("\"{}\"", word.replace('"', "\"\"")))
            .collect::<Vec<_>>()
            .join(" OR ");
        let db = self.db.lock().unwrap();
        let mut statement=db.prepare("SELECT m.id FROM memory_search f JOIN memory m ON m.rowid=f.rowid WHERE memory_search MATCH ?1 AND m.workspace_id=?2 AND m.valid=1 ORDER BY rank,m.created_ms DESC LIMIT ?3")?;
        Ok(statement
            .query_map(params![query, workspace_id, limit], |row| row.get(0))?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn workspace_open(&self, root: &Path) -> Result<Workspace> {
        let root = root.to_str().context("workspace path must be Unicode")?;
        let db = self.db.lock().unwrap();
        db.execute(
            "INSERT OR IGNORE INTO workspace (id,root) VALUES (?1,?2)",
            params![id(), root],
        )?;
        Ok(db.query_row(
            "SELECT id,root FROM workspace WHERE root=?1",
            [root],
            workspace_row,
        )?)
    }

    pub fn workspaces(&self) -> Result<Vec<Workspace>> {
        let db = self.db.lock().unwrap();
        let mut statement =
            db.prepare("SELECT id,root FROM workspace ORDER BY rowid DESC LIMIT 200")?;
        Ok(statement
            .query_map([], workspace_row)?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn workspace(&self, id: &str) -> Result<Workspace> {
        self.db
            .lock()
            .unwrap()
            .query_row(
                "SELECT id,root FROM workspace WHERE id=?1",
                [id],
                workspace_row,
            )
            .optional()?
            .context("workspace not found")
    }

    pub fn session_create(&self, workspace_id: &str, title: String) -> Result<Session> {
        let session = Session {
            id: id(),
            workspace_id: workspace_id.into(),
            title,
            created_ms: now_ms(),
        };
        self.db.lock().unwrap().execute(
            "INSERT INTO session VALUES(?1,?2,?3,?4)",
            params![
                session.id,
                session.workspace_id,
                session.title,
                session.created_ms
            ],
        )?;
        Ok(session)
    }

    pub fn session(&self, id: &str) -> Result<Session> {
        self.db
            .lock()
            .unwrap()
            .query_row(
                "SELECT id,workspace_id,title,created_ms FROM session WHERE id=?1",
                [id],
                session_row,
            )
            .optional()?
            .context("session not found")
    }

    pub fn sessions(&self, workspace_id: &str) -> Result<Vec<Session>> {
        let db = self.db.lock().unwrap();
        let mut statement = db.prepare("SELECT id,workspace_id,title,created_ms FROM session WHERE workspace_id=?1 ORDER BY created_ms DESC,id LIMIT 200")?;
        Ok(statement
            .query_map([workspace_id], session_row)?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn start(
        &self,
        session_id: String,
        intent: Intent,
        prompt: &str,
    ) -> Result<(Run, RunEvent)> {
        let run = Run {
            id: id(),
            session_id,
            intent,
            status: RunStatus::Running,
            created_ms: now_ms(),
            result: None,
        };
        let mut db = self.db.lock().unwrap();
        let tx = db.transaction()?;
        tx.execute(
            "INSERT INTO runs VALUES (?1,?2,?3,'running',?4,NULL)",
            params![run.id, run.session_id, encode(&intent)?, run.created_ms],
        )?;
        tx.execute(
            "INSERT INTO message(session_id,run_id,role,content) VALUES(?1,?2,'user',?3)",
            params![run.session_id, run.id, prompt],
        )?;
        let event = insert_event(&tx, &run.id, "run.started", json!({"intent": intent}))?;
        tx.commit()?;
        Ok((run, event))
    }

    pub fn run(&self, run_id: &str) -> Result<Run> {
        self.db
            .lock()
            .unwrap()
            .query_row(
                "SELECT id,session_id,intent,status,created_ms,result FROM runs WHERE id=?1",
                [run_id],
                run_row,
            )
            .optional()?
            .context("run not found")
    }

    pub fn runs(&self, session_id: &str) -> Result<Vec<Run>> {
        let db = self.db.lock().unwrap();
        let mut statement=db.prepare("SELECT id,session_id,intent,status,created_ms,result FROM runs WHERE session_id=?1 ORDER BY created_ms DESC,rowid DESC LIMIT 50")?;
        Ok(statement
            .query_map([session_id], run_row)?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn history(
        &self,
        session_id: &str,
        skip_run: Option<&str>,
    ) -> Result<Vec<(String, String)>> {
        let db = self.db.lock().unwrap();
        let mut statement = db.prepare("SELECT role,content FROM (SELECT id,role,content FROM message WHERE session_id=?1 AND (?2 IS NULL OR run_id<>?2) ORDER BY id DESC LIMIT 24) ORDER BY id")?;
        Ok(statement
            .query_map(params![session_id, skip_run], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn message_page(
        &self,
        session_id: &str,
        before: Option<u64>,
        limit: u32,
    ) -> Result<Vec<Message>> {
        let db = self.db.lock().unwrap();
        let mut statement=db.prepare("SELECT id,run_id,role,content FROM (SELECT id,run_id,role,content FROM message WHERE session_id=?1 AND (?2 IS NULL OR id<?2) ORDER BY id DESC LIMIT ?3) ORDER BY id")?;
        Ok(statement
            .query_map(params![session_id, before, limit], |r| {
                Ok(Message {
                    id: r.get(0)?,
                    run_id: r.get(1)?,
                    role: r.get(2)?,
                    content: r.get(3)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn finish(&self, run_id: &str, status: RunStatus, result: &RunResult) -> Result<RunEvent> {
        let mut db = self.db.lock().unwrap();
        let tx = db.transaction()?;
        ensure!(
            tx.execute(
                "UPDATE runs SET status=?2,result=?3 WHERE id=?1 AND status='running'",
                params![run_id, status.as_str(), encode(result)?]
            )? == 1,
            "run has already ended"
        );
        if !result.response.is_empty() {
            tx.execute("INSERT INTO message(session_id,run_id,role,content) SELECT session_id,id,'assistant',?2 FROM runs WHERE id=?1", params![run_id,result.response])?;
        }
        let event = insert_event(
            &tx,
            run_id,
            "run.finished",
            json!({"status": status, "reason": result.reason, "changed_files": result.changed_files}),
        )?;
        tx.commit()?;
        Ok(event)
    }

    pub fn event(&self, run_id: &str, kind: &str, data: Value) -> Result<RunEvent> {
        let mut db = self.db.lock().unwrap();
        let tx = db.transaction()?;
        let event = insert_event(&tx, run_id, kind, data)?;
        tx.commit()?;
        Ok(event)
    }

    pub fn events(&self, run_id: &str, after: u64, limit: u32) -> Result<Vec<RunEvent>> {
        let db = self.db.lock().unwrap();
        let mut statement = db.prepare("SELECT sequence,time_ms,kind,data FROM event WHERE run_id=?1 AND sequence>?2 ORDER BY sequence LIMIT ?3")?;
        Ok(statement
            .query_map(params![run_id, after, limit], |r| {
                Ok(RunEvent {
                    run_id: run_id.into(),
                    sequence: r.get(0)?,
                    time_ms: r.get(1)?,
                    kind: r.get(2)?,
                    data: decode(3, r.get(3)?)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn interrupted(&self) -> Result<Vec<String>> {
        let db = self.db.lock().unwrap();
        let mut statement =
            db.prepare("SELECT id FROM runs WHERE status='running' ORDER BY created_ms")?;
        Ok(statement
            .query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn stage_edit(
        &self,
        run_id: &str,
        path: &str,
        before: Option<&str>,
        after: &str,
    ) -> Result<i64> {
        let db = self.db.lock().unwrap();
        db.execute("INSERT INTO edit(run_id,path,before_text,after_text,status) VALUES (?1,?2,?3,?4,'pending')", params![run_id,path,before,after])?;
        Ok(db.last_insert_rowid())
    }

    pub fn settle_edit(&self, id: i64, status: &str) -> Result<()> {
        self.db.lock().unwrap().execute(
            "UPDATE edit SET status=?2 WHERE id=?1 AND status='pending'",
            params![id, status],
        )?;
        Ok(())
    }

    pub(crate) fn change_edit_status(&self, id: i64, previous: &str, status: &str) -> Result<()> {
        ensure!(
            self.db.lock().unwrap().execute(
                "UPDATE edit SET status=?3 WHERE id=?1 AND status=?2",
                params![id, previous, status]
            )? == 1,
            "edit journal changed"
        );
        Ok(())
    }

    pub(crate) fn reverting_edits(&self) -> Result<Vec<Edit>> {
        self.edits_where(None, "reverting")
    }

    pub fn pending_edits(&self) -> Result<Vec<Edit>> {
        self.edits_where(None, "pending")
    }

    pub fn applied_edits(&self, run_id: &str) -> Result<Vec<Edit>> {
        self.edits_where(Some(run_id), "applied")
    }

    fn edits_where(&self, run_id: Option<&str>, status: &str) -> Result<Vec<Edit>> {
        let db = self.db.lock().unwrap();
        let mut statement = db.prepare("SELECT e.id,e.run_id,w.root,e.path,e.before_text,e.after_text FROM edit e JOIN runs r ON r.id=e.run_id JOIN session s ON s.id=r.session_id JOIN workspace w ON w.id=s.workspace_id WHERE (?1 IS NULL OR e.run_id=?1) AND e.status=?2 ORDER BY e.id")?;
        Ok(statement
            .query_map(params![run_id, status], |r| {
                Ok(Edit {
                    id: r.get(0)?,
                    run_id: r.get(1)?,
                    root: PathBuf::from(r.get::<_, String>(2)?),
                    path: r.get(3)?,
                    before: r.get(4)?,
                    after: r.get(5)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub fn insert_memory(
        &self,
        workspace_id: &str,
        text: String,
        path: String,
        hash: String,
    ) -> Result<Memory> {
        let memory = Memory {
            id: id(),
            workspace_id: workspace_id.into(),
            text,
            source_path: path,
            source_hash: hash,
            created_ms: now_ms(),
            valid: true,
        };
        self.db.lock().unwrap().execute(
            "INSERT INTO memory VALUES(?1,?2,?3,?4,?5,?6,1)",
            params![
                memory.id,
                memory.workspace_id,
                memory.text,
                memory.source_path,
                memory.source_hash,
                memory.created_ms
            ],
        )?;
        Ok(memory)
    }

    pub fn memories(&self, workspace_id: &str) -> Result<Vec<Memory>> {
        let db = self.db.lock().unwrap();
        let mut statement = db.prepare("SELECT id,workspace_id,text,source_path,source_hash,created_ms,valid FROM memory WHERE workspace_id=?1 ORDER BY created_ms DESC LIMIT 100")?;
        Ok(statement
            .query_map([workspace_id], |r| {
                Ok(Memory {
                    id: r.get(0)?,
                    workspace_id: r.get(1)?,
                    text: r.get(2)?,
                    source_path: r.get(3)?,
                    source_hash: r.get(4)?,
                    created_ms: r.get(5)?,
                    valid: r.get(6)?,
                })
            })?
            .collect::<rusqlite::Result<_>>()?)
    }

    pub(crate) fn invalidate_workspace_memory(&self, workspace_id: &str, id: &str) -> Result<bool> {
        Ok(self.db.lock().unwrap().execute(
            "UPDATE memory SET valid=0 WHERE id=?1 AND workspace_id=?2 AND valid=1",
            params![id, workspace_id],
        )? == 1)
    }

    pub fn invalidate_memory(&self, id: &str) -> Result<()> {
        self.db
            .lock()
            .unwrap()
            .execute("UPDATE memory SET valid=0 WHERE id=?1", [id])?;
        Ok(())
    }

    pub fn delete_memory(&self, workspace_id: &str, id: &str) -> Result<bool> {
        Ok(self.db.lock().unwrap().execute(
            "DELETE FROM memory WHERE workspace_id=?1 AND id=?2",
            params![workspace_id, id],
        )? == 1)
    }

    pub fn install_skill(&self, workspace_id: &str, path: String, hash: String) -> Result<Skill> {
        let db = self.db.lock().unwrap();
        db.execute("INSERT INTO skill VALUES(?1,?2,?3,?4) ON CONFLICT(workspace_id,source_path) DO UPDATE SET source_hash=excluded.source_hash",
            params![id(),workspace_id,path,hash])?;
        Ok(db.query_row("SELECT id,workspace_id,source_path,source_hash FROM skill WHERE workspace_id=?1 AND source_path=?2",
            params![workspace_id,path],skill_row)?)
    }

    pub fn skills(&self, workspace_id: &str) -> Result<Vec<Skill>> {
        let db = self.db.lock().unwrap();
        let mut statement = db.prepare("SELECT id,workspace_id,source_path,source_hash FROM skill WHERE workspace_id=?1 ORDER BY source_path")?;
        Ok(statement
            .query_map([workspace_id], skill_row)?
            .collect::<rusqlite::Result<_>>()?)
    }
}

fn insert_event(tx: &Transaction<'_>, run_id: &str, kind: &str, data: Value) -> Result<RunEvent> {
    let time_ms = now_ms();
    let sequence = tx.query_row("INSERT INTO event(run_id,sequence,time_ms,kind,data) VALUES(?1,(SELECT COALESCE(MAX(sequence),0)+1 FROM event WHERE run_id=?1),?2,?3,?4) RETURNING sequence",
        params![run_id,time_ms,kind,encode(&data)?], |r| r.get(0))?;
    Ok(RunEvent {
        run_id: run_id.into(),
        sequence,
        time_ms,
        kind: kind.into(),
        data,
    })
}

fn run_row(row: &Row<'_>) -> rusqlite::Result<Run> {
    let status: String = row.get(3)?;
    let result: Option<String> = row.get(5)?;
    Ok(Run {
        id: row.get(0)?,
        session_id: row.get(1)?,
        intent: decode(2, row.get(2)?)?,
        status: decode(3, format!("\"{status}\""))?,
        created_ms: row.get(4)?,
        result: result.map(|value| decode(5, value)).transpose()?,
    })
}

fn workspace_row(r: &Row<'_>) -> rusqlite::Result<Workspace> {
    Ok(Workspace {
        id: r.get(0)?,
        root: PathBuf::from(r.get::<_, String>(1)?),
    })
}

fn session_row(r: &Row<'_>) -> rusqlite::Result<Session> {
    Ok(Session {
        id: r.get(0)?,
        workspace_id: r.get(1)?,
        title: r.get(2)?,
        created_ms: r.get(3)?,
    })
}

fn skill_row(r: &Row<'_>) -> rusqlite::Result<Skill> {
    Ok(Skill {
        id: r.get(0)?,
        workspace_id: r.get(1)?,
        source_path: r.get(2)?,
        source_hash: r.get(3)?,
    })
}

fn encode(value: &impl Serialize) -> Result<String> {
    Ok(serde_json::to_string(value)?)
}

fn decode<T: DeserializeOwned>(column: usize, value: String) -> rusqlite::Result<T> {
    serde_json::from_str(&value).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(
            column,
            rusqlite::types::Type::Text,
            Box::new(error),
        )
    })
}

pub(crate) fn id() -> String {
    Uuid::new_v4().to_string()
}

#[cfg(test)]
#[test]
fn version_one_database_migrates_to_search_and_tool_state() {
    let folder = tempfile::tempdir().unwrap();
    let state = folder.path().join("state");
    let workspace = folder.path().join("workspace");
    fs::create_dir_all(&state).unwrap();
    fs::create_dir_all(&workspace).unwrap();
    {
        let db = Connection::open(state.join("harness.sqlite")).unwrap();
        db.execute_batch(SCHEMA).unwrap();
        db.pragma_update(None, "user_version", 1).unwrap();
        db.execute(
            "INSERT INTO workspace VALUES('ws',?1)",
            [workspace.to_str().unwrap()],
        )
        .unwrap();
        db.execute("INSERT INTO memory VALUES('legacy','ws','Find invoice details','invoice.ts','hash',1,1)",[]).unwrap();
    }
    let store = Store::open(&state).unwrap();
    assert_eq!(
        store
            .search_memory_ids("ws", &["invoice".into()], 10)
            .unwrap(),
        ["legacy"]
    );
    let session = store.session_create("ws", "fixture".into()).unwrap();
    let (run, _) = store.start(session.id, Intent::Inspect, "hello").unwrap();
    store
        .put_tool_state(&run.id, "task", "item", &json!({"status":"pending"}))
        .unwrap();
    drop(store);
    let reopened = Store::open(&state).unwrap();
    assert_eq!(
        reopened.tool_state(&run.id, "task").unwrap(),
        vec![json!({"status":"pending"})]
    );
}
