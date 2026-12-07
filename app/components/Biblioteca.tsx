"use client";
import React, { useState } from 'react';
import type { BibliotecaItem, OrdemTipo, OrdemDirecao } from '../types';
import type { FilaActions } from '../hooks/useFilaActions';
import { api } from '@/lib/client/api';
import { Gift, Music, Trophy, TriangleAlert } from 'lucide-react';
import PainelMusica from './PainelMusica';
import EditorSincronia from './EditorSincronia';
import { avisar } from '@/lib/client/aviso';

const pts = (n: number) => Math.round(n).toLocaleString('pt-BR');
const ROTULO_LETRA: Record<string, string> = { palavra: '', linha: 'letra por linha', texto: 'letra sem tempo', nenhuma: 'sem letra' };

interface BibliotecaProps {
  items: BibliotecaItem[];
  query: string;
  ordemTipo: OrdemTipo;
  ordemDirecao: OrdemDirecao;
  onOrdemTipoChange: (tipo: OrdemTipo) => void;
  onToggleDirecao: () => void;
  filaActions: FilaActions;
  onRefresh: () => void;
}

export default function Biblioteca({
  items,
  query,
  ordemTipo,
  ordemDirecao,
  onOrdemTipoChange,
  onToggleDirecao,
  filaActions,
  onRefresh,
}: BibliotecaProps) {
  const [editingItem, setEditingItem] = useState<BibliotecaItem | null>(null);
  const [tempTitle, setTempTitle] = useState('');
  const [tempArtista, setTempArtista] = useState('');
  const [editorAberto, setEditorAberto] = useState<BibliotecaItem | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [editingLeaderboardIndex, setEditingLeaderboardIndex] = useState<number | null>(null);
  const [tempLeaderboardName, setTempLeaderboardName] = useState('');

  const handleAddToQueue = async (item: BibliotecaItem, surpresa = false) => {
    const r = await filaActions.addSong(item.id, surpresa);
    if (!r.ok && r.erro) avisar(r.erro);
    else if (r.ok && surpresa) avisar('Música surpresa na fila! Só você sabe qual é.', 'surpresa');
    else if (r.ok) avisar(`Na fila: ${item.titulo}`, 'ok');
  };

  return (
    <section>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 md:mb-6 px-2 gap-3 md:gap-4 mt-1 md:mt-0">
        <h2 className="text-lg md:text-xl font-extrabold text-zinc-400">
          {query ? 'Resultados no PC' : 'Sua Biblioteca Local'}
        </h2>

        {!query && (
          <div className="flex items-center gap-1.5 md:gap-2 bg-zinc-950 p-1 md:p-1.5 rounded-lg md:rounded-xl border border-zinc-800">
            <span className="text-[11px] md:text-xs font-bold text-zinc-600 uppercase tracking-widest px-1.5 md:px-2 hidden sm:block">
              Ordenar
            </span>
            <button
              onClick={() => onOrdemTipoChange('adicao')}
              className={`flex items-center gap-1.5 md:gap-2 px-2.5 md:px-3 py-1.5 md:py-2 rounded-lg text-xs md:text-xs font-bold transition-all cursor-pointer ${
                ordemTipo === 'adicao' ? 'bg-emerald-500/20 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
              }`}
            >
              Recentes
            </button>
            <button
              onClick={() => onOrdemTipoChange('alfabetica')}
              className={`flex items-center gap-1.5 md:gap-2 px-2.5 md:px-3 py-1.5 md:py-2 rounded-lg text-xs md:text-xs font-bold transition-all cursor-pointer ${
                ordemTipo === 'alfabetica' ? 'bg-emerald-500/20 text-emerald-400' : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
              }`}
            >
              A-Z
            </button>
            <button
              onClick={onToggleDirecao}
              title={ordemDirecao === 'desc' ? 'Invertendo: mais antigos / Z-A primeiro' : 'Invertendo: mais recentes / A-Z primeiro'}
              className="p-1.5 md:p-2 rounded-lg text-zinc-500 hover:text-emerald-400 hover:bg-zinc-900 transition-all cursor-pointer"
            >
              <svg
                className={`w-3.5 h-3.5 md:w-4 md:h-4 transition-transform duration-300 ${ordemDirecao === 'asc' ? 'rotate-180' : ''}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2.5 md:gap-3">
        {items.map(item => (
          <div
            key={item.id}
            className="group flex items-center justify-between p-3 md:p-4 bg-zinc-900/70 backdrop-blur-sm hover:bg-zinc-850/80 rounded-xl md:rounded-2xl transition-colors border border-zinc-800/50 hover:border-zinc-700 cursor-default"
          >
            <div className="flex items-center gap-3 md:gap-4 min-w-0 flex-1">
              {item.capaUrl ? (
                <img src={item.capaUrl} loading="lazy" alt="" className="w-12 h-12 md:w-14 md:h-14 rounded-lg md:rounded-xl object-cover shadow-sm shrink-0" />
              ) : (
                <div className="w-12 h-12 md:w-14 md:h-14 bg-zinc-800 rounded-lg md:rounded-xl flex items-center justify-center shrink-0">
                  <Music className="w-5 h-5 text-zinc-500" />
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <p className="font-bold text-sm md:text-base text-zinc-200 truncate leading-snug">{item.titulo}</p>
                {item.artista && <p className="text-xs text-zinc-500 font-bold truncate leading-snug">{item.artista}</p>}
                <div className="flex items-center gap-2 mt-0.5 min-w-0">
                  {item.leaderboard.length > 0 && (
                    <p className="text-xs text-amber-500 font-bold tracking-wider uppercase leading-none flex items-center gap-1 truncate">
                      <Trophy className="w-3 h-3 shrink-0" /> {item.leaderboard[0].nome} ({item.leaderboard[0].v === 2 ? `${pts(item.leaderboard[0].score)} pts${item.leaderboard[0].pct != null ? ` · ${item.leaderboard[0].pct}%` : ''}` : `${item.leaderboard[0].score}, antigo`})
                    </p>
                  )}
                  {(ROTULO_LETRA[item.letra] || item.letraStatus === 'suspeita') && (
                    <span className={`text-[11px] font-bold uppercase tracking-wider shrink-0 ${item.letraStatus === 'suspeita' ? 'text-amber-400' : 'text-zinc-600'}`}>
                      {item.letraStatus === 'suspeita' ? <><TriangleAlert className="inline w-3 h-3 -mt-0.5 mr-0.5" />conferir letra</> : ROTULO_LETRA[item.letra]}
                    </span>
                  )}
                </div>
              </div>
            </div>

             <div className="flex items-center gap-1.5 md:gap-2 shrink-0 ml-3">
              {/* Botão de Editar (Lápis) */}
              <button
                onClick={() => {
                  setEditingItem(item);
                  setTempTitle(item.titulo);
                  setTempArtista(item.artista || '');
                  setShowDeleteConfirm(false);
                  setEditingLeaderboardIndex(null);
                  setTempLeaderboardName('');
                }}
                className="p-2 text-zinc-500 hover:text-zinc-350 bg-transparent border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800 rounded-lg md:rounded-xl transition-all cursor-pointer flex items-center justify-center"
                title="Editar música"
              >
                <svg className="w-3.5 h-3.5 md:w-4 md:h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </button>

              {/* Música surpresa: só este aparelho vê o nome até ela começar */}
              <button
                onClick={() => handleAddToQueue(item, true)}
                className="p-2 text-fuchsia-300 hover:text-black bg-transparent border border-fuchsia-400/50 hover:border-fuchsia-400 hover:bg-fuchsia-400 rounded-lg md:rounded-xl transition-all cursor-pointer flex items-center justify-center"
                title="Música surpresa"
                aria-label="Colocar como música surpresa"
              >
                <Gift className="w-3.5 h-3.5 md:w-4 md:h-4" />
              </button>

              {/* Botão de Adicionar à Fila */}
              <button
                onClick={() => handleAddToQueue(item)}
                className="bg-transparent border border-zinc-700 hover:border-emerald-500 hover:bg-emerald-500 text-zinc-300 hover:text-black px-4 md:px-5 py-2 md:py-2.5 rounded-lg md:rounded-xl font-bold text-xs md:text-sm transition-all cursor-pointer"
              >
                + Fila
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Modal de Edição da Música */}
      {editingItem && (
        <div className="fixed inset-0 z-999 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm transition-opacity">
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl w-full max-w-md p-6 shadow-2xl relative overflow-hidden max-h-[92vh] overflow-y-auto custom-scrollbar">
            <h3 className="text-lg font-bold text-white mb-4">Editar Música</h3>
            
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest block mb-2">Título da Música</label>
                <input
                  type="text"
                  value={tempTitle}
                  onChange={e => setTempTitle(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-500 text-white rounded-xl px-4 py-3 text-sm focus:outline-none transition-all"
                  placeholder="Nome da música"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest block mb-2">Artista</label>
                <input
                  type="text"
                  value={tempArtista}
                  onChange={e => setTempArtista(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-500 text-white rounded-xl px-4 py-3 text-sm focus:outline-none transition-all"
                  placeholder="Quem canta"
                />
              </div>

              <PainelMusica item={editingItem} onAbrirEditor={() => setEditorAberto(editingItem)} />

              {/* Gerenciamento de Ranking / Leaderboard */}
              <div className="border-t border-zinc-800/80 pt-4 mt-2">
                <label className="text-xs font-bold text-zinc-500 uppercase tracking-widest block mb-2.5">Ranking Histórico</label>
                {editingItem.leaderboard && editingItem.leaderboard.length > 0 ? (
                  <div className="flex flex-col gap-2 max-h-36 overflow-y-auto custom-scrollbar pr-1">
                    {editingItem.leaderboard.map((entry, index) => {
                      const isEditingThis = editingLeaderboardIndex === index;
                      return (
                        <div key={index} className="flex justify-between items-center bg-zinc-950/60 border border-zinc-800 px-3 py-2 rounded-xl">
                          <div className="flex flex-col min-w-0 flex-1 mr-2">
                            {isEditingThis ? (
                              <input
                                type="text"
                                value={tempLeaderboardName}
                                onChange={e => setTempLeaderboardName(e.target.value)}
                                className="w-full bg-zinc-900 border border-zinc-750 focus:border-emerald-500 text-white rounded-lg px-2 py-1 text-xs focus:outline-none transition-all font-bold"
                                placeholder="Nome do jogador"
                                autoFocus
                              />
                            ) : (
                              <span className="text-xs font-bold text-zinc-200 truncate">{entry.nome}</span>
                            )}
                            <span className="text-[11px] font-mono text-zinc-500 mt-0.5">{entry.v === 2 ? `${pts(entry.score)} pts${entry.pct != null ? ` · ${entry.pct}%` : ''}` : `${entry.score} (sistema antigo)`}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isEditingThis ? (
                              <>
                                {/* Confirmar Edição */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!tempLeaderboardName.trim()) return avisar('O nome não pode ser vazio!');
                                    const updated = editingItem.leaderboard!.map((e, idx) => 
                                      idx === index ? { ...e, nome: tempLeaderboardName.trim() } : e
                                    );

                                    api.biblioteca.ranking(editingItem.id, updated).then(res => {
                                      if (res.success) {
                                        setEditingItem({ ...editingItem, leaderboard: updated });
                                        setEditingLeaderboardIndex(null);
                                        onRefresh();
                                      }
                                    }).catch(() => avisar('Erro ao atualizar leaderboard.'));
                                  }}
                                  className="p-1.5 hover:bg-zinc-800 rounded-lg text-emerald-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                  title="Salvar nome"
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                </button>
                                {/* Cancelar Edição */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLeaderboardIndex(null);
                                    setTempLeaderboardName('');
                                  }}
                                  className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-500 hover:text-red-500 transition-colors cursor-pointer"
                                  title="Cancelar"
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                  </svg>
                                </button>
                              </>
                            ) : (
                              <>
                                {/* Editar Nome */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingLeaderboardIndex(index);
                                    setTempLeaderboardName(entry.nome);
                                  }}
                                  className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                  title="Editar nome"
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                  </svg>
                                </button>
                                
                                {/* Excluir Score */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!confirm(`Remover permanentemente a pontuação de ${entry.nome}?`)) return;
                                    const updated = editingItem.leaderboard!.filter((_, idx) => idx !== index);

                                    api.biblioteca.ranking(editingItem.id, updated).then(res => {
                                      if (res.success) {
                                        setEditingItem({ ...editingItem, leaderboard: updated });
                                        onRefresh();
                                      }
                                    }).catch(() => avisar('Erro ao remover pontuação.'));
                                  }}
                                  className="p-1.5 hover:bg-zinc-850 rounded-lg text-zinc-500 hover:text-red-500 transition-colors cursor-pointer"
                                  title="Excluir pontuação"
                                >
                                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-650 italic">Sem recordes para esta música ainda.</p>
                )}
              </div>

              <div className="flex flex-col gap-2.5 mt-2">
                <div className="flex justify-between gap-3">
                  {/* Botão Vermelho de Apagar com Ícone de Lixeira */}
                  <button
                    onClick={() => setShowDeleteConfirm(true)}
                    className="flex-1 bg-red-650 hover:bg-red-600 text-white border border-red-500/25 py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    Apagar
                  </button>
                  
                  <button
                    onClick={async () => {
                      if (!tempTitle.trim()) return avisar('O título não pode ser vazio!');
                      try {
                        const res = await api.biblioteca.editar(editingItem.id, tempTitle.trim(), tempArtista.trim());
                        if (res.success) {
                          onRefresh();
                          setEditingItem(null);
                          setEditingLeaderboardIndex(null);
                          setTempLeaderboardName('');
                        } else {
                          avisar('Erro ao renomear música.');
                        }
                      } catch {
                        avisar('Erro de conexão.');
                      }
                    }}
                    className="flex-1 bg-emerald-500 text-black hover:bg-emerald-400 py-3 rounded-xl font-bold text-xs transition-all cursor-pointer"
                  >
                    Salvar
                  </button>
                </div>

                <button
                  onClick={() => {
                    setEditingItem(null);
                    setEditingLeaderboardIndex(null);
                    setTempLeaderboardName('');
                  }}
                  className="w-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 py-3 rounded-xl font-bold text-xs transition-all cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>

            {/* Sub-modal de Confirmação de Exclusão */}
            {showDeleteConfirm && (
              <div className="absolute inset-0 bg-zinc-950/95 rounded-3xl p-6 flex flex-col justify-center items-center text-center z-20">
                <svg className="w-12 h-12 text-red-500 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                <h4 className="text-white font-bold text-md mb-2">Excluir música permanentemente?</h4>
                <p className="text-xs text-zinc-400 mb-6 leading-relaxed max-w-[280px]">A pasta da música vai para a lixeira do Dolloke (UVR\lixeira) e some da biblioteca.</p>
                <div className="flex gap-3 w-full">
                  <button
                    onClick={() => setShowDeleteConfirm(false)}
                    className="flex-1 bg-zinc-850 hover:bg-zinc-800 text-zinc-300 py-3 rounded-xl font-bold text-xs cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        const res = await api.biblioteca.apagar(editingItem.id);
                        if (res.success) {
                          onRefresh();
                          setEditingItem(null);
                          setShowDeleteConfirm(false);
                          setEditingLeaderboardIndex(null);
                          setTempLeaderboardName('');
                        } else {
                          avisar('Erro ao excluir música.');
                        }
                      } catch {
                        avisar('Erro de conexão.');
                      }
                    }}
                    className="flex-1 bg-red-650 hover:bg-red-500 text-white py-3 rounded-xl font-bold text-xs cursor-pointer"
                  >
                    Sim, Apagar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {editorAberto && (
        <EditorSincronia songId={editorAberto.id} titulo={editorAberto.titulo} onClose={() => setEditorAberto(null)} onSalvo={onRefresh} />
      )}
    </section>
  );
}
