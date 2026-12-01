import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AgentNode,
  AgentRuntime,
  AgentStatus,
  DepartmentId,
  FeedEvent,
  HumanQuestion,
} from '../shared/types.ts';

const DB_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'escricraft.db');

export class OfficeDatabase {
  private db: DatabaseSync;

  constructor() {
    fs.mkdirSync(DB_DIR, { recursive: true });
    this.db = new DatabaseSync(DB_PATH);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS agents_state (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        current_task TEXT NOT NULL,
        last_tool TEXT,
        session_id TEXT,
        tokens_used INTEGER NOT NULL DEFAULT 0,
        tasks_completed INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS feed_events (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        department TEXT NOT NULL,
        runtime TEXT NOT NULL,
        status TEXT NOT NULL,
        message TEXT NOT NULL,
        tool TEXT,
        timestamp INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS human_questions (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        department TEXT NOT NULL,
        runtime TEXT NOT NULL,
        question TEXT NOT NULL,
        context TEXT,
        status TEXT NOT NULL,
        answer TEXT,
        created_at INTEGER NOT NULL,
        answered_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_feed_ts ON feed_events(timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_questions_created ON human_questions(created_at DESC);
    `);
  }

  loadAgentStates(): Map<string, Partial<AgentNode>> {
    const rows = this.db.prepare('SELECT * FROM agents_state').all() as Array<{
      id: string;
      status: AgentStatus;
      current_task: string;
      last_tool: string | null;
      session_id: string | null;
      tokens_used: number;
      tasks_completed: number;
      updated_at: number;
    }>;

    const map = new Map<string, Partial<AgentNode>>();
    for (const row of rows) {
      map.set(row.id, {
        status: row.status,
        currentTask: row.current_task,
        lastTool: row.last_tool ?? undefined,
        sessionId: row.session_id ?? undefined,
        tokensUsed: row.tokens_used,
        tasksCompleted: row.tasks_completed,
        updatedAt: row.updated_at,
      });
    }
    return map;
  }

  upsertAgentState(agent: AgentNode): void {
    this.db
      .prepare(`
        INSERT INTO agents_state (id, status, current_task, last_tool, session_id, tokens_used, tasks_completed, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          current_task = excluded.current_task,
          last_tool = excluded.last_tool,
          session_id = excluded.session_id,
          tokens_used = excluded.tokens_used,
          tasks_completed = excluded.tasks_completed,
          updated_at = excluded.updated_at
      `)
      .run(
        agent.id,
        agent.status,
        agent.currentTask,
        agent.lastTool ?? null,
        agent.sessionId ?? null,
        agent.tokensUsed,
        agent.tasksCompleted,
        agent.updatedAt,
      );
  }

  loadRecentFeed(limit = 80): FeedEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM feed_events ORDER BY timestamp DESC LIMIT ?')
      .all(limit) as Array<{
      id: string;
      agent_id: string;
      agent_name: string;
      department: DepartmentId;
      runtime: AgentRuntime;
      status: AgentStatus;
      message: string;
      tool: string | null;
      timestamp: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      agentId: r.agent_id,
      agentName: r.agent_name,
      department: r.department,
      runtime: r.runtime,
      status: r.status,
      message: r.message,
      tool: r.tool ?? undefined,
      timestamp: r.timestamp,
    }));
  }

  insertFeedEvent(evt: FeedEvent): void {
    this.db
      .prepare(`
        INSERT OR IGNORE INTO feed_events (id, agent_id, agent_name, department, runtime, status, message, tool, timestamp)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        evt.id,
        evt.agentId,
        evt.agentName,
        evt.department,
        evt.runtime,
        evt.status,
        evt.message,
        evt.tool ?? null,
        evt.timestamp,
      );
  }

  loadQuestions(limit = 40): HumanQuestion[] {
    const rows = this.db
      .prepare('SELECT * FROM human_questions ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Array<{
      id: string;
      agent_id: string;
      agent_name: string;
      department: DepartmentId;
      runtime: AgentRuntime;
      question: string;
      context: string | null;
      status: 'pending' | 'answered';
      answer: string | null;
      created_at: number;
      answered_at: number | null;
    }>;

    return rows.map((r) => ({
      id: r.id,
      agentId: r.agent_id,
      agentName: r.agent_name,
      department: r.department,
      runtime: r.runtime,
      question: r.question,
      context: r.context ?? undefined,
      status: r.status,
      answer: r.answer ?? undefined,
      createdAt: r.created_at,
      answeredAt: r.answered_at ?? undefined,
    }));
  }

  upsertQuestion(q: HumanQuestion): void {
    this.db
      .prepare(`
        INSERT INTO human_questions (id, agent_id, agent_name, department, runtime, question, context, status, answer, created_at, answered_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          answer = excluded.answer,
          answered_at = excluded.answered_at
      `)
      .run(
        q.id,
        q.agentId,
        q.agentName,
        q.department,
        q.runtime,
        q.question,
        q.context ?? null,
        q.status,
        q.answer ?? null,
        q.createdAt,
        q.answeredAt ?? null,
      );
  }
}
