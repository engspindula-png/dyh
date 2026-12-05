import React, { useState } from 'react';
import type { Ficha, ServicoFicha, ItemTesteResultado, EntradaCatalogoInfo } from '../types.js';
import { exportarGuiaIaApi } from '../api.js';
import { obterIconeServico } from '../utils/icons.js';
import {
  encontrarEntradaCatalogo,
  filtrarVariaveisDoServico,
  obterNomeNivelHumano,
  obterRotuloTesteHumano,
  verificarServicoObsoleto,
} from '../graph/serviceAnalysis.js';

interface SidebarProps {
  ficha: Ficha | null;
  arquivoFicha?: string;
  servicoFocado?: ServicoFicha | null;
  aoSelecionarServico?: (servico: ServicoFicha | null) => void;
  aoLimparFoco?: () => void;
  catalogo?: EntradaCatalogoInfo[];
  testesEstado?: Record<string, ItemTesteResultado>;
  aoTestar?: (chaveAnthropic?: string) => Promise<void> | void;
  testando?: boolean;
  aoNotificar?: (mensagem: string, tipo?: 'sucesso' | 'erro') => void;
}

const TOOLTIP_CONFIANCA =
  'Certo = confirmado por 2 ou mais pistas (ex: biblioteca instalada + variável .env). Provável = apenas 1 pista encontrada no código.';
const TOOLTIP_VARIAVEIS =
  'Chaves, tokens e endereços que você precisa configurar no arquivo .env para o projeto se conectar a este serviço.';
const TOOLTIP_MODULOS =
  'Pastas, pacotes e bibliotecas internas que fazem parte do código deste repositório (fora dos serviços externos em nuvem).';

/**
 * Permite apenas links externos com protocolo http: ou https: (previne javascript: XSS).
 */
function sanitizarUrlExterna(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

async function copiarTextoClipboard(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // tenta fallback abaixo
  }
  try {
    const area = document.createElement('textarea');
    area.value = texto;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export const Sidebar: React.FC<SidebarProps> = ({
  ficha,
  arquivoFicha,
  servicoFocado,
  aoSelecionarServico,
  aoLimparFoco,
  catalogo = [],
  testesEstado = {},
  aoTestar,
  testando = false,
  aoNotificar,
}) => {
  const [chaveAnthropic, setChaveAnthropic] = useState<string>('');
  const [exportandoIa, setExportandoIa] = useState<boolean>(false);
  const [guiaIaCopiado, setGuiaIaCopiado] = useState<boolean>(false);
  const [promptObsoletoCopiado, setPromptObsoletoCopiado] = useState<boolean>(false);

  if (!ficha) {
    return (
      <aside className="sidebar vazioview">
        <div className="sidebar-empty">
          <p>Nenhuma ficha carregada.</p>
        </div>
      </aside>
    );
  }

  const aoCopiarGuiaIa = async () => {
    if (!arquivoFicha || exportandoIa) return;
    try {
      setExportandoIa(true);
      const res = await exportarGuiaIaApi(arquivoFicha);
      const copiado = await copiarTextoClipboard(res.markdown);
      if (copiado) {
        setGuiaIaCopiado(true);
        setTimeout(() => setGuiaIaCopiado(false), 2600);
        aoNotificar?.('✓ Regras para IA (CLAUDE.md) copiadas para a área de transferência!', 'sucesso');
      } else {
        aoNotificar?.('Não foi possível copiar automaticamente. Use o botão "Baixar .md".', 'erro');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao gerar guia CLAUDE.md';
      aoNotificar?.(`Erro ao exportar guia para IA: ${msg}`, 'erro');
    } finally {
      setExportandoIa(false);
    }
  };

  const aoBaixarGuiaIa = async () => {
    if (!arquivoFicha || exportandoIa) return;
    try {
      setExportandoIa(true);
      const res = await exportarGuiaIaApi(arquivoFicha);
      const blob = new Blob([res.markdown], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = res.nomeArquivo || 'CLAUDE.md';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      aoNotificar?.(`✓ Arquivo ${res.nomeArquivo || 'CLAUDE.md'} baixado com sucesso!`, 'sucesso');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao baixar CLAUDE.md';
      aoNotificar?.(`Erro ao baixar guia para IA: ${msg}`, 'erro');
    } finally {
      setExportandoIa(false);
    }
  };

  const aoCopiarPromptCorrecao = async (prompt: string) => {
    const ok = await copiarTextoClipboard(prompt);
    if (ok) {
      setPromptObsoletoCopiado(true);
      setTimeout(() => setPromptObsoletoCopiado(false), 2600);
      aoNotificar?.('✓ Prompt de correção copiado! Cole na sua IA de código.');
    }
  };

  // ==========================================
  // CAMADA 2: Detalhes do Serviço Focado
  // ==========================================
  if (servicoFocado) {
    const entradaCat = encontrarEntradaCatalogo(servicoFocado, catalogo);
    const icone = obterIconeServico(servicoFocado.id || servicoFocado.nome, entradaCat?.icone);
    const ehCerto = servicoFocado.confianca === 'certo';
    const teste = servicoFocado.id ? testesEstado[servicoFocado.id] : undefined;
    const statusObs = verificarServicoObsoleto(servicoFocado, ficha.alertas, catalogo);
    const variaveisDoServico = filtrarVariaveisDoServico(
      servicoFocado,
      ficha.variaveis,
      catalogo
    );

    const linkSite = sanitizarUrlExterna(entradaCat?.site);
    const linkCadastro = sanitizarUrlExterna(entradaCat?.cadastro) || linkSite || 'https://github.com';

    return (
      <aside className="sidebar" aria-label="Painel de detalhes do serviço focado">
        <button
          className="btn-voltar"
          onClick={aoLimparFoco}
          title="Retornar à visão geral de todos os serviços"
        >
          ← Voltar à visão geral
        </button>

        {/* Cabeçalho do Serviço */}
        <div className="sidebar-section foco-header-card">
          <div className="foco-titulo-row">
            <div className="foco-icone-box">
              <svg width="24" height="24" viewBox="0 0 24 24" fill={icone.hex || '#3b82f6'}>
                <path d={icone.path} />
              </svg>
            </div>
            <div>
              <h2 className="foco-nome">{servicoFocado.nome}</h2>
              <span className="foco-sub">
                {servicoFocado.categoria.toUpperCase()} &bull; {servicoFocado.subcategoria}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span
              className={`badge-confianca ${ehCerto ? 'certo' : 'provavel'}`}
              title={TOOLTIP_CONFIANCA}
            >
              {ehCerto ? '✓ CONFIRMADO (2+ PISTAS)' : '? PROVÁVEL (1 PISTA)'}
            </span>
            <span className="help-tooltip" title={TOOLTIP_CONFIANCA} aria-label={TOOLTIP_CONFIANCA}>
              ?
            </span>
          </div>
        </div>

        {/* Alerta de Obsolescência Acionável (se aplicável) */}
        {statusObs.obsoleto && (
          <div className="sidebar-section">
            <div className="alerta-obsoleto-card">
              <div className="alerta-obsoleto-titulo">
                <span>⚠️ Biblioteca Antiga / Descontinuada</span>
              </div>

              <div className="alerta-obsoleto-bloco">
                <span className="alerta-subtitulo">O que está acontecendo:</span>
                <p className="alerta-obsoleto-msg">
                  Este projeto usa uma versão antiga desta biblioteca que foi descontinuada.
                </p>
                {statusObs.dataDescontinuacao && (
                  <span className="alerta-descontinuacao">
                    Descontinuada em: <strong>{statusObs.dataDescontinuacao}</strong>
                  </span>
                )}
              </div>

              <div className="alerta-obsoleto-bloco">
                <span className="alerta-subtitulo">Como resolver:</span>
                <div className="alerta-troca-box">
                  <span className="alerta-troca-label">Trocar</span>
                  <code className="pkg-pill old">
                    {statusObs.pacoteAntigo || 'pacote antigo'}
                  </code>
                  <span className="alerta-troca-arrow">&rarr; por</span>
                  <code className="pkg-pill new">
                    {statusObs.pacoteRecomendado || `SDK atual de ${servicoFocado.nome}`}
                  </code>
                </div>
              </div>

              {statusObs.promptCorrecaoIa && (
                <button
                  type="button"
                  className={`btn-copiar-prompt-ia ${promptObsoletoCopiado ? 'copiado' : ''}`}
                  onClick={() => aoCopiarPromptCorrecao(statusObs.promptCorrecaoIa!)}
                  title="Copia um comando pronto para colar no Claude Code, Cursor ou Copilot"
                >
                  <span>{promptObsoletoCopiado ? '✓' : '✨'}</span>
                  <span>
                    {promptObsoletoCopiado ? 'Copiado!' : 'Copiar prompt para IA corrigir'}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Link Oficial de Cadastro e Site */}
        <div className="sidebar-section">
          <div className="section-title-row">
            <h3 className="section-title">Acesso &amp; Cadastro</h3>
          </div>
          <div className="cadastro-action-card">
            <div>
              <p style={{ fontSize: '12px', fontWeight: 600, color: '#f3f4f6' }}>
                Criar conta ou acessar painel:
              </p>
              {linkSite && (
                <a href={linkSite} target="_blank" rel="noopener noreferrer" className="site-sec-link">
                  Site oficial ({servicoFocado.nome}) ↗
                </a>
              )}
            </div>
            <a
              href={linkCadastro}
              target="_blank"
              rel="noopener noreferrer"
              className="cadastro-btn"
            >
              Criar Conta ↗
            </a>
          </div>
        </div>

        {/* Variáveis de Ambiente do Serviço */}
        <div className="sidebar-section">
          <div className="section-title-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <h3 className="section-title">Variáveis de Ambiente (.env)</h3>
              <span
                className="help-tooltip"
                title={TOOLTIP_VARIAVEIS}
                aria-label={TOOLTIP_VARIAVEIS}
              >
                ?
              </span>
            </div>
            <span className="section-count">{variaveisDoServico.length}</span>
          </div>

          {variaveisDoServico.length === 0 ? (
            <p className="empty-hint">
              Nenhuma chave ou variável de ambiente (.env) foi encontrada para este serviço no repositório.
            </p>
          ) : (
            <div className="variaveis-lista">
              {variaveisDoServico.map((v, i) => {
                const ehObrigatoria = v.obrigatoria === true;
                const ehOpcional = v.obrigatoria === false;
                const flagClass = ehObrigatoria ? 'obrigatoria' : ehOpcional ? 'opcional' : 'nao-definida';
                const flagTexto = ehObrigatoria ? 'Obrigatória' : ehOpcional ? 'Opcional' : 'Declarada';

                return (
                  <div key={i} className="variavel-item-card">
                    <div className="variavel-nome-row">
                      <span className="variavel-nome">{v.nome}</span>
                      <span className={`badge-flag ${flagClass}`}>{flagTexto}</span>
                    </div>
                    {v.descricao && (
                      <p style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{v.descricao}</p>
                    )}
                    <span className="variavel-origem">Arquivo: {v.arquivo}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Onde foi encontrado no projeto */}
        <div className="sidebar-section">
          <div className="section-title-row">
            <h3 className="section-title">Onde foi encontrado</h3>
            <span className="section-count">{servicoFocado.sinais.length}</span>
          </div>
          <div className="sinais-container">
            {servicoFocado.sinais.map((sinal, sIdx) => (
              <div key={sIdx} className="sinal-item">
                <span className={`sinal-tipo tipo-${sinal.tipo}`}>{sinal.tipo}</span>
                <span className="sinal-valor" title={`${sinal.valor} (${sinal.arquivo})`}>
                  {sinal.valor}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Última Verificação de Conexão */}
        {teste && (
          <div className="sidebar-section">
            <div className="section-title-row">
              <h3 className="section-title">Última Verificação</h3>
            </div>
            <div
              style={{
                backgroundColor: 'rgba(0, 0, 0, 0.3)',
                padding: '12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {obterNomeNivelHumano(teste.nivel)}
                </span>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '4px',
                    backgroundColor:
                      teste.resultado === 'ok'
                        ? 'rgba(16, 185, 129, 0.2)'
                        : 'rgba(239, 68, 68, 0.2)',
                    color: teste.resultado === 'ok' ? '#10b981' : '#f87171',
                  }}
                >
                  {obterRotuloTesteHumano(teste.nivel, teste.resultado)}
                </span>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-main)' }}>{teste.detalhe}</p>
              <span style={{ fontSize: '10px', color: 'var(--text-dim)' }}>
                {new Date(teste.data).toLocaleString('pt-BR')}
              </span>
            </div>
          </div>
        )}
      </aside>
    );
  }

  // ==========================================
  // VISÃO GERAL DO PROJETO (Sem foco ativo)
  // ==========================================
  const dataFormatada = new Date(ficha.analisadoEm).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'medium',
  });

  const commitCurto = ficha.repo.commit.slice(0, 7);
  const temAnthropic = ficha.servicos.some((s) => s.id?.toLowerCase() === 'anthropic');
  const totalServicos = ficha.servicos.length;
  const totalVariaveis = (ficha.variaveis || []).length;
  const servicosObsoletos = ficha.servicos.filter(
    (s) => verificarServicoObsoleto(s, ficha.alertas, catalogo).obsoleto
  );

  return (
    <aside className="sidebar" aria-label="Painel de detalhes da ficha">
      {/* Cabeçalho do Repositório */}
      <div className="sidebar-section repo-header-card">
        <div className="repo-badge-row">
          <span className="badge-visibilidade">{ficha.repo.visibilidade.toUpperCase()}</span>
          <span className="badge-branch">branch: {ficha.repo.branch}</span>
        </div>
        <h2 className="repo-title" title={ficha.repo.url}>
          {ficha.repo.url.replace(/https?:\/\/github\.com\//, '').replace(/\.git$/, '')}
        </h2>
        <div className="repo-meta-grid">
          <div className="meta-item">
            <span className="meta-label">Commit:</span>
            <code className="meta-commit" title={ficha.repo.commit}>
              {commitCurto}
            </code>
          </div>
          <div className="meta-item">
            <span className="meta-label">Analisado em:</span>
            <span className="meta-date">{dataFormatada}</span>
          </div>
        </div>
      </div>

      {/* Resumo Prático para o usuário */}
      <div className="sidebar-section resumo-pratico-card">
        <div className="section-title-row">
          <h3 className="section-title">Resumo Prático</h3>
        </div>
        <p className="resumo-pratico-texto">
          Este projeto usa{' '}
          <strong>
            {totalServicos} {totalServicos === 1 ? 'serviço externo' : 'serviços externos'}
          </strong>{' '}
          e pede{' '}
          <strong>
            {totalVariaveis} {totalVariaveis === 1 ? 'chave/configuração' : 'chaves/configurações'}
          </strong>{' '}
          no arquivo <code>.env</code> para rodar.
        </p>

        {servicosObsoletos.length > 0 && (
          <button
            type="button"
            className="resumo-obsoleto-alert"
            onClick={() => aoSelecionarServico?.(servicosObsoletos[0])}
            title="Clique para abrir o serviço com alerta e copiar o comando de correção"
          >
            <span>⚠️</span>
            <span>
              <strong>
                {servicosObsoletos.length}{' '}
                {servicosObsoletos.length === 1
                  ? 'biblioteca antiga encontrada'
                  : 'bibliotecas antigas encontradas'}
              </strong>{' '}
              — clique no item em vermelho para copiar o comando de correção.
            </span>
          </button>
        )}
      </div>

      {/* Exportar Guia para IA (CLAUDE.md) */}
      {arquivoFicha && (
        <div className="sidebar-section guia-ia-card">
          <div className="section-title-row">
            <h3 className="section-title">Guia para IA de Código</h3>
            <span className="section-count">CLAUDE.md</span>
          </div>

          <div className="guia-ia-actions">
            <button
              type="button"
              className={`btn-guia-ia-primary ${guiaIaCopiado ? 'copiado' : ''}`}
              onClick={aoCopiarGuiaIa}
              disabled={exportandoIa}
            >
              <span>{guiaIaCopiado ? '✓' : '🤖'}</span>
              <span>
                {exportandoIa
                  ? 'Gerando guia...'
                  : guiaIaCopiado
                  ? 'Copiado!'
                  : 'Copiar Regras para IA (CLAUDE.md)'}
              </span>
            </button>
            <button
              type="button"
              className="btn-guia-ia-download"
              onClick={aoBaixarGuiaIa}
              disabled={exportandoIa}
              title="Baixar arquivo CLAUDE.md para colocar na raiz do projeto"
            >
              ⬇ Baixar .md
            </button>
          </div>

          <p className="guia-ia-hint">
            Cole este guia na sua IA de código para ela entender o projeto sem sugerir pacotes velhos.
          </p>
        </div>
      )}

      {/* Seção: Verificar Conexões (em linguagem humana) */}
      <div className="sidebar-section">
        <div className="section-title-row">
          <h3 className="section-title">Verificar Conexões</h3>
        </div>
        <div
          style={{
            backgroundColor: 'rgba(0,0,0,0.25)',
            border: '1px solid var(--border-color)',
            borderRadius: '8px',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.45' }}>
            Checa se os serviços estão online e se sua chave de acesso funciona (nada é salvo no disco).
          </p>

          {temAnthropic && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text-dim)' }}>
                Chave da Anthropic (opcional, usada apenas agora):
              </label>
              <input
                type="password"
                placeholder="sk-ant-... (nunca gravada em arquivo)"
                value={chaveAnthropic}
                onChange={(e) => setChaveAnthropic(e.target.value)}
                style={{
                  backgroundColor: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-main)',
                  padding: '6px 10px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontFamily: 'var(--font-mono)',
                }}
              />
            </div>
          )}

          <button
            onClick={() => aoTestar && aoTestar(chaveAnthropic)}
            disabled={testando}
            style={{
              backgroundColor: testando ? '#4b5563' : '#2563eb',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              padding: '8px 14px',
              fontWeight: 600,
              fontSize: '13px',
              cursor: testando ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
          >
            {testando ? 'Verificando serviços...' : '⚡ Verificar Conexões'}
          </button>
        </div>
      </div>

      {/* Lista de Serviços Externos */}
      <div className="sidebar-section">
        <div className="section-title-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <h3 className="section-title">Serviços Externos</h3>
            <span
              className="help-tooltip"
              title={TOOLTIP_CONFIANCA}
              aria-label={TOOLTIP_CONFIANCA}
            >
              ?
            </span>
          </div>
          <span className="section-count">{ficha.servicos.length}</span>
        </div>

        {ficha.servicos.length === 0 ? (
          <div style={{ backgroundColor: 'rgba(0,0,0,0.25)', border: '1px solid var(--border-color)', borderRadius: '8px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <p className="empty-hint" style={{ margin: 0 }}>
              Nenhum serviço externo catalogado (como Supabase, Turso, Stripe ou Anthropic) foi encontrado diretamente neste projeto.
            </p>
            {ficha.naoIdentificados && ficha.naoIdentificados.length > 0 && (
              <p style={{ fontSize: '11.5px', color: '#c4b5fd', margin: 0, lineHeight: '1.4' }}>
                ✓ <strong>{ficha.naoIdentificados.length} tecnologias locais</strong> foram detectadas. Clique em um módulo à esquerda no mapa para expandi-las.
              </p>
            )}
          </div>
        ) : (
          <div className="servicos-lista">
            {ficha.servicos.map((s: ServicoFicha, idx: number) => {
              const ehCerto = s.confianca === 'certo';
              const teste = s.id ? testesEstado[s.id] : undefined;
              const statusObs = verificarServicoObsoleto(s, ficha.alertas, catalogo);

              return (
                <div
                  key={idx}
                  className={`servico-card ${
                    statusObs.obsoleto
                      ? 'status-obsoleto'
                      : ehCerto
                      ? 'confianca-certo'
                      : 'confianca-provavel'
                  }`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => aoSelecionarServico?.(s)}
                  title="Clique para ver detalhes, chaves .env e ações recomendadas"
                >
                  <div className="servico-header">
                    <div className="servico-identificacao">
                      <strong className="servico-nome">{s.nome}</strong>
                      <span className="servico-cat">{s.categoria} / {s.subcategoria}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {statusObs.obsoleto && (
                        <span style={{ fontSize: '10px', background: '#ef4444', color: '#fff', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>
                          ⚠ OBSOLETO
                        </span>
                      )}
                      <span
                        className={`badge-confianca ${ehCerto ? 'certo' : 'provavel'}`}
                        title={TOOLTIP_CONFIANCA}
                      >
                        {ehCerto ? '✓ CERTO' : '? PROVÁVEL'}
                      </span>
                    </div>
                  </div>

                  {/* Status da Verificação de Conexão em linguagem humana */}
                  {teste && (
                    <div
                      style={{
                        backgroundColor: 'rgba(0, 0, 0, 0.25)',
                        padding: '6px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span style={{ color: 'var(--text-muted)' }}>
                        {obterNomeNivelHumano(teste.nivel)}:
                      </span>
                      <span
                        style={{
                          fontWeight: 700,
                          color:
                            teste.resultado === 'ok'
                              ? '#10b981'
                              : teste.resultado === 'chave_invalida'
                              ? '#f87171'
                              : '#f59e0b',
                        }}
                      >
                        {obterRotuloTesteHumano(teste.nivel, teste.resultado)}
                      </span>
                    </div>
                  )}

                  {/* Lista resumida de onde foi encontrado */}
                  <div className="sinais-container">
                    <span className="sinais-label">Onde foi encontrado:</span>
                    {s.sinais.map((sinal, sIdx) => (
                      <div key={sIdx} className="sinal-item">
                        <span className={`sinal-tipo tipo-${sinal.tipo}`}>{sinal.tipo}</span>
                        <span className="sinal-valor" title={`${sinal.valor} (${sinal.arquivo})`}>
                          {sinal.valor}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lista de Tecnologias Locais / Módulos Internos */}
      {ficha.naoIdentificados && ficha.naoIdentificados.length > 0 && (
        <div className="sidebar-section">
          <div className="section-title-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <h3 className="section-title">Módulos Internos &amp; Bibliotecas</h3>
              <span
                className="help-tooltip"
                title={TOOLTIP_MODULOS}
                aria-label={TOOLTIP_MODULOS}
              >
                ?
              </span>
            </div>
            <span className="section-count">{ficha.naoIdentificados.length}</span>
          </div>
          <div className="tech-tags-grid">
            {ficha.naoIdentificados.map((item, idx) => (
              <span key={idx} className="tech-tag" title={item.motivo}>
                {item.sinal}
              </span>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};
