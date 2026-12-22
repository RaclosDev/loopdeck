import { test as base, expect } from '@playwright/test';

/**
 * Base de las pruebas con la API simulada. Cada prueba declara las rutas que usa; aquí solo están las
 * que cualquier pantalla pide por su cuenta. Una llamada a una ruta que nadie ha previsto hace fallar
 * la prueba: antes recibía un `{}` y un cambio en la API pasaba en verde.
 */
export const test = base.extend<{ unexpectedApiCalls: string[] }>({
  unexpectedApiCalls: [
    async ({ context }, use) => {
      const unexpected: string[] = [];
      await context.route(/^http:\/\/[^/]+\/api\//, (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname.replace('/api', '');
        switch (`${request.method()} ${path}`) {
          case 'POST /auth/refresh':
            return route.fulfill({ status: 401, json: {} });
          case 'GET /version':
            return route.fulfill({ json: { version: 'fixture' } });
          // Cada sesión que se abre cuenta su zona horaria.
          case 'PUT /users/me/time-zone':
          case 'POST /vitals':
          case 'POST /client-errors':
            return route.fulfill({ status: 204 });
          // El acceso prepara las llaves al abrirse; aquí el navegador no tiene ninguna.
          case 'POST /auth/passkeys/login/options':
            return route.fulfill({ status: 503, json: {} });
        }
        unexpected.push(`${request.method()} ${path}`);
        return route.fulfill({ status: 501, json: { error: 'Ruta sin simular' } });
      });
      await use(unexpected);
      expect(unexpected, 'Rutas de la API que la prueba no tenía previstas').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
