export function postgresTestConnection(env = process.env) {
  const connectionString = env.TEST_DATABASE_URL || null;
  if (env.CI === 'true' && !connectionString) {
    throw new Error('TEST_DATABASE_URL es obligatoria en CI para ejecutar la integración PostgreSQL.');
  }
  return connectionString;
}
