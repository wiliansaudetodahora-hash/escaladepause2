import React, { useEffect, useState } from 'react';
import { format, parseISO, addDays, startOfToday, isSameDay, addMonths, differenceInDays, isWeekend, getDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CampaignPause, User } from '../types';
import { getSupabase } from '../lib/supabase';
import { LayoutDashboard, Calendar, History, LogOut, Trash2, Loader2, Users } from 'lucide-react';

interface DashboardProps {
  currentUser: User;
  onLogout: () => void;
}

export default function Dashboard({ currentUser, onLogout }: DashboardProps) {
  const [pauses, setPauses] = useState<CampaignPause[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'users'>('dashboard');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  const supabase = getSupabase()!;

  const fetchData = async () => {
    try {
      const { data: usersData } = await supabase.from('users').select('*').order('name');
      if (usersData) setUsers(usersData);

      const { data: pausesData, error: pausesError } = await supabase
        .from('campaign_pauses')
        .select(`
          *,
          responsible:users!campaign_pauses_responsible_id_fkey(id, name),
          completer:users!campaign_pauses_completed_by_fkey(id, name)
        `)
        .order('scheduled_date', { ascending: true });
        
      if (pausesError) throw pausesError;
      setPauses((pausesData as any[]) || []);
    } catch (err) {
      console.error('Error fetching data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const channel = supabase.channel('realtime-pauses')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'campaign_pauses' }, () => {
        fetchData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const handleGenerateScale = async () => {
    if (users.length === 0) {
      alert('É necessário ter usuários cadastrados na aba Usuários para gerar a escala de rodízio.');
      return;
    }
    setGenerating(true);
    try {
      let startDate = startOfToday();
      if (pauses.length > 0) {
        const lastDateStr = pauses[pauses.length - 1].scheduled_date;
        startDate = addDays(parseISO(lastDateStr), 1);
      } else {
        startDate = addDays(startOfToday(), 1);
      }

      // Sorted users to guarantee order: Will -> Cicero -> André -> others
      const sortedUsers = [...users].sort((a, b) => {
        const order = ['Will', 'Cicero', 'André'];
        const indexA = order.indexOf(a.name);
        const indexB = order.indexOf(b.name);
        if (indexA !== -1 && indexB !== -1) return indexA - indexB;
        if (indexA !== -1) return -1;
        if (indexB !== -1) return 1;
        return a.name.localeCompare(b.name);
      });

      let nextWeekdayUserIndex = 0;
      let weekdayCount = 0;
      let nextWeekendUserIndex = 0;

      if (pauses.length > 0) {
        const pastWeekdays = pauses.filter(p => !isWeekend(parseISO(p.scheduled_date)));
        if (pastWeekdays.length > 0) {
          const lastWd = pastWeekdays[pastWeekdays.length - 1];
          nextWeekdayUserIndex = sortedUsers.findIndex(u => u.id === lastWd.responsible_id);
          if (nextWeekdayUserIndex < 0) nextWeekdayUserIndex = 0;
          
          weekdayCount = 0;
          for (let i = pastWeekdays.length - 1; i >= 0; i--) {
            if (pastWeekdays[i].responsible_id === lastWd.responsible_id) {
              weekdayCount++;
            } else {
              break;
            }
          }
          if (weekdayCount >= 2) {
             weekdayCount = 0;
             nextWeekdayUserIndex = (nextWeekdayUserIndex + 1) % sortedUsers.length;
          }
        }

        const pastWeekends = pauses.filter(p => isWeekend(parseISO(p.scheduled_date)));
        if (pastWeekends.length > 0) {
           const lastWe = pastWeekends[pastWeekends.length - 1];
           nextWeekendUserIndex = sortedUsers.findIndex(u => u.id === lastWe.responsible_id);
           if (nextWeekendUserIndex < 0) nextWeekendUserIndex = 0;
           
           if (getDay(parseISO(lastWe.scheduled_date)) === 0) { // 0 is Sunday
              nextWeekendUserIndex = (nextWeekendUserIndex + 1) % sortedUsers.length;
           }
        }
      }
      
      const endDate = addMonths(startDate, 1);
      const daysToGenerate = Math.max(1, differenceInDays(endDate, startDate));

      const newItems = [];
      for (let i = 0; i < daysToGenerate; i++) {
        const targetDate = addDays(startDate, i);
        const dateIsWeekend = isWeekend(targetDate);
        let userForDay;

        if (dateIsWeekend) {
           userForDay = sortedUsers[nextWeekendUserIndex];
           if (getDay(targetDate) === 0) { // After assigning Sunday, switch to next for next weekend
              nextWeekendUserIndex = (nextWeekendUserIndex + 1) % sortedUsers.length;
           }
        } else {
           userForDay = sortedUsers[nextWeekdayUserIndex];
           weekdayCount++;
           if (weekdayCount >= 2) {
              weekdayCount = 0;
              nextWeekdayUserIndex = (nextWeekdayUserIndex + 1) % sortedUsers.length;
           }
        }

        newItems.push({
          scheduled_date: format(targetDate, 'yyyy-MM-dd'),
          responsible_id: userForDay.id,
        });
      }
      const { error } = await supabase.from('campaign_pauses').insert(newItems);
      if (error) {
        if (error.code === '23505') {
           alert('Existem datas conflitantes. Limpe o histórico se deseja recriar sobre essas datas.');
        } else throw error;
      } else {
         alert(`Gerado ${daysToGenerate} dias com sucesso!`);
      }
    } catch (err: any) {
      console.error(err);
      alert('Erro ao gerar escala: verifique se o RLS está desativado. Detalhes: ' + err.message);
    } finally {
      setGenerating(false);
      fetchData();
    }
  };

  const [confirmDialog, setConfirmDialog] = useState<{message: string, action: () => void} | null>(null);

  const handleTogglePause = async (pauseId: string, currentStatus: boolean) => {
    try {
      const { error } = await supabase
        .from('campaign_pauses')
        .update({
          is_completed: !currentStatus,
          completed_at: !currentStatus ? new Date().toISOString() : null,
          completed_by: !currentStatus ? currentUser.id : null,
        })
        .eq('id', pauseId);

      if (error) throw error;
    } catch (err: any) {
      console.error(err);
      setConfirmDialog({ message: 'Erro ao atualizar: ' + err.message, action: () => setConfirmDialog(null) });
    }
  };

  const handleResetScale = async () => {
    setConfirmDialog({
      message: 'Tem certeza que deseja APAGAR TODO o histórico de pauses? Isso não pode ser desfeito.',
      action: async () => {
        setConfirmDialog(null);
        try {
          const { error } = await supabase.from('campaign_pauses').delete().not('id', 'is', null);
          if (error) throw error;
          fetchData();
        } catch (err: any) {
          console.error(err);
        }
      }
    });
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim()) return;
    setCreatingUser(true);
    try {
      const { error } = await supabase.from('users').insert([{
        name: newUserName.trim(),
        role: 'user',
        password: newUserPassword.trim() || null
      }]);
      if (error) {
         if (error.code === '23505') alert('Usuário já existe!');
         else throw error;
      } else {
         setNewUserName('');
         setNewUserPassword('');
         fetchData();
         alert('Usuário criado com sucesso!');
      }
    } catch (err: any) {
      console.error(err);
      alert('Erro ao criar usuário: ' + err.message);
    } finally {
      setCreatingUser(false);
    }
  };

  const handleDeleteUser = async (id: string, name: string) => {
    setConfirmDialog({
      message: `Deseja realmente excluir o usuário ${name}? Todos os pauses atrelados a ele também serão apagados.`,
      action: async () => {
        setConfirmDialog(null);
        try {
          const { error: err1 } = await supabase.from('campaign_pauses').delete().eq('responsible_id', id);
          if (err1) throw err1;
          const { error: err2 } = await supabase.from('campaign_pauses').delete().eq('completed_by', id);
          if (err2) throw err2;
          const { error: err3 } = await supabase.from('users').delete().eq('id', id);
          if (err3) throw err3;
          fetchData();
        } catch(err: any) {
          console.error(err);
          setConfirmDialog({ message: 'Erro ao excluir usuário: ' + err.message, action: () => setConfirmDialog(null) });
        }
      }
    });
  };

  if (loading) {
    return <div className="min-h-screen bg-[#050505] flex items-center justify-center"><Loader2 className="animate-spin text-emerald-500 w-8 h-8" /></div>;
  }

  const todayStr = format(startOfToday(), 'yyyy-MM-dd');
  const todayPause = pauses.find(p => p.scheduled_date === todayStr);

  const upcomingPauses = pauses.filter(p => p.scheduled_date >= todayStr).slice(0, 21); // Keep max 21 in view
  const pastPauses = pauses.filter(p => p.scheduled_date < todayStr).reverse();

  // Find next user
  const tomorrowStr = format(addDays(startOfToday(), 1), 'yyyy-MM-dd');
  const tomorrowPause = pauses.find(p => p.scheduled_date === tomorrowStr);
  const nextUser = tomorrowPause?.responsible?.name || 'Não agendado';

  // Success rate
  const totalConcluded = pauses.filter(p => p.is_completed).length;
  const totalDue = pauses.filter(p => p.scheduled_date < todayStr || isSameDay(parseISO(p.scheduled_date), startOfToday())).length;
  const successRate = totalDue > 0 ? ((totalConcluded / totalDue) * 100).toFixed(1) : '100.0';

  // Streak
  let streak = 0;
  for (let i = 0; i < pastPauses.length; i++) {
    if (pastPauses[i].is_completed) streak++;
    else break;
  }
  if (todayPause && todayPause.is_completed) streak++;

  const userInitials = currentUser.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();

  return (
    <div className="w-full min-h-screen bg-neutral-950 text-neutral-200 font-sans flex flex-col md:flex-row overflow-hidden">
      {/* Sidebar Navigation */}
      <aside className="w-full md:w-64 border-b md:border-r md:border-b-0 border-neutral-800 flex flex-col shrink-0">
        <div className="p-6 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center text-black font-bold">C</div>
            <h1 className="text-lg font-semibold tracking-tight">CampaignPause</h1>
          </div>
        </div>
        
        <nav className="flex-1 p-4 space-y-2 hidden md:block">
          <div onClick={() => setActiveTab('dashboard')} className={`${activeTab === 'dashboard' ? 'bg-neutral-800 text-white' : 'hover:bg-neutral-900 text-neutral-400'} px-4 py-2 rounded-md flex items-center gap-3 cursor-pointer transition-colors`}>
            <LayoutDashboard className="w-5 h-5" />
            Dashboard
          </div>
          <div onClick={handleGenerateScale} className={`${generating ? 'opacity-50' : 'hover:bg-neutral-900'} px-4 py-2 rounded-md flex items-center gap-3 text-neutral-400 cursor-pointer transition-colors`}>
            {generating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Calendar className="w-5 h-5" />}
            Gerar +1 Mês
          </div>
          {currentUser.role === 'admin' && (
            <div onClick={() => setActiveTab('users')} className={`${activeTab === 'users' ? 'bg-neutral-800 text-white' : 'hover:bg-neutral-900 text-neutral-400'} px-4 py-2 rounded-md flex items-center gap-3 cursor-pointer transition-colors`}>
              <Users className="w-5 h-5" />
              Usuários
            </div>
          )}
          <div className="hover:bg-transparent px-4 py-2 flex items-center gap-3 text-neutral-600 pointer-events-none">
            <History className="w-5 h-5" />
            Histórico (Abaixo)
          </div>
          <div onClick={onLogout} className="hover:bg-neutral-900 px-4 py-2 rounded-md flex items-center gap-3 text-neutral-400 cursor-pointer mt-auto text-red-400 transition-colors">
            <LogOut className="w-5 h-5" />
            Sair
          </div>
        </nav>

        <div className="p-4 border-t border-neutral-800 hidden md:block mt-auto">
          <div className="flex items-center gap-3 bg-neutral-900 p-3 rounded-lg border border-neutral-800">
            <div className="w-10 h-10 bg-neutral-700 rounded-full flex items-center justify-center font-bold text-white tracking-widest text-sm">{userInitials}</div>
            <div className="text-sm">
              <p className="font-medium text-white line-clamp-1">{currentUser.name}</p>
              <p className="text-xs text-neutral-500 line-clamp-1">Usuário</p>
            </div>
          </div>
        </div>
        
        {/* Mobile quick actions */}
        <div className="flex md:hidden p-4 gap-2 overflow-x-auto border-b border-neutral-900 bg-[#050505]">
          <button onClick={handleGenerateScale} disabled={generating} className="flex items-center gap-2 px-3 py-1.5 bg-neutral-900 rounded-lg text-sm whitespace-nowrap text-neutral-300">
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Calendar className="w-4 h-4" />}
            +1 Mês
          </button>
          <button onClick={onLogout} className="flex items-center gap-2 px-3 py-1.5 bg-neutral-900 rounded-lg text-sm whitespace-nowrap text-red-400">
            Sair
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col bg-[#050505] md:overflow-y-auto">
        {activeTab === 'users' ? (
          <div className="p-6 md:p-8">
            <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2"><Users className="w-6 h-6 text-emerald-500"/> Gerenciar Usuários</h2>
            <div className="bg-neutral-900/30 border border-neutral-800 rounded-xl p-6 mb-8">
              <h3 className="text-sm font-medium text-neutral-400 mb-4">Adicionar Novo Usuário</h3>
              <form onSubmit={handleCreateUser} className="flex gap-4">
                <input type="text" value={newUserName} onChange={e => setNewUserName(e.target.value)} placeholder="Nome" className="flex-1 px-4 py-2 bg-neutral-900/50 border border-neutral-800 rounded-xl text-white outline-none focus:border-emerald-500" required />
                <input type="password" value={newUserPassword} onChange={e => setNewUserPassword(e.target.value)} placeholder="Senha (Opcional)" className="flex-1 px-4 py-2 bg-neutral-900/50 border border-neutral-800 rounded-xl text-white outline-none focus:border-emerald-500" />
                <button type="submit" disabled={creatingUser} className="px-6 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-xl flex items-center justify-center min-w-[120px]">
                  {creatingUser ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Adicionar'}
                </button>
              </form>
            </div>
            <div className="bg-neutral-900/30 border border-neutral-800 rounded-xl p-0 overflow-hidden">
              <table className="w-full text-left text-sm text-neutral-300">
                <thead className="bg-neutral-900 text-neutral-500 font-medium">
                  <tr>
                    <th className="px-6 py-4">Nome</th>
                    <th className="px-6 py-4">Papel</th>
                    <th className="px-6 py-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800">
                  {users.map(u => (
                    <tr key={u.id} className="hover:bg-neutral-900/50">
                      <td className="px-6 py-4 font-medium text-white">{u.name} {u.id === currentUser.id && <span className="text-emerald-500 ml-2 text-xs italic opacity-70">(Você)</span>}</td>
                      <td className="px-6 py-4">{u.role === 'admin' ? <span className="text-emerald-500 font-bold text-[10px] uppercase bg-emerald-500/10 border border-emerald-500/30 px-2 py-1 rounded">Admin</span> : 'Usuário'}</td>
                      <td className="px-6 py-4 text-right">
                        {u.id !== currentUser.id && (
                           <button onClick={() => handleDeleteUser(u.id, u.name)} className="text-red-500 hover:text-red-400 p-2"><Trash2 className="w-4 h-4 ml-auto" /></button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <>
            {/* Top Control Bar */}
        <section className="p-6 md:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-neutral-500 mb-2">Status de Hoje</h2>
            <div className="flex items-center gap-4 flex-wrap">
              <div className="text-4xl md:text-5xl font-light text-white">
                {todayPause ? todayPause.responsible?.name : 'Sem Escala'}
              </div>
              {todayPause ? (
                <div className={`px-3 py-1 border rounded text-xs font-bold ${
                  todayPause.is_completed 
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500' 
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-500'
                }`}>
                  {todayPause.is_completed ? 'CONCLUÍDO' : 'PENDENTE'}
                </div>
              ) : (
                <div className="px-3 py-1 bg-neutral-500/10 border border-neutral-500/30 text-neutral-500 rounded text-xs font-bold">
                  N/A
                </div>
              )}
            </div>
          </div>
          
          <button 
            onClick={() => {
              if (todayPause) handleTogglePause(todayPause.id, todayPause.is_completed);
              else alert('Não há pause agendado para hoje. Gere uma escala.');
            }}
            disabled={generating}
            className={`w-full md:w-auto px-8 py-4 text-white rounded-xl font-semibold shadow-lg transition-transform ${
              !todayPause ? 'bg-neutral-800 text-neutral-500 opacity-50 cursor-not-allowed' :
              todayPause.is_completed 
                ? 'bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 shadow-none' 
                : 'bg-emerald-600 hover:bg-emerald-500 shadow-[0_0_20px_rgba(5,150,105,0.2)] active:scale-95'
            }`}
          >
            {todayPause?.is_completed ? 'Desmarcar Conclusão' : 'Marcar Pause Concluído'}
          </button>
        </section>

        {/* Stats Row */}
        <section className="px-6 md:px-8 grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-neutral-900/50 p-4 rounded-xl border border-neutral-800">
            <p className="text-neutral-500 text-[10px] sm:text-xs font-medium uppercase truncate">Dias na Escala</p>
            <p className="text-xl sm:text-2xl font-semibold text-white">{upcomingPauses.length}</p>
          </div>
          <div className="bg-neutral-900/50 p-4 rounded-xl border border-neutral-800">
            <p className="text-neutral-500 text-[10px] sm:text-xs font-medium uppercase truncate">Próximo Turno</p>
            <p className="text-xl sm:text-2xl font-semibold text-neutral-400 truncate">{nextUser.split(' ')[0]}</p>
          </div>
          <div className="bg-neutral-900/50 p-4 rounded-xl border border-neutral-800">
            <p className="text-neutral-500 text-[10px] sm:text-xs font-medium uppercase truncate">Taxa Sucesso</p>
            <p className="text-xl sm:text-2xl font-semibold text-emerald-400">{successRate}%</p>
          </div>
          <div className="bg-neutral-900/50 p-4 rounded-xl border border-neutral-800">
            <p className="text-neutral-500 text-[10px] sm:text-xs font-medium uppercase truncate">Sequência</p>
            <p className="text-xl sm:text-2xl font-semibold text-amber-400">{streak} <span className="text-base font-normal opacity-70">Dias</span></p>
          </div>
        </section>

        {/* Calendar Grid */}
        <section className="px-6 md:px-8 flex-1 mb-8">
          <div className="bg-neutral-900/30 rounded-2xl border border-neutral-800 p-4 sm:p-6 min-h-[300px]">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center mb-6 gap-4">
              <h3 className="text-lg font-medium text-white">Calendário do Ciclo</h3>
              <div className="flex flex-wrap gap-3 sm:gap-4">
                <span className="flex items-center gap-1.5 text-[10px] sm:text-xs text-neutral-400"><span className="w-2 h-2 rounded-full bg-emerald-500"></span> Concluído</span>
                <span className="flex items-center gap-1.5 text-[10px] sm:text-xs text-neutral-400"><span className="w-2 h-2 rounded-full bg-amber-500"></span> Hoje</span>
                <span className="flex items-center gap-1.5 text-[10px] sm:text-xs text-neutral-400"><span className="w-2 h-2 rounded-full border border-neutral-700"></span> Futuro</span>
              </div>
            </div>
            
            {upcomingPauses.length === 0 ? (
              <div className="flex items-center justify-center p-12 text-neutral-500 border border-neutral-800 border-dashed rounded-xl h-48">
                 <div className="text-center">
                    <Calendar className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="text-sm">Nenhuma escala gerada no momento.</p>
                 </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2 sm:gap-3">
                {upcomingPauses.map((pause, idx) => {
                  const isToday = pause.scheduled_date === todayStr;
                  const dateObj = parseISO(pause.scheduled_date);
                  
                  let styling = "border-neutral-800 bg-neutral-900/50"; // Future default
                  let labelColor = "text-neutral-500";
                  let nameColor = "text-neutral-400";
                  
                  if (pause.is_completed) {
                    styling = "border-emerald-900/50 bg-emerald-950/20";
                    labelColor = "text-emerald-600";
                    nameColor = "text-emerald-500 font-medium";
                  } else if (isToday) {
                    styling = "border-2 border-amber-500 bg-amber-500/10";
                    labelColor = "text-amber-500/70";
                    nameColor = "text-amber-400 font-bold";
                  }

                  return (
                    <div key={pause.id} className={`aspect-square border rounded-lg p-2 sm:p-3 flex flex-col justify-between relative transition-colors ${styling}`}>
                      {isToday && <span className="absolute top-0 right-0 p-1 sm:p-2 text-[8px] sm:text-[10px] font-bold text-amber-500 italic uppercase">HOJE</span>}
                      <span className={`text-[10px] sm:text-xs font-mono font-medium ${labelColor}`}>{format(dateObj, 'dd/MM')}</span>
                      <span className={`text-xs sm:text-sm tracking-tight truncate ${nameColor}`}>{pause.responsible?.name.split(' ')[0]}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Bottom Activity */}
        <section className="px-6 md:px-8 pb-8 flex flex-col lg:flex-row gap-8 mt-auto">
          <div className="flex-1">
            <h4 className="text-xs font-bold text-neutral-500 mb-4 uppercase tracking-[0.1em]">Atividade Recente</h4>
            <div className="space-y-0 text-white">
              {pastPauses.length === 0 ? (
                 <div className="text-sm text-neutral-600 py-3 border-b border-neutral-900">Nenhum evento registrado.</div>
              ) : (
                 pastPauses.slice(0, 5).map(pause => (
                  <div key={pause.id} className="flex flex-col sm:flex-row sm:items-center justify-between py-3 border-b border-neutral-900 gap-1 sm:gap-2 group">
                    <span className="text-sm flex items-center gap-3">
                      {pause.is_completed ? (
                         <>
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]"></span> 
                            <span className="text-neutral-300">
                               <strong className="text-white font-medium">{pause.completer?.name || pause.responsible?.name}</strong> concluiu o pause de <strong className="text-neutral-400 font-normal">{pause.responsible?.name}</strong>
                            </span>
                         </>
                      ) : (
                         <>
                            <span className="w-1.5 h-1.5 rounded-full bg-neutral-700"></span>
                            <span className="text-neutral-600">Pause de <strong className="font-normal">{pause.responsible?.name}</strong> pendente</span>
                         </>
                      )}
                    </span>
                    <span className="text-xs text-neutral-600 font-medium tracking-wide">
                      {format(parseISO(pause.completed_at || pause.scheduled_date), "dd/MM")}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="w-full lg:w-48 shrink-0">
            <button onClick={handleResetScale} className="w-full py-3 px-4 text-xs font-bold text-red-500 flex items-center justify-center gap-2 hover:bg-red-500/10 rounded-lg border border-red-900/50 transition-colors">
              <Trash2 className="w-4 h-4" /> Limpar Dados
            </button>
          </div>
        </section>
          </>
        )}
      </main>
      
      {/* Custom Confirm Modal */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-[#111] border border-white/10 p-6 rounded-xl max-w-sm w-full shadow-2xl">
            <h3 className="text-white text-lg font-medium mb-4">{confirmDialog.message}</h3>
            <div className="flex justify-end gap-3">
              <button 
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 rounded-md bg-neutral-800 hover:bg-neutral-700 text-white transition-colors"
               >
                Cancelar
              </button>
              <button 
                onClick={confirmDialog.action}
                className="px-4 py-2 rounded-md bg-emerald-500 hover:bg-emerald-600 text-white transition-colors font-medium"
               >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
