// Reads .env once. Import this first.
try { process.loadEnvFile(); } catch { /* no .env file: use the defaults below */ }

export const config = {
  databaseUrl: process.env.DATABASE_URL || 'postgresql://shramii:local_dev_only@localhost:5433/repairs',
  mongoUrl: process.env.MONGODB_URL || 'mongodb://localhost:27017',
  mongoDb: process.env.MONGODB_DB || 'shramii_voice_agent',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  embeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2',
  modelTimeoutMs: 15000, // a customer on the phone cannot wait longer
  online: Boolean(process.env.GOOGLE_API_KEY),
};
export const modeName = config.online ? `Gemini (${config.geminiModel})` : 'offline rules (no AI model)';
