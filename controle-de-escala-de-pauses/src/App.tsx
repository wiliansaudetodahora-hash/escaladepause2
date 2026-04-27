import React, { useState, useEffect } from 'react';
import { getSupabaseConfig, clearSupabaseConfig } from './lib/supabase';
import { User } from './types';
import SetupScreen from './components/SetupScreen';
import LoginScreen from './components/LoginScreen';
import Dashboard from './components/Dashboard';

export default function App() {
  const [hasConfig, setHasConfig] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const checkConfig = () => {
    const { url, key } = getSupabaseConfig();
    setHasConfig(!!(url && key));
  };

  useEffect(() => {
    checkConfig();
    
    // Check if user is saved in localStorage
    const savedUser = localStorage.getItem('currentUser');
    if (savedUser) {
      try {
        setCurrentUser(JSON.parse(savedUser));
      } catch (e) {
        console.error("Error parsing saved user");
      }
    }
  }, []);

  const handleSetupComplete = () => {
    checkConfig();
  };

  const handleClearConfig = () => {
    clearSupabaseConfig();
    checkConfig();
    setCurrentUser(null);
    localStorage.removeItem('currentUser');
  };

  const handleLogin = (user: User) => {
    setCurrentUser(user);
    localStorage.setItem('currentUser', JSON.stringify(user));
  };

  const handleLogout = () => {
    setCurrentUser(null);
    localStorage.removeItem('currentUser');
  };

  if (!hasConfig) {
    return <SetupScreen onSetupComplete={handleSetupComplete} />;
  }

  if (!currentUser) {
    return <LoginScreen onLogin={handleLogin} onClearConfig={handleClearConfig} />;
  }

  return <Dashboard currentUser={currentUser} onLogout={handleLogout} />;
}

