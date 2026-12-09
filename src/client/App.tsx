import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { AuthProvider } from './lib/auth';
import { AuthPage } from './pages/AuthPage';
import { ConsoleLayout } from './pages/ConsoleLayout';
import { ConsoleOverview } from './pages/ConsoleOverview';
import { DocsPage } from './pages/DocsPage';
import { HomePage } from './pages/HomePage';
import { LogsPage } from './pages/LogsPage';
import { PlaygroundPage } from './pages/PlaygroundPage';
import { PricingPage } from './pages/PricingPage';
import { TokensPage } from './pages/TokensPage';
import { TopupPage } from './pages/TopupPage';
import { AdminAnalytics } from './pages/admin/AdminAnalytics';
import { AdminChannels } from './pages/admin/AdminChannels';
import { AdminLogs } from './pages/admin/AdminLogs';
import { AdminModels } from './pages/admin/AdminModels';
import { AdminRedemptions } from './pages/admin/AdminRedemptions';
import { AdminSettings } from './pages/admin/AdminSettings';
import { AdminUsers } from './pages/admin/AdminUsers';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <div className="min-h-screen bg-[#fafafa] text-[#111111]">
          <Navbar />
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/docs" element={<DocsPage />} />
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/register" element={<AuthPage mode="register" />} />
            <Route path="/setup" element={<AuthPage mode="setup" />} />

            <Route path="/console" element={<ConsoleLayout mode="user" />}>
              <Route index element={<ConsoleOverview />} />
              <Route path="tokens" element={<TokensPage />} />
              <Route path="playground" element={<PlaygroundPage />} />
              <Route path="topup" element={<TopupPage />} />
              <Route path="logs" element={<LogsPage />} />
            </Route>

            <Route path="/admin" element={<ConsoleLayout mode="admin" />}>
              <Route index element={<AdminAnalytics />} />
              <Route path="channels" element={<AdminChannels />} />
              <Route path="models" element={<AdminModels />} />
              <Route path="redemptions" element={<AdminRedemptions />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="logs" element={<AdminLogs />} />
              <Route path="settings" element={<AdminSettings />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </BrowserRouter>
    </AuthProvider>
  );
}
export default App;
