import React, { useEffect, useState } from 'react';
import {
  obterFichas,
  executarTestesConexao,
  obterEstadoLocal,
  obterCatalogo,
  analisarRepositorioApi,
  excluirFichaApi,
} from './api.js';
import { Sidebar } from './components/Sidebar.js';
import { MapLayer1 } from './components/MapLayer1.js';
import { NeuralNetworkMap } from './components/NeuralNetworkMap.js';
import { DyhLogo } from './components/DyhLogo.js';
import type { ItemFichaSalva, Ficha, ItemTesteResultado, ServicoFicha, EntradaCatalogoInfo } from './types.js';

type ModoVisualizacao = 'neural' | 'radial';
const STORAGE_MODO_KEY = 'dyh:modo-visualizacao';

function lerModoVisualizacaoInicial(): ModoVisualizacao {
  try {
    const salvo = window.localStorage.getItem(STORAGE_MODO_KEY);
    if (salvo === 'radial' || salvo === 'neural') {
      return salvo;
    }
  } catch {
    // ignora ambientes sem localStorage
  }
  return 'neural';
}

export const App: React.FC = () => {
  const [fichas, setFichas] = useState<ItemFichaSalva[]>([]);
  const [fichaAtivaItem, setFichaAtivaItem] = useState<ItemFichaSalva | null>(null);
  const [catalogo, setCatalogo] = useState<EntradaCatalogoInfo[]>([]);
  const [servicoSelecionado, setServicoSelecionado] = useState<ServicoFicha | null>(null);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [testando, setTestando] = useState<boolean>(false);
  const [erro, setErro] = useState<string | null>(null);
  const [testesEstado, setTestesEstado] = useState<Record<string, ItemTesteResultado>>({});

  // Estados para Análise sob demanda na página
  const [modalNovaAnaliseAberta, setModalNovaAnaliseAberta] = useState<boolean>(false);
  const [urlOuCaminho, setUrlOuCaminho] = useState<string>('');
  const [tokenGit, setTokenGit] = useState<string>('');
  const [analisando, setAnalisando] = useState<boolean>(false);
  const [erroAnalise, setErroAnalise] = useState<string | null>(null);

  // Estados para Exclusão de ficha
  const [modalExcluirAberta, setModalExcluirAberta] = useState<boolean>(false);
  const [excluindo, setExcluindo] = useState<boolean>(false);

  // Modo de visualização do mapa (Rede Neural como padrão, salvo em localStorage)
  const [modoVisualizacao, setModoVisualizacao] = useState<ModoVisualizacao>(lerModoVisualizacaoInicial);

  const alterarModoVisualizacao = (novoModo: ModoVisualizacao) => {
    setModoVisualizacao(novoModo);
    try {
      window.localStorage.setItem(STORAGE_MODO_KEY, novoModo);
    } catch {
      // ignora erro de armazenamento
    }
  };

  // Notificação toast (sucesso ou erro)
  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null);

  function exibirToast(msg: string, tipo?: 'sucesso' | 'erro') {
    const tipoResolvido: 'sucesso' | 'erro' =
      tipo ||
      (/^(erro|falha|não foi possível)/i.test(msg.trim()) ? 'erro' : 'sucesso');
    setToast({ mensagem: msg, tipo: tipoResolvido });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  }

  async function carregarFichas(selecionarArquivo?: string) {
    try {
      setCarregando(true);
      setErro(null);
      const [lista, listaCatalogo] = await Promise.all([
        obterFichas(),
        obterCatalogo(),
      ]);
      setFichas(lista);
      setCatalogo(listaCatalogo);
      if (lista.length > 0) {
        const itemEscolhido = selecionarArquivo
          ? lista.find((f) => f.arquivo === selecionarArquivo) || lista[0]
          : fichaAtivaItem && lista.find((f) => f.arquivo === fichaAtivaItem.arquivo)
          ? fichaAtivaItem
          : lista[0];
        setFichaAtivaItem(itemEscolhido);
        await carregarEstadoFicha(itemEscolhido.arquivo);
      } else {
        setFichaAtivaItem(null);
        setServicoSelecionado(null);
        setTestesEstado({});
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao conectar ao servidor local';
      setErro(msg);
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregarFichas();
  }, []);

  async function carregarEstadoFicha(nomeArquivo: string) {
    try {
      const estado = await obterEstadoLocal(nomeArquivo);
      if (estado && estado.testes) {
        const mapa: Record<string, ItemTesteResultado> = {};
        for (const [sId, item] of Object.entries(estado.testes as Record<string, any>)) {
          mapa[sId] = {
            servicoId: sId,
            servicoNome: sId,
            nivel: item.nivel,
            resultado: item.resultado,
            data: item.data,
            detalhe: item.detalhe,
          };
        }
        setTestesEstado(mapa);
      } else {
        setTestesEstado({});
      }
    } catch {
      setTestesEstado({});
    }
  }

  const aoMudarFicha = async (evento: React.ChangeEvent<HTMLSelectElement>) => {
    const nomeArquivo = evento.target.value;
    const selecionada = fichas.find((f) => f.arquivo === nomeArquivo);
    if (selecionada) {
      setFichaAtivaItem(selecionada);
      setServicoSelecionado(null);
      await carregarEstadoFicha(selecionada.arquivo);
    }
  };

  const aoIniciarNovaAnalise = async (e: React.FormEvent) => {
    e.preventDefault();
    const alvoLimpo = urlOuCaminho.trim();
    if (!alvoLimpo) return;

    try {
      setAnalisando(true);
      setErroAnalise(null);
      const res = await analisarRepositorioApi(alvoLimpo, tokenGit.trim() || undefined);

      // Recarrega a lista completa de fichas atualizadas
      const listaAtualizada = await obterFichas();
      setFichas(listaAtualizada);

      // Seleciona a ficha recém-criada
      const novaFichaItem = listaAtualizada.find((f) => f.arquivo === res.arquivo) || listaAtualizada[0];
      if (novaFichaItem) {
        setFichaAtivaItem(novaFichaItem);
        setServicoSelecionado(null);
        await carregarEstadoFicha(novaFichaItem.arquivo);
      }

      setModalNovaAnaliseAberta(false);
      setUrlOuCaminho('');
      setTokenGit('');
      exibirToast(`✓ Análise de ${res.dono}/${res.nomeRepo} concluída com sucesso!`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao analisar o repositório.';
      setErroAnalise(msg);
    } finally {
      setAnalisando(false);
    }
  };

  const aoConfirmarExclusao = async () => {
    if (!fichaAtivaItem) return;

    try {
      setExcluindo(true);
      const arquivoParaExcluir = fichaAtivaItem.arquivo;
      const nomeIdentificador = `${fichaAtivaItem.dono}/${fichaAtivaItem.repo}`;

      await excluirFichaApi(arquivoParaExcluir);

      const listaRestante = fichas.filter((f) => f.arquivo !== arquivoParaExcluir);
      setFichas(listaRestante);

      if (listaRestante.length > 0) {
        setFichaAtivaItem(listaRestante[0]);
        setServicoSelecionado(null);
        await carregarEstadoFicha(listaRestante[0].arquivo);
      } else {
        setFichaAtivaItem(null);
        setServicoSelecionado(null);
        setTestesEstado({});
      }

      setModalExcluirAberta(false);
      exibirToast(`✓ Ficha ${nomeIdentificador} excluída com sucesso.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao excluir ficha.';
      alert(`Erro ao excluir ficha: ${msg}`);
    } finally {
      setExcluindo(false);
    }
  };

  const aoTestarConexoes = async (chaveAnthropic?: string) => {
    if (!fichaAtivaItem) return;

    try {
      setTestando(true);
      const servicosParaTestar = fichaAtivaItem.ficha.servicos
        .filter((s) => s.id)
        .map((s) => {
          const sId = s.id!.toLowerCase();
          if (sId === 'anthropic') {
            return {
              servicoId: s.id!,
              nivel: 3 as const,
              valorChave: chaveAnthropic || undefined,
            };
          }
          // Para os demais serviços (Supabase, Turso, etc.), roda Nível 2 (alcance)
          return {
            servicoId: s.id!,
            nivel: 2 as const,
          };
        });

      const resposta = await executarTestesConexao(fichaAtivaItem.arquivo, servicosParaTestar);

      const novoMapa = { ...testesEstado };
      for (const res of resposta.resultados) {
        novoMapa[res.servicoId] = res;
      }
      setTestesEstado(novoMapa);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao executar testes';
      alert(`Falha nos testes de conexão: ${msg}`);
    } finally {
      setTestando(false);
    }
  };

  const fichaAtiva = fichaAtivaItem?.ficha || null;

  return (
    <>
      <header className="app-header">
        <div className="brand">
          <DyhLogo size={34} className="brand-logo-svg" />
          <div>
            <h1 className="brand-title">DYH</h1>
            <span className="brand-subtitle">Decode Your Hub &middot; Decodifique Seu Núcleo</span>
          </div>
        </div>

        <div className="header-controls">
          <button
            type="button"
            className="btn-action-primary"
            onClick={() => {
              setErroAnalise(null);
              setModalNovaAnaliseAberta(true);
            }}
            title="Analisar novo repositório ou pasta local"
          >
            <span>+ Nova Análise</span>
          </button>

          {fichas.length > 0 && (
            <>
              <select
                className="fichas-select"
                value={fichaAtivaItem?.arquivo || ''}
                onChange={aoMudarFicha}
                aria-label="Selecionar ficha carregada"
              >
                {fichas.map((f) => (
                  <option key={f.arquivo} value={f.arquivo}>
                    {f.dono}/{f.repo} ({f.commit})
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="btn-action-danger"
                onClick={() => setModalExcluirAberta(true)}
                title="Excluir a ficha selecionada"
                aria-label="Excluir ficha selecionada"
              >
                <span>🗑️ Excluir</span>
              </button>
              <button
                type="button"
                className="btn-action-secondary"
                onClick={async () => {
                  await carregarFichas();
                  exibirToast('Lista de fichas atualizada com sucesso.');
                }}
                title="Recarregar lista de fichas do servidor"
                style={{ padding: '6px 10px', fontSize: '13px' }}
              >
                <span>🔄</span>
              </button>
            </>
          )}

          <div className="status-badge" title="Servidor backend ativo na porta 4173">
            <span className="status-dot"></span>
            <span>127.0.0.1:4173</span>
          </div>
        </div>
      </header>

      <div className="app-container">
        <main className="main-viewport">
          {carregando ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)' }}>
              <p>Carregando fichas locais...</p>
            </div>
          ) : erro ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '12px' }}>
              <p style={{ color: '#ef4444', fontWeight: 600 }}>Não foi possível carregar as fichas:</p>
              <p style={{ color: 'var(--text-muted)', fontSize: '13px' }}>{erro}</p>
              <p style={{ color: 'var(--text-dim)', fontSize: '12px' }}>Certifique-se de que o servidor local está rodando em <code>127.0.0.1:4173</code>.</p>
            </div>
          ) : fichaAtiva ? (
            <>
              <div
                className="view-mode-switcher"
                role="tablist"
                aria-label="Modo de visualização do mapa"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={modoVisualizacao === 'neural'}
                  className={`view-mode-btn ${modoVisualizacao === 'neural' ? 'active' : ''}`}
                  onClick={() => alterarModoVisualizacao('neural')}
                >
                  <span>🧠</span>
                  <span>Rede Neural</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={modoVisualizacao === 'radial'}
                  className={`view-mode-btn ${modoVisualizacao === 'radial' ? 'active' : ''}`}
                  onClick={() => alterarModoVisualizacao('radial')}
                >
                  <span>🎯</span>
                  <span>Radial Clássico</span>
                </button>
              </div>

              <div className="map-repo-badge" aria-label="Repositório em visualização">
                <span className="map-repo-brand-pill">DYH</span>
                <span className="map-repo-sep" aria-hidden="true">&middot;</span>
                <span className="map-repo-name">
                  {fichaAtiva.repo.url.replace(/https?:\/\/github\.com\//, '').replace(/\.git$/, '')}
                </span>
                <code className="map-repo-commit">{fichaAtiva.repo.commit.slice(0, 7)}</code>
              </div>

              {modoVisualizacao === 'neural' ? (
                <NeuralNetworkMap
                  ficha={fichaAtiva}
                  catalogo={catalogo}
                  servicoSelecionado={servicoSelecionado}
                  aoSelecionarServico={setServicoSelecionado}
                />
              ) : (
                <MapLayer1
                  ficha={fichaAtiva}
                  catalogo={catalogo}
                  servicoSelecionado={servicoSelecionado}
                  aoSelecionarServico={setServicoSelecionado}
                />
              )}
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '16px', color: 'var(--text-muted)' }}>
              <div style={{ fontSize: '44px' }}>🗺️</div>
              <p style={{ fontSize: '17px', fontWeight: 700, color: '#fff' }}>Nenhuma ficha de arquitetura carregada</p>
              <p style={{ fontSize: '13px', maxWidth: '420px', textAlign: 'center', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                Você pode analisar repositórios públicos ou privados do GitHub, ou pastas de projetos locais no seu computador.
              </p>
              <button
                type="button"
                className="btn-action-primary"
                style={{ padding: '8px 20px', fontSize: '13.5px' }}
                onClick={() => {
                  setErroAnalise(null);
                  setModalNovaAnaliseAberta(true);
                }}
              >
                + Analisar Primeiro Repositório
              </button>
            </div>
          )}
        </main>

        <Sidebar
          ficha={fichaAtiva}
          arquivoFicha={fichaAtivaItem?.arquivo}
          servicoFocado={servicoSelecionado}
          aoSelecionarServico={setServicoSelecionado}
          aoLimparFoco={() => setServicoSelecionado(null)}
          catalogo={catalogo}
          testesEstado={testesEstado}
          aoTestar={aoTestarConexoes}
          testando={testando}
          aoNotificar={exibirToast}
        />
      </div>

      {/* Modal: Nova Análise de Repositório */}
      {modalNovaAnaliseAberta && (
        <div className="modal-overlay" onClick={() => !analisando && setModalNovaAnaliseAberta(false)}>
          <div className="modal-content" style={{ maxWidth: '560px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">
                <span>➕</span>
                <span>Analisar Novo Repositório</span>
              </h2>
              {!analisando && (
                <button
                  type="button"
                  className="btn-voltar"
                  style={{ margin: 0 }}
                  onClick={() => setModalNovaAnaliseAberta(false)}
                >
                  ✕ Fechar
                </button>
              )}
            </div>

            <form onSubmit={aoIniciarNovaAnalise}>
              <div className="modal-body" style={{ gap: '18px' }}>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                  Informe o repositório que deseja mapear. O DYH clonará rasamente o projeto, detectará serviços e variáveis, e gerará a ficha sem expor segredos.
                </p>

                <div className="form-group">
                  <label className="form-label" htmlFor="input-repo-alvo">
                    <span>URL do GitHub ou Caminho Local:</span>
                  </label>
                  <input
                    id="input-repo-alvo"
                    type="text"
                    className="form-input"
                    placeholder="https://github.com/dono/repo ou fixtures/meu-projeto"
                    value={urlOuCaminho}
                    onChange={(e) => setUrlOuCaminho(e.target.value)}
                    disabled={analisando}
                    required
                    autoFocus
                  />
                  <span className="form-helper">
                    Exemplos: <code>https://github.com/vercel/nextjs-subscription-payments</code> ou uma pasta local.
                  </span>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="input-token-git">
                    <span>Token do GitHub (opcional):</span>
                  </label>
                  <input
                    id="input-token-git"
                    type="password"
                    className="form-input"
                    placeholder="ghp_seu_token_para_repos_privados"
                    value={tokenGit}
                    onChange={(e) => setTokenGit(e.target.value)}
                    disabled={analisando}
                  />
                  <span className="form-helper">
                    Necessário apenas para repositórios privados aos quais você tem acesso. O token nunca é salvo na ficha.
                  </span>
                </div>

                {erroAnalise && (
                  <div className="form-error-banner">
                    <strong>Falha na análise:</strong> {erroAnalise}
                  </div>
                )}

                {analisando && (
                  <div style={{ backgroundColor: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.35)', borderRadius: '8px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#60a5fa', fontWeight: 600, fontSize: '13px' }}>
                      <span className="status-dot" style={{ backgroundColor: '#60a5fa', boxShadow: '0 0 10px #60a5fa' }}></span>
                      <span>Analisando arquitetura e dependências...</span>
                    </div>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0, lineHeight: '1.4' }}>
                      Clonando o repositório de forma rasa e cruzando com o catálogo. Para projetos extensos (como o OmniRoute, com mais de 29 mil arquivos), o download pode levar de 1 a 2 minutos.
                    </p>
                  </div>
                )}
              </div>

              <div style={{ padding: '16px 24px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
                <button
                  type="button"
                  className="btn-action-secondary"
                  onClick={() => setModalNovaAnaliseAberta(false)}
                  disabled={analisando}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn-action-primary"
                  disabled={analisando || !urlOuCaminho.trim()}
                  style={{ padding: '8px 20px', fontSize: '13px' }}
                >
                  {analisando ? 'Analisando...' : 'Iniciar Análise'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmar Exclusão de Ficha */}
      {modalExcluirAberta && fichaAtivaItem && (
        <div className="modal-overlay" onClick={() => !excluindo && setModalExcluirAberta(false)}>
          <div className="modal-content" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title" style={{ color: '#ef4444' }}>
                <span>🗑️</span>
                <span>Excluir Análise</span>
              </h2>
              {!excluindo && (
                <button
                  type="button"
                  className="btn-voltar"
                  style={{ margin: 0 }}
                  onClick={() => setModalExcluirAberta(false)}
                >
                  ✕ Fechar
                </button>
              )}
            </div>

            <div className="modal-body" style={{ gap: '12px' }}>
              <p style={{ fontSize: '13.5px', color: 'var(--text-main)', lineHeight: '1.5' }}>
                Deseja realmente apagar a ficha do repositório <strong>{fichaAtivaItem.dono}/{fichaAtivaItem.repo}</strong>?
              </p>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
                O arquivo salvo <code>{fichaAtivaItem.arquivo}</code> e seus históricos de conexão serão excluídos permanentemente do seu computador.
              </p>
            </div>

            <div style={{ padding: '14px 24px', borderTop: '1px solid var(--border-color)', display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button
                type="button"
                className="btn-action-secondary"
                onClick={() => setModalExcluirAberta(false)}
                disabled={excluindo}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-action-danger"
                onClick={aoConfirmarExclusao}
                disabled={excluindo}
                style={{ padding: '8px 18px', fontSize: '13px' }}
              >
                {excluindo ? 'Excluindo...' : 'Sim, Excluir Ficha'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast de Notificação */}
      {toast && (
        <div
          className={`toast-banner ${toast.tipo === 'erro' ? 'erro' : 'sucesso'}`}
          role={toast.tipo === 'erro' ? 'alert' : 'status'}
        >
          <span>{toast.mensagem}</span>
        </div>
      )}
    </>
  );
};

