class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

// Express 4 does not catch rejected promises: without this, one failed query
// is an unhandled rejection, which stops the whole Node process.
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.code === 'P2002') return res.status(409).json({ error: 'Already exists', code: 'conflict' });
  console.error(`${req.method} ${req.path}`, err);
  res.status(500).json({ error: 'Server error' });
}

module.exports = { HttpError, wrap, errorHandler };
