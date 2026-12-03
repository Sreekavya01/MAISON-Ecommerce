import react from '@vitejs/plugin-react'
import { loadEnv, defineConfig } from 'vite'
import { Buffer } from 'node:buffer'
import process from 'node:process'

import chatHandler from './api/chat.js'

const MAX_CHAT_BODY_BYTES = 1024 * 1024;

const readChatBody = (request) =>
  new Promise((resolve, reject) => {
    let body = '';
    let bodyBytes = 0;

    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      bodyBytes += Buffer.byteLength(chunk);

      if (bodyBytes > MAX_CHAT_BODY_BYTES) {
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

const createChatResponse = (response) => ({
  statusCode: 200,
  status(code) {
    this.statusCode = code;
    return this;
  },
  setHeader(name, value) {
    response.setHeader(name, value);
  },
  json(payload) {
    if (response.writableEnded) return;

    response.statusCode = this.statusCode;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(JSON.stringify(payload));
  },
});

const styleMateDevApi = (serverEnv) => ({
  name: 'stylemate-dev-api',
  configureServer(server) {
    // Keep NVIDIA_API_KEY in the Node/Vite process only. Vite never exposes
    // non-VITE_ variables to browser code.
    if (serverEnv.NVIDIA_API_KEY && !process.env.NVIDIA_API_KEY) {
      process.env.NVIDIA_API_KEY = serverEnv.NVIDIA_API_KEY;
    }

    server.middlewares.use('/api/chat', async (request, response) => {
      if (request.method !== 'POST') {
        response.statusCode = 405;
        response.setHeader('Allow', 'POST');
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(JSON.stringify({ error: 'Method not allowed' }));
        return;
      }

      try {
        request.body = await readChatBody(request);
        await chatHandler(request, createChatResponse(response));
      } catch (error) {
        console.error('Local StyleMate API error:', error.message);

        if (!response.writableEnded) {
          response.statusCode = 400;
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          response.end(JSON.stringify({ error: error.message }));
        }
      }
    });
  },
});

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const serverEnv = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [react(), styleMateDevApi(serverEnv)],
  };
});
