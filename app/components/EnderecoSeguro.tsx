"use client";
import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, ShieldCheck, TriangleAlert } from 'lucide-react';

// ==========================================
// ENDEREÇO SEGURO (DuckDNS) nas Configurações
// Com ele, celulares abrem o Dolloke direto (sem o aviso de "não seguro") e o microfone libera.
// ==========================================

interface Status {
  configurado: boolean;
  host?: string;
  ip?: string;
  etapa?: 'emitindo' | 'pronto' | 'erro';
  erro?: string | null;
  venceEm?: number;
  certificado: boolean;
  emUso: boolean;
}

const LINK_DUCK = 'https://www.duckdns.org/';
const LINK_TERMOS = 'https://letsencrypt.org/repository/';

export default function EnderecoSeguro() {
  const [st, setSt] = useState<Status | null>(null);
  const [dominio, setDominio] = useState('');
  const [token, setToken] = useState('');
  const [aceito, setAceito] = useState(false);
  const [msg, setMsg] = useState('');
  const [editando, setEditando] = useState(false);

  const carregar = useCallback(() => {
    fetch('/api/duckdns')
      .then(r => r.json())
      .then(setSt)
      .catch(() => {});
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // enquanto gera o certificado, acompanha de 3 em 3 s
  const emitindo = st?.etapa === 'emitindo';
  useEffect(() => {
    if (!emitindo) return;
    const t = setInterval(carregar, 3000);
    return () => clearInterval(t);
  }, [emitindo, carregar]);

  const enviar = async (corpo: Record<string, unknown>) => {
    setMsg('');
    const r = await fetch('/api/duckdns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(x => x.json())
      .catch(() => ({ ok: false, erro: 'Sem conexão com o servidor' }));
    if (!r.ok) setMsg(r.erro || 'Não deu certo.');
    else {
      setToken('');
      setEditando(false);
      // o script grava "emitindo" em instantes; recarrega logo para começar a acompanhar
      setTimeout(carregar, 1500);
    }
  };

  if (!st) return null;
  const mostrarForm = !st.configurado || editando;

  return (
    <div className="py-3 flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-emerald-400" />
        <p className="text-sm font-bold text-zinc-200">Endereço seguro (DuckDNS)</p>
      </div>
      <p className="text-xs text-zinc-500 leading-snug">
        Celulares abrem direto, sem o aviso de &quot;não seguro&quot;, e o microfone libera em qualquer aparelho. Tudo continua só na rede de casa.
      </p>

      {st.configurado && !editando && (
        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 flex flex-col gap-1.5 text-xs">
          <p className="font-mono text-zinc-200 break-all">https://{st.host}:3000</p>
          {emitindo ? (
            <p className="text-amber-300 font-bold flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Gerando o certificado (1 a 2 minutos)...
            </p>
          ) : st.etapa === 'erro' ? (
            <p className="text-red-300 font-bold flex items-start gap-1.5">
              <TriangleAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {st.erro || 'Falhou.'}
            </p>
          ) : st.certificado ? (
            st.emUso ? (
              <p className="text-emerald-400 font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Funcionando
                {st.venceEm ? ` · renova sozinho (vale até ${new Date(st.venceEm).toLocaleDateString('pt-BR')})` : ''}
              </p>
            ) : (
              <p className="text-amber-300 font-bold">Certificado pronto: feche e abra o Dolloke de novo para começar a usar.</p>
            )
          ) : (
            <p className="text-zinc-400">Aguardando...</p>
          )}
          {st.ip && <p className="text-zinc-500">Apontando para {st.ip}</p>}
          <div className="flex gap-2 mt-1">
            {st.etapa === 'erro' && (
              <button onClick={() => enviar({ acao: 'renovar' })} className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer">
                Tentar de novo
              </button>
            )}
            <button onClick={() => setEditando(true)} className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold cursor-pointer">
              Trocar domínio
            </button>
            <button onClick={() => enviar({ acao: 'remover' })} className="px-3 py-1.5 rounded-lg text-zinc-500 hover:text-red-300 font-bold cursor-pointer">
              Desativar
            </button>
          </div>
        </div>
      )}

      {mostrarForm && (
        <div className="flex flex-col gap-2">
          <ol className="text-xs text-zinc-400 list-decimal pl-4 flex flex-col gap-0.5">
            <li>
              Entre no{' '}
              <a href={LINK_DUCK} target="_blank" rel="noreferrer" className="text-emerald-400 font-bold inline-flex items-center gap-0.5">
                duckdns.org <ExternalLink className="w-3 h-3" />
              </a>{' '}
              (com Google ou GitHub).
            </li>
            <li>Crie um domínio (ex.: dolloke-casa).</li>
            <li>Copie o token que aparece no topo da página e cole aqui.</li>
          </ol>
          <div className="flex items-center bg-zinc-950 border border-zinc-800 focus-within:border-emerald-500 rounded-xl overflow-hidden">
            <input
              value={dominio}
              onChange={e => setDominio(e.target.value)}
              placeholder="dolloke-casa"
              autoCapitalize="none"
              autoCorrect="off"
              className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm text-zinc-100 outline-none"
            />
            <span className="pr-3 text-xs text-zinc-500">.duckdns.org</span>
          </div>
          <input
            type="password"
            value={token}
            onChange={e => setToken(e.target.value)}
            placeholder="Token do DuckDNS"
            autoComplete="off"
            className="bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-sm text-zinc-100 outline-none"
          />
          <label className="flex items-start gap-2 text-xs text-zinc-400 cursor-pointer select-none">
            <input type="checkbox" checked={aceito} onChange={e => setAceito(e.target.checked)} className="w-4 h-4 mt-0.5 accent-emerald-500" />
            <span>
              Aceito os{' '}
              <a href={LINK_TERMOS} target="_blank" rel="noreferrer" className="text-emerald-400 font-bold">
                termos do Let&apos;s Encrypt
              </a>{' '}
              (quem emite o certificado, de graça).
            </span>
          </label>
          <div className="flex gap-2">
            <button
              onClick={() => enviar({ dominio, token, aceito })}
              disabled={!dominio.trim() || !token.trim() || !aceito}
              className="flex-1 py-2.5 rounded-xl bg-emerald-500 text-black text-xs font-black uppercase tracking-wider disabled:opacity-40 cursor-pointer"
            >
              Salvar e gerar certificado
            </button>
            {editando && (
              <button onClick={() => setEditando(false)} className="px-4 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer">
                Cancelar
              </button>
            )}
          </div>
        </div>
      )}
      {msg && <p className="text-xs font-bold text-red-300">{msg}</p>}
    </div>
  );
}
