import { randomUUID } from 'node:crypto';
import { generateRandomNickname } from '../utils/nickname.js';

/** Implementación de desarrollo/pruebas. Tiene la misma interfaz que userRepository.pg.js. */
export class UserRepositoryMemory {
  constructor(seed = []) {
    this.users = seed.map((user) => ({ nickname: user.nickname || generateRandomNickname(), ...user }));
  }

  async create({ id = randomUUID(), email, nickname = generateRandomNickname(), passwordHash, role = 'user', status = 'active', createdAt = new Date().toISOString() }) {
    if (this.users.some((user) => user.email === email)) {
      const error = new Error('El correo ya está registrado.');
      error.code = '23505';
      throw error;
    }
    const user = { id, email, nickname, passwordHash, role, status, createdAt };
    this.users.push(user);
    return { ...user };
  }

  async findByEmail(email) {
    const user = this.users.find((item) => item.email === email);
    return user ? { ...user } : null;
  }

  async findById(id) {
    const user = this.users.find((item) => item.id === id);
    return user ? { ...user } : null;
  }

  // Cuenta no eliminada que ya usa ese nickname (sin distinguir mayúsculas)
  async findByNickname(nickname) {
    const wanted = String(nickname).toLowerCase();
    const user = this.users.find((item) => item.status !== 'deleted' && String(item.nickname || '').toLowerCase() === wanted);
    return user ? { ...user } : null;
  }

  async list() {
    return this.users
      .slice()
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map((user) => ({ ...user }));
  }

  async update(id, patch) {
    const index = this.users.findIndex((item) => item.id === id);
    if (index === -1) return null;
    this.users[index] = { ...this.users[index], ...patch };
    return { ...this.users[index] };
  }
}
