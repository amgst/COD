/**
 * Vercel serverless entry: all traffic is rewritten here (see vercel.json).
 */
const app = require('../server');
module.exports = app;
