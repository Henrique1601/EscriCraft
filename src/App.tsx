import { useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Cpu,
  HelpCircle,
  Pause,
  Play,
  Plug,
  Send,
  Terminal,
  X,
} from 'lucide-react';
import { DEPARTMENTS } from '../shared/officeLayout.ts';
import type { AgentStatus, DepartmentId } from '../shared/types.ts';
import { Office3DCanvas } from './components/Office3DCanvas.tsx';
import { useOfficeSocket } from './hooks/useOfficeSocket.ts';

const STATUS_BADGE: Record<AgentStatus, { label: string; color: string }> = {
  working: { label: 'Trabalhando', color: '#22c55e' },
  reading: { label: 'Lendo/Pesquisando', color: '#38bdf8' },
  bash: { label: 'Terminal/Bash', color: '#f97316' },
  waiting_human: { label: 'Dúvida Pendente', color: '#facc15' },
  error: { label: 'Erro', color: '#ef4444' },
  idle: { label: 'Ocioso', color: '#64748b' },
};

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function App() {
  const { snapshot, connected, answerQuestion, toggleSimulator, sendHookEvent } = useOfficeSocket();
  const [selectedDept, setSelectedDept] = useState<DepartmentId | 'all'>('all');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [questionTab, setQuestionTab] = useState<'pending' | 'answered'>('pending');
  const [showHookModal, setShowHookModal] = useState(false);

  const agents = snapshot?.agents ?? [];
  const feed = snapshot?.feed ?? [];
  const pendingQuestions = useMemo(
    () => (snapshot?.questions ?? []).filter((q) => q.status === 'pending'),
    [snapshot?.questions],
  );
  const answeredQuestions = useMemo(
    () => (snapshot?.questions ?? []).filter((q) => q.status === 'answered'),
    [snapshot?.questions],
  );

  const activeCount = useMemo(
    () => agents.filter((a) => a.status !== 'idle').length,
    [agents],
  );
  const totalTasks = useMemo(
    () => agents.reduce((acc, a) => acc + a.tasksCompleted, 0),
    [agents],
  );
  const totalTokens = useMemo(
    () => agents.reduce((acc, a) => acc + a.tokensUsed, 0),
    [agents],
  );

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) ?? null,
    [agents, selectedAgentId],
  );

  const handleReply = async (questionId: string) => {
    const text = (replyDrafts[questionId] || '').trim();
    if (!text) return;
    await answerQuestion(questionId, text);
    setReplyDrafts((prev) => ({ ...prev, [questionId]: '' }));
  };

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      {/* 3D World */}
      <Office3DCanvas
        agents={agents}
        selectedDepartment={selectedDept}
        selectedAgentId={selectedAgentId}
        onSelectAgent={setSelectedAgentId}
      />

      {/* Top Header */}
      <header
        className="hud-panel"
        style={{
          position: 'absolute',
          top: 14,
          left: 14,
          right: 14,
          height: 54,
          padding: '0 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src="/icon.svg" alt="EscriCraft" style={{ width: 28, height: 28 }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, letterSpacing: '-0.02em' }}>
              EscriCraft <span style={{ color: '#f97316' }}>3D</span>
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>
              Escritório em Tempo Real • Claude Code, Gemini CLI, Codex & Antigravity
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
              borderRadius: 999,
              fontSize: 12,
              background: connected ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)',
              color: connected ? '#4ade80' : '#f87171',
              border: `1px solid ${connected ? 'rgba(34,197,94,0.28)' : 'rgba(239,68,68,0.28)'}`,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: connected ? '#22c55e' : '#ef4444',
              }}
            />
            {connected ? 'WebSocket Ao Vivo' : 'Reconectando...'}
          </div>

          <button
            onClick={toggleSimulator}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              borderRadius: 8,
              border: '1px solid rgba(148,163,184,0.2)',
              background: snapshot?.simulatorRunning ? 'rgba(249,115,22,0.16)' : 'rgba(30,41,59,0.7)',
              color: snapshot?.simulatorRunning ? '#fb923c' : '#cbd5e1',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {snapshot?.simulatorRunning ? <Pause size={14} /> : <Play size={14} />}
            Simulador: {snapshot?.simulatorRunning ? 'ON' : 'OFF'}
          </button>

          <button
            onClick={() => setShowHookModal(true)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              borderRadius: 8,
              border: '1px solid rgba(56,189,248,0.35)',
              background: 'rgba(56,189,248,0.14)',
              color: '#7dd3fc',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Plug size={14} />
            Conectar Agentes
          </button>
        </div>
      </header>

      {/* Left Panel: Feed + Human-in-the-Loop Questions */}
      <aside
        style={{
          position: 'absolute',
          top: 80,
          left: 14,
          bottom: 74,
          width: 320,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          zIndex: 15,
          pointerEvents: 'none',
        }}
      >
        {/* Activity Feed */}
        <div
          className="hud-panel"
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            padding: 14,
            pointerEvents: 'auto',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
              <Activity size={15} color="#38bdf8" />
              Atividade em Tempo Real
            </div>
            <span style={{ fontSize: 11, color: '#64748b' }}>{feed.length} eventos</span>
          </div>

          <div className="scroll-thin" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {feed.map((evt) => (
              <div
                key={evt.id}
                onClick={() => setSelectedAgentId(evt.agentId)}
                style={{
                  padding: '8px 10px',
                  borderRadius: 9,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid rgba(148,163,184,0.1)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: DEPARTMENTS[evt.department]?.color || '#f8fafc' }}>
                    {evt.agentName}
                  </span>
                  <span style={{ fontSize: 10, color: '#64748b' }}>{formatTime(evt.timestamp)}</span>
                </div>
                <div style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.35 }}>{evt.message}</div>
                {evt.tool && (
                  <div style={{ marginTop: 4, fontSize: 10, color: '#94a3b8' }}>
                    tool: <code style={{ color: '#f97316' }}>{evt.tool}</code> • {evt.runtime}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Questions Box */}
        <div
          className="hud-panel"
          style={{
            maxHeight: '44%',
            display: 'flex',
            flexDirection: 'column',
            padding: 14,
            pointerEvents: 'auto',
            borderColor: pendingQuestions.length > 0 ? 'rgba(250, 204, 21, 0.35)' : undefined,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 600 }}>
              <HelpCircle size={15} color="#facc15" />
              Dúvidas para Você
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                onClick={() => setQuestionTab('pending')}
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '3px 8px',
                  borderRadius: 999,
                  border: 'none',
                  cursor: 'pointer',
                  background: questionTab === 'pending' ? 'rgba(250,204,21,0.22)' : 'rgba(100,116,139,0.16)',
                  color: questionTab === 'pending' ? '#fde047' : '#94a3b8',
                }}
              >
                Pendentes ({pendingQuestions.length})
              </button>
              <button
                onClick={() => setQuestionTab('answered')}
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '3px 8px',
                  borderRadius: 999,
                  border: 'none',
                  cursor: 'pointer',
                  background: questionTab === 'answered' ? 'rgba(34,197,94,0.2)' : 'rgba(100,116,139,0.16)',
                  color: questionTab === 'answered' ? '#4ade80' : '#94a3b8',
                }}
              >
                Histórico ({answeredQuestions.length})
              </button>
            </div>
          </div>

          <div className="scroll-thin" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {questionTab === 'pending' ? (
              pendingQuestions.length === 0 ? (
                <div style={{ fontSize: 12, color: '#64748b', textAlign: 'center', padding: '14px 0' }}>
                  Nenhuma dúvida pendente. Seus agentes estão fluindo!
                </div>
              ) : (
                pendingQuestions.map((q) => (
                  <div
                    key={q.id}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: 'rgba(250, 204, 21, 0.06)',
                      border: '1px solid rgba(250, 204, 21, 0.22)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                      <strong style={{ color: '#fde047' }}>{q.agentName}</strong>
                      <span style={{ color: '#94a3b8' }}>{DEPARTMENTS[q.department]?.label}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#f1f5f9', lineHeight: 1.35, marginBottom: 8 }}>
                      {q.question}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        value={replyDrafts[q.id] || ''}
                        onChange={(e) => setReplyDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleReply(q.id);
                        }}
                        placeholder="Responder para destravar..."
                        style={{
                          flex: 1,
                          background: 'rgba(7, 10, 17, 0.85)',
                          border: '1px solid rgba(148,163,184,0.22)',
                          borderRadius: 7,
                          padding: '6px 8px',
                          color: '#f8fafc',
                          fontSize: 11.5,
                          outline: 'none',
                        }}
                      />
                      <button
                        onClick={() => handleReply(q.id)}
                        style={{
                          background: '#facc15',
                          color: '#0f172a',
                          border: 'none',
                          borderRadius: 7,
                          padding: '0 10px',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                        }}
                        title="Enviar resposta"
                      >
                        <Send size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )
            ) : answeredQuestions.length === 0 ? (
              <div style={{ fontSize: 12, color: '#64748b', textAlign: 'center', padding: '14px 0' }}>
                Nenhuma resposta registrada ainda.
              </div>
            ) : (
              answeredQuestions.map((q) => (
                <div
                  key={q.id}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(34, 197, 94, 0.05)',
                    border: '1px solid rgba(34, 197, 94, 0.18)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                    <strong style={{ color: '#4ade80' }}>{q.agentName}</strong>
                    <span style={{ color: '#64748b' }}>
                      {q.answeredAt ? formatTime(q.answeredAt) : ''}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: '#cbd5e1', marginBottom: 4 }}>{q.question}</div>
                  <div style={{ fontSize: 11.5, color: '#86efac' }}>
                    Resposta: <strong>{q.answer}</strong>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </aside>

      {/* Right Panel: KPIs + Selected Agent Inspector */}
      <aside
        style={{
          position: 'absolute',
          top: 80,
          right: 14,
          width: 260,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          zIndex: 15,
          pointerEvents: 'none',
        }}
      >
        <div
          className="hud-panel"
          style={{
            padding: 14,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 10,
            pointerEvents: 'auto',
          }}
        >
          <div style={{ background: 'rgba(15,23,42,0.65)', padding: 10, borderRadius: 10 }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Ativos Agora</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#22c55e', marginTop: 2 }}>
              {activeCount}/{agents.length}
            </div>
          </div>
          <div style={{ background: 'rgba(15,23,42,0.65)', padding: 10, borderRadius: 10 }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Dúvidas</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#facc15', marginTop: 2 }}>
              {pendingQuestions.length}
            </div>
          </div>
          <div style={{ background: 'rgba(15,23,42,0.65)', padding: 10, borderRadius: 10 }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Concluídas</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#38bdf8', marginTop: 2 }}>
              {totalTasks}
            </div>
          </div>
          <div style={{ background: 'rgba(15,23,42,0.65)', padding: 10, borderRadius: 10 }}>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>Tokens</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#cbd5e1', marginTop: 2 }}>
              {(totalTokens / 1000).toFixed(1)}k
            </div>
          </div>
        </div>

        {selectedAgent && (
          <div className="hud-panel" style={{ padding: 14, pointerEvents: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Bot size={16} color="#f97316" />
                <strong style={{ fontSize: 14 }}>{selectedAgent.name}</strong>
              </div>
              <button
                onClick={() => setSelectedAgentId(null)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 10 }}>
              {selectedAgent.role} • {DEPARTMENTS[selectedAgent.department]?.label}
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11,
                fontWeight: 600,
                padding: '3px 9px',
                borderRadius: 999,
                background: 'rgba(15,23,42,0.8)',
                color: STATUS_BADGE[selectedAgent.status].color,
                border: `1px solid ${STATUS_BADGE[selectedAgent.status].color}44`,
                marginBottom: 10,
              }}
            >
              {STATUS_BADGE[selectedAgent.status].label}
            </div>

            <div style={{ fontSize: 12, color: '#e2e8f0', lineHeight: 1.4, marginBottom: 10 }}>
              <span style={{ color: '#64748b' }}>Tarefa atual:</span>
              <br />
              {selectedAgent.currentTask}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#94a3b8', marginBottom: 10 }}>
              <span>Runtime: {selectedAgent.runtime}</span>
              <span>{(selectedAgent.tokensUsed / 1000).toFixed(1)}k tok</span>
            </div>

            <button
              onClick={() =>
                sendHookEvent({
                  agentId: selectedAgent.id,
                  status: 'waiting_human',
                  tool: 'ask_question',
                  question: `Confirma prosseguir com a tarefa "${selectedAgent.currentTask.slice(0, 40)}"?`,
                })
              }
              style={{
                width: '100%',
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid rgba(250,204,21,0.3)',
                background: 'rgba(250,204,21,0.12)',
                color: '#fde047',
                fontSize: 11.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Simular Dúvida deste Agente
            </button>
          </div>
        )}
      </aside>

      {/* Bottom Department Bar */}
      <nav
        className="hud-panel"
        style={{
          position: 'absolute',
          bottom: 14,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '6px 8px',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          zIndex: 20,
        }}
      >
        <button
          onClick={() => setSelectedDept('all')}
          style={{
            padding: '7px 13px',
            borderRadius: 9,
            border: 'none',
            background: selectedDept === 'all' ? '#f97316' : 'transparent',
            color: selectedDept === 'all' ? '#0f172a' : '#cbd5e1',
            fontWeight: 700,
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          Visão Geral
        </button>

        {Object.values(DEPARTMENTS).map((dept) => {
          const active = selectedDept === dept.id;
          return (
            <button
              key={dept.id}
              onClick={() => setSelectedDept(dept.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 9,
                border: active ? `1px solid ${dept.color}` : '1px solid transparent',
                background: active ? `${dept.color}22` : 'transparent',
                color: active ? '#f8fafc' : '#94a3b8',
                fontWeight: 600,
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: dept.color }} />
              {dept.label}
            </button>
          );
        })}
      </nav>

      {/* Hook Connection Modal */}
      {showHookModal && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.72)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
          }}
          onClick={() => setShowHookModal(false)}
        >
          <div
            className="hud-panel"
            style={{ width: 560, maxWidth: '92vw', padding: 22 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700 }}>
                <Terminal size={18} color="#38bdf8" />
                Conectar Agentes Locais (Ao Vivo)
              </div>
              <button
                onClick={() => setShowHookModal(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.5, marginBottom: 14 }}>
              O servidor já escuta automaticamente pastas locais (<code>~/.claude/projects</code>,{' '}
              <code>~/.gemini/antigravity/brain</code> e <code>~/.codex</code>) e também aceita eventos instantâneos via HTTP:
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
              {[
                { label: 'Claude Code', ok: snapshot?.watchedSources.claudeCode },
                { label: 'Antigravity', ok: snapshot?.watchedSources.antigravity },
                { label: 'Gemini CLI', ok: snapshot?.watchedSources.geminiCli },
                { label: 'Codex', ok: snapshot?.watchedSources.codex },
              ].map((s) => (
                <div
                  key={s.label}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: 'rgba(15,23,42,0.75)',
                    fontSize: 12,
                  }}
                >
                  {s.ok ? <CheckCircle2 size={14} color="#22c55e" /> : <Cpu size={14} color="#64748b" />}
                  <span>{s.label}</span>
                  <span style={{ marginLeft: 'auto', fontSize: 11, color: s.ok ? '#4ade80' : '#64748b' }}>
                    {s.ok ? 'Monitorado' : 'Aguardando'}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
              1. Instalar hook automático no Claude Code:
            </div>
            <pre
              style={{
                background: '#050811',
                padding: 10,
                borderRadius: 8,
                fontSize: 11.5,
                color: '#7dd3fc',
                overflowX: 'auto',
                marginBottom: 12,
              }}
            >
              npm run hook:install -- --apply-claude
            </pre>

            <div style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8', marginBottom: 6 }}>
              2. Ou enviar evento de qualquer agente/script via POST:
            </div>
            <pre
              style={{
                background: '#050811',
                padding: 10,
                borderRadius: 8,
                fontSize: 11,
                color: '#86efac',
                overflowX: 'auto',
              }}
            >
{`curl -X POST http://localhost:4321/api/events \\
  -H "Content-Type: application/json" \\
  -d '{"agentId":"claude-backend-1","status":"working","task":"Editando API","tool":"Edit"}'`}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
