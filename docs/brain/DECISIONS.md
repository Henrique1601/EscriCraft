# 📋 Decisões Arquiteturais (EscriCraft)

- **ADR-001 (Engine 3D):** Uso direto de `three` + `OrbitControls` em componente React encapsulado (`Office3DCanvas.tsx`) em vez de `@react-three/fiber`, evitando conflitos de peer-dependency com React 19 e mantendo controle total de performance e raycasting.
- **ADR-002 (Ponte em Tempo Real):** Servidor Node HTTP + WebSocket (`server/index.ts`) na porta `4321` recebendo eventos via `POST /api/events` (hooks de Claude Code, Gemini CLI, Codex, Antigravity) e *file watchers* passivos, transmitindo snapshots/deltas em tempo real para o frontend.
- **ADR-003 (Simulador Integrado):** Modo simulador opcional ativável na UI para demonstrar e testar os 24 agentes trabalhando pelos 6 departamentos mesmo sem sessões CLI ativas no momento.
- **ADR-004 (Persistência SQLite Nativa + Long-Poll):** Uso de `node:sqlite` (`DatabaseSync` nativo do Node.js em `data/escricraft.db`) para persistir estados de agentes, feed e dúvidas/respostas sem dependências C++ externas, além de `GET /api/questions/:id/wait` para agentes reais aguardarem a resposta humana.
