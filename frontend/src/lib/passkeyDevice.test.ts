import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEVICE_KEY,
  deviceHasPasskey,
  markDeviceHasPasskey,
  notePasskeyAutoCancel,
  shouldOpenPasskeyAutomatically,
} from './passkeyDevice';

describe('llave en este dispositivo', () => {
  beforeEach(() => localStorage.clear());

  it('sin llave no se abre sola ni va la primera', () => {
    expect(deviceHasPasskey()).toBe(false);
    expect(shouldOpenPasskeyAutomatically()).toBe(false);
    notePasskeyAutoCancel();
    expect(localStorage.getItem(DEVICE_KEY)).toBeNull();
  });

  it('tras cerrarla dos veces seguidas deja de abrirse sola, pero su botón sigue el primero', () => {
    markDeviceHasPasskey();
    expect(shouldOpenPasskeyAutomatically()).toBe(true);
    notePasskeyAutoCancel();
    expect(shouldOpenPasskeyAutomatically()).toBe(true);
    notePasskeyAutoCancel();
    expect(shouldOpenPasskeyAutomatically()).toBe(false);
    expect(deviceHasPasskey()).toBe(true);
    // Entrar otra vez con la llave la vuelve a abrir sola.
    markDeviceHasPasskey();
    expect(shouldOpenPasskeyAutomatically()).toBe(true);
  });
});
