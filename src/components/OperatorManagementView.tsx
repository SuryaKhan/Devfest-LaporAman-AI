import { type FormEvent, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Check, Copy, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { MUNICIPAL_DEPARTMENTS } from '../types/report';

interface OperatorManagementViewProps {
  currentUid: string;
  currentEmail: string;
  isBootstrappedAdmin: boolean;
}

interface AdminOperatorRecord {
  uid: string;
  role: 'admin' | 'dispatcher';
  displayName: string;
}

export function OperatorManagementView({
  currentUid,
  currentEmail,
  isBootstrappedAdmin,
}: OperatorManagementViewProps) {
  const [operators, setOperators] = useState<AdminOperatorRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [newUid, setNewUid] = useState('');
  const [newName, setNewName] = useState('');
  const [newDepartment, setNewDepartment] = useState<string>(MUNICIPAL_DEPARTMENTS[0]);
  const [newRole, setNewRole] = useState<'dispatcher' | 'admin'>('dispatcher');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const [confirmDeleteUid, setConfirmDeleteUid] = useState<string | null>(null);

  useEffect(() => {
    if (!isBootstrappedAdmin) {
      setLoading(false);
      return;
    }

    const q = queryOperators();
    function queryOperators() {
      return collection(db, 'admins');
    }

    const unsubscribe = onSnapshot(
      queryOperators(),
      (snap) => {
        setOperators(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              uid: d.id,
              role: data.role === 'admin' ? 'admin' : 'dispatcher',
              displayName: String(data.displayName || 'Operator Dinas'),
            };
          })
        );
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'admins');
      }
    );

    void limit;
    return unsubscribe;
  }, [isBootstrappedAdmin]);

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(currentUid);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleAddOperator = async (e: FormEvent) => {
    e.preventDefault();
    if (!isBootstrappedAdmin || submitting) return;

    const cleanUid = newUid.trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) {
      setErrorMsg('UID harus berupa huruf/angka/tanda hubung yang valid dari Firebase Auth.');
      return;
    }

    const cleanName = newName.trim();
    if (!cleanName) {
      setErrorMsg('Nama petugas operator wajib diisi.');
      return;
    }

    const combinedDisplayName = `${cleanName} · ${newDepartment}`.slice(0, 80);

    setSubmitting(true);
    setErrorMsg(null);
    setFeedback(null);

    try {
      await setDoc(doc(db, 'admins', cleanUid), {
        role: newRole,
        displayName: combinedDisplayName,
        createdAt: serverTimestamp(),
      });
      setNewUid('');
      setNewName('');
      setFeedback(`Akses operator untuk ${combinedDisplayName} berhasil disimpan.`);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Gagal menambahkan operator.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRole = async (op: AdminOperatorRecord) => {
    if (!isBootstrappedAdmin) return;
    const nextRole = op.role === 'admin' ? 'dispatcher' : 'admin';
    try {
      await updateDoc(doc(db, 'admins', op.uid), {
        role: nextRole,
        displayName: op.displayName,
      });
      setFeedback(`Peran ${op.displayName} diubah menjadi ${nextRole}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `admins/${op.uid}`);
    }
  };

  const handleRemoveOperator = async (uid: string) => {
    if (!isBootstrappedAdmin) return;
    try {
      await deleteDoc(doc(db, 'admins', uid));
      setConfirmDeleteUid(null);
      setFeedback('Akses operator telah dicabut.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `admins/${uid}`);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl bg-[#111827] border border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Admin Utama Terverifikasi</span>
          </div>
          <p className="text-sm font-semibold text-slate-100">
            {BOOTSTRAPPED_ADMIN_EMAIL}
          </p>
          <p className="text-xs text-slate-400">
            Anda masuk sebagai {currentEmail}. UID akun aktif:{' '}
            <span className="font-mono text-slate-200">{currentUid}</span>
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyUid}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-700 bg-[#0B1120] text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          {copiedUid ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              UID Tersalin
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-slate-400" />
              Salin UID Saya
            </>
          )}
        </button>
      </section>

      {!isBootstrappedAdmin ? (
        <section className="rounded-xl bg-[#111827] border border-slate-800 p-6 text-xs text-slate-300 leading-relaxed">
          Penambahan dan pencabutan akses operator dinas hanya dapat dilakukan oleh akun Admin Utama ({BOOTSTRAPPED_ADMIN_EMAIL}).
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Add Operator Form */}
          <form
            onSubmit={handleAddOperator}
            className="lg:col-span-5 rounded-xl bg-[#111827] border border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-slate-100">
                Tambah Operator Dinas
              </h2>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Masukkan Firebase Auth UID petugas yang sudah pernah masuk dengan akun Google pada portal agar mereka mendapat akses Command Center.
            </p>

            <div>
              <label htmlFor="op-uid" className="block text-xs text-slate-400 mb-1.5">
                Firebase Auth UID Petugas
              </label>
              <input
                id="op-uid"
                type="text"
                required
                value={newUid}
                onChange={(e) => setNewUid(e.target.value)}
                placeholder="Contoh: xYz123AbC..."
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label htmlFor="op-name" className="block text-xs text-slate-400 mb-1.5">
                Nama Petugas
              </label>
              <input
                id="op-name"
                type="text"
                required
                maxLength={45}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="op-dept" className="block text-xs text-slate-400 mb-1.5">
                  Dinas Asal
                </label>
                <select
                  id="op-dept"
                  value={newDepartment}
                  onChange={(e) => setNewDepartment(e.target.value)}
                  className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  {MUNICIPAL_DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="op-role" className="block text-xs text-slate-400 mb-1.5">
                  Peran Akses
                </label>
                <select
                  id="op-role"
                  value={newRole}
                  onChange={(e) =>
                    setNewRole(e.target.value as 'dispatcher' | 'admin')
                  }
                  className="w-full rounded-lg bg-[#0B1120] border border-slate-800 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="dispatcher">Operator Disposisi</option>
                  <option value="admin">Admin Penuh</option>
                </select>
              </div>
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
                {errorMsg}
              </p>
            )}
            {feedback && (
              <p className="text-xs text-emerald-400">{feedback}</p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs hover:bg-emerald-400 disabled:opacity-60 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              {submitting ? 'Menyimpan...' : 'Berikan Akses Operator'}
            </button>
          </form>

          {/* Operator List */}
          <section className="lg:col-span-7 rounded-xl bg-[#111827] border border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">
                Daftar Operator Dinas Terdaftar
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {operators.length} operator tambahan
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-xs text-slate-400">Memuat daftar operator...</div>
            ) : operators.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <p className="text-xs font-medium text-slate-200">
                  Belum Ada Operator Tambahan
                </p>
                <p className="text-xs text-slate-400">
                  Saat ini hanya akun admin utama yang memiliki akses Command Center. Tambahkan UID petugas dinas di formulir sebelah kiri.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-800">
                {operators.map((op) => (
                  <div
                    key={op.uid}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-100 truncate">
                        {op.displayName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 truncate">
                        UID: {op.uid} · Peran: {op.role === 'admin' ? 'Admin Penuh' : 'Operator Disposisi'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleRole(op)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#0B1120] text-[11px] font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        Ubah ke {op.role === 'admin' ? 'Dispatcher' : 'Admin'}
                      </button>

                      {confirmDeleteUid === op.uid ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleRemoveOperator(op.uid)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500 text-white text-[11px] font-semibold hover:bg-rose-400"
                          >
                            Cabut
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUid(null)}
                            className="px-2 py-1.5 text-[11px] text-slate-400 hover:text-slate-200"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUid(op.uid)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          title="Cabut akses operator"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
