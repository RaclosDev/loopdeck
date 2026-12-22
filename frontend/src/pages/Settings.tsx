import { DEMO } from '../demo/mode';
import useStore from '../store/useStore';
import { ChevronRight, Download, LogOut } from 'lucide-react';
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
import LogoutDialog from '../components/LogoutDialog';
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

  /** Uno que no está entre los de la lista. */
  const ownColor = !PRESETS.some(({ color }) => color.toLowerCase() === customColor.toLowerCase());

  return (
    <div className="fade-in settings-page">
      {user && (
        <div className="settings-user">
          <span className="settings-avatar" aria-hidden="true">
            {user.picture ? (
              <img src={user.picture} alt="" referrerPolicy="no-referrer" />
            ) : (
              user.name?.charAt(0).toUpperCase() || '?'
            )}
          </span>
          <div>
            <p>{user.name}</p>
            <p>{user.email}</p>
          </div>
        </div>
      )}

      <section aria-labelledby="settings-appearance">
        <h2 id="settings-appearance" className="row-list-title">
          Apariencia
        </h2>
        <div className="paper-sheet row-list">
          <div className="row-item">
            <span>Tema</span>
            <SegmentedControl
              aria-label="Tema"
              className="settings-theme"
              options={[
                { value: 'light', label: 'Claro' },
                { value: 'dark', label: 'Oscuro' },
              ]}
              value={currentTheme}
              onChange={(value) => handleThemeChange(value === 'dark' ? 'dark' : 'light')}
            />
          </div>
          <div className="row-item settings-colors">
            <span id="settings-color">Color</span>
            <div role="group" aria-labelledby="settings-color">
              {PRESETS.map(({ color, name }) => (
                <button
                  key={color}
                  type="button"
                  className="settings-color"
                  onClick={() => handleColorChange(color)}
                  style={{ background: color }}
                  title={name}
                  aria-label={`Color ${name}`}
                  aria-pressed={customColor.toLowerCase() === color.toLowerCase()}
                />
              ))}
              <input
                type="color"
                className={`settings-color settings-color--custom${ownColor ? ' is-selected' : ''}`}
                aria-label={ownColor ? 'Otro color, elegido' : 'Otro color'}
                title="Otro color"
                value={customColor}
                onChange={(e) => handleColorChange(e.target.value)}
              />
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="settings-study">
        <h2 id="settings-study" className="row-list-title">
          Estudio
        </h2>
        <div className="paper-sheet row-list">
          <label className="row-item">
            <span>Giro de las tarjetas</span>
            <span className="ld-switch">
              <input
                type="checkbox"
                role="switch"
                checked={settings.animationsEnabled ?? true}
                onChange={(e) => updateSettings({ animationsEnabled: e.target.checked })}
              />
              <span aria-hidden="true" />
            </span>
          </label>
          <label className="row-item">
            <span>Cronómetro</span>
            <span className="ld-switch">
              <input
                type="checkbox"
                role="switch"
                checked={settings.showTimer}
                onChange={(e) => updateSettings({ showTimer: e.target.checked })}
              />
              <span aria-hidden="true" />
            </span>
          </label>
        </div>
      </section>

      {!DEMO && <PasskeySettings key={passkeysVersion} />}
      {!DEMO && (
        <AccountSecuritySettings onPasskeysRemoved={() => setPasskeysVersion((v) => v + 1)} />
      )}

      <section aria-labelledby="settings-data">
        <h2 id="settings-data" className="row-list-title">
          Datos
        </h2>
        <div className="paper-sheet row-list">
          {!DEMO && (
            <button type="button" className="row-item" onClick={handleExport} disabled={exporting}>
              <span>{exporting ? 'Preparando la descarga…' : 'Descargar mis datos'}</span>
              <Download size={18} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="row-item" onClick={openClearModal}>
            <span>Limpiar datos de este dispositivo</span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          {!DEMO && (
            <button
              type="button"
              className="row-item is-danger"
              onClick={() => {
                setDeleteConfirmation('');
                setShowDeleteModal(true);
              }}
            >
              <span>Borrar mi cuenta</span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      <Button variant="outline" onClick={() => setShowLogoutModal(true)}>
        <LogOut aria-hidden="true" /> Cerrar sesión
      </Button>

      <p className="settings-legal">
        {/* El menú intercepta los enlaces internos y navega sin recargar. */}
        <a href={PRIVACY_PATH}>Privacidad</a>
        <a href={TERMS_PATH}>Condiciones</a>
        {/* Un archivo, no una pantalla de la app. */}
        <a href="/licencias.txt" data-reload>
          Licencias
        </a>
      </p>

      <Dialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Borrar cuenta</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            Se borrarán tu cuenta y todos tus mazos, tarjetas, repasos y apuntes. No se puede
            deshacer.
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
            <DialogTitle>Limpiar este dispositivo</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            Se cerrará tu sesión. Tus mazos siguen en tu cuenta.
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

      <LogoutDialog open={showLogoutModal} onOpenChange={setShowLogoutModal} />
    </div>
  );
}
