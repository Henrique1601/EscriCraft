export type DepartmentId =
  | 'diretoria'
  | 'marketing'
  | 'comercial'
  | 'tech'
  | 'financeiro'
  | 'operacoes';

export type AgentRuntime =
  | 'claude-code'
  | 'gemini-cli'
  | 'codex'
  | 'antigravity'
  | 'custom';

export type AgentStatus =
  | 'idle'
  | 'working'
  | 'reading'
  | 'bash'
  | 'waiting_human'
  | 'error';

export interface DepartmentMeta {
  id: DepartmentId;
  label: string;
  color: string;
  accentHex: number;
  floorBounds: { x: number; z: number; w: number; d: number };
  cameraTarget: { x: number; y: number; z: number };
  cameraPos: { x: number; y: number; z: number };
}

export interface AgentNode {
  id: string;
  name: string;
  role: string;
  department: DepartmentId;
  runtime: AgentRuntime;
  status: AgentStatus;
  deskPos: { x: number; z: number; rotY?: number };
  currentTask: string;
  lastTool?: string;
  sessionId?: string;
  tokensUsed: number;
  tasksCompleted: number;
  updatedAt: number;
}

export interface FeedEvent {
  id: string;
  agentId: string;
  agentName: string;
  department: DepartmentId;
  runtime: AgentRuntime;
  status: AgentStatus;
  message: string;
  tool?: string;
  timestamp: number;
}

export interface HumanQuestion {
  id: string;
  agentId: string;
  agentName: string;
  department: DepartmentId;
  runtime: AgentRuntime;
  question: string;
  context?: string;
  status: 'pending' | 'answered';
  answer?: string;
  createdAt: number;
  answeredAt?: number;
}

export interface OfficeSnapshot {
  agents: AgentNode[];
  feed: FeedEvent[];
  questions: HumanQuestion[];
  simulatorRunning: boolean;
  watchedSources: {
    claudeCode: boolean;
    geminiCli: boolean;
    codex: boolean;
    antigravity: boolean;
  };
}

export interface IncomingHookPayload {
  agentId?: string;
  sessionId?: string;
  name?: string;
  role?: string;
  department?: DepartmentId;
  runtime?: AgentRuntime;
  status?: AgentStatus;
  task?: string;
  tool?: string;
  question?: string;
  tokensDelta?: number;
  completed?: boolean;
}
