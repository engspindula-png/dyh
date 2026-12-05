import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ConexaoDetalheInfo,
  EntradaCatalogoInfo,
  Ficha,
  ServicoFicha,
} from '../types.js';
import { obterIconeServico } from '../utils/icons.js';
import {
  calcularTrilhaAtivacao,
  construirGrafoRedeNeural,
  criarCurvaBezierHorizontal,
  type SynapseKind,
} from '../graph/buildNeuralGraph.js';
import { ConnectionDetailCard } from './ConnectionDetailCard.js';
import { InternalModulesModal } from './InternalModulesModal.js';

interface NeuralNetworkMapProps {
  ficha: Ficha;
  catalogo?: EntradaCatalogoInfo[];
  servicoSelecionado?: ServicoFicha | null;
  aoSelecionarServico?: (servico: ServicoFicha | null) => void;
  aoClicarConexao?: (detalhe: ConexaoDetalheInfo) => void;
}

interface CameraState {
  x: number;
  y: number;
  scale: number;
}

const MIN_SCALE = 0.42;
const MAX_SCALE = 2.4;

function corSinapse(kind: SynapseKind): string {
  switch (kind) {
    case 'obsoleto':
      return '#ef4444';
    case 'provavel':
      return '#f59e0b';
    case 'modulo':
      return '#8b5cf6';
    case 'certo':
    default:
      return 'url(#neural-grad-certo)';
  }
}

function corPulso(kind: SynapseKind): string {
  switch (kind) {
    case 'obsoleto':
      return '#fca5a5';
    case 'provavel':
      return '#fde68a';
    case 'modulo':
      return '#c4b5fd';
    case 'certo':
    default:
      return '#5eead4';
  }
}

function truncar(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  return `${texto.slice(0, max - 1)}…`;
}

export const NeuralNetworkMap: React.FC<NeuralNetworkMapProps> = ({
  ficha,
  catalogo = [],
  servicoSelecionado,
  aoSelecionarServico,
  aoClicarConexao,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ dragging: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [conexaoAtiva, setConexaoAtiva] = useState<ConexaoDetalheInfo | null>(null);
  const [modalModulosAberto, setModalModulosAberto] = useState<boolean>(false);
  const [pulsosAtivos, setPulsosAtivos] = useState<boolean>(true);
  const [expandedModuleIds, setExpandedModuleIds] = useState<Set<string>>(() => new Set());
  const [showAllTechsIds, setShowAllTechsIds] = useState<Set<string>>(() => new Set());
  const [avisoSemServicosFechado, setAvisoSemServicosFechado] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [camera, setCamera] = useState<CameraState>({ x: 0, y: 0, scale: 0.9 });

  // Reinicia expansões e overlays quando o usuário troca de ficha
  const fichaKey = `${ficha.repo.url}::${ficha.repo.commit}`;
  useEffect(() => {
    setExpandedModuleIds(new Set());
    setShowAllTechsIds(new Set());
    setConexaoAtiva(null);
    setHoveredNodeId(null);
    setAvisoSemServicosFechado(false);
  }, [fichaKey]);

  const layout = useMemo(
    () => construirGrafoRedeNeural(ficha, catalogo, expandedModuleIds, showAllTechsIds),
    [ficha, catalogo, expandedModuleIds, showAllTechsIds]
  );

  // Enquadra toda a rede no viewport
  const resetarCamera = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const padX = 48;
    const padTop = 72;
    const padBottom = 68;
    const scaleX = (rect.width - padX) / layout.width;
    const scaleY = (rect.height - padTop - padBottom) / layout.height;
    const scale = Math.max(MIN_SCALE, Math.min(1.12, Math.min(scaleX, scaleY)));
    const x = (rect.width - layout.width * scale) / 2;
    const y = padTop + (rect.height - padTop - padBottom - layout.height * scale) / 2;
    setCamera({ x, y, scale });
  }, [layout.width, layout.height]);

  useEffect(() => {
    resetarCamera();
  }, [fichaKey, layout.hasExpandedModules, resetarCamera]);

  // Zoom centrado no ponto do cursor
  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setCamera((prev) => {
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: mouseX - (mouseX - prev.x) * ratio,
        y: mouseY - (mouseY - prev.y) * ratio,
      };
    });
  };

  const aplicarZoomCentro = (factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;

    setCamera((prev) => {
      const nextScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const target = e.target as Element | null;
    if (target?.closest('[data-interactive="true"]')) {
      return;
    }
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: camera.x,
      origY: camera.y,
    };
    setIsPanning(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.dragging) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setCamera((prev) => ({
      ...prev,
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.dragging) return;
    dragRef.current.dragging = false;
    setIsPanning(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const toggleModuloInline = (modId: string) => {
    setExpandedModuleIds((prev) => {
      const next = new Set(prev);
      if (next.has(modId)) {
        next.delete(modId);
      } else {
        next.add(modId);
      }
      return next;
    });
  };

  const todosModulosComTech = useMemo(
    () => layout.moduleNodes.filter((m) => m.techCount > 0).map((m) => m.id),
    [layout.moduleNodes]
  );

  const todosExpandidos =
    todosModulosComTech.length > 0 &&
    todosModulosComTech.every((id) => expandedModuleIds.has(id));

  const alternarExpandirTodosModulos = () => {
    if (todosExpandidos) {
      setExpandedModuleIds(new Set());
      setShowAllTechsIds(new Set());
    } else {
      setExpandedModuleIds(new Set(todosModulosComTech));
    }
  };

  const mostrarTodasTechsModulo = (modId: string) => {
    setShowAllTechsIds((prev) => {
      const next = new Set(prev);
      next.add(modId);
      return next;
    });
  };

  // Nó atualmente focado (hover tem prioridade sobre seleção da Sidebar)
  const selectedServiceNodeId = useMemo(() => {
    if (!servicoSelecionado) return null;
    const key = (servicoSelecionado.id || servicoSelecionado.nome).toLowerCase();
    const found = layout.serviceNodes.find(
      (n) => (n.servico.id || n.servico.nome).toLowerCase() === key
    );
    return found ? found.id : null;
  }, [servicoSelecionado, layout.serviceNodes]);

  const activeNodeId = hoveredNodeId || selectedServiceNodeId;

  const trilhaAtiva = useMemo(
    () => calcularTrilhaAtivacao(activeNodeId, layout),
    [activeNodeId, layout]
  );

  const tratarCliqueSinapse = (detalhe: ConexaoDetalheInfo) => {
    setConexaoAtiva(detalhe);
    aoClicarConexao?.(detalhe);
  };

  const opacidadeNo = (id: string) => {
    if (!trilhaAtiva) return 1;
    return trilhaAtiva.activeNodes.has(id) ? 1 : 0.16;
  };

  const opacidadeSinapse = (id: string, isObsolete: boolean) => {
    if (!trilhaAtiva) return isObsolete ? 0.92 : 0.68;
    return trilhaAtiva.activeSynapses.has(id) ? 1 : 0.08;
  };

  return (
    <div ref={containerRef} className="neural-map-wrapper">
      {/* Aviso quando não há serviços catalogados */}
      {layout.serviceNodes.length === 0 &&
        expandedModuleIds.size === 0 &&
        !avisoSemServicosFechado && (
          <div className="map-empty-banner above-controls" role="status">
            <span className="map-empty-banner-icon" aria-hidden="true">ℹ️</span>
            <span className="map-empty-banner-text">
              {ficha.naoIdentificados && ficha.naoIdentificados.length > 0
                ? `${ficha.naoIdentificados.length} tecnologias locais detectadas. Clique em um módulo à esquerda para expandir os pacotes inline.`
                : 'Nenhum serviço externo catalogado identificado neste repositório.'}
            </span>
            <button
              type="button"
              className="map-empty-banner-close"
              onClick={() => setAvisoSemServicosFechado(true)}
              aria-label="Fechar aviso"
              title="Fechar aviso"
            >
              &times;
            </button>
          </div>
        )}

      {/* Canvas SVG com Pan & Zoom nativos */}
      <svg
        className={`neural-svg ${isPanning ? 'panning' : ''}`}
        role="img"
        aria-label="Mapa de arquitetura em Rede Neural Artificial Feedforward"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <defs>
          {/* Gradiente Verde/Ciano para confiança CERTA */}
          <linearGradient id="neural-grad-certo" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#06b6d4" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>

          {/* Glow suave para neurônios */}
          <filter id="neural-glow-blue" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter id="neural-glow-red" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* Grid sutil de pontos no fundo da rede */}
          <pattern id="neural-bg-grid" width="36" height="36" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="rgba(148, 163, 184, 0.12)" />
          </pattern>

          {/* Halo radial do núcleo do projeto */}
          <radialGradient id="neural-project-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
            <stop offset="55%" stopColor="#3b82f6" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Fundo pontilhado fixo */}
        <rect width="100%" height="100%" fill="url(#neural-bg-grid)" />

        {/* Grupo transformado por Pan & Zoom */}
        <g transform={`translate(${camera.x}, ${camera.y}) scale(${camera.scale})`}>
          {/* Cabeçalhos e linhas guia verticais das colunas da Rede Neural */}
          {layout.columns.map((col) => (
            <g key={col.key} className="neural-column-guide">
              <line
                x1={col.x}
                y1={50}
                x2={col.x}
                y2={layout.height - 26}
                stroke="rgba(148, 163, 184, 0.12)"
                strokeWidth="1"
                strokeDasharray="3 6"
              />
              <text
                x={col.x}
                y={26}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize="10.5"
                fontWeight="700"
                letterSpacing="0.08em"
              >
                {col.title}
              </text>
              <text
                x={col.x}
                y={41}
                textAnchor="middle"
                fill="#64748b"
                fontSize="10"
                fontFamily="'JetBrains Mono', monospace"
              >
                {col.subtitle}
              </text>
            </g>
          ))}

          {/* CAMADA DE SINAPSES (Curvas Bézier + Impulsos Animados) */}
          <g className="neural-synapses-layer">
            {layout.synapses.map((syn) => {
              const d = criarCurvaBezierHorizontal(syn.x1, syn.y1, syn.x2, syn.y2);
              const isObsolete = syn.kind === 'obsoleto';
              const isProvavel = syn.kind === 'provavel';
              const isHighlighted = trilhaAtiva ? trilhaAtiva.activeSynapses.has(syn.id) : false;
              const opacity = opacidadeSinapse(syn.id, isObsolete);
              const stroke = corSinapse(syn.kind);
              const pulseColor = corPulso(syn.kind);

              return (
                <g
                  key={syn.id}
                  data-interactive="true"
                  className="neural-synapse-group"
                  style={{ cursor: 'pointer', opacity }}
                  onClick={(e) => {
                    e.stopPropagation();
                    tratarCliqueSinapse(syn.detalhe);
                  }}
                >
                  <title>{`${syn.detalhe.de} → ${syn.detalhe.para} (clique para detalhes)`}</title>

                  {/* Hit area invisível ampla para facilitar o clique */}
                  <path d={d} fill="none" stroke="transparent" strokeWidth={14} />

                  {/* Linha base da sinapse */}
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={isHighlighted ? syn.weight + 1.1 : syn.weight}
                    strokeDasharray={isProvavel ? '7 6' : undefined}
                    strokeLinecap="round"
                  />

                  {/* Impulso neural animado percorrendo a sinapse */}
                  {pulsosAtivos && (
                    <path
                      d={d}
                      fill="none"
                      stroke={pulseColor}
                      strokeWidth={isHighlighted ? syn.weight + 1.2 : Math.max(1.8, syn.weight)}
                      strokeLinecap="round"
                      className={`neural-pulse-path pulse-${syn.kind}`}
                    />
                  )}
                </g>
              );
            })}
          </g>

          {/* COLUNA 0 (INLINE): Sub-nós de tecnologias/pacotes expandidos */}
          {layout.techNodes.map((tech) => {
            const opacity = opacidadeNo(tech.id);
            const active = trilhaAtiva?.activeNodes.has(tech.id) ?? false;
            return (
              <g
                key={tech.id}
                data-interactive="true"
                className="neural-node"
                transform={`translate(${tech.x}, ${tech.y})`}
                style={{ opacity, cursor: 'default' }}
                onMouseEnter={() => setHoveredNodeId(tech.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
              >
                <title>{tech.label}</title>
                <rect
                  x={-72}
                  y={-12}
                  width={142}
                  height={24}
                  rx={12}
                  fill={active ? '#3b0764' : '#17152b'}
                  stroke={active ? '#c084fc' : '#6d28d9'}
                  strokeWidth={active ? 1.5 : 1}
                />
                <circle
                  cx={-58}
                  cy={0}
                  r={4.2}
                  fill="#a78bfa"
                />
                <text
                  x={-48}
                  y={3.5}
                  fill="#ede9fe"
                  fontSize="10"
                  fontFamily="'JetBrains Mono', monospace"
                  fontWeight="600"
                >
                  {truncar(tech.label, 16)}
                </text>
              </g>
            );
          })}

          {/* Botões inline "+N ver todas" para módulos com mais de 16 tecnologias */}
          {layout.techMoreNodes.map((more) => {
            const opacity = opacidadeNo(more.id);
            return (
              <g
                key={more.id}
                data-interactive="true"
                className="neural-node"
                transform={`translate(${more.x}, ${more.y})`}
                style={{ opacity, cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation();
                  mostrarTodasTechsModulo(more.moduleId);
                }}
              >
                <title>{`Clique para expandir todas as ${more.totalCount} tecnologias de ${more.moduleName}`}</title>
                <rect
                  x={-72}
                  y={-12}
                  width={142}
                  height={24}
                  rx={12}
                  fill="#4c1d95"
                  stroke="#c084fc"
                  strokeWidth={1.3}
                  strokeDasharray="3 2"
                />
                <text
                  x={0}
                  y={3.5}
                  textAnchor="middle"
                  fill="#f3e8ff"
                  fontSize="10"
                  fontWeight="700"
                >
                  +{more.remainingCount} ver todas
                </text>
              </g>
            );
          })}

          {/* COLUNA 1: Módulos / Pastas Internas */}
          {layout.moduleNodes.map((mod) => {
            const opacity = opacidadeNo(mod.id);
            const active = trilhaAtiva?.activeNodes.has(mod.id) ?? false;
            const ringColor = mod.hasObsolete ? '#ef4444' : mod.expanded ? '#c084fc' : '#8b5cf6';

            return (
              <g
                key={mod.id}
                data-interactive="true"
                className="neural-node"
                transform={`translate(${mod.x}, ${mod.y})`}
                style={{ opacity, cursor: 'pointer' }}
                onMouseEnter={() => setHoveredNodeId(mod.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (mod.techCount > 0) {
                    toggleModuloInline(mod.id);
                  } else {
                    setModalModulosAberto(true);
                  }
                }}
              >
                <title>
                  {mod.techCount > 0
                    ? `${mod.name} (${mod.techCount} pacotes locais) — Clique para ${mod.expanded ? 'recolher' : 'expandir'} inline`
                    : `${mod.name} — Clique para abrir detalhes dos módulos`}
                </title>

                {/* Halo externo */}
                <circle
                  r={mod.radius + 9}
                  fill={mod.hasObsolete ? 'rgba(239, 68, 68, 0.14)' : 'rgba(139, 92, 246, 0.14)'}
                  stroke={active ? ringColor : 'transparent'}
                  strokeWidth={1.2}
                />

                {/* Núcleo do neurônio de módulo */}
                <circle
                  r={mod.radius}
                  fill="#17152b"
                  stroke={ringColor}
                  strokeWidth={active || mod.expanded ? 2.5 : 1.8}
                />

                {/* Indicador central de contagem */}
                <text
                  x={0}
                  y={4}
                  textAnchor="middle"
                  fill="#ede9fe"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="'JetBrains Mono', monospace"
                >
                  {mod.techCount > 0 ? mod.techCount : '📁'}
                </text>

                {/* Botãozinho indicador de expansão (+/-) */}
                {mod.techCount > 0 && (
                  <g transform={`translate(${-mod.radius + 2}, ${-mod.radius + 2})`}>
                    <circle r={8} fill="#4c1d95" stroke="#c084fc" strokeWidth={1.2} />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="11"
                      fontWeight="700"
                    >
                      {mod.expanded ? '−' : '+'}
                    </text>
                  </g>
                )}

                {/* Rótulo do módulo */}
                <text
                  x={0}
                  y={mod.radius + 17}
                  textAnchor="middle"
                  fill="#f3f4f6"
                  fontSize="11.5"
                  fontWeight="700"
                >
                  {truncar(mod.name, 22)}
                </text>
                <text
                  x={0}
                  y={mod.radius + 30}
                  textAnchor="middle"
                  fill="#a78bfa"
                  fontSize="9.5"
                >
                  {mod.techCount > 0
                    ? `${mod.techCount} pacote${mod.techCount !== 1 ? 's' : ''} • ${mod.expanded ? 'expandido' : 'clique p/ expandir'}`
                    : `${mod.serviceIds.length} serviço(s)`}
                </text>
              </g>
            );
          })}

          {/* COLUNA 2: Núcleo do Projeto */}
          <g
            data-interactive="true"
            className="neural-node"
            transform={`translate(${layout.projectNode.x}, ${layout.projectNode.y})`}
            style={{ opacity: opacidadeNo(layout.projectNode.id), cursor: 'pointer' }}
            onMouseEnter={() => setHoveredNodeId(layout.projectNode.id)}
            onMouseLeave={() => setHoveredNodeId(null)}
            onClick={(e) => {
              e.stopPropagation();
              aoSelecionarServico?.(null);
            }}
          >
            <title>{`Projeto principal: ${layout.projectNode.repoNome} (${layout.projectNode.commitCurto})`}</title>
            <circle r={layout.projectNode.radius + 34} fill="url(#neural-project-halo)" />
            <circle
              r={layout.projectNode.radius + 10}
              fill="none"
              stroke="rgba(56, 189, 248, 0.35)"
              strokeWidth={1.4}
              strokeDasharray="5 5"
              className={pulsosAtivos ? 'neural-core-orbit' : undefined}
            />
            <circle
              r={layout.projectNode.radius}
              fill="#0f172a"
              stroke="#38bdf8"
              strokeWidth={2.8}
              filter="url(#neural-glow-blue)"
            />
            <text
              x={0}
              y={-7}
              textAnchor="middle"
              fill="#f8fafc"
              fontSize="12.5"
              fontWeight="700"
            >
              {truncar(layout.projectNode.repoNome, 13)}
            </text>
            <text
              x={0}
              y={9}
              textAnchor="middle"
              fill="#38bdf8"
              fontSize="9.5"
              fontWeight="600"
            >
              DYH HUB
            </text>
            <text
              x={0}
              y={23}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="9.5"
              fontFamily="'JetBrains Mono', monospace"
            >
              {layout.projectNode.commitCurto}
            </text>
          </g>

          {/* COLUNA 3: Categorias Ativas */}
          {layout.categoryNodes.map((cat) => {
            const opacity = opacidadeNo(cat.id);
            const active = trilhaAtiva?.activeNodes.has(cat.id) ?? false;
            const strokeColor = cat.hasObsolete ? '#ef4444' : cat.accentColor;

            return (
              <g
                key={cat.id}
                data-interactive="true"
                className="neural-node"
                transform={`translate(${cat.x}, ${cat.y})`}
                style={{ opacity, cursor: 'pointer' }}
                onMouseEnter={() => setHoveredNodeId(cat.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
              >
                <title>{`Categoria ${cat.label}: ${cat.serviceIds.length} serviço(s)`}</title>
                <circle
                  r={cat.radius + 8}
                  fill={cat.hasObsolete ? 'rgba(239, 68, 68, 0.14)' : 'rgba(56, 189, 248, 0.1)'}
                  stroke={active ? strokeColor : 'transparent'}
                  strokeWidth={1.2}
                />
                <circle
                  r={cat.radius}
                  fill="#111827"
                  stroke={strokeColor}
                  strokeWidth={active ? 2.6 : 1.8}
                />
                <text
                  x={0}
                  y={4}
                  textAnchor="middle"
                  fill={strokeColor}
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="'JetBrains Mono', monospace"
                >
                  {cat.serviceIds.length}
                </text>
                <text
                  x={0}
                  y={cat.radius + 17}
                  textAnchor="middle"
                  fill="#f3f4f6"
                  fontSize="11"
                  fontWeight="700"
                >
                  {cat.label}
                </text>
                <text
                  x={0}
                  y={cat.radius + 30}
                  textAnchor="middle"
                  fill="#9ca3af"
                  fontSize="9"
                >
                  {cat.hasObsolete ? '⚠ possui alerta' : 'camada oculta'}
                </text>
              </g>
            );
          })}

          {/* COLUNA 4: Serviços Externos */}
          {layout.serviceNodes.map((srv) => {
            const s = srv.servico;
            const opacity = opacidadeNo(srv.id);
            const isSelected = selectedServiceNodeId === srv.id;
            const active = trilhaAtiva?.activeNodes.has(srv.id) ?? false;
            const ehCerto = s.confianca === 'certo';
            const corBorda = srv.obsoleto ? '#ef4444' : ehCerto ? '#10b981' : '#f59e0b';
            const icone = obterIconeServico(
              s.id || s.nome,
              srv.entradaCatalogo?.icone || s.categoria
            );
            const iconSize = Math.round(srv.radius * 0.96);

            return (
              <g
                key={srv.id}
                data-interactive="true"
                className="neural-node"
                transform={`translate(${srv.x}, ${srv.y})`}
                style={{ opacity, cursor: 'pointer' }}
                onMouseEnter={() => setHoveredNodeId(srv.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  aoSelecionarServico?.(isSelected ? null : s);
                }}
              >
                <title>
                  {`${s.nome} (${s.categoria}) — ${srv.sinaisCount} sinal(is), ${srv.variaveisCount} variável(is). Clique para abrir detalhes.`}
                </title>

                {/* Halo externo luminoso */}
                <circle
                  r={srv.radius + 10}
                  fill={
                    srv.obsoleto
                      ? 'rgba(239, 68, 68, 0.18)'
                      : ehCerto
                      ? 'rgba(16, 185, 129, 0.14)'
                      : 'rgba(245, 158, 11, 0.14)'
                  }
                  stroke={isSelected || active ? corBorda : 'transparent'}
                  strokeWidth={isSelected ? 1.8 : 1.1}
                  className={srv.obsoleto && pulsosAtivos ? 'neural-obsolete-ring' : undefined}
                />

                {/* Núcleo do neurônio de serviço */}
                <circle
                  r={srv.radius}
                  fill="#0f172a"
                  stroke={corBorda}
                  strokeWidth={isSelected ? 3 : srv.obsoleto ? 2.4 : 1.9}
                  filter={srv.obsoleto ? 'url(#neural-glow-red)' : undefined}
                />

                {/* Ícone oficial via simple-icons */}
                <svg
                  x={-iconSize / 2}
                  y={-iconSize / 2}
                  width={iconSize}
                  height={iconSize}
                  viewBox="0 0 24 24"
                  fill={icone.hex || '#38bdf8'}
                >
                  <path d={icone.path} />
                </svg>

                {/* Badge de alerta obsoleto acima do neurônio */}
                {srv.obsoleto && (
                  <g transform={`translate(0, ${-srv.radius - 13})`}>
                    <rect x={-38} y={-8} width={76} height={16} rx={8} fill="#ef4444" />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="8.5"
                      fontWeight="700"
                    >
                      ⚠ OBSOLETO
                    </text>
                  </g>
                )}

                {/* Rótulo à direita do neurônio */}
                <g transform={`translate(${srv.radius + 14}, 0)`}>
                  <text
                    x={0}
                    y={-3}
                    fill="#f9fafb"
                    fontSize="12.5"
                    fontWeight="700"
                  >
                    {truncar(s.nome, 18)}
                  </text>
                  <text
                    x={0}
                    y={11}
                    fill={srv.obsoleto ? '#fca5a5' : ehCerto ? '#6ee7b7' : '#fcd34d'}
                    fontSize="9.5"
                    fontFamily="'JetBrains Mono', monospace"
                  >
                    {`${srv.sinaisCount} sinal${srv.sinaisCount !== 1 ? 'is' : ''}${
                      srv.variaveisCount > 0 ? ` • ${srv.variaveisCount} var` : ''
                    }`}
                  </text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Barra Flutuante de Controles Interativos */}
      <div className="neural-controls-bar" role="toolbar" aria-label="Controles da Rede Neural">
        {layout.hasAnyModules && (
          <>
            <button
              type="button"
              className={`neural-ctrl-btn ${todosExpandidos ? 'active' : ''}`}
              onClick={alternarExpandirTodosModulos}
              title={
                todosExpandidos
                  ? 'Recolher todos os módulos expandidos inline'
                  : 'Expandir todos os módulos inline no grafo'
              }
            >
              <span>{todosExpandidos ? '⤡' : '⤢'}</span>
              <span>{todosExpandidos ? 'Recolher Módulos' : 'Expandir Módulos'}</span>
            </button>

            <button
              type="button"
              className="neural-ctrl-btn"
              onClick={() => setModalModulosAberto(true)}
              title="Abrir lista detalhada de módulos internos no modal (Camada 3)"
            >
              <span>📦</span>
              <span>Modal</span>
            </button>

            <span className="neural-ctrl-divider" />
          </>
        )}

        <button
          type="button"
          className={`neural-ctrl-btn ${pulsosAtivos ? 'active' : ''}`}
          onClick={() => setPulsosAtivos((p) => !p)}
          title="Ligar ou desligar animação dos impulsos nas sinapses"
        >
          <span>⚡</span>
          <span>Pulsos</span>
        </button>

        <span className="neural-ctrl-divider" />

        <button
          type="button"
          className="neural-ctrl-btn icon-only"
          onClick={() => aplicarZoomCentro(0.85)}
          title="Diminuir zoom"
          aria-label="Diminuir zoom"
        >
          −
        </button>
        <span className="neural-zoom-readout">{Math.round(camera.scale * 100)}%</span>
        <button
          type="button"
          className="neural-ctrl-btn icon-only"
          onClick={() => aplicarZoomCentro(1.18)}
          title="Aumentar zoom"
          aria-label="Aumentar zoom"
        >
          +
        </button>

        <button
          type="button"
          className="neural-ctrl-btn"
          onClick={resetarCamera}
          title="Enquadrar toda a rede na tela"
        >
          <span>⌖</span>
          <span>Resetar Câmera</span>
        </button>
      </div>

      {/* Legenda Neural */}
      <div className="map-legend">
        <div
          className="legend-item"
          title="Confirmado por 2 ou mais pistas independentes (ex: biblioteca instalada + variável .env)."
        >
          <span className="legend-line neural-solid" />
          <span>Confirmado (2+ pistas)</span>
        </div>
        <div
          className="legend-item"
          title="Encontrado por apenas 1 pista no código; vale conferir se está realmente em uso."
        >
          <span className="legend-line dashed" />
          <span>Provável (1 pista)</span>
        </div>
        <div
          className="legend-item"
          title="Biblioteca antiga/descontinuada. Clique no serviço para copiar o prompt de correção com IA."
        >
          <span className="legend-line" style={{ backgroundColor: '#ef4444' }} />
          <span>Alerta: Biblioteca Antiga</span>
        </div>
        <div
          className="legend-item"
          title="Pastas e pacotes internos do próprio código deste projeto (frameworks e bibliotecas locais)."
        >
          <span className="legend-line" style={{ backgroundColor: '#8b5cf6' }} />
          <span>Módulos &amp; Pacotes Internos</span>
        </div>
      </div>

      {/* Camada 4: Card Flutuante ao clicar em uma sinapse */}
      {conexaoAtiva && (
        <ConnectionDetailCard
          conexao={conexaoAtiva}
          aoFechar={() => setConexaoAtiva(null)}
        />
      )}

      {/* Camada 3: Modal secundário de Módulos Internos */}
      {modalModulosAberto && (
        <InternalModulesModal
          subgruposMonorepo={layout.subgruposMonorepo}
          aoFechar={() => setModalModulosAberto(false)}
          aoSelecionarServico={aoSelecionarServico}
        />
      )}
    </div>
  );
};
