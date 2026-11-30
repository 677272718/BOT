const express = require('express');
const crypto = require('crypto');
const path = require('path');
const store = require('./store');

const {
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  DISCORD_BOT_TOKEN,
  GUILD_ID,
  ROLE_ID,
  SERVERS,                    // (ไม่บังคับ) JSON: {"GUILD_ID":"ROLE_ID", ...}
  REDIRECT_URI,
  SESSION_SECRET = 'change-me-please',
  PORT = 3000,
} = process.env;

// เซิร์ฟเวอร์/ยศที่ตั้งไว้ใน Secrets
let MAP = {};
try { if (SERVERS) MAP = JSON.parse(SERVERS); } catch { console.error('SERVERS ต้องเป็น JSON เช่น {"123":"456"}'); }
if (!Object.keys(MAP).length && GUILD_ID && ROLE_ID) MAP[GUILD_ID] = ROLE_ID;

// ยศที่อนุญาตของเซิร์ฟเวอร์ = จาก Secrets + จากแผงที่แอดมินสั่งผ่านคำสั่งบอท
const rolesOf = (g) => [...new Set([...(MAP[g] ? [MAP[g]] : []), ...store.rolesOf(g)])];
const defaultGuild = () => Object.keys(MAP)[0] || store.firstGuild();
if (SESSION_SECRET === 'change-me-please') console.warn('[warn] ตั้ง SESSION_SECRET ใน Secrets ด้วย');

const app = express();
app.set('trust proxy', 1);

// ---------- helpers ----------
const b64 = (s) => Buffer.from(s).toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString();
const sig = (v) => crypto.createHmac('sha256', SESSION_SECRET).update(v).digest('base64url');
const sign = (obj) => { const v = b64(JSON.stringify(obj)); return `${v}.${sig(v)}`; };
const unsign = (s) => {
  if (!s) return null;
  const [v, m] = s.split('.');
  if (!v || !m || sig(v) !== m) return null;
  try { return JSON.parse(unb64(v)); } catch { return null; }
};
const cookies = (req) =>
  Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((c) => {
    const i = c.indexOf('=');
    return [c.slice(0, i).trim(), decodeURIComponent(c.slice(i + 1))];
  }));
const setCookie = (req, res, name, value, maxAge) =>
  res.append('Set-Cookie',
    `${name}=${encodeURIComponent(value)}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Lax${req.secure ? '; Secure' : ''}`);
const clearCookie = (res, name) =>
  res.append('Set-Cookie', `${name}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax`);

const redirectUri = (req) => REDIRECT_URI || `${req.protocol}://${req.get('host')}/callback`;

const fail = (req, res, code, guild, role) => {
  setCookie(req, res, 'verify_result', sign({ ok: false, error: code, guild: guild || null, role: role || null, t: Date.now() }), 600);
  clearCookie(res, 'oauth_state');
  res.redirect('/');
};

// ชื่อ + ไอคอนเซิร์ฟเวอร์ (ดึงด้วยบอท เก็บแคช 10 นาที)
const gCache = new Map();
async function guildInfo(id) {
  const hit = gCache.get(id);
  if (hit && Date.now() - hit.t < 600000) return hit.v;
  let v = {};
  try {
    const r = await fetch(`https://discord.com/api/guilds/${id}`, { headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}` } });
    if (r.ok) {
      const g = await r.json();
      v = {
        name: g.name,
        icon: g.icon ? `https://cdn.discordapp.com/icons/${id}/${g.icon}.${g.icon.startsWith('a_') ? 'gif' : 'png'}?size=256` : null,
      };
    }
  } catch {}
  gCache.set(id, { t: Date.now(), v });
  return v;
}

// ---------- routes ----------
// 1) ส่งผู้ใช้ไปหน้าอนุญาตของ Discord (ขอแค่ scope identify)
//    /login?guild=GUILD_ID&role=ROLE_ID  (ยศต้องเป็นยศที่แอดมินตั้งไว้เท่านั้น)
app.get('/login', (req, res) => {
  const guild = String(req.query.guild || defaultGuild() || '').replace(/\D/g, '');
  const want = String(req.query.role || '').replace(/\D/g, '');
  const allowed = rolesOf(guild);
  if (!allowed.length || (want && !allowed.includes(want))) return fail(req, res, 'bad_server', guild, want);
  const role = want || allowed[0];
  const state = crypto.randomBytes(16).toString('hex');
  setCookie(req, res, 'oauth_state', sign({ state, guild, role }), 600);
  const q = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: 'identify',
    state,
    prompt: 'none',
  });
  res.redirect(`https://discord.com/oauth2/authorize?${q}`);
});

// 2) Discord ส่งกลับมาที่นี่ -> ยืนยันตัวตน -> มอบยศ -> ทิ้ง token (ไม่เก็บ)
app.get('/callback', async (req, res) => {
  const saved = unsign(cookies(req).oauth_state) || {};
  const { guild, role } = saved;
  try {
    const { code, state } = req.query;
    if (!code || !state || !saved.state || saved.state !== state || !guild || !role || !rolesOf(guild).includes(role)) {
      return fail(req, res, 'bad_state', guild, role);
    }

    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri(req),
      }),
    });
    if (!tokenRes.ok) return fail(req, res, 'token_failed', guild, role);
    const { access_token } = await tokenRes.json();

    const userRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!userRes.ok) return fail(req, res, 'user_failed', guild, role);
    const user = await userRes.json();

    // มอบยศด้วยบอท (ผู้ใช้ต้องอยู่ในเซิร์ฟเวอร์อยู่แล้ว)
    const roleRes = await fetch(
      `https://discord.com/api/guilds/${guild}/members/${user.id}/roles/${role}`,
      { method: 'PUT', headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}`, 'X-Audit-Log-Reason': 'Web verify' } }
    );
    if (roleRes.status === 404) return fail(req, res, 'not_in_server', guild, role);
    if (!roleRes.ok) return fail(req, res, 'role_failed', guild, role);

    const info = await guildInfo(guild);
    const avatar = user.avatar
      ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`
      : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(user.id) >> 22n) % 6n)}.png`;

    setCookie(req, res, 'verify_result', sign({
      ok: true,
      username: user.global_name || user.username,
      tag: user.username,
      avatar,
      icon: info.icon || null,     // รูปการ์ด = ไอคอนเซิร์ฟเวอร์
      server: info.name || null,
      guildId: guild,
      t: Date.now(),
    }), 600);
    clearCookie(res, 'oauth_state');
    res.redirect('/');
  } catch (e) {
    console.error(e);
    fail(req, res, 'server_error', guild, role);
  }
});

// 3) หน้าเว็บเรียกอ่านผลลัพธ์
app.get('/api/result', (req, res) => {
  const data = unsign(cookies(req).verify_result);
  res.set('Cache-Control', 'no-store');
  if (!data) return res.json({ status: 'idle', guildId: defaultGuild() });
  res.json({ status: data.ok ? 'success' : 'error', ...data });
});

app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, '0.0.0.0', () => console.log(`Verify site running on :${PORT}`));

// เปิดบอทในโปรเซสเดียวกัน (มีคำสั่ง /รับยศ)
if (DISCORD_BOT_TOKEN) {
  require('./bot').start().catch((e) => console.error('บอทล็อกอินไม่สำเร็จ:', e.message));
} else {
  console.warn('[warn] ไม่มี DISCORD_BOT_TOKEN: บอทไม่ถูกเปิด');
}
