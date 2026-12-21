import { DEMO } from '../demo/mode';
import useStore from '../store/useStore';
import { useState } from 'react';
import { PRIVACY_PATH, TERMS_PATH } from '../lib/authRedirect';
import { useAuth } from '../context/AuthContext';
import { applyThemeColor } from '../utils/colorHelper';
import { setTheme, useTheme } from '../utils/theme';
import { SegmentedControl } from '../components/ui/segmented-control';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import toast from 'react-hot-toast';
import { accountApi, type Reauth } from '../services/api';
import { reauthMessage } from '../lib/reauth';
import { clearReviewOutbox } from '../lib/reviewOutbox';
import { flushPendingReviews } from '../services/reviewSync';
import ReauthDialog from '../components/ReauthDialog';
import PasskeySettings from '../components/PasskeySettings';
import AccountSecuritySettings from '../components/AccountSecuritySettings';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '../components/ui/dialog';

const PRESETS = [
  { color: '#0b5f74', name: 'Petróleo (de serie)' },
  { color: '#0085FF', name: 'Azul' },
  { color: '#E11D48', name: 'Rojo' },
  { color: '#06B6D4', name: 'Turquesa' },
  { color: '#FF5E00', name: 'Naranja' },
  { color: '#8B5CF6', name: 'Violeta' },
  { color: '#10B981', name: 'Verde' },
];

export default function Settings() {
  const { user, logout } = useAuth();
  const { settings, updateSettings } = useStore();
  const [activeTab, setActiveTab] = useState('study');
  const [customColor, setCustomColor] = useState(
    localStorage.getItem('loopdeck_custom_color') || '#0b5f74',
  );
  const currentTheme = useTheme();

  const handleThemeChange = (newTheme: 'dark' | 'light') => {
    setTheme(newTheme);
    updateSettings({ theme: newTheme });
  };
  const [showClearModal, setShowClearModal] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [exporting, setExporting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [clearing, setClearing] = useState(false);
  /** Repasos que no se han podido enviar antes de limpiar. */
  const [unsentReviews, setUnsentReviews] = useState(0);
  /** Cambia cuando otra sección quita las llaves, para que la lista se vuelva a pedir. */
  const [passkeysVersion, setPasskeysVersion] = useState(0);

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await accountApi.exportData();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'loopdeck-datos.json';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('No se han podido descargar tus datos. Inténtalo de nuevo.');
    } finally {
      setExporting(false);
    }
  };

  /** Devuelve el mensaje si no se ha podido confirmar la identidad; si no, `null`. */
  const handleDeleteAccount = async (proof: Reauth): Promise<string | null> => {
    try {
      await accountApi.deleteAccount(proof);
    } catch (err) {
      const message = reauthMessage(err);
      if (!message) toast.error('No se ha podido borrar la cuenta. Inténtalo de nuevo.');
      return message;
    }
    // La cuenta ya no existe: pase lo que pase al limpiar, hay que salir de ella.
    localStorage.clear();
    await clearReviewOutbox();
    await logout().catch(() => undefined);
    window.location.href = '/';
    return null;
  };

  const handleColorChange = (color: string) => {
    setCustomColor(color);
    applyThemeColor(color);
  };

  // logout() borra lo local y espera a que el servidor anule la cookie; navegar antes la cortaría.
  // Limpiar borra también los repasos que aún no han llegado al servidor: antes se intentan enviar y,
  // si alguno no sale, se avisa y hay que confirmarlo.
  const handleClearLocalData = async () => {
    setClearing(true);
    if (!DEMO && user && unsentReviews === 0) {
      const unsent = await flushPendingReviews(user.id);
      if (unsent > 0) {
        setUnsentReviews(unsent);
        setClearing(false);
        return;
      }
    }
    await logout();
    if (DEMO) return; // logout() ya ha salido de la demo
    localStorage.clear();
    await clearReviewOutbox();
    window.location.href = '/';
  };

  const openClearModal = () => {
    setUnsentReviews(0);
    setShowClearModal(true);
  };

  const handleLogout = async () => {
    await logout();
    if (DEMO) return; // logout() ya ha salido de la demo
    window.location.href = '/';
  };

  const tabs = [
    { value: 'study', label: 'Estudio' },
    { value: 'appearance', label: 'Apariencia' },
    { value: 'account', label: 'Cuenta' },
  ];

  return (
    <div className="fade-in pb-12">
      <SegmentedControl
        options={tabs}
        value={activeTab}
        onChange={setActiveTab}
        className="mb-6 overflow-x-auto"
      />

      {activeTab === 'study' && (
        <div className="card">
          <h2 className="text-xl font-bold mb-6">Opciones de estudio</h2>

          <label
            htmlFor="timer-checkbox"
            className="settings-toggle flex justify-between items-center bg-[var(--bg-glass-strong)] border border-[var(--border-subtle)] p-4 rounded-xl"
          >
            <div>
              <div className="font-semibold text-foreground">Cronómetro de sesión</div>
              <div className="text-sm text-muted-foreground mt-1">
                Mostrar el tiempo durante el estudio
              </div>
            </div>
            <span className="ld-switch">
              <input
                type="checkbox"
                role="switch"
                id="timer-checkbox"
                aria-label="Mostrar cronómetro de sesión"
                checked={settings.showTimer}
                onChange={(e) => updateSettings({ showTimer: e.target.checked })}
              />
              <span aria-hidden="true" />
            </span>
          </label>
        </div>
      )}

      {activeTab === 'appearance' && (
        <div className="card">
          <h2 className="text-xl font-bold mb-6">Apariencia</h2>

          <div className="mb-8">
            <span
              id="settings-theme"
              className="form-label mb-3 block uppercase tracking-wide text-xs"
            >
              Tema
            </span>
            <div className="flex flex-wrap gap-3" role="group" aria-labelledby="settings-theme">
              <Button
                type="button"
                variant={currentTheme === 'dark' ? 'default' : 'secondary'}
                onClick={() => handleThemeChange('dark')}
                className="flex-1"
              >
                Oscuro
              </Button>
              <Button
                type="button"
                variant={currentTheme === 'light' ? 'default' : 'secondary'}
                onClick={() => handleThemeChange('light')}
                className="flex-1"
              >
                Claro
              </Button>
            </div>
          </div>

          <div className="mb-8">
            <label
              htmlFor="settings-accent-color"
              className="form-label mb-3 block uppercase tracking-wide text-xs"
            >
              Color principal
            </label>
            <div className="flex items-center gap-4 mb-3">
              <input
                id="settings-accent-color"
                type="color"
                aria-label="Seleccionar color de acento personalizado"
                value={customColor}
                onChange={(e) => handleColorChange(e.target.value)}
                className="w-12 h-12 shrink-0 p-0 border-0 rounded-xl cursor-pointer bg-transparent"
              />
              <div className="flex gap-2 flex-wrap items-center">
                {PRESETS.map(({ color, name }) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => handleColorChange(color)}
                    className="w-11 h-11 rounded-full cursor-pointer p-0 transition-transform hover:scale-110"
                    style={{
                      background: color,
                      border:
                        customColor.toLowerCase() === color.toLowerCase()
                          ? '3px solid var(--text-primary)'
                          : '2px solid transparent',
                    }}
                    title={name}
                    aria-label={`Color ${name}`}
                    aria-pressed={customColor.toLowerCase() === color.toLowerCase()}
                  />
                ))}
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              El color se aplicará instantáneamente a toda la interfaz.
            </p>
          </div>

          <label
            htmlFor="animations-checkbox"
            className="settings-toggle flex justify-between items-center border-t border-[var(--border-subtle)] pt-6"
          >
            <div>
              <div className="font-semibold text-foreground">Animaciones 3D</div>
              <div className="text-sm text-muted-foreground mt-1">
                Efecto de giro al voltear tarjetas
              </div>
            </div>
            <input
              type="checkbox"
              className="w-6 h-6 accent-[var(--accent-primary)]"
              id="animations-checkbox"
              aria-label="Animaciones 3D de giro de tarjetas"
              checked={settings.animationsEnabled ?? true}
              onChange={(e) => updateSettings({ animationsEnabled: e.target.checked })}
            />
          </label>
        </div>
      )}

      {activeTab === 'account' && (
        <div className="card">
          <h2 className="text-xl font-bold mb-6">Tu cuenta</h2>

          {user && (
            <div className="flex items-center gap-4 p-5 bg-[var(--bg-glass-strong)] rounded-xl mb-6 border border-[var(--border-subtle)]">
              <div className="w-14 h-14 rounded-full bg-[var(--accent-primary)] flex items-center justify-center text-2xl font-black text-primary-foreground">
                {user.name?.charAt(0).toUpperCase() || '?'}
              </div>
              <div>
                <div className="font-bold text-lg text-foreground">{user.name}</div>
                <div className="text-sm text-muted-foreground mt-1">{user.email}</div>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <Button variant="secondary" onClick={openClearModal} className="w-full">
              Limpiar datos locales
            </Button>
            <Button
              variant="destructive"
              onClick={() => setShowLogoutModal(true)}
              className="w-full"
            >
              Cerrar sesión
            </Button>
          </div>

          {!DEMO && <PasskeySettings key={passkeysVersion} />}

          {!DEMO && (
            <AccountSecuritySettings onPasskeysRemoved={() => setPasskeysVersion((v) => v + 1)} />
          )}

          {!DEMO && (
            <div className="mt-8 pt-6 border-t border-[var(--border-subtle)]">
              <h3 className="font-semibold text-foreground">Tus datos</h3>
              <p className="text-sm text-muted-foreground mt-1 mb-4">
                Descarga todo lo que LoopDeck guarda de ti, o borra tu cuenta para siempre.
              </p>
              <div className="flex flex-col gap-3">
                <Button
                  variant="secondary"
                  onClick={handleExport}
                  disabled={exporting}
                  className="w-full"
                >
                  {exporting ? 'Preparando la descarga…' : 'Descargar mis datos'}
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setDeleteConfirmation('');
                    setShowDeleteModal(true);
                  }}
                  className="w-full"
                >
                  Borrar mi cuenta
                </Button>
              </div>
              <p className="text-sm text-muted-foreground mt-4">
                {/* El menú intercepta los enlaces internos y navega sin recargar. */}
                <a className="underline underline-offset-2" href={PRIVACY_PATH}>
                  Política de privacidad
                </a>
                {' · '}
                <a className="underline underline-offset-2" href={TERMS_PATH}>
                  Condiciones de uso
                </a>
              </p>
            </div>
          )}
        </div>
      )}

      <Dialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Borrar cuenta</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            Se borrarán tu cuenta, tus mazos, tarjetas, repasos y documentos. No se puede deshacer.
            Si quieres conservarlos, descarga antes tus datos.
          </p>
          <label htmlFor="delete-account-confirmation" className="text-sm text-foreground mt-2">
            Escribe <strong>BORRAR</strong> para confirmar
          </label>
          <Input
            id="delete-account-confirmation"
            value={deleteConfirmation}
            onChange={(e) => setDeleteConfirmation(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
          />
          <DialogFooter className="mt-4 flex gap-3">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setShowDeleteModal(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              disabled={deleteConfirmation.trim().toUpperCase() !== 'BORRAR'}
              onClick={() => {
                setShowDeleteModal(false);
                setConfirmingDelete(true);
              }}
            >
              Continuar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReauthDialog
        open={confirmingDelete}
        title="Confirma que eres tú"
        description="Último paso: al confirmar tu identidad, la cuenta se borra para siempre."
        confirmLabel="Borrar cuenta"
        onConfirm={handleDeleteAccount}
        onClose={() => setConfirmingDelete(false)}
      />

      <Dialog open={showClearModal} onOpenChange={(open) => !clearing && setShowClearModal(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Limpiar datos locales</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            ¿Seguro que quieres limpiar los datos locales? Tendrás que volver a iniciar sesión.
          </p>
          {unsentReviews > 0 && (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {unsentReviews === 1
                ? 'No se ha podido enviar 1 repaso y se perderá.'
                : `No se han podido enviar ${unsentReviews} repasos y se perderán.`}{' '}
              Para conservarlos, cancela y vuelve a intentarlo con conexión.
            </p>
          )}
          <DialogFooter className="mt-4 flex gap-3">
            <Button
              variant="secondary"
              className="flex-1"
              disabled={clearing}
              onClick={() => setShowClearModal(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              disabled={clearing}
              onClick={handleClearLocalData}
            >
              {clearing ? 'Un momento…' : unsentReviews > 0 ? 'Limpiar igualmente' : 'Limpiar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showLogoutModal} onOpenChange={setShowLogoutModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cerrar sesión</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            ¿Estás seguro de que quieres cerrar tu sesión actual?
          </p>
          <DialogFooter className="mt-4 flex gap-3">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setShowLogoutModal(false)}
            >
              Cancelar
            </Button>
            <Button variant="destructive" className="flex-1" onClick={handleLogout}>
              Cerrar sesión
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
