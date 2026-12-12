import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, db } from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CommandCenter } from './components/CommandCenter';
import { CitizenPortal } from './components/CitizenPortal';

type AppPortalMode = 'citizen' | 'admin';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [portalMode, setPortalMode] = useState<AppPortalMode>('citizen');
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (!currentUser) {
        setIsAdmin(false);
        setPortalMode('citizen');
        setAuthReady(true);
        return;
      }

      if (currentUser.emailVerified && currentUser.email === BOOTSTRAPPED_ADMIN_EMAIL) {
        setIsAdmin(true);
        setAuthReady(true);
        return;
      }

      try {
        const adminDoc = await getDoc(doc(db, 'admins', currentUser.uid));
        const adminFlag = adminDoc.exists();
        setIsAdmin(adminFlag);
        if (!adminFlag) {
          setPortalMode('citizen');
        }
      } catch {
        setIsAdmin(false);
        setPortalMode('citizen');
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B1120] text-slate-300 flex items-center justify-center p-6">
        <div className="text-xs font-medium text-slate-400">
          Menyiapkan LaporAman AI...
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {portalMode === 'admin' && user && isAdmin ? (
        <CommandCenter
          user={user}
          onSwitchToCitizen={() => setPortalMode('citizen')}
        />
      ) : (
        <CitizenPortal
          user={user}
          isAdmin={isAdmin}
          onSwitchToAdmin={() => setPortalMode('admin')}
        />
      )}
    </ErrorBoundary>
  );
}
