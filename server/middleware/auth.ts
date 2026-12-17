// APP_PASSWORD tanımlıysa tüm istekler için tarayıcı şifre penceresi ister (kullanıcı adı: herhangi biri).
import { defineEventHandler, getRequestHeader, getRequestURL, setResponseHeader, setResponseStatus } from 'nitro/h3';

export default defineEventHandler((event) => {
  // Render sağlık kontrolü şifresiz çalışmalı.
  if (getRequestURL(event).pathname === '/healthz') return 'ok';
  const password = process.env.APP_PASSWORD;
  if (!password) return;
  const header = getRequestHeader(event, 'authorization') ?? '';
  if (header.startsWith('Basic ')) {
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const given = decoded.slice(decoded.indexOf(':') + 1);
    if (given === password) return;
  }
  setResponseHeader(event, 'www-authenticate', 'Basic realm="Sinyal Masasi"');
  setResponseStatus(event, 401);
  return 'Sifre gerekli';
});
