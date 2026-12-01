import { INITIAL_AGENTS } from '../shared/officeLayout.ts';
import type {
  AgentNode,
  AgentStatus,
  FeedEvent,
  HumanQuestion,
  IncomingHookPayload,
  OfficeSnapshot,
} from '../shared/types.ts';
import { OfficeDatabase } from './db.ts';

const MAX_FEED = 80;

export class OfficeStore {
  private db = new OfficeDatabase();
  private agents = new Map<string, AgentNode>();
  private feed: FeedEvent[] = [];
  private questions: HumanQuestion[] = [];
  private simulatorRunning = true;
  private watchedSources = {
    claudeCode: false,
    geminiCli: false,
    codex: false,
    antigravity: false,
  };
  private listeners = new Set<() => void>();
  private answerWaiters = new Map<string, Set<(q: HumanQuestion) => void>>();

  constructor() {
    const savedStates = this.db.loadAgentStates();
    for (const agent of INITIAL_AGENTS) {
      const saved = savedStates.get(agent.id);
      const hydrated = saved ? { ...agent, ...saved } : { ...agent };
      this.agents.set(agent.id, hydrated);
      if (!saved) this.db.upsertAgentState(hydrated);
    }

    const savedFeed = this.db.loadRecentFeed(MAX_FEED);
    const savedQuestions = this.db.loadQuestions(40);
    const now = Date.now();

    if (savedQuestions.length > 0) {
      this.questions = savedQuestions;
    } else {
      this.questions = [
        {
          id: 'q-init-1',
          agentId: 'devops-cloud',
          agentName: 'DevOps Cloud',
          department: 'tech',
          runtime: 'codex',
          question: 'Posso expor o servidor WebSocket na porta 4321 para receber hooks locais?',
          context: 'Bash: lsof -i :4321 | PermissionRequest',
          status: 'pending',
          createdAt: now - 45_000,
        },
        {
          id: 'q-init-2',
          agentId: 'closer-crm',
          agentName: 'Closer CRM',
          department: 'comercial',
          runtime: 'gemini-cli',
          question: 'Cliente pediu 15% de desconto no plano anual Enterprise. Aprovar proposta?',
          context: 'Proposta #408 — Ticket R$ 14.400/ano',
          status: 'pending',
          createdAt: now - 18_000,
        },
      ];
      for (const q of this.questions) this.db.upsertQuestion(q);
    }

    if (savedFeed.length > 0) {
      this.feed = savedFeed;
    } else {
      this.feed = [
        {
          id: 'f-init-1',
          agentId: 'global-master',
          agentName: 'Global Master',
          department: 'diretoria',
          runtime: 'antigravity',
          status: 'working',
          message: 'Orquestrando malha de 24 agentes em 6 departamentos',
          tool: 'swarm',
          timestamp: now - 60_000,
        },
        {
          id: 'f-init-2',
          agentId: 'claude-backend-1',
          agentName: 'Claude Core',
          department: 'tech',
          runtime: 'claude-code',
          status: 'working',
          message: 'Editando server/index.ts (WebSocket Event Bus)',
          tool: 'Edit',
          timestamp: now - 32_000,
        },
      ];
      for (const f of this.feed) this.db.insertFeedEvent(f);
    }
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  setWatchedSources(sources: Partial<OfficeSnapshot['watchedSources']>): void {
    this.watchedSources = { ...this.watchedSources, ...sources };
    this.emit();
  }

  isSimulatorRunning(): boolean {
    return this.simulatorRunning;
  }

  setSimulatorRunning(running: boolean): void {
    this.simulatorRunning = running;
    this.emit();
  }

  getSnapshot(): OfficeSnapshot {
    return {
      agents: Array.from(this.agents.values()),
      feed: this.feed,
      questions: this.questions,
      simulatorRunning: this.simulatorRunning,
      watchedSources: this.watchedSources,
    };
  }

  getQuestion(id: string): HumanQuestion | undefined {
    return this.questions.find((q) => q.id === id);
  }

  waitForAnswer(questionId: string, timeoutMs = 30_000): Promise<HumanQuestion | null> {
    const existing = this.getQuestion(questionId);
    if (!existing) return Promise.resolve(null);
    if (existing.status === 'answered') return Promise.resolve(existing);

    return new Promise((resolve) => {
      let waiters = this.answerWaiters.get(questionId);
      if (!waiters) {
        waiters = new Set();
        this.answerWaiters.set(questionId, waiters);
      }

      const onAnswer = (q: HumanQuestion) => {
        clearTimeout(timer);
        waiters?.delete(onAnswer);
        resolve(q);
      };

      const timer = setTimeout(() => {
        waiters?.delete(onAnswer);
        resolve(this.getQuestion(questionId) ?? null);
      }, Math.min(Math.max(timeoutMs, 1000), 120_000));

      waiters.add(onAnswer);
    });
  }

  applyHookEvent(payload: IncomingHookPayload): { agent: AgentNode; questionId?: string } {
    const now = Date.now();
    let target = payload.agentId ? this.agents.get(payload.agentId) : undefined;

    if (!target && payload.sessionId) {
      for (const agent of this.agents.values()) {
        if (agent.sessionId === payload.sessionId) {
          target = agent;
          break;
        }
      }
    }

    if (!target) {
      const candidates = Array.from(this.agents.values()).filter(
        (a) =>
          (!payload.department || a.department === payload.department) &&
          (!payload.runtime || a.runtime === payload.runtime) &&
          a.status === 'idle',
      );
      target = candidates[0];
    }

    if (!target) {
      const id = payload.agentId || `live-${payload.runtime || 'custom'}-${now.toString(36)}`;
      const count = this.agents.size;
      const col = count % 6;
      const row = Math.floor(count / 6);
      target = {
        id,
        name: payload.name || `Live ${(payload.runtime || 'Agent').toUpperCase()}`,
        role: payload.role || 'Sessão Local Ao Vivo',
        department: payload.department || 'tech',
        runtime: payload.runtime || 'claude-code',
        status: payload.status || 'working',
        deskPos: { x: -8 + col * 3.5, z: 14 + row * 3, rotY: 0 },
        currentTask: payload.task || 'Sessão conectada via hook',
        lastTool: payload.tool,
        sessionId: payload.sessionId,
        tokensUsed: 0,
        tasksCompleted: 0,
        updatedAt: now,
      };
      this.agents.set(id, target);
    }

    const nextStatus: AgentStatus = payload.question
      ? 'waiting_human'
      : payload.status || target.status;

    target.status = nextStatus;
    if (payload.task) target.currentTask = payload.task;
    if (payload.tool) target.lastTool = payload.tool;
    if (payload.sessionId) target.sessionId = payload.sessionId;
    if (payload.tokensDelta) target.tokensUsed += payload.tokensDelta;
    if (payload.completed) target.tasksCompleted += 1;
    target.updatedAt = now;
    this.db.upsertAgentState(target);

    const message = payload.question
      ? `Dúvida: ${payload.question}`
      : payload.task || `Status atualizado para ${nextStatus}`;

    this.pushFeed({
      id: `evt-${now}-${Math.random().toString(36).slice(2, 7)}`,
      agentId: target.id,
      agentName: target.name,
      department: target.department,
      runtime: target.runtime,
      status: target.status,
      message,
      tool: payload.tool,
      timestamp: now,
    });

    let questionId: string | undefined;
    if (payload.question) {
      questionId = `q-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const q: HumanQuestion = {
        id: questionId,
        agentId: target.id,
        agentName: target.name,
        department: target.department,
        runtime: target.runtime,
        question: payload.question,
        context: payload.tool ? `Tool: ${payload.tool}` : undefined,
        status: 'pending',
        createdAt: now,
      };
      this.questions.unshift(q);
      this.questions = this.questions.slice(0, 40);
      this.db.upsertQuestion(q);
    }

    this.emit();
    return { agent: target, questionId };
  }

  answerQuestion(questionId: string, answer: string): HumanQuestion | null {
    const q = this.questions.find((item) => item.id === questionId);
    if (!q) return null;

    const now = Date.now();
    q.status = 'answered';
    q.answer = answer;
    q.answeredAt = now;
    this.db.upsertQuestion(q);

    const agent = this.agents.get(q.agentId);
    if (agent) {
      agent.status = 'working';
      agent.currentTask = `Executando após resposta: "${answer.slice(0, 42)}"`;
      agent.updatedAt = now;
      this.db.upsertAgentState(agent);
      this.pushFeed({
        id: `ans-${now}`,
        agentId: agent.id,
        agentName: agent.name,
        department: agent.department,
        runtime: agent.runtime,
        status: 'working',
        message: `Você respondeu: "${answer}" — agente retomou o trabalho`,
        tool: 'human_reply',
        timestamp: now,
      });
    }

    const waiters = this.answerWaiters.get(questionId);
    if (waiters) {
      for (const fn of waiters) fn(q);
    }

    this.emit();
    return q;
  }

  private pushFeed(item: FeedEvent): void {
    this.feed.unshift(item);
    if (this.feed.length > MAX_FEED) {
      this.feed.length = MAX_FEED;
    }
    this.db.insertFeedEvent(item);
  }
}
