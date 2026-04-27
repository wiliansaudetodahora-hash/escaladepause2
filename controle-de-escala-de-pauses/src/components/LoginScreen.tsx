import React, { useEffect, useState } from 'react';
import { User } from '../types';
import { getSupabase } from '../lib/supabase';
import { Loader2, Users } from 'lucide-react';

interface LoginScreenProps {
  onLogin: (user: User) => void;
  onClearConfig: () => void;
}

export default function LoginScreen({ onLogin, onClearConfig }: LoginScreenProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');

  useEffect(() => {
    async function fetchUsers() {
      const supabase = getSupabase();
      if (!supabase) {
        setError("Erro na conexão com Supabase.");
        setLoading(false);
        return;
      }

      try {
        const { data, error: sbError } = await supabase.from('users').select('*').order('name');
        if (sbError) throw sbError;
        setUsers(data || []);
      } catch (err: any) {
        console.error(err);
        setError(err.message || "Erro ao buscar usuários. Verifique se executou o SQL!");
      } finally {
        setLoading(false);
      }
    }

    fetchUsers();
  }, []);

  const handleUserClick = (user: User) => {
    if (user.password) {
      setSelectedUser(user);
      setPassword('');
      setLoginError('');
    } else {
      onLogin(user);
    }
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedUser?.password === password) {
      onLogin(selectedUser);
    } else {
      setLoginError('Senha incorreta!');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-emerald-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-neutral-200 flex flex-col justify-center items-center py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-md w-full space-y-8 bg-neutral-900/30 p-10 rounded-2xl border border-neutral-800">
        <div className="text-center">
          <div className="w-16 h-16 bg-neutral-900 border border-neutral-800 rounded-2xl flex items-center justify-center mx-auto mb-6">
             <Users className="h-8 w-8 text-emerald-500" />
          </div>
          <h2 className="mt-6 text-3xl font-bold tracking-tight text-white">Quem é você?</h2>
          <p className="mt-2 text-sm text-neutral-400">Selecione seu usuário para acessar o sistema.</p>
        </div>

        {error ? (
          <div className="bg-red-500/10 border border-red-500/30 text-red-500 p-4 rounded-xl text-sm font-medium">
            {error}
          </div>
        ) : users.length === 0 ? (
          <div className="bg-amber-500/10 border border-amber-500/30 text-amber-500 p-4 rounded-xl text-sm font-medium">
            Nenhum usuário cadastrado. Acesse o Supabase e insira os responsáveis na tabela "users".
          </div>
        ) : selectedUser ? (
          <form onSubmit={handlePasswordSubmit} className="mt-8 space-y-4">
            <div>
              <p className="text-sm font-medium text-neutral-400 mb-2">
                Digite a senha para <strong className="text-white">{selectedUser.name}</strong>
              </p>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 bg-neutral-900/50 border border-neutral-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                placeholder="Sua senha..."
                autoFocus
              />
            </div>
            {loginError && <p className="text-red-500 text-xs font-bold">{loginError}</p>}
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="flex-1 py-3 px-4 bg-neutral-800 text-white rounded-xl hover:bg-neutral-700 transition"
              >
                Voltar
              </button>
              <button
                type="submit"
                className="flex-[2] py-3 px-4 bg-emerald-600 text-white rounded-xl hover:bg-emerald-500 font-semibold transition"
              >
                Entrar
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-8 space-y-3">
            {users.map((user) => (
              <button
                key={user.id}
                onClick={() => handleUserClick(user)}
                className="w-full flex items-center justify-between p-4 border border-neutral-800/80 rounded-xl hover:bg-neutral-800 hover:border-neutral-700 transition-all text-left bg-neutral-900/50 shadow-sm group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-8 h-8 bg-neutral-800 group-hover:bg-neutral-700 rounded-full flex items-center justify-center text-xs font-bold text-neutral-300 transition-colors">
                     {user.name.substring(0, 2).toUpperCase()}
                  </div>
                  <span className="font-medium text-neutral-300 group-hover:text-white transition-colors">{user.name}</span>
                </div>
                <span className="text-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity">→</span >
              </button>
            ))}
          </div>
        )}

        <div className="mt-8 text-center border-t border-neutral-800 pt-6">
          <button
            onClick={onClearConfig}
            className="text-xs font-medium text-neutral-500 hover:text-neutral-300 transition-colors"
          >
            Reconfigurar Banco de Dados
          </button>
        </div>
      </div>
    </div>
  );
}
