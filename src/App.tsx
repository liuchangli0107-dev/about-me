import React, { Suspense, lazy, useState } from 'react';
import {
  Globe,
  Github,
  Mail,
  Phone,
  GraduationCap,
  Menu,
  X,
  Code,
  Zap, 
  BrainCircuit, 
  Briefcase
} from 'lucide-react';
import profileImage from './assets/profile.jpg';
import { experiences, education, philosophies, frameworks } from './data';
import ExperienceCard from './components/ExperienceCard';
import TodoList from './components/TodoList';
import DnsMonitor from './components/DnsMonitor';
import LocalDnsQuotaManager from './components/LocalDnsQuotaManager';
import AdminPortal from './components/AdminPortal';
import Icon from './components/Icon';
import { AuthProvider, useAuth } from './context/AuthContext';

const WesnothView = lazy(() => import('./ui/WesnothView'));

const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState('about');
  const [hasVisitedWesnoth, setHasVisitedWesnoth] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { user } = useAuth();
  const canAccessQuota = Boolean(
    user && user.is_active && (user.role === 'admin' || user.can_access_quota),
  );
  const canAccessWesnoth = Boolean(
    user && user.is_active && (user.role === 'admin' || user.can_access_wesnoth),
  );

  const handleTabClick = (tab: string) => {
    if (tab === 'wesnoth' && canAccessWesnoth) {
      setHasVisitedWesnoth(true);
    }
    setActiveTab(tab);
    setIsMenuOpen(false);
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'about':
        return (
          <section id="about" className="pt-32 pb-20 px-6 bg-ivory">
            <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-12 items-center">
              <div className="relative flex justify-center items-center">
                <div className="absolute w-full h-full bg-gradient-to-br from-sky-500/20 via-indigo-500/10 to-transparent rounded-3xl blur-2xl opacity-60"></div>
                <img
                  src={profileImage}
                  alt="劉長利"
                  className="relative rounded-3xl shadow-2xl shadow-sky-900/50 w-80 md:w-96"
                />
              </div>
              <div>
                <div className="inline-block px-3.5 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-sky-600 text-sm font-bold mb-6">
                  14+ Years Backend Engineer
                </div>
                <h1 className="text-5xl md:text-6xl font-extrabold leading-tight mb-8 text-slate-800">
                  劉長利 <br />
                  <span className="text-sky-500">資深 PHP 工程師</span>
                </h1>
                <div className="space-y-6 text-slate-600 text-lg">
                  <div className="flex gap-4">
                      <div className="flex-shrink-0 text-sky-500 mt-1"><Zap size={20} /></div>
                      <div>
                          <h3 className="font-bold text-slate-800 mb-1">核心技術與領域</h3>
                          <p>熟悉 PHP 生態系，具備處理高併發 API、ERP 系統與金融帳務系統的經驗。深刻理解電商 ERP 核心架構（倉儲、對帳、物流）與加密貨幣交易所業務（錢包、分潤、推播）。</p>
                      </div>
                  </div>
                  <div className="flex gap-4">
                      <div className="flex-shrink-0 text-sky-500 mt-1"><BrainCircuit size={20} /></div>
                      <div>
                          <h3 className="font-bold text-slate-800 mb-1">AI 協作與全方位開發</h3>
                          <p>AI 的介入正重塑開發流程。我已進化為具備 PM 思維、全端開發與系統維護的『全方位戰力』，利用 AI 將重心從繁瑣的編碼轉向更高層次的架構設計與業務邏輯優化，從而縮短開發週期，精準回應業務需求。</p>
                      </div>
                  </div>
                  <div className="flex gap-4">
                      <div className="flex-shrink-0 text-sky-500 mt-1"><Briefcase size={20} /></div>
                      <div>
                          <h3 className="font-bold text-slate-800 mb-1">工作模式與期望</h3>
                          <p>具備純熟的遠端工作能力，能維持穩定且高品質的技術產出。為兼顧家庭，期望找到一份以高效成果為導向、取代傳統固定打卡的彈性工作。</p>
                      </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        );
      case 'skills':
        return (
          <section id="skills" className="py-20 bg-ivory/70 backdrop-blur-sm">
            <div className="max-w-6xl mx-auto px-6">
              <div className="text-center mb-16">
                <h2 className="text-3xl font-bold mb-4 text-slate-800">框架與技術</h2>
                <p className="text-slate-600">後端框架、資料庫與其他技術</p>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-6">
                {frameworks.map((framework) => (
                    <div key={framework.name} className="flex flex-col items-center justify-center p-6 bg-white/85 rounded-2xl border border-slate-200/90 shadow-sm hover:border-sky-400/70 hover:shadow-lg hover:shadow-sky-900/10 transition-all">
                        <Icon name={framework.icon} className="w-12 h-12 mb-4 text-sky-500" />
                        <h3 className="text-lg font-bold mb-2 text-slate-800">{framework.name}</h3>
                        <p className="text-sm text-slate-600 text-center">{framework.description}</p>
                    </div>
                ))}
              </div>
            </div>
          </section>
        );
      case 'experience':
        return (
          <section id="experience" className="py-20 px-6 bg-ivory">
            <div className="max-w-4xl mx-auto">
              <div className="text-center mb-16">
                <h2 className="text-3xl font-bold mb-4 text-slate-800">工作經歷</h2>
                <p className="text-slate-600">專注於金融、電商與自動化系統開發</p>
              </div>
              <div className="space-y-12">
                {experiences.map((exp, idx) => (
                  <ExperienceCard key={idx} experience={exp} />
                ))}
              </div>
            </div>
          </section>
        );
      case 'philosophy':
        return (
          <section id="philosophy" className="pt-32 pb-20 px-6 bg-ivory/70 backdrop-blur-sm">
            <div className="max-w-6xl mx-auto grid md:grid-cols-2 gap-12 items-start">
              {/* Left side: Education */}
              <div className="bg-white/85 p-8 rounded-3xl border border-slate-200/90 shadow-sm">
                <h3 className="text-2xl font-bold mb-6 flex items-center text-slate-800">
                  <GraduationCap className="mr-3 text-sky-500" size={28} />
                  <span>【教育背景】</span>
                </h3>
                <div>
                  <h4 className="font-bold text-slate-800 text-lg">{education.degree}</h4>
                  <p className="text-sm text-slate-600 font-mono mb-4">({education.period})</p>
                  <p className="text-slate-600 leading-relaxed">
                    {education.description}
                  </p>
                </div>
              </div>

              {/* Right side: Philosophy */}
              <div className="bg-white/85 p-8 rounded-3xl border border-slate-200/90 shadow-sm">
                <h3 className="text-2xl font-bold mb-6 flex items-center text-slate-800">
                  <Globe className="mr-3 text-sky-500" size={28} />
                  <span>【理念與價值】</span>
                </h3>
                <div className="space-y-6">
                  {philosophies.map((philosophy, idx) => {
                    const Icon = philosophy.icon;
                    return (
                      <div className="flex gap-4" key={idx}>
                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-sky-500/10 flex items-center justify-center text-sky-500">
                          <Icon size={20} />
                        </div>
                        <div>
                          <h4 className="font-bold mb-1 text-slate-800">{philosophy.title}</h4>
                          <p className="text-sm text-slate-600">{philosophy.description}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        );
      case 'todo':
        return <TodoList />;
      case 'dns-monitor':
        return <DnsMonitor />;
      case 'local-dns-quota':
        return canAccessQuota ? <LocalDnsQuotaManager /> : <AdminPortal onNavigateSection={(section) => handleTabClick(section)} />;
      case 'wesnoth':
        return canAccessWesnoth ? null : (
          <AdminPortal onNavigateSection={(section) => handleTabClick(section)} />
        );
      case 'admin':
        return (
          <AdminPortal
            onNavigateSection={(section) => handleTabClick(section)}
          />
        );
      default:
        return null;
    }
  };

  const isImmersiveWesnoth = activeTab === 'wesnoth' && canAccessWesnoth;
  const keepWesnothMounted = canAccessWesnoth && (hasVisitedWesnoth || isImmersiveWesnoth);

  const navBtnClass = (tab: string) =>
    `px-3 py-1.5 rounded-xl text-sm font-medium transition-all border ${
      activeTab === tab
        ? 'bg-sky-500/12 text-sky-600 border-sky-500/25 font-bold shadow-xs'
        : 'border-transparent text-slate-700 hover:text-sky-600 hover:bg-slate-200/60'
    }`;

  return (
    <>
      {keepWesnothMounted && (
        <div
          className={
            isImmersiveWesnoth
              ? 'w-screen h-screen overflow-hidden bg-slate-950 text-slate-100 font-sans'
              : 'hidden'
          }
        >
          <Suspense
            fallback={
              <section className="w-screen h-screen bg-slate-950 flex items-center justify-center text-slate-400">
                載入六角戰棋模組中...
              </section>
            }
          >
            <WesnothView
              isActive={isImmersiveWesnoth}
              onExitToHome={() => handleTabClick('about')}
            />
          </Suspense>
        </div>
      )}

      {!isImmersiveWesnoth && (
        <div className="min-h-screen bg-ivory text-slate-800 font-sans selection:bg-sky-500/20 selection:text-sky-700">
          {/* Navigation Bar */}
          <nav className="fixed w-full bg-ivory/85 backdrop-blur-md z-50 border-b border-slate-200/90 shadow-xs">
            <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleTabClick('about')}
                className="flex items-center gap-2 text-xl font-bold bg-gradient-to-r from-sky-600 to-cyan-500 bg-clip-text text-transparent hover:opacity-85 transition-opacity"
              >
                <Code className="text-sky-500" />
                <span>劉長利</span>
              </button>
              <div className="hidden md:flex items-center gap-1 font-medium text-slate-800">
                <button type="button" onClick={() => handleTabClick('about')} className={navBtnClass('about')}>關於我</button>
                <button type="button" onClick={() => handleTabClick('skills')} className={navBtnClass('skills')}>框架與技術</button>
                <button type="button" onClick={() => handleTabClick('experience')} className={navBtnClass('experience')}>工作經歷</button>
                <button type="button" onClick={() => handleTabClick('philosophy')} className={navBtnClass('philosophy')}>背景與理念</button>
                <button type="button" onClick={() => handleTabClick('todo')} className={navBtnClass('todo')}>待辦事項</button>
                <button type="button" onClick={() => handleTabClick('dns-monitor')} className={navBtnClass('dns-monitor')}>DNS 狀態</button>
                {canAccessQuota && (
                  <button type="button" onClick={() => handleTabClick('local-dns-quota')} className={navBtnClass('local-dns-quota')}>⏱️ 時間控管</button>
                )}
                {canAccessWesnoth && (
                  <button
                    type="button"
                    onClick={() => handleTabClick('wesnoth')}
                    className={
                      hasVisitedWesnoth
                        ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-sm font-bold transition-all border bg-slate-900 text-sky-300 border-sky-500/40 hover:bg-slate-800 shadow-xs'
                        : navBtnClass('wesnoth')
                    }
                    title={hasVisitedWesnoth ? '回到進行中的六角戰棋對局' : '進入六角戰棋'}
                  >
                    <span>⚔️ 六角戰棋</span>
                    {hasVisitedWesnoth && (
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                        繼續
                      </span>
                    )}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleTabClick('admin')}
                  className={`hidden md:inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold transition-all border shadow-xs ${
                    activeTab === 'admin'
                      ? 'bg-slate-900 text-sky-300 border-sky-500'
                      : user
                        ? 'bg-slate-900 text-slate-100 border-slate-700 hover:border-sky-400'
                        : 'bg-sky-500 text-white border-sky-500 hover:bg-sky-600'
                  }`}
                >
                  {user
                    ? `${user.role === 'admin' ? '🛡️ 管理後台' : '👤 會員中心'}（${user.name}）`
                    : '🔐 會員登入'}
                </button>
                <button
                  type="button"
                  aria-label="切換行動裝置選單"
                  className="md:hidden ml-2 p-2 rounded-xl text-slate-700 hover:bg-slate-200/70 transition-colors"
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                >
                  {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
                </button>
              </div>
            </div>
            {isMenuOpen && (
              <div className="md:hidden bg-ivory/95 backdrop-blur-md border-t border-slate-200/80 shadow-lg">
                <div className="px-6 py-4 flex flex-col space-y-2 text-slate-800">
                  <button type="button" onClick={() => handleTabClick('about')} className={`text-left ${navBtnClass('about')}`}>關於我</button>
                  <button type="button" onClick={() => handleTabClick('skills')} className={`text-left ${navBtnClass('skills')}`}>框架與技術</button>
                  <button type="button" onClick={() => handleTabClick('experience')} className={`text-left ${navBtnClass('experience')}`}>工作經歷</button>
                  <button type="button" onClick={() => handleTabClick('philosophy')} className={`text-left ${navBtnClass('philosophy')}`}>背景與理念</button>
                  <button type="button" onClick={() => handleTabClick('todo')} className={`text-left ${navBtnClass('todo')}`}>待辦事項</button>
                  <button type="button" onClick={() => handleTabClick('dns-monitor')} className={`text-left ${navBtnClass('dns-monitor')}`}>DNS 狀態</button>
                  {canAccessQuota && (
                    <button type="button" onClick={() => handleTabClick('local-dns-quota')} className={`text-left ${navBtnClass('local-dns-quota')}`}>⏱️ 時間控管</button>
                  )}
                  {canAccessWesnoth && (
                    <button type="button" onClick={() => handleTabClick('wesnoth')} className={`text-left ${navBtnClass('wesnoth')}`}>
                      ⚔️ 六角戰棋{hasVisitedWesnoth ? '（繼續對局）' : ''}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleTabClick('admin')}
                    className="mt-2 bg-slate-900 text-sky-300 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-800 transition-all text-center"
                  >
                    {user
                      ? `${user.role === 'admin' ? '🛡️ 管理後台' : '👤 會員中心'}（${user.name}）`
                      : '🔐 會員登入 / 後台'}
                  </button>
                </div>
              </div>
            )}
          </nav>

          <main>
            {renderContent()}
          </main>

          {/* Footer */}
          <footer className="py-20 border-t border-slate-200/90 bg-ivory">
            <div className="max-w-6xl mx-auto px-6 flex flex-col items-center">
              <div className="flex flex-wrap justify-center gap-3 mb-8">
                <a href="mailto:liuchangli0107@gmail.com" className="flex items-center gap-2 px-5 py-2.5 bg-white/85 border border-slate-200/90 rounded-xl shadow-xs hover:border-sky-400/70 hover:shadow-md transition-all">
                  <Mail className="text-sky-500" size={18} />
                  <span className="font-medium text-slate-800 text-sm">liuchangli0107@gmail.com</span>
                </a>
                <a href="tel:0928323276" className="flex items-center gap-2 px-5 py-2.5 bg-white/85 border border-slate-200/90 rounded-xl shadow-xs hover:border-sky-400/70 hover:shadow-md transition-all">
                  <Phone className="text-sky-500" size={18} />
                  <span className="font-medium text-slate-800 font-mono text-sm">0928-323-276</span>
                </a>
                <a href="https://github.com/charlieliu" target="_blank" rel="noreferrer" className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 text-slate-100 border border-slate-700/85 rounded-xl hover:border-sky-400/70 transition-all text-sm">
                  <Github size={18} />
                  <span className="font-medium">charlieliu</span>
                </a>
                <a href="https://github.com/liuchangli0107-dev" target="_blank" rel="noreferrer" className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 text-slate-100 border border-slate-700/85 rounded-xl hover:border-sky-400/70 transition-all text-sm">
                  <Github size={18} />
                  <span className="font-medium">liuchangli0107-dev</span>
                </a>
              </div>
              <p className="text-slate-500 text-sm">© 2026 Charlie Liu. Built with Structured Logic & TypeScript.</p>
            </div>
          </footer>
        </div>
      )}
    </>
  );
};

const App: React.FC = () => (
  <AuthProvider>
    <AppContent />
  </AuthProvider>
);

export default App;
