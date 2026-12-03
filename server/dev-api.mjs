import { createServer } from 'node:http';

import chatHandler from '../api/chat.js';

const PORT = Number(process.env.PORT) || 8787;
const MAX_BODY_BYTES = 1024 * 1024;

const readJsonBody = (request) =>
  new Promise((resolve, reject) => {
    let body = '';
    let bodyBytes = 0;

    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      bodyBytes += Buffer.byteLength(chunk);

      if (bodyBytes > MAX_BODY_BYTES) {
        reject(new Error('Request body is too large.'));
        request.destroy();
        return;
      }

      body += chunk;
    });
    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Request body must be valid JSON.'));
      }
    });
    request.on('error', reject);
  });

const sendJson = (response, statusCode, payload) => {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(payload));
};

const server = createServer(async (request, response) => {
  if (request.url !== '/api/chat') {
    sendJson(response, 404, { error: 'Not found.' });
    return;
  }

  let body;

  try {
    body = await readJsonBody(request);
  } catch (error) {
    sendJson(response, 400, { error: error.message });
    return;
  }

  const vercelResponse = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      response.setHeader(name, value);
    },
    json(payload) {
      sendJson(response, this.statusCode, payload);
    },
  };

  try {
    await chatHandler({ ...request, body }, vercelResponse);
  } catch (error) {
    console.error('Local StyleMate API error:', error.message);

    if (!response.writableEnded) {
      sendJson(response, 500, {
        error: 'StyleMate could not process the request locally.',
      });
    }
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`StyleMate local API listening on http://127.0.0.1:${PORT}/api/chat`);
});
