import React, { useState } from 'react';
import { Database, Key, CheckCircle, DatabaseZap } from 'lucide-react';
import { saveSupabaseConfig, resetSupabaseInstance } from '../lib/supabase';

interface SetupScreenProps {
  onSetupComplete: () => void;
}

const SQL_CODE = `
-- Tabela de Usuários
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  role TEXT DEFAULT 'user',
  password TEXT
);

-- Tabela de Escala/Pauses
CREATE TABLE IF NOT EXISTS campaign_pauses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheduled_date DATE NOT NULL UNIQUE,
  responsible_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_completed BOOLEAN DEFAULT FALSE,
  completed_at TIMESTAMP WITH TIME ZONE,
  completed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Caso a tabela já exista (atualizações)
ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'user';
ALTER TABLE users ADD COLUMN IF NOT EXISTS password TEXT;

-- Forçar restrições de ON DELETE CASCADE para não dar erro ao excluir usuário
ALTER TABLE campaign_pauses DROP CONSTRAINT IF EXISTS campaign_pauses_responsible_id_fkey;
ALTER TABLE campaign_pauses ADD CONSTRAINT campaign_pauses_responsible_id_fkey FOREIGN KEY (responsible_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE campaign_pauses DROP CONSTRAINT IF EXISTS campaign_pauses_completed_by_fkey;
ALTER TABLE campaign_pauses ADD CONSTRAINT campaign_pauses_completed_by_fkey FOREIGN KEY (completed_by) REFERENCES users(id) ON DELETE SET NULL;

-- Inserir o Administrador Will
INSERT INTO users (name, role, password) 
VALUES ('Will', 'admin', '99561974Wilian') 
ON CONFLICT (name) DO UPDATE SET role = 'admin', password = '99561974Wilian';

-- IMPORTANTE: Desativar Row Level Security (RLS) para testes ou uso interno simples
ALTER TABLE users DISABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_pauses DISABLE ROW LEVEL SECURITY;

-- Habilitar Realtime
begin;
  drop publication if exists supabase_realtime;
  create publication supabase_realtime;
commit;
ALTER PUBLICATION supabase_realtime ADD TABLE campaign_pauses;
ALTER PUBLICATION supabase_realtime ADD TABLE users;
`;

export default function SetupScreen({ onSetupComplete }: SetupScreenProps) {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(SQL_CODE);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (url && key) {
      saveSupabaseConfig(url.trim(), key.trim());
      resetSupabaseInstance();
      onSetupComplete();
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-neutral-200 flex flex-col items-center py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-3xl w-full space-y-8 bg-neutral-900/30 p-10 rounded-xl border border-neutral-800">
        <div className="text-center">
          <DatabaseZap className="mx-auto h-12 w-12 text-emerald-500" />
          <h2 className="mt-6 text-3xl font-extrabold text-white">Configuração Inicial</h2>
          <p className="mt-2 text-sm text-neutral-400">
            Configure seu banco de dados Supabase para iniciar o sistema de pauses.
          </p>
        </div>

        <div className="bg-emerald-950/20 border border-emerald-900/50 text-emerald-500 p-4 rounded-lg text-sm mb-6">
          <strong>Passo 1:</strong> Crie um projeto no <a href="https://supabase.com" target="_blank" rel="noreferrer" className="underline hover:text-emerald-400">Supabase</a>.<br/>
          <strong>Passo 2:</strong> Vá em "SQL Editor", crie uma nova query, cole o código abaixo e execute para criar as tabelas.<br/>
          <strong>Passo 3:</strong> Pegue o URL e Anon Key em "Project Settings" &gt; "API" e cole nos campos abaixo.
        </div>

        <div className="relative mb-8">
          <div className="flex justify-between items-center bg-neutral-900 text-neutral-400 px-4 py-2 rounded-t-lg border border-neutral-800 border-b-0">
            <span className="text-xs font-mono">schema.sql</span>
            <button
              onClick={handleCopy}
              className="text-xs bg-neutral-800 hover:bg-neutral-700 px-3 py-1 rounded transition-colors flex items-center gap-1 text-neutral-300"
            >
              {copied ? <CheckCircle className="w-3 h-3 text-emerald-500" /> : null}
              {copied ? 'Copiado!' : 'Copiar SQL'}
            </button>
          </div>
          <pre className="bg-black/50 text-neutral-300 p-4 rounded-b-lg overflow-x-auto text-sm font-mono whitespace-pre-wrap border border-neutral-800">
            {SQL_CODE}
          </pre>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div>
              <label htmlFor="url" className="text-sm font-medium text-neutral-400 flex items-center gap-2 mb-1">
                <Database className="w-4 h-4" />
                Supabase Project URL
              </label>
              <input
                id="url"
                name="url"
                type="url"
                required
                className="appearance-none rounded-md relative block w-full px-3 py-2 bg-neutral-900/50 border border-neutral-800 placeholder-neutral-600 text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 sm:text-sm transition-all"
                placeholder="https://xxxxxx.supabase.co"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="key" className="text-sm font-medium text-neutral-400 flex items-center gap-2 mb-1">
                <Key className="w-4 h-4" />
                Supabase Anon Key
              </label>
              <input
                id="key"
                name="key"
                type="text"
                required
                className="appearance-none rounded-md relative block w-full px-3 py-2 bg-neutral-900/50 border border-neutral-800 placeholder-neutral-600 text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 sm:text-sm transition-all"
                placeholder="eyJhbGciOiJIUzI1NiIsInR..."
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </div>
          </div>

          <div>
            <button
              type="submit"
              className="w-full flex justify-center py-3 px-4 rounded-xl font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-900/20 active:scale-95 transition-transform"
            >
              Salvar e Entrar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
