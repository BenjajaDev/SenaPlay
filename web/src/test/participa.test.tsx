import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test, vi } from 'vitest';
import { InterestError, createInterestRepository } from '@/data/repositories';
import { RepositoriesProvider } from '@/data/RepositoriesProvider';
import { ParticipaPage } from '@/features/participa/ParticipaPage';
import { AVISO_VERSION, EMPTY_FORM, ORIGEN_FERIA, validateInterest } from '@/features/participa/schema';
import { parseEnv } from '@/lib/env';
import { FeedbackProvider } from '@/ui';
import { fakeRepositories } from './fakes';

const valid = { ...EMPTY_FORM, nombre: ' Ana Pérez ', contacto: ' ANA@Correo.cl ', rango_edad: '30-44', relacion_lsch: 'oyente', consentimiento_contacto: true };

describe('esquema de inscripción (mismas reglas que la base)', () => {
  test('normaliza un envío válido', () => {
    const result = validateInterest(valid);
    expect(result).toEqual({ ok: true, data: expect.objectContaining({ nombre: 'Ana Pérez', contacto: 'ana@correo.cl', telefono: undefined, rango_edad: '30-44' }) });
  });

  test('exige consentimiento', () => {
    const result = validateInterest({ ...valid, consentimiento_contacto: false });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.consentimiento_contacto).toMatch(/aceptes/);
  });

  test('rechaza menores, correo inválido, nombre largo y teléfono raro', () => {
    const minor = validateInterest({ ...valid, rango_edad: 'menor' });
    expect(!minor.ok && minor.errors.rango_edad).toMatch(/18 años/);
    expect(validateInterest({ ...valid, contacto: 'sin-arroba' }).ok).toBe(false);
    expect(validateInterest({ ...valid, nombre: 'x'.repeat(81) }).ok).toBe(false);
    expect(validateInterest({ ...valid, nombre: '   ' }).ok).toBe(false);
    expect(validateInterest({ ...valid, telefono: 'abc' }).ok).toBe(false);
    expect(validateInterest({ ...valid, telefono: '+56 9 1234 5678' }).ok).toBe(true);
    expect(validateInterest({ ...valid, rango_edad: '12-17' }).ok).toBe(false);
  });
});

describe('variable de entorno del contacto de privacidad', () => {
  test('acepta vacío o correo y falla con un valor inválido', () => {
    expect(parseEnv({}).contactoPrivacidad).toBe('');
    expect(parseEnv({ VITE_CONTACTO_PRIVACIDAD: 'privacidad@senaplay.cl' }).contactoPrivacidad).toBe('privacidad@senaplay.cl');
    expect(() => parseEnv({ VITE_CONTACTO_PRIVACIDAD: 'no-es-correo' })).toThrow(/inválidas/);
  });
});

describe('repositorio de interesados', () => {
  const input = { nombre: 'Ana', contacto: 'a@b.cl', rango_edad: '18-29', relacion_lsch: 'oyente', consentimiento_contacto: true, version_aviso: 'v', origen: 'o' } as const;
  const clientWith = (insert: () => Promise<unknown>) => ({ from: () => ({ insert }) }) as never;

  test('inserta sin pedir la fila de vuelta', async () => {
    const insert = vi.fn(async () => ({ error: null }));
    await createInterestRepository(clientWith(insert)).register(input);
    expect(insert).toHaveBeenCalledWith(input);
  });

  test('traduce duplicado, red y errores desconocidos', async () => {
    const run = (result: () => Promise<unknown>) => createInterestRepository(clientWith(result)).register(input).catch((e: InterestError) => e);
    expect(await run(async () => ({ error: { code: '23505', message: 'dup' } }))).toMatchObject({ kind: 'duplicate' });
    expect(await run(async () => ({ error: { message: 'TypeError: Failed to fetch' } }))).toMatchObject({ kind: 'network' });
    expect(
      await run(async () => {
        throw new TypeError('fetch failed');
      }),
    ).toMatchObject({ kind: 'network' });
    expect(await run(async () => ({ error: { code: '23514', message: 'check' } }))).toMatchObject({ kind: 'invalid' });
    expect(await run(async () => ({ error: { code: 'XX000', message: 'boom' } }))).toMatchObject({ kind: 'unknown' });
  });
});

describe('formulario /participa', () => {
  function setup(register = vi.fn(async () => {}), contact = 'privacidad@senaplay.cl') {
    const repositories = fakeRepositories({ interest: { register } as never });
    render(
      <MemoryRouter>
        <RepositoriesProvider repositories={repositories}>
          <FeedbackProvider>
            <ParticipaPage privacyContact={contact} />
          </FeedbackProvider>
        </RepositoriesProvider>
      </MemoryRouter>,
    );
    return { register, user: userEvent.setup() };
  }

  async function fillValid(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText('Nombre'), 'Ana Pérez');
    await user.type(screen.getByLabelText('Correo electrónico'), 'ana@correo.cl');
    await user.selectOptions(screen.getByLabelText('Rango de edad'), '30-44');
    await user.selectOptions(screen.getByLabelText('Tu relación con la LSCh'), 'oyente');
  }
  const submit = () => screen.getByRole('button', { name: /quiero que me inviten/i });

  test('explica en lenguaje simple y muestra el contacto de privacidad', () => {
    setup();
    expect(screen.getByText(/Hoy no grabamos nada/)).toBeInTheDocument();
    expect(screen.getByText(/comité de ética/, { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'privacidad@senaplay.cl' })).toBeInTheDocument();
  });

  test('envío válido: guarda con versión del aviso y origen, y muestra el éxito', async () => {
    const { register, user } = setup();
    await fillValid(user);
    await user.click(screen.getByLabelText(/Acepto que SeñaPlay guarde/));
    await user.click(submit());
    await waitFor(() => expect(register).toHaveBeenCalledTimes(1));
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({ nombre: 'Ana Pérez', contacto: 'ana@correo.cl', consentimiento_contacto: true, version_aviso: AVISO_VERSION, origen: ORIGEN_FERIA }),
    );
    expect(await screen.findByRole('heading', { name: /Quedaste inscrito/ })).toHaveFocus();
  });

  test('sin consentimiento no envía y el error queda asociado al campo', async () => {
    const { register, user } = setup();
    await fillValid(user);
    await user.click(submit());
    expect(register).not.toHaveBeenCalled();
    const checkbox = screen.getByLabelText(/Acepto que SeñaPlay guarde/);
    expect(checkbox).toHaveAttribute('aria-invalid', 'true');
    expect(checkbox).toHaveAccessibleDescription(/aceptes/);
    expect(screen.getByRole('alert')).toHaveTextContent(/1 campo por revisar/);
  });

  test('menor de edad: mensaje amable y no se puede enviar', async () => {
    const { register, user } = setup();
    await user.selectOptions(screen.getByLabelText('Rango de edad'), 'menor');
    expect(screen.getByText(/solo podemos inscribir a personas de 18 años o más/)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    expect(register).not.toHaveBeenCalled();
  });

  test('error de red: conserva lo escrito y permite reintentar', async () => {
    const register = vi.fn().mockRejectedValueOnce(new InterestError('network', 'No pudimos conectarnos.')).mockResolvedValueOnce(undefined);
    const { user } = setup(register);
    await fillValid(user);
    await user.click(screen.getByLabelText(/Acepto que SeñaPlay guarde/));
    await user.click(submit());
    expect((await screen.findAllByText('No pudimos conectarnos.')).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Nombre')).toHaveValue('Ana Pérez');
    await user.click(submit());
    expect(await screen.findByRole('heading', { name: /Quedaste inscrito/ })).toBeInTheDocument();
  });

  test('duplicado: dice que ya estaba inscrito/a', async () => {
    const register = vi.fn().mockRejectedValue(new InterestError('duplicate', 'dup'));
    const { user } = setup(register);
    await fillValid(user);
    await user.click(screen.getByLabelText(/Acepto que SeñaPlay guarde/));
    await user.click(submit());
    expect(await screen.findByRole('heading', { name: /Ya estabas inscrito\/a/ })).toBeInTheDocument();
  });

  test('sin contacto de privacidad configurado el formulario queda deshabilitado', () => {
    setup(vi.fn(async () => {}), '');
    expect(screen.getByText(/falta configurar el contacto de privacidad/)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });
});
