import type { AgentStatus } from '../shared/types.ts';
import type { OfficeStore } from './store.ts';

const SAMPLE_TASKS: Record<AgentStatus, string[]> = {
  working: [
    'Refatorando módulo de autenticação JWT',
    'Escrevendo componentes React + Tailwind',
    'Criando endpoint REST com validação Zod',
    'Gerando campanha de lançamento Q4',
    'Atualizando pipeline de leads no CRM',
  ],
  reading: [
    'Lendo logs de erro e stacktrace',
    'Analisando schema do Postgres',
    'Consultando documentação técnica',
    'Auditando custos de tokens por modelo',
  ],
  bash: [
    'Rodando npm run build && vitest',
    'Executando git fetch && git status',
    'Verificando containers Docker locais',
    'Rodando linter e typecheck',
  ],
  idle: [
    'Pausa para café na copa',
    'Aguardando próxima tarefa na fila',
    'Em standby',
  ],
  waiting_human: [
    'Aguardando aprovação humana',
  ],
  error: [
    'Falha em teste unitário — investigando',
  ],
};

const SAMPLE_QUESTIONS = [
  'Posso fazer deploy da branch feat/office-3d em staging?',
  'Encontrei 2 rotas duplicadas em /api/v1. Qual devo manter?',
  'O custo estimado dessa batch é 45k tokens. Posso continuar?',
  'Aprovar envio do follow-up automático para 18 leads quentes?',
];

export function startSimulator(store: OfficeStore): NodeJS.Timeout {
  return setInterval(() => {
    if (!store.isSimulatorRunning()) return;

    const snapshot = store.getSnapshot();
    const agents = snapshot.agents.filter((a) => a.status !== 'waiting_human');
    if (agents.length === 0) return;

    const picked = agents[Math.floor(Math.random() * agents.length)];
    const roll = Math.random();

    if (roll < 0.08 && snapshot.questions.filter((q) => q.status === 'pending').length < 4) {
      const q = SAMPLE_QUESTIONS[Math.floor(Math.random() * SAMPLE_QUESTIONS.length)];
      store.applyHookEvent({
        agentId: picked.id,
        status: 'waiting_human',
        tool: 'ask_question',
        question: q,
      });
      return;
    }

    const statuses: AgentStatus[] = ['working', 'working', 'reading', 'bash', 'idle'];
    const nextStatus = statuses[Math.floor(Math.random() * statuses.length)];
    const pool = SAMPLE_TASKS[nextStatus];
    const task = pool[Math.floor(Math.random() * pool.length)];

    const toolMap: Record<AgentStatus, string | undefined> = {
      working: 'Edit',
      reading: 'Read',
      bash: 'Bash',
      idle: undefined,
      waiting_human: 'ask_question',
      error: 'Stderr',
    };

    store.applyHookEvent({
      agentId: picked.id,
      status: nextStatus,
      task,
      tool: toolMap[nextStatus],
      tokensDelta: nextStatus === 'idle' ? 0 : Math.floor(Math.random() * 240) + 40,
      completed: picked.status === 'working' && nextStatus === 'idle',
    });
  }, 2600);
}
