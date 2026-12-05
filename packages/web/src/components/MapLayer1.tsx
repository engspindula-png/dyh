import React, { useEffect, useState } from 'react';
import type { Ficha, ServicoFicha, EntradaCatalogoInfo, ConexaoDetalheInfo } from '../types.js';
import { obterIconeServico } from '../utils/icons.js';
import {
  encontrarEntradaCatalogo,
  obterDescricaoConexao,
  verificarServicoObsoleto,
} from '../graph/serviceAnalysis.js';
import { construirDadosGrafoArquitetura } from '../graph/buildArchitectureGraph.js';
import { ConnectionDetailCard } from './ConnectionDetailCard.js';
import { InternalModulesModal } from './InternalModulesModal.js';

export { obterDescricaoConexao, verificarServicoObsoleto };

interface MapLayer1Props {
  ficha: Ficha;
  catalogo?: EntradaCatalogoInfo[];
  servicoSelecionado?: ServicoFicha | null;
  aoSelecionarServico?: (servico: ServicoFicha | null) => void;
  aoClicarModulosInternos?: (servicosAgrupados: ServicoFicha[]) => void;
  aoClicarConexao?: (detalhe: ConexaoDetalheInfo) => void;
}

export const MapLayer1: React.FC<MapLayer1Props> = ({
  ficha,
  catalogo = [],
  servicoSelecionado,
  aoSelecionarServico,
  aoClicarModulosInternos,
  aoClicarConexao,
}) => {
  const [servicoHover, setServicoHover] = useState<string | null>(null);
  const [conexaoAtiva, setConexaoAtiva] = useState<ConexaoDetalheInfo | null>(null);
  const [modalModulosAberto, setModalModulosAberto] = useState<boolean>(false);
  const [isExpandedLayout, setIsExpandedLayout] = useState<boolean>(false);
  const [avisoSemServicosFechado, setAvisoSemServicosFechado] = useState<boolean>(false);

  const fichaKey = `${ficha.repo.url}::${ficha.repo.commit}`;
  useEffect(() => {
    setAvisoSemServicosFechado(false);
  }, [fichaKey]);

  const cx = 450;
  const cy = 300;

  const {
    repoNome,
    servicosVisiveis,
    servicosAgrupados,
    subgruposMonorepo,
    listaSubgrupos,
    totalSubgrupos,
    temNoAgrupado,
    alertaModuloInterno,
  } = construirDadosGrafoArquitetura(ficha, catalogo, 7);

  // Layout Matemático do Grafo SVG:
  // Se isExpandedLayout estiver ativo, os nós dos diretórios são distribuídos organicamente em novos slots e órbita
  const totalSlots = isExpandedLayout
    ? servicosVisiveis.length + totalSubgrupos
    : servicosVisiveis.length + (temNoAgrupado ? 1 : 0);

  const raioServicos = isExpandedLayout ? 220 : 230;
  const raioDiretorios = 255;

  const idOuNomeAtivo = servicoSelecionado?.id || servicoSelecionado?.nome || servicoHover;

  // Handler para cliques nas conexões (Camada 4)
  const tratarCliqueConexao = (detalhe: ConexaoDetalheInfo) => {
    setConexaoAtiva(detalhe);
    if (aoClicarConexao) {
      aoClicarConexao(detalhe);
    }
  };

  // Handler para abrir Camada 3 (Módulos Internos)
  const tratarCliqueModulos = () => {
    setModalModulosAberto(true);
    if (aoClicarModulosInternos) {
      aoClicarModulosInternos(servicosAgrupados.map((s) => s.servico));
    }
  };

  return (
    <div className="map-layer-wrapper">
      {/* 1. Controle de Expansão Orgânica dos Módulos Internos no Topo */}
      {temNoAgrupado && (
        <div className="map-toolbar">
          <button
            type="button"
            className={`btn-expand-modules ${isExpandedLayout ? 'active' : ''}`}
            onClick={() => setIsExpandedLayout((prev) => !prev)}
            title={
              isExpandedLayout
                ? 'Recolher módulos internos em nó único'
                : 'Expandir módulos internos diretamente no grafo SVG'
            }
          >
            <span className="btn-icon">{isExpandedLayout ? '⤡' : '⤢'}</span>
            <span>{isExpandedLayout ? 'Recolher Módulos' : 'Expandir Módulos Internos'}</span>
            <span className="modules-count-pill">{totalSubgrupos}</span>
          </button>
        </div>
      )}

      {servicosVisiveis.length === 0 && !isExpandedLayout && !avisoSemServicosFechado && (
        <div className="map-empty-banner" role="status">
          <span className="map-empty-banner-icon" aria-hidden="true">ℹ️</span>
          <span className="map-empty-banner-text">
            {ficha.naoIdentificados && ficha.naoIdentificados.length > 0
              ? `${ficha.naoIdentificados.length} tecnologias detectadas (clique em "Expandir Módulos Internos" para ver os nós). Nenhum serviço SaaS/PaaS catalogado na v1.`
              : 'Nenhum serviço ou dependência externa catalogada identificado neste projeto.'}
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
      <svg
        className="map-svg"
        viewBox="0 0 900 600"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Mapa de arquitetura da Camada 1"
      >
        <defs>
          {/* Marcador de Seta Sólida (Confiança CERTO) */}
          <marker
            id="arrow-certo"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#10b981" />
          </marker>

          {/* Marcador de Seta Tracejada (Confiança PROVÁVEL) */}
          <marker
            id="arrow-provavel"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
          </marker>

          {/* Marcador de Seta Vermelha (ALERTA DE OBSOLESCÊNCIA) */}
          <marker
            id="arrow-obsoleto"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444" />
          </marker>

          {/* Marcador para Módulos Internos */}
          <marker
            id="arrow-modulo"
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#8b5cf6" />
          </marker>

          {/* Gradiente do Nó Central (Projeto) */}
          <radialGradient id="center-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0.0" />
          </radialGradient>
        </defs>

        {/* Círculo Guia da Órbita dos Serviços */}
        <circle
          cx={cx}
          cy={cy}
          r={raioServicos}
          fill="none"
          stroke="#1f2937"
          strokeWidth="1.5"
          strokeDasharray="4,4"
          className="orbit-circle"
        />

        {/* Círculo Guia da Órbita Externa dos Módulos Expandidos */}
        {isExpandedLayout && (
          <circle
            cx={cx}
            cy={cy}
            r={raioDiretorios}
            fill="none"
            stroke="#8b5cf6"
            strokeWidth="1.2"
            strokeDasharray="3,3"
            opacity="0.3"
            className="orbit-circle orbit-internal"
          />
        )}

        {/* 1. Conexões dos Serviços Visíveis (Camada 4: Clicáveis) */}
        {servicosVisiveis.map((item, index: number) => {
          const s = item.servico;
          const angulo = (2 * Math.PI * index) / (totalSlots || 1) - Math.PI / 2;
          const startDist = 65;
          const endDist = raioServicos - 52;
          const startX = cx + startDist * Math.cos(angulo);
          const startY = cy + startDist * Math.sin(angulo);
          const endX = cx + endDist * Math.cos(angulo);
          const endY = cy + endDist * Math.sin(angulo);

          const midX = (startX + endX) / 2;
          const midY = (startY + endY) / 2;

          const ehCerto = s.confianca === 'certo';
          const ehObsoleto = item.obsoleto;

          // Regra de ouro: se obsoleto, seta vermelha obrigatória
          const strokeColor = ehObsoleto ? '#ef4444' : (ehCerto ? '#10b981' : '#f59e0b');
          const markerId = ehObsoleto
            ? 'url(#arrow-obsoleto)'
            : (ehCerto ? 'url(#arrow-certo)' : 'url(#arrow-provavel)');

          const rotulo = ehObsoleto ? 'OBSOLETO' : (s.categoria ? s.categoria.toUpperCase() : 'SERVIÇO');
          const isAtivo = idOuNomeAtivo === (s.id || s.nome);

          const detalheConexao: ConexaoDetalheInfo = {
            de: 'Projeto Principal',
            para: s.nome,
            rotulo,
            descricao: ehObsoleto
              ? `Atenção: A biblioteca utilizada para conexão com ${s.nome} está obsoleta/descontinuada.`
              : obterDescricaoConexao(s),
            confianca: s.confianca,
            obsoleto: ehObsoleto,
          };

          return (
            <g
              key={`conn-${index}`}
              className="connection-group"
              style={{ cursor: 'pointer' }}
              onClick={() => tratarCliqueConexao(detalheConexao)}
            >
              {/* Linha da Seta: Vermelha se OBSOLETO, Tracejada se PROVÁVEL, Sólida se CERTO */}
              <line
                x1={startX}
                y1={startY}
                x2={endX}
                y2={endY}
                stroke={strokeColor}
                strokeWidth={ehObsoleto ? 3 : 2}
                strokeDasharray={ehObsoleto ? 'none' : (ehCerto ? 'none' : '6,6')}
                markerEnd={markerId}
                opacity={idOuNomeAtivo && !isAtivo ? 0.25 : 0.9}
                className="connection-line"
              />

              {/* Rótulo curto clicável sobre a conexão */}
              <g transform={`translate(${midX}, ${midY})`}>
                <rect
                  x="-35"
                  y="-10"
                  width="70"
                  height="20"
                  rx="10"
                  fill="#111827"
                  stroke={strokeColor}
                  strokeWidth="1.2"
                  opacity={idOuNomeAtivo && !isAtivo ? 0.3 : 1}
                />
                <text
                  x="0"
                  y="3.5"
                  textAnchor="middle"
                  fill={ehObsoleto ? '#f87171' : '#e5e7eb'}
                  fontSize="10"
                  fontFamily="'JetBrains Mono', monospace"
                  fontWeight="600"
                >
                  {rotulo}
                </text>
              </g>
            </g>
          );
        })}

        {/* 2. Conexão do Nó "Módulos Internos" (quando em layout colapsado) */}
        {!isExpandedLayout && temNoAgrupado && (() => {
          const index = servicosVisiveis.length;
          const angulo = (2 * Math.PI * index) / (totalSlots || 1) - Math.PI / 2;
          const startDist = 65;
          const endDist = raioServicos - 52;
          const startX = cx + startDist * Math.cos(angulo);
          const startY = cy + startDist * Math.sin(angulo);
          const endX = cx + endDist * Math.cos(angulo);
          const endY = cy + endDist * Math.sin(angulo);
          const midX = (startX + endX) / 2;
          const midY = (startY + endY) / 2;

          const strokeColor = alertaModuloInterno ? '#ef4444' : '#8b5cf6';
          const markerId = alertaModuloInterno ? 'url(#arrow-obsoleto)' : 'url(#arrow-modulo)';

          const detalheModulo: ConexaoDetalheInfo = {
            de: 'Projeto Principal',
            para: 'Módulos Internos',
            rotulo: 'INTERNO',
            descricao: 'Conecta aos módulos internos, workspaces e pacotes locais do repositório.',
            confianca: 'certo',
            obsoleto: alertaModuloInterno,
          };

          return (
            <g
              key="conn-modulos-internos"
              className="connection-group"
              style={{ cursor: 'pointer' }}
              onClick={() => tratarCliqueConexao(detalheModulo)}
            >
              <line
                x1={startX}
                y1={startY}
                x2={endX}
                y2={endY}
                stroke={strokeColor}
                strokeWidth="2"
                strokeDasharray="4,4"
                markerEnd={markerId}
                opacity={0.85}
                className="connection-line internal-node-line"
              />
              <g transform={`translate(${midX}, ${midY})`}>
                <rect
                  x="-35"
                  y="-10"
                  width="70"
                  height="20"
                  rx="10"
                  fill="#111827"
                  stroke={strokeColor}
                  strokeWidth="1.2"
                />
                <text
                  x="0"
                  y="3.5"
                  textAnchor="middle"
                  fill="#c4b5fd"
                  fontSize="10"
                  fontFamily="'JetBrains Mono', monospace"
                  fontWeight="600"
                >
                  INTERNO
                </text>
              </g>
            </g>
          );
        })()}

        {/* 3. Conexões dos Nós Filhos de Diretórios (quando em layout expandido) */}
        {isExpandedLayout &&
          listaSubgrupos.map(([nomeSubgrupo, dados], dirIndex: number) => {
            const slotIndex = servicosVisiveis.length + dirIndex;
            const angulo = (2 * Math.PI * slotIndex) / (totalSlots || 1) - Math.PI / 2;
            const startDist = 65;
            const endDist = raioDiretorios - 48;
            const startX = cx + startDist * Math.cos(angulo);
            const startY = cy + startDist * Math.sin(angulo);
            const endX = cx + endDist * Math.cos(angulo);
            const endY = cy + endDist * Math.sin(angulo);
            const midX = (startX + endX) / 2;
            const midY = (startY + endY) / 2;

            const detalheSubgrupo: ConexaoDetalheInfo = {
              de: 'Projeto Principal',
              para: nomeSubgrupo,
              rotulo: 'MODULO',
              descricao: `Conexão ao módulo interno "${nomeSubgrupo}", agrupando ${dados.servicos.length} serviço(s) e ${dados.tecnologias.length} tecnologia(s) locais.`,
              confianca: 'certo',
              obsoleto: false,
            };

            return (
              <g
                key={`conn-dir-${dirIndex}`}
                className="connection-group"
                style={{ cursor: 'pointer' }}
                onClick={() => tratarCliqueConexao(detalheSubgrupo)}
              >
                <line
                  x1={startX}
                  y1={startY}
                  x2={endX}
                  y2={endY}
                  stroke="#8b5cf6"
                  strokeWidth="2"
                  strokeDasharray="4,4"
                  markerEnd="url(#arrow-modulo)"
                  opacity={0.85}
                  className="connection-line internal-node-line"
                />
                <g transform={`translate(${midX}, ${midY})`}>
                  <rect
                    x="-28"
                    y="-9"
                    width="56"
                    height="18"
                    rx="9"
                    fill="#111827"
                    stroke="#8b5cf6"
                    strokeWidth="1.2"
                  />
                  <text
                    x="0"
                    y="3.5"
                    textAnchor="middle"
                    fill="#c4b5fd"
                    fontSize="9"
                    fontFamily="'JetBrains Mono', monospace"
                    fontWeight="600"
                  >
                    MODULO
                  </text>
                </g>
              </g>
            );
          })}

        {/* Nó Central: O Projeto Analisado */}
        <g className="project-node" transform={`translate(${cx}, ${cy})`}>
          <circle r="90" fill="url(#center-glow)" />
          <circle
            r="60"
            fill="#111827"
            stroke="#3b82f6"
            strokeWidth="2.5"
            className="project-circle"
          />
          <text
            x="0"
            y="-10"
            textAnchor="middle"
            fill="#f9fafb"
            fontSize="14"
            fontWeight="700"
          >
            {repoNome.length > 14 ? `${repoNome.slice(0, 12)}…` : repoNome}
          </text>
          <text
            x="0"
            y="8"
            textAnchor="middle"
            fill="#60a5fa"
            fontSize="10"
            fontWeight="500"
          >
            StackAtlas
          </text>
          <text
            x="0"
            y="22"
            textAnchor="middle"
            fill="#9ca3af"
            fontSize="10"
            fontFamily="'JetBrains Mono', monospace"
          >
            {ficha.repo.commit.slice(0, 7)}
          </text>
        </g>

        {/* Nós dos Serviços Visíveis (Camada 1 e Camada 2: Clique foca serviço) */}
        {servicosVisiveis.map((item, index: number) => {
          const s = item.servico;
          const angulo = (2 * Math.PI * index) / (totalSlots || 1) - Math.PI / 2;
          const x = cx + raioServicos * Math.cos(angulo);
          const y = cy + raioServicos * Math.sin(angulo);

          const entradaCat = encontrarEntradaCatalogo(s, catalogo);
          const icone = obterIconeServico(s.id || s.nome, entradaCat?.icone);
          const ehCerto = s.confianca === 'certo';
          const ehObsoleto = item.obsoleto;
          const corBorda = ehObsoleto ? '#ef4444' : (ehCerto ? '#10b981' : '#f59e0b');
          const isSelected = (servicoSelecionado?.id || servicoSelecionado?.nome) === (s.id || s.nome);

          return (
            <g
              key={`serv-${index}`}
              className="service-node-group"
              transform={`translate(${x}, ${y})`}
              onClick={() => {
                if (aoSelecionarServico) {
                  aoSelecionarServico(isSelected ? null : s);
                }
              }}
              onMouseEnter={() => setServicoHover(s.id || s.nome)}
              onMouseLeave={() => setServicoHover(null)}
              style={{ cursor: 'pointer' }}
            >
              {/* Fundo do Card do Nó */}
              <rect
                x="-65"
                y="-35"
                width="130"
                height="70"
                rx="10"
                fill="#1f2937"
                stroke={corBorda}
                strokeWidth={isSelected ? '2.5' : (ehObsoleto ? '2' : '1.5')}
                className="service-card-rect"
                opacity={idOuNomeAtivo && !isSelected && servicoHover !== (s.id || s.nome) ? 0.5 : 1}
              />

              {/* Tag Superior de Alerta Obsoleto (se aplicável) */}
              {ehObsoleto && (
                <g transform="translate(0, -35)">
                  <rect
                    x="-40"
                    y="-8"
                    width="80"
                    height="16"
                    rx="8"
                    fill="#ef4444"
                  />
                  <text
                    x="0"
                    y="3.5"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="9"
                    fontWeight="700"
                  >
                    ⚠ OBSOLETO
                  </text>
                </g>
              )}

              {/* Tag Superior de Confiança (se não for obsoleto) */}
              {!ehObsoleto && (
                <g transform="translate(0, -35)">
                  <rect
                    x="-32"
                    y="-8"
                    width="64"
                    height="16"
                    rx="8"
                    fill={ehCerto ? '#064e3b' : '#78350f'}
                    stroke={ehCerto ? '#10b981' : '#f59e0b'}
                    strokeWidth="0.8"
                  />
                  <text
                    x="0"
                    y="3.5"
                    textAnchor="middle"
                    fill={ehCerto ? '#6ee7b7' : '#fde68a'}
                    fontSize="8.5"
                    fontWeight="700"
                  >
                    {ehCerto ? 'CERTO' : 'PROVÁVEL'}
                  </text>
                </g>
              )}

              {/* Ícone da Ferramenta */}
              <g transform="translate(-46, -12)">
                <circle cx="15" cy="15" r="16" fill="#111827" stroke="#374151" strokeWidth="1" />
                <svg
                  x="5"
                  y="5"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill={icone.hex || '#3b82f6'}
                >
                  <path d={icone.path} />
                </svg>
              </g>

              {/* Nome e Categoria do Serviço */}
              <text
                x="-10"
                y="5"
                fill="#f9fafb"
                fontSize="12.5"
                fontWeight="600"
              >
                {s.nome.length > 11 ? `${s.nome.slice(0, 10)}…` : s.nome}
              </text>
              <text
                x="-10"
                y="19"
                fill="#9ca3af"
                fontSize="9.5"
              >
                {s.subcategoria || s.categoria}
              </text>
            </g>
          );
        })}

        {/* 2. Nó Especial Único: "Módulos Internos" (quando em layout colapsado) */}
        {!isExpandedLayout && temNoAgrupado && (() => {
          const index = servicosVisiveis.length;
          const angulo = (2 * Math.PI * index) / (totalSlots || 1) - Math.PI / 2;
          const x = cx + raioServicos * Math.cos(angulo);
          const y = cy + raioServicos * Math.sin(angulo);
          const iconeModulo = obterIconeServico('modulosinternos');
          const totalAgrupados = servicosAgrupados.length;
          const totalPacotes = ficha.modulosInternos || ficha.naoIdentificados?.length || 0;

          return (
            <g
              key="node-modulos-internos"
              className="service-node-group internal-modules-node"
              transform={`translate(${x}, ${y})`}
              onClick={() => {
                setIsExpandedLayout(true);
                if (aoClicarModulosInternos) {
                  aoClicarModulosInternos(servicosAgrupados.map((s) => s.servico));
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                tratarCliqueModulos();
              }}
              style={{ cursor: 'pointer' }}
            >
              <title>Clique para expandir nós dos módulos no mapa (ou botão direito para abrir modal)</title>
              <rect
                x="-65"
                y="-35"
                width="130"
                height="70"
                rx="10"
                fill="#1f2937"
                stroke={alertaModuloInterno ? '#ef4444' : '#8b5cf6'}
                strokeWidth="2"
                strokeDasharray="3,3"
                className="service-card-rect"
              />

              <g transform="translate(0, -35)">
                <rect
                  x="-38"
                  y="-8"
                  width="76"
                  height="16"
                  rx="8"
                  fill="#4c1d95"
                  stroke="#8b5cf6"
                  strokeWidth="0.8"
                />
                <text
                  x="0"
                  y="3.5"
                  textAnchor="middle"
                  fill="#ddd6fe"
                  fontSize="8.5"
                  fontWeight="700"
                >
                  +{totalAgrupados} SERVIÇOS
                </text>
              </g>

              {/* Ícone de Módulos */}
              <g transform="translate(-46, -12)">
                <circle cx="15" cy="15" r="16" fill="#111827" stroke="#4c1d95" strokeWidth="1" />
                <svg
                  x="5"
                  y="5"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="#a78bfa"
                >
                  <path d={iconeModulo.path} />
                </svg>
              </g>

              <text
                x="-10"
                y="5"
                fill="#f9fafb"
                fontSize="11.5"
                fontWeight="700"
              >
                Módulos Internos
              </text>
              <text
                x="-10"
                y="19"
                fill="#c4b5fd"
                fontSize="9"
              >
                {totalPacotes > 0 ? `${totalPacotes} pacotes locais` : 'Clique p/ expandir'}
              </text>
            </g>
          );
        })()}

        {/* 3. Nós Filhos dos Diretórios/Workspaces (quando isExpandedLayout === true) */}
        {isExpandedLayout &&
          listaSubgrupos.map(([nomeSubgrupo, dados], dirIndex: number) => {
            const slotIndex = servicosVisiveis.length + dirIndex;
            const angulo = (2 * Math.PI * slotIndex) / (totalSlots || 1) - Math.PI / 2;
            const x = cx + raioDiretorios * Math.cos(angulo);
            const y = cy + raioDiretorios * Math.sin(angulo);

            return (
              <g
                key={`node-dir-${dirIndex}`}
                className="directory-node-group"
                transform={`translate(${x}, ${y})`}
                style={{ cursor: 'pointer' }}
                onClick={() => setModalModulosAberto(true)}
              >
                <title>{`Módulo interno: ${nomeSubgrupo}\nClique para ver lista completa no modal`}</title>

                {/* Card do Diretório */}
                <rect
                  x="-65"
                  y="-30"
                  width="130"
                  height="58"
                  rx="10"
                  fill="#17152b"
                  stroke="#8b5cf6"
                  strokeWidth="2"
                  strokeDasharray="3,3"
                  className="service-card-rect directory-card-rect"
                />

                {/* Tag Superior do Diretório */}
                <g transform="translate(0, -30)">
                  <rect
                    x="-36"
                    y="-8"
                    width="72"
                    height="16"
                    rx="8"
                    fill="#4c1d95"
                    stroke="#a78bfa"
                    strokeWidth="0.8"
                  />
                  <text
                    x="0"
                    y="3.5"
                    textAnchor="middle"
                    fill="#ede9fe"
                    fontSize="8.5"
                    fontWeight="700"
                  >
                    {dados.tecnologias.length} PACOTE{dados.tecnologias.length !== 1 ? 'S' : ''}
                  </text>
                </g>

                {/* Ícone de Pasta */}
                <g transform="translate(-52, -10)">
                  <circle cx="12" cy="12" r="14" fill="#111827" stroke="#7c3aed" strokeWidth="1" />
                  <text x="12" y="16" textAnchor="middle" fontSize="13">📁</text>
                </g>

                {/* Nome do Diretório */}
                <text
                  x="-22"
                  y="4"
                  fill="#f9fafb"
                  fontSize="11.5"
                  fontWeight="700"
                >
                  {nomeSubgrupo.length > 13 ? `${nomeSubgrupo.slice(0, 11)}…` : nomeSubgrupo}
                </text>
                <text
                  x="-22"
                  y="18"
                  fill="#c4b5fd"
                  fontSize="9"
                >
                  {dados.servicos.length > 0 ? `${dados.servicos.length} serv. associados` : 'código interno'}
                </text>

                {/* Tags Visuais Menores Penduradas ao Redor do Nó */}
                {dados.tecnologias.length > 0 && (() => {
                  const maxTags = 3;
                  const exibidas = dados.tecnologias.slice(0, maxTags);
                  const excedente = dados.tecnologias.length - maxTags;
                  const tagWidth = 38;
                  const totalW = exibidas.length * tagWidth + (excedente > 0 ? 30 : 0);
                  const startTagX = -totalW / 2 + 19;

                  return (
                    <g transform="translate(0, 36)">
                      {exibidas.map((tech, tIdx) => {
                        const posX = startTagX + tIdx * (tagWidth + 4);
                        const techNome = tech.length > 6 ? `${tech.slice(0, 5)}…` : tech;
                        return (
                          <g key={tIdx} transform={`translate(${posX}, 0)`}>
                            <rect
                              x="-18"
                              y="-7"
                              width="36"
                              height="14"
                              rx="4"
                              fill="#2e1065"
                              stroke="#a78bfa"
                              strokeWidth="0.8"
                              opacity="0.95"
                            />
                            <text
                              x="0"
                              y="3"
                              textAnchor="middle"
                              fill="#f3e8ff"
                              fontSize="7.5"
                              fontWeight="600"
                              fontFamily="'JetBrains Mono', monospace"
                            >
                              {techNome}
                            </text>
                          </g>
                        );
                      })}
                      {excedente > 0 && (
                        <g transform={`translate(${startTagX + exibidas.length * (tagWidth + 4) - 4}, 0)`}>
                          <rect
                            x="-13"
                            y="-7"
                            width="26"
                            height="14"
                            rx="4"
                            fill="#3b0764"
                            stroke="#c084fc"
                            strokeWidth="0.8"
                          />
                          <text
                            x="0"
                            y="3"
                            textAnchor="middle"
                            fill="#e9d5ff"
                            fontSize="7.5"
                            fontWeight="700"
                          >
                            +{excedente}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })()}
              </g>
            );
          })}
      </svg>

      {/* Camada 4: Card Flutuante / Tooltip ao clicar em uma seta */}
      {conexaoAtiva && (
        <ConnectionDetailCard
          conexao={conexaoAtiva}
          aoFechar={() => setConexaoAtiva(null)}
        />
      )}

      {/* Camada 3: Modal de Expansão de Módulos Internos (com Subgrupos de Monorepo) */}
      {modalModulosAberto && (
        <InternalModulesModal
          subgruposMonorepo={subgruposMonorepo}
          aoFechar={() => setModalModulosAberto(false)}
          aoSelecionarServico={aoSelecionarServico}
        />
      )}

      {/* Legenda do Mapa */}
      <div className="map-legend">
        <div
          className="legend-item"
          title="Confirmado por 2 ou mais pistas independentes (ex: biblioteca instalada + variável .env)."
        >
          <span className="legend-line solid" />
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
        {temNoAgrupado && (
          <div
            className="legend-item"
            title="Pastas e pacotes internos do próprio código deste projeto (frameworks e bibliotecas locais)."
          >
            <span className="legend-line" style={{ backgroundColor: '#8b5cf6', borderBottom: '1px dashed' }} />
            <span>{isExpandedLayout ? 'Pastas / Workspaces' : 'Módulos Internos'}</span>
          </div>
        )}
      </div>
    </div>
  );
};
