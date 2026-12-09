import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../utils/AppError.js';
import { EmailService } from './emailService.js';
import { generateRandomNickname, isValidNickname, normalizeNickname } from '../utils/nickname.js';
import {
  EMAIL_RE,
  assertAdminRole,
  assertCanDeleteTarget,
  cleanBaseUrl,
  normalizeEmail,
  validateRegistrationInput,
  verificarDominioEmail
} from '../domain/userRules.js';

export { verificarDominioEmail };

/**
 * Servicio de aplicación para cuentas, autenticación, roles y nicknames.
 * Desacopla las reglas de usuario del transporte HTTP y del motor de persistencia.
 */
export class UserService {
  constructor(userRepository, { bcryptRounds = 12, requireEmailConfirmation = null, emailService = null } = {}) {
    this.userRepository = userRepository;
    this.bcryptRounds = bcryptRounds;
    this.requireEmailConfirmation = requireEmailConfirmation;
    this.emailService = emailService || new EmailService();
  }

  verificarDominioEmail(email) {
    return verificarDominioEmail(email);
  }

  /**
   * El nickname es lo que identifica a cada jugador en el ranking público: no puede
   * usarlo otra cuenta (sin distinguir mayúsculas). `exceptUserId` es la cuenta que lo pide.
   */
  async assertNicknameAvailable(rawNickname, exceptUserId = null) {
    const nickname = normalizeNickname(rawNickname);
    if (!nickname || typeof this.userRepository.findByNickname !== 'function') return;
    const owner = await this.userRepository.findByNickname(nickname);
    if (owner && owner.id !== exceptUserId) {
      throw conflict('Ese nickname ya está en uso. Elige otro.', 'NICKNAME_TAKEN');
    }
  }

  _shouldRequireEmailConfirmation() {
    if (this.requireEmailConfirmation !== null) return Boolean(this.requireEmailConfirmation);
    return process.env.REQUIRE_EMAIL_CONFIRMATION === 'true' && process.env.NODE_ENV !== 'test' && !process.env.VITEST;
  }

  async _registerActiveAccount({ normalizedEmail, requestedNickname, passwordHash, existing }) {
    if (existing && existing.status !== 'deleted') {
      throw conflict('Ya existe una cuenta con ese correo.', 'EMAIL_EXISTS');
    }
    await this.assertNicknameAvailable(requestedNickname, existing?.id ?? null);
    const assignedNickname = requestedNickname || existing?.nickname || generateRandomNickname();
    try {
      if (existing && existing.status === 'deleted') {
        return await this.userRepository.update(existing.id, {
          status: 'active',
          passwordHash,
          nickname: assignedNickname
        });
      }
      return await this.userRepository.create({
        email: normalizedEmail,
        nickname: assignedNickname,
        passwordHash,
        role: 'user',
        status: 'active'
      });
    } catch (error) {
      if (error.code === '23505') throw conflict('Ya existe una cuenta con ese correo.', 'EMAIL_EXISTS');
      throw error;
    }
  }

  async _registerPendingAccount({ normalizedEmail, passwordHash, existing }) {
    if (existing && existing.status === 'active') {
      throw conflict('Ya existe una cuenta con ese correo.', 'EMAIL_EXISTS');
    }
    const token = this.emailService.createConfirmationToken({ email: normalizedEmail, passwordHash });
    const baseUrl = cleanBaseUrl(process.env.APP_BASE_URL);
    const confirmUrl = `${baseUrl}/api/auth/confirm?token=${encodeURIComponent(token)}`;

    try {
      await this.emailService.sendConfirmationEmail({ toEmail: normalizedEmail, confirmUrl });
    } catch (emailError) {
      console.error('Error real de Brevo:', emailError);
      throw badRequest(`Fallo al enviar el correo (${emailError.code || emailError.message}).`, 'BREVO_FAILED');
    }

    try {
      if (existing) {
        await this.userRepository.update(existing.id, { status: 'pending', passwordHash });
      } else {
        await this.userRepository.create({ email: normalizedEmail, passwordHash, role: 'user', status: 'pending' });
      }
    } catch (error) {
      if (error.code === '23505') throw conflict('Ya existe una cuenta con ese correo.', 'EMAIL_EXISTS');
      throw error;
    }

    return {
      pendingConfirmation: true,
      email: normalizedEmail,
      message: `Se ha enviado un correo de verificación a ${normalizedEmail}. Revisa tu bandeja de entrada (y Spam) para activar tu cuenta.`
    };
  }

  async register({ email, password, nickname: rawNickname }) {
    const { normalizedEmail, requestedNickname } = validateRegistrationInput({ email, password, nickname: rawNickname });
    const existing = await this.userRepository.findByEmail(normalizedEmail);
    const passwordHash = await bcrypt.hash(password, this.bcryptRounds);

    if (!this._shouldRequireEmailConfirmation()) {
      return this._registerActiveAccount({ normalizedEmail, requestedNickname, passwordHash, existing });
    }
    return this._registerPendingAccount({ normalizedEmail, passwordHash, existing });
  }

  async confirmEmailToken(token) {
    const payload = this.emailService.verifyConfirmationToken(token);
    if (!payload?.email || !payload?.passwordHash) {
      throw badRequest('El enlace de activación no es válido o ha caducado.', 'INVALID_CONFIRMATION_TOKEN');
    }
    const existing = await this.userRepository.findByEmail(payload.email);
    if (!existing) {
      return this.userRepository.create({
        email: payload.email,
        passwordHash: payload.passwordHash,
        role: 'user',
        status: 'active'
      });
    }
    if (existing.status === 'active') return existing;
    return this.userRepository.update(existing.id, { status: 'active', passwordHash: payload.passwordHash });
  }

  async authenticate({ email, password }) {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail || typeof password !== 'string') {
      throw unauthorized('Correo o contraseña incorrectos.', 'INVALID_CREDENTIALS');
    }
    const user = await this.userRepository.findByEmail(normalizedEmail);
    if (!user || user.status === 'deleted' || !(await bcrypt.compare(password, user.passwordHash))) {
      throw unauthorized('Correo o contraseña incorrectos.', 'INVALID_CREDENTIALS');
    }
    if (user.status === 'pending') {
      throw forbidden('La cuenta todavía no está activa. Revisa tu correo.', 'ACCOUNT_PENDING_CONFIRMATION');
    }
    if (user.status !== 'active') {
      throw forbidden('La cuenta todavía no está activa.', 'ACCOUNT_NOT_ACTIVE');
    }
    if (!user.nickname) {
      return this.userRepository.update(user.id, { nickname: generateRandomNickname() });
    }
    return user;
  }

  async loginWithGoogle({ email }) {
    const normalizedEmail = normalizeEmail(email);
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 254) {
      throw badRequest('Google no proporcionó una dirección de correo válida.', 'OAUTH_INVALID_EMAIL');
    }
    const existing = await this.userRepository.findByEmail(normalizedEmail);
    if (existing) {
      const nextNick = existing.nickname || generateRandomNickname();
      if (existing.status === 'deleted') {
        const passwordHash = await bcrypt.hash(crypto.randomUUID(), this.bcryptRounds);
        return this.userRepository.update(existing.id, { status: 'active', passwordHash, nickname: nextNick });
      }
      if (existing.status !== 'active' || !existing.nickname) {
        return this.userRepository.update(existing.id, { status: 'active', nickname: nextNick });
      }
      return existing;
    }

    const passwordHash = await bcrypt.hash(crypto.randomUUID(), this.bcryptRounds);
    try {
      return await this.userRepository.create({
        email: normalizedEmail,
        nickname: generateRandomNickname(),
        passwordHash,
        role: 'user',
        status: 'active'
      });
    } catch (error) {
      if (error.code === '23505') {
        const row = await this.userRepository.findByEmail(normalizedEmail);
        if (row && row.status !== 'active') {
          return this.userRepository.update(row.id, { status: 'active' });
        }
        return row;
      }
      throw error;
    }
  }

  async getCurrentUser(id) {
    const user = await this.userRepository.findById(id);
    if (!user || user.status === 'deleted' || user.status !== 'active') {
      throw unauthorized('La sesión ya no es válida.', 'INVALID_SESSION');
    }
    if (!user.nickname) {
      return this.userRepository.update(user.id, { nickname: generateRandomNickname() });
    }
    return user;
  }

  async updateNickname(actor, rawNickname) {
    if (!actor?.id) throw unauthorized();
    const nickname = normalizeNickname(rawNickname);
    if (!isValidNickname(nickname)) {
      throw badRequest('El nickname debe tener entre 2 y 24 caracteres válidos (letras, números, espacios, _, -, .).', 'INVALID_NICKNAME');
    }
    const user = await this.userRepository.findById(actor.id);
    if (!user || user.status === 'deleted') throw notFound('No existe ese usuario.', 'USER_NOT_FOUND');
    await this.assertNicknameAvailable(nickname, actor.id);
    return this.userRepository.update(actor.id, { nickname });
  }

  assertAdmin(actor) {
    assertAdminRole(actor);
  }

  async listUsers(actor) {
    assertAdminRole(actor);
    return this.userRepository.list();
  }

  async isActive(actor, id) {
    assertAdminRole(actor);
    const user = await this.userRepository.findById(id);
    if (!user) throw notFound('No existe ese usuario.', 'USER_NOT_FOUND');
    return user.status === 'active';
  }

  async deleteUser(actor, id) {
    if (!actor) throw unauthorized();
    const target = await this.userRepository.findById(id);
    if (!target) throw notFound('No existe ese usuario.', 'USER_NOT_FOUND');
    if (target.status === 'deleted') return target;
    assertCanDeleteTarget(actor, target);
    return this.userRepository.update(id, { status: 'deleted' });
  }

  async ensureAdmin(email, password) {
    const normalizedEmail = normalizeEmail(email);
    if (!EMAIL_RE.test(normalizedEmail) || typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
      throw new Error('ADMIN_EMAIL debe ser un correo válido y la contraseña debe tener al menos 12 caracteres.');
    }
    const existing = await this.userRepository.findByEmail(normalizedEmail);
    if (existing) {
      return this.userRepository.update(existing.id, { role: 'admin', status: 'active' });
    }
    const passwordHash = await bcrypt.hash(password, this.bcryptRounds);
    return this.userRepository.create({ email: normalizedEmail, passwordHash, role: 'admin', status: 'active' });
  }
}
